"""The experiment runner: ``run_experiment(config, dataset)`` is the seam every face goes through.

For each variant and seed it trains a classifier, scores it on the shared test split, saves the model, and
writes one JSON results record: ``<output_dir>/<run_id>/results.json`` with models under ``models/``.
"""
from __future__ import annotations

import json
import time
from datetime import datetime
from pathlib import Path

import numpy as np

from .classifiers import build_classifier
from .data import SmsDataset, dataset_stats, load_dataset, split_dataset
from .environment import environment_info, resolve_device, set_seed
from .evaluation import aggregate, evaluate, threshold_metrics
from .obfuscation import obfuscate_all

SCHEMA_VERSION = 1
RESULTS_FILE = "results.json"


def _new_run_id(config: dict, output_dir: Path) -> str:
    base = f"{config['name']}-{datetime.now():%Y%m%d-%H%M%S}"
    run_id, n = base, 1
    while (output_dir / run_id).exists():
        n += 1
        run_id = f"{base}-{n}"
    return run_id


def run_experiment(config: dict, dataset: SmsDataset | None = None, log=print) -> dict:
    """Train and evaluate every configured variant over every seed; write and return the results record.

    ``config`` is a resolved config (``spamdet.config.load_config``). ``dataset`` defaults to loading
    ``config["dataset_path"]``. The returned record also carries ``path``, where it was written.
    """
    if dataset is None:
        dataset = load_dataset(config["dataset_path"])
    device = resolve_device(config["device"])
    splits = split_dataset(dataset, config["split"]["val"], config["split"]["test"],
                           config["split_seed"], config["subsample"])
    output_dir = Path(config["output_dir"])
    run_id = _new_run_id(config, output_dir)
    run_dir = output_dir / run_id
    run_dir.mkdir(parents=True)

    record = {
        "schema_version": SCHEMA_VERSION,
        "run_id": run_id,
        "created": datetime.now().isoformat(timespec="seconds"),
        "config": config,
        "environment": environment_info(device),
        "dataset": dataset_stats(splits),
        "test_set": {"texts": splits.test.texts, "labels": splits.test.labels.tolist()},
        "variants": {},
    }
    obf = config["obfuscation"]
    # One obfuscated copy of the test set per strength, shared by every variant and seed (test time only).
    attacked = {s: obfuscate_all(splits.test.texts, obf["types"], s, obf["seed"]) for s in obf["strengths"]}
    for variant in config["variants"]:
        runs = []
        for seed in config["seeds"]:
            log(f"[{run_id}] {variant['name']} seed {seed}: training on {len(splits.train)} messages ({device})")
            runs.append(_run_one(variant, seed, device, splits, attacked, config, run_dir, log))
        record["variants"][variant["name"]] = {"seeds": runs, "aggregate": aggregate(runs)}

    path = run_dir / RESULTS_FILE
    path.write_text(json.dumps(record, indent=1, ensure_ascii=False), encoding="utf-8")
    log(f"[{run_id}] results record: {path}")
    return {**record, "path": str(path)}


def _augmented(train: SmsDataset, augment: dict, default_types, seed: int) -> SmsDataset:
    """The training split plus ``copies`` obfuscated copies of it (labels unchanged)."""
    texts, labels = list(train.texts), [train.labels]
    for copy in range(augment.get("copies", 1)):
        texts += obfuscate_all(train.texts, augment.get("types", default_types), augment["strength"],
                               seed=seed * 101 + copy + 1)
        labels.append(train.labels)
    return SmsDataset(texts, np.concatenate(labels))


def prepare_training(variant: dict, seed: int, device: str, splits, config: dict):
    """Seed every RNG, build the untrained classifier for ``variant`` and the split it trains on (with the
    obfuscated copies when the variant has ``augment``). Shared with the presentation's live training
    (``explorer.Explorer.train``), so that it trains exactly as a run does."""
    set_seed(seed)
    model = build_classifier(variant, seed, device)
    train = splits.train
    if variant.get("augment"):
        train = _augmented(train, variant["augment"], config["obfuscation"]["types"], seed)
    return model, train


def _run_one(variant, seed, device, splits, attacked, config, run_dir: Path, log) -> dict:
    model, train = prepare_training(variant, seed, device, splits, config)
    start = time.perf_counter()
    model.fit(train, splits.val, log=log)
    train_time = time.perf_counter() - start

    # Inference is timed the same way for every model: after one warm-up call (CUDA kernels, lazy setup),
    # one predict_proba call over the whole test split, divided by its size.
    model.predict_proba(splits.test.texts[:8])
    start = time.perf_counter()
    probs = model.predict_proba(splits.test.texts)
    infer_ms = (time.perf_counter() - start) * 1000 / len(splits.test)
    model_path = Path("models") / variant["name"] / f"seed{seed}"
    model.save(run_dir / model_path)
    result = evaluate(splits.test.labels, probs, splits.test.texts, config["misclassified_limit"])
    metrics = result["metrics"]
    log(f"    test {metrics}")
    robustness = []
    for strength, texts in attacked.items():
        attacked_probs = probs if strength == 0 else model.predict_proba(texts)
        robustness.append({"strength": strength, "metrics": threshold_metrics(splits.test.labels, attacked_probs)})
    return {
        "seed": seed,
        "description": model.describe(),
        "metrics": metrics,
        "curves": result["curves"],
        "confusion_matrix": result["confusion_matrix"],
        "timings": {"train_s": round(train_time, 4), "infer_ms_per_message": round(infer_ms, 5)},
        "train_messages": len(train),
        "misclassified": result["misclassified"],
        "history": model.history,
        "robustness": robustness,
        "test_probs": [round(float(p), 6) for p in probs],
        "model_path": model_path.as_posix(),
    }

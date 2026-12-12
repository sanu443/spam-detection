"""Evaluation depth in the results record, through run_experiment."""
import math
from pathlib import Path

import pytest

from spamdet.config import load_config
from spamdet.runner import run_experiment

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def record(smoke_config, sample_dataset):
    names = {"naive_bayes", "cnn_lstm_word"}
    config = {**smoke_config, "seeds": [0, 1],
              "variants": [v for v in smoke_config["variants"] if v["name"] in names]}
    return run_experiment(config, sample_dataset)


def test_each_run_has_threshold_free_metrics_curves_and_confusion_matrix(record):
    n_test = len(record["test_set"]["texts"])
    for variant in record["variants"].values():
        for run in variant["seeds"]:
            m = run["metrics"]
            assert 0 <= m["roc_auc"] <= 1 and 0 <= m["pr_auc"] <= 1
            roc, pr = run["curves"]["roc"], run["curves"]["pr"]
            assert len(roc["fpr"]) == len(roc["tpr"]) >= 2
            assert len(pr["precision"]) == len(pr["recall"]) >= 2
            (tn, fp), (fn, tp) = run["confusion_matrix"]
            assert tn + fp + fn + tp == n_test
            assert tp + fn == sum(record["test_set"]["labels"])


def test_timings_are_measured_the_same_way_for_every_model(record):
    for variant in record["variants"].values():
        for run in variant["seeds"]:
            assert run["timings"]["train_s"] > 0
            assert run["timings"]["infer_ms_per_message"] > 0


def test_seeds_are_aggregated_as_mean_and_std(record):
    nb = record["variants"]["naive_bayes"]
    assert [r["seed"] for r in nb["seeds"]] == [0, 1]
    # Naive Bayes ignores the seed, so both runs agree: the mean is that value and the spread is zero.
    f1 = nb["aggregate"]["metrics"]["f1"]
    assert f1["mean"] == nb["seeds"][0]["metrics"]["f1"] and f1["std"] == 0 and f1["n"] == 2
    cnn = record["variants"]["cnn_lstm_word"]["aggregate"]["metrics"]["accuracy"]
    values = [r["metrics"]["accuracy"] for r in record["variants"]["cnn_lstm_word"]["seeds"]]
    assert min(values) <= cnn["mean"] <= max(values)
    assert {"train_s", "infer_ms_per_message"} <= record["variants"]["cnn_lstm_word"]["aggregate"]["timings"].keys()


def test_misclassified_messages_are_listed_with_their_probability(record):
    for variant in record["variants"].values():
        run = variant["seeds"][0]
        (tn, fp), (fn, tp) = run["confusion_matrix"]
        assert len(run["misclassified"]) == fp + fn
        for m in run["misclassified"]:
            assert m["text"] in record["test_set"]["texts"]
            assert (m["prob"] >= 0.5) != (m["label"] == 1)


def test_dataset_statistics_are_recorded(record):
    stats = record["dataset"]
    assert stats["splits"]["test"]["messages"] == len(record["test_set"]["texts"])
    assert stats["length"]["spam"]["words"]["p50"] > stats["length"]["ham"]["words"]["p50"]
    hist = stats["length_histogram"]
    assert len(hist["ham"]) == len(hist["spam"]) == len(hist["bin_edges_words"]) - 1
    assert stats["vocabulary_size"]["train"] > 0


def test_robustness_is_aggregated_per_strength(smoke_config, sample_dataset):
    config = {**smoke_config, "seeds": [0, 1], "variants": smoke_config["variants"][:1],
              "obfuscation": {**smoke_config["obfuscation"], "strengths": [0.0, 0.5]}}
    agg = run_experiment(config, sample_dataset)["variants"]["naive_bayes"]["aggregate"]["robustness"]
    assert [a["strength"] for a in agg] == [0.0, 0.5]
    assert not math.isnan(agg[1]["metrics"]["f1"]["mean"])


def test_shipped_configs():
    full = load_config(ROOT / "configs" / "full.toml")
    assert len(full["seeds"]) >= 3
    kinds = {(v["kind"], v.get("tokenizer", {}).get("kind")) for v in full["variants"]}
    assert {("naive_bayes", None), ("cnn_lstm", "word"), ("cnn_lstm", "bpe")} <= kinds
    assert full["obfuscation"]["strengths"]
    sweep = load_config(ROOT / "configs" / "sweep.toml")
    sizes = {v["params"]["lstm_units"] for v in sweep["variants"] if v["kind"] == "cnn_lstm"}
    assert len(sizes) >= 3

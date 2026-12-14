"""Error analysis behind the report's discussion of robustness: why each model breaks under obfuscation.

Reads a full run's results record and its saved models (all seeds), and writes ``paper/analysis.json``:

- ``per_type``: spam F1 when each obfuscation type is applied alone at strength 0.5 (mean ± std over seeds);
- ``tokens``: for the test spam, mean token count, share truncated at ``max_len`` and word-level OOV share,
  clean versus strength 0.5 (all types mixed, the run's obfuscation seed);
- ``example``: one message, clean and attacked, through both tokenizers and the plain models (seed 0);
- ``untouched_cues``: share of test spam containing digits-only tokens of 5+ characters or a currency sign,
  which obfuscation never changes (it rewrites alphabetic words only).

Run from the repo root:  uv run python paper/analysis.py [results/full-<time>]
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from spamdet.classifiers import load_classifier  # noqa: E402
from spamdet.evaluation import threshold_metrics  # noqa: E402
from spamdet.obfuscation import obfuscate, obfuscate_all  # noqa: E402
from spamdet.reporting import latest_record_path  # noqa: E402

VARIANTS = ["naive_bayes", "cnn_lstm_word", "cnn_lstm_bpe", "naive_bayes_aug", "cnn_lstm_word_aug", "cnn_lstm_bpe_aug"]
STRENGTH = 0.5
EXAMPLE = "Congratulations! You have won a FREE prize. Call now to claim your cash"


def main(run_dir: Path) -> dict:
    record = json.loads((run_dir / "results.json").read_text(encoding="utf-8"))
    obf = record["config"]["obfuscation"]
    texts, labels = record["test_set"]["texts"], np.asarray(record["test_set"]["labels"])
    spam = [t for t, y in zip(texts, labels) if y == 1]

    mixed = obfuscate_all(texts, obf["types"], STRENGTH, obf["seed"])
    single = {t: obfuscate_all(texts, [t], STRENGTH, obf["seed"]) for t in obf["types"]}

    models = {v: [load_classifier(run_dir / s["model_path"], device="cpu") for s in record["variants"][v]["seeds"]]
              for v in VARIANTS if v in record["variants"]}

    per_type = {}
    for v, ms in models.items():
        per_type[v] = {}
        for t, obf_texts in [("clean", texts), *single.items(), ("mixed", mixed)]:
            f1s = [threshold_metrics(labels, m.predict_proba(obf_texts))["f1"] for m in ms]
            per_type[v][t] = {"mean": round(float(np.mean(f1s)), 4), "std": round(float(np.std(f1s, ddof=1)), 4)}

    mixed_spam = [t for t, y in zip(mixed, labels) if y == 1]
    tokens = {}
    for v in ("cnn_lstm_word", "cnn_lstm_bpe"):
        tok = models[v][0].tokenizer
        row = {"max_len": tok.max_len}
        for name, msgs in (("clean", spam), ("obfuscated", mixed_spam)):
            splits = [tok.split(m) for m in msgs]
            lengths = [len(s) for s in splits]
            row[name] = {
                "mean_tokens": round(float(np.mean(lengths)), 1),
                "truncated_share": round(float(np.mean([n > tok.max_len for n in lengths])), 3),
                "unknown_share": round(float(np.mean([1 - k for s in splits for _, k in s])), 3),
            }
        tokens[v] = row

    # one message followed through both tokenizers and the plain models (seed 0), for the slides
    clean = EXAMPLE
    attacked = obfuscate(clean, ["leet", "separator", "drop_vowels", "swap"], STRENGTH, 3)
    example = {"clean": clean, "attacked": attacked,
               "tokens": {v: {"clean": models[v][0].tokens(clean), "attacked": models[v][0].tokens(attacked)}
                          for v in ("cnn_lstm_word", "cnn_lstm_bpe")},
               "probs": {v: {"clean": round(float(models[v][0].predict_proba([clean])[0]), 3),
                             "attacked": round(float(models[v][0].predict_proba([attacked])[0]), 3)}
                         for v in ("naive_bayes", "cnn_lstm_word", "cnn_lstm_bpe")}}

    cue = re.compile(r"\d{5,}|[£$€]")
    untouched = round(float(np.mean([bool(cue.search(m)) for m in spam])), 3)
    out = {"run_id": record["run_id"], "strength": STRENGTH, "obfuscation_seed": obf["seed"],
           "per_type": per_type, "tokens": tokens, "untouched_cues": {"spam_share": untouched,
           "pattern": cue.pattern}, "test_spam": len(spam), "example": example}
    (Path(__file__).parent / "analysis.json").write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf-8")
    return out


if __name__ == "__main__":
    run = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(latest_record_path(ROOT / "results")).parent
    print(json.dumps(main(run), indent=1, ensure_ascii=False))

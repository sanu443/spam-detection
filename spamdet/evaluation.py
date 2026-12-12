"""Turns a classifier's probabilities on labelled texts into a metrics record (spam is the positive class)."""
from __future__ import annotations

import numpy as np
from sklearn.metrics import (accuracy_score, average_precision_score, confusion_matrix,
                             precision_recall_curve, precision_recall_fscore_support, roc_auc_score,
                             roc_curve)

THRESHOLD = 0.5


def _r(x) -> float:
    return round(float(x), 6)


def threshold_metrics(labels: np.ndarray, probs: np.ndarray, threshold: float = THRESHOLD) -> dict:
    preds = (np.asarray(probs) >= threshold).astype(int)
    precision, recall, f1, _ = precision_recall_fscore_support(
        labels, preds, pos_label=1, average="binary", zero_division=0)
    return {"accuracy": _r(accuracy_score(labels, preds)), "precision": _r(precision),
            "recall": _r(recall), "f1": _r(f1)}


def _downsample(*arrays, max_points: int = 200):
    n = len(arrays[0])
    if n <= max_points:
        idx = np.arange(n)
    else:
        idx = np.unique(np.linspace(0, n - 1, max_points).round().astype(int))
    return [[_r(a[i]) for i in idx] for a in arrays]


def evaluate(labels, probs, texts: list[str], misclassified_limit: int | None = None) -> dict:
    """Metrics, curves, confusion matrix and misclassified messages for one model on one labelled set.

    Threshold metrics use P(spam) >= 0.5. ROC-AUC and PR-AUC (average precision) need both classes.
    Misclassified messages are sorted most-confident-wrong first.
    """
    labels, probs = np.asarray(labels), np.asarray(probs, dtype=np.float64)
    metrics = threshold_metrics(labels, probs)
    preds = (probs >= THRESHOLD).astype(int)
    both = labels.min() != labels.max()
    metrics["roc_auc"] = _r(roc_auc_score(labels, probs)) if both else None
    metrics["pr_auc"] = _r(average_precision_score(labels, probs)) if both else None
    curves = None
    if both:
        fpr, tpr, _ = roc_curve(labels, probs)
        precision, recall, _ = precision_recall_curve(labels, probs)
        fpr, tpr = _downsample(fpr, tpr)
        precision, recall = _downsample(precision, recall)
        curves = {"roc": {"fpr": fpr, "tpr": tpr}, "pr": {"precision": precision, "recall": recall}}
    wrong = np.flatnonzero(preds != labels)
    wrong = wrong[np.argsort(-np.abs(probs[wrong] - THRESHOLD), kind="stable")][:misclassified_limit]
    return {
        "metrics": metrics,
        "curves": curves,
        "confusion_matrix": confusion_matrix(labels, preds, labels=[0, 1]).tolist(),  # [[tn, fp], [fn, tp]]
        "misclassified": [{"text": texts[i], "label": int(labels[i]), "prob": _r(probs[i])} for i in wrong],
    }


def summarise(values: list[float | None]) -> dict:
    """Mean and sample standard deviation (0 for one value) over seeds; None values are skipped."""
    v = np.array([x for x in values if x is not None], dtype=np.float64)
    if not len(v):
        return {"mean": None, "std": None, "n": 0}
    return {"mean": _r(v.mean()), "std": _r(v.std(ddof=1) if len(v) > 1 else 0.0), "n": len(v)}


def aggregate(runs: list[dict]) -> dict:
    """Per-seed runs of one variant → mean ± std of every metric, timing and robustness metric."""

    def over(dicts):
        return {k: summarise([d[k] for d in dicts]) for k in dicts[0]}

    result = {"metrics": over([r["metrics"] for r in runs]), "timings": over([r["timings"] for r in runs])}
    result["robustness"] = [
        {"strength": entry["strength"], "metrics": over([r["robustness"][i]["metrics"] for r in runs])}
        for i, entry in enumerate(runs[0]["robustness"])
    ]
    return result

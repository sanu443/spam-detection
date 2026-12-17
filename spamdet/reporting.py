"""Results records → report tables (Markdown, CSV, LaTeX) and figures (PNG, SVG).

Every output names the run it came from: a caption/comment line in Markdown and LaTeX, a ``run_id`` column
in CSV, and a "run: <id>" footer in figures (SVG keeps text as text, so it's searchable).
The table and figure functions are also used directly by the notebook and the dashboard.
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

import matplotlib
import pandas as pd
from matplotlib.figure import Figure
from matplotlib.ticker import MaxNLocator

from .runner import RESULTS_FILE

matplotlib.rcParams.update({"svg.fonttype": "none", "font.size": 9, "axes.spines.top": False,
                            "axes.spines.right": False})

METRICS = [("accuracy", "Accuracy"), ("precision", "Precision"), ("recall", "Recall"), ("f1", "F1"),
           ("roc_auc", "ROC-AUC"), ("pr_auc", "PR-AUC")]


# ---------------------------------------------------------------- loading

def find_records(results_dir: str | Path) -> list[Path]:
    """Every results.json under ``results_dir``, oldest first (by file time, then run id)."""
    paths = Path(results_dir).glob(f"*/{RESULTS_FILE}")
    return sorted(paths, key=lambda p: (p.stat().st_mtime, p.parent.name))


def latest_record_path(results_dir: str | Path, prefer: str | None = "full") -> Path | None:
    """The newest record whose run ID starts with ``<prefer>-`` (the report's run by default); failing that,
    the newest of any run; None when there are no runs."""
    found = find_records(results_dir)
    preferred = [p for p in found if prefer and p.parent.name.startswith(f"{prefer}-")]
    return (preferred or found or [None])[-1]


def load_record(source: str | Path | dict) -> dict:
    """A record from a dict, a results.json, a run folder, or a results folder (its latest run)."""
    if isinstance(source, dict):
        return source
    path = Path(source)
    if path.is_dir() and (path / RESULTS_FILE).is_file():
        path = path / RESULTS_FILE
    elif path.is_dir():
        found = find_records(path)
        if not found:
            raise FileNotFoundError(f"No runs in {path}. Run `uv run spamdet run configs/full.toml` first.")
        path = found[-1]
    if not path.is_file():
        raise FileNotFoundError(f"No results record at {path}.")
    record = json.loads(path.read_text(encoding="utf-8"))
    record["path"] = str(path)
    return record


# ---------------------------------------------------------------- tables

def first_seed_models(record_path: str | Path, device: str = "cpu") -> dict:
    """name -> the first seed's trained classifier for every variant of a run whose models are on disk."""
    from .classifiers import load_classifier

    record = load_record(record_path)
    models = {}
    for name, variant in record["variants"].items():
        folder = Path(record["path"]).parent / variant["seeds"][0]["model_path"]
        if folder.is_dir():
            models[name] = load_classifier(folder, device=device)
    return models


def _pm(summary: dict, digits: int = 4) -> str:
    if summary["mean"] is None:
        return "n/a"
    return f"{summary['mean']:.{digits}f} ± {summary['std']:.{digits}f}"


def comparison_table(record: dict, numeric: bool = False) -> pd.DataFrame:
    """Test-set metrics per variant, mean ± std over seeds."""
    rows = []
    for name, v in record["variants"].items():
        m = v["aggregate"]["metrics"]
        row = {"Variant": name, "Seeds": m["f1"]["n"]}
        for key, label in METRICS:
            if numeric:
                row[f"{label} mean"], row[f"{label} std"] = m[key]["mean"], m[key]["std"]
            else:
                row[label] = _pm(m[key])
        rows.append(row)
    return pd.DataFrame(rows)


def timings_table(record: dict, numeric: bool = False) -> pd.DataFrame:
    """Training time (s) and inference time per message (ms), measured the same way for every model."""
    rows = []
    for name, v in record["variants"].items():
        t = v["aggregate"]["timings"]
        row = {"Variant": name, "Train messages": v["seeds"][0].get("train_messages")}
        if numeric:
            row |= {"Train s mean": t["train_s"]["mean"], "Train s std": t["train_s"]["std"],
                    "Infer ms/msg mean": t["infer_ms_per_message"]["mean"],
                    "Infer ms/msg std": t["infer_ms_per_message"]["std"]}
        else:
            row |= {"Training time (s)": _pm(t["train_s"], 2),
                    "Inference (ms/message)": _pm(t["infer_ms_per_message"], 4)}
        rows.append(row)
    return pd.DataFrame(rows)


def robustness_table(record: dict, numeric: bool = False, metric: str = "f1") -> pd.DataFrame:
    """Spam-class F1 per obfuscation strength (columns) per variant (rows)."""
    rows = []
    for name, v in record["variants"].items():
        row = {"Variant": name}
        for entry in v["aggregate"]["robustness"]:
            s = entry["metrics"][metric]
            label = f"{entry['strength']:g}"
            if numeric:
                row[f"{label} mean"], row[f"{label} std"] = s["mean"], s["std"]
            else:
                row[label] = _pm(s, 3)
        rows.append(row)
    return pd.DataFrame(rows)


def hyperparameters_table(record: dict, numeric: bool = False) -> pd.DataFrame:
    """Each variant's resolved hyperparameters (defaults filled in), tokenizer and trainable parameters."""
    rows = []
    for name, v in record["variants"].items():
        d = v["seeds"][0]["description"]
        params = ", ".join(f"{k}={val}" for k, val in d["params"].items())
        tok = d.get("tokenizer")
        tokenizer = (f"{tok['kind']} (vocab {tok['vocab_size_actual']}, max_len {tok['max_len']})" if tok
                     else "TF-IDF")
        cfg = next(c for c in record["config"]["variants"] if c["name"] == name)
        aug = cfg.get("augment")
        rows.append({"Variant": name, "Kind": d["kind"], "Tokenizer": tokenizer,
                     "Trainable params": f"{d['trainable_parameters']:,}" if "trainable_parameters" in d else "n/a",
                     "Augmentation": f"strength {aug['strength']}, copies {aug.get('copies', 1)}" if aug else "none",
                     "Hyperparameters": params})
    return pd.DataFrame(rows)


TABLES = {
    "comparison": (comparison_table, "Test-set metrics (spam = positive class), mean ± std over seeds"),
    "timings": (timings_table, "Training and inference time, mean ± std over seeds"),
    "robustness": (robustness_table, "Spam F1 on obfuscated test copies, by strength (fraction of words)"),
    "hyperparameters": (hyperparameters_table, "Hyperparameters per variant"),
}


def _markdown(df: pd.DataFrame, caption: str) -> str:
    cols = list(df.columns)
    lines = [f"**{caption}**", "", "| " + " | ".join(cols) + " |", "|" + "---|" * len(cols)]
    lines += ["| " + " | ".join(str(v) for v in row) + " |" for row in df.itertuples(index=False)]
    return "\n".join(lines) + "\n"


TEX_ESCAPES = {"\\": r"\textbackslash{}", "&": r"\&", "%": r"\%", "$": r"\$", "#": r"\#", "_": r"\_",
               "{": r"\{", "}": r"\}", "~": r"\textasciitilde{}", "^": r"\textasciicircum{}", "±": r"$\pm$"}


def _tex_escape(value) -> str:
    return "".join(TEX_ESCAPES.get(ch, ch) for ch in str(value))


def _latex(df: pd.DataFrame, caption: str, run_id: str, label: str) -> str:
    cols = list(df.columns)
    lines = [f"% Generated by spamdet from results record {run_id}", r"\begin{table}[ht]", r"\centering",
             r"\small", r"\begin{tabular}{" + "l" * len(cols) + "}", r"\hline",
             " & ".join(_tex_escape(c) for c in cols) + r" \\", r"\hline"]
    lines += [" & ".join(_tex_escape(v) for v in row) + r" \\" for row in df.itertuples(index=False)]
    lines += [r"\hline", r"\end{tabular}", rf"\caption{{{_tex_escape(caption)} (run {_tex_escape(run_id)})}}",
              rf"\label{{tab:{label}}}", r"\end{table}"]
    return "\n".join(lines) + "\n"


def write_tables(record: dict, out: Path) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    run_id, written = record["run_id"], []
    for name, (fn, caption) in TABLES.items():
        shown = fn(record)
        md = out / f"{name}.md"
        md.write_text(_markdown(shown, f"{caption} (run {run_id})"), encoding="utf-8")
        tex = out / f"{name}.tex"
        tex.write_text(_latex(shown, caption, run_id, name), encoding="utf-8")
        numeric = fn(record, numeric=True)
        numeric.insert(0, "run_id", run_id)
        path = out / f"{name}.csv"
        numeric.to_csv(path, index=False, quoting=csv.QUOTE_MINIMAL)
        written += [md, path, tex]
    return written


# ---------------------------------------------------------------- figures

def _figure(record, w=6.4, h=4.0, title=None) -> Figure:
    fig = Figure(figsize=(w, h), layout="constrained")
    if title:
        fig.suptitle(title)
    # supxlabel, unlike fig.text, gets its own space from the constrained layout, so it never overlaps axes.
    fig.supxlabel(f"run: {record['run_id']}", x=0.995, ha="right", fontsize=6, color="0.5")
    return fig


def _empty(fig, message):
    ax = fig.add_subplot()
    ax.axis("off")
    ax.text(0.5, 0.5, message, ha="center", va="center")
    return fig


def learning_curves_figure(record: dict) -> Figure:
    """Train and validation loss per epoch for each deep variant (first seed)."""
    deep = {n: v["seeds"][0]["history"] for n, v in record["variants"].items() if v["seeds"][0]["history"]}
    fig = _figure(record, w=3.2 * max(len(deep), 1), h=3.0, title="Learning curves (first seed)")
    if not deep:
        return _empty(fig, "No deep variants in this run")
    axes = fig.subplots(1, len(deep), squeeze=False)[0]
    for ax, (name, history) in zip(axes, deep.items()):
        epochs = [h["epoch"] for h in history]
        ax.plot(epochs, [h["train_loss"] for h in history], marker="o", label="train loss")
        ax.plot(epochs, [h["val_loss"] for h in history], marker="o", label="val loss")
        ax.set_title(name)
        ax.set_xlabel("epoch")
        ax.xaxis.set_major_locator(MaxNLocator(integer=True))
    axes[0].set_ylabel("weighted BCE loss")
    axes[0].legend()
    return fig


def _curve_figure(record, kind):
    fig = _figure(record, w=4.8, h=4.0)
    ax = fig.add_subplot()
    for name, v in record["variants"].items():
        curves = v["seeds"][0]["curves"]
        if not curves:
            continue
        auc = v["aggregate"]["metrics"]["roc_auc" if kind == "roc" else "pr_auc"]["mean"]
        if kind == "roc":
            ax.plot(curves["roc"]["fpr"], curves["roc"]["tpr"], label=f"{name} (AUC {auc:.3f})")
        else:
            ax.step(curves["pr"]["recall"], curves["pr"]["precision"], where="post", label=f"{name} (AP {auc:.3f})")
    if kind == "roc":
        ax.plot([0, 1], [0, 1], ls=":", color="0.6")
        ax.set(xlabel="false positive rate", ylabel="true positive rate", title="ROC curves (first seed)")
    else:
        ax.set(xlabel="recall (spam)", ylabel="precision (spam)", title="Precision-recall curves (first seed)")
    ax.legend(fontsize=7)
    return fig


def roc_figure(record: dict) -> Figure:
    return _curve_figure(record, "roc")


def pr_figure(record: dict) -> Figure:
    return _curve_figure(record, "pr")


def confusion_figure(record: dict) -> Figure:
    names = list(record["variants"])
    cols = min(3, len(names))
    rows = -(-len(names) // cols)
    fig = _figure(record, w=2.6 * cols, h=2.5 * rows, title="Confusion matrices (test set, first seed)")
    axes = fig.subplots(rows, cols, squeeze=False).ravel()
    for ax, name in zip(axes, names):
        cm = record["variants"][name]["seeds"][0]["confusion_matrix"]
        ax.imshow(cm, cmap="Blues")
        for i in range(2):
            for j in range(2):
                ax.text(j, i, cm[i][j], ha="center", va="center",
                        color="white" if cm[i][j] > max(map(max, cm)) / 2 else "black")
        ax.set_xticks([0, 1], ["ham", "spam"])
        ax.set_yticks([0, 1], ["ham", "spam"])
        ax.set(xlabel="predicted", ylabel="actual", title=name)
    for ax in axes[len(names):]:
        ax.axis("off")
    return fig


def robustness_figure(record: dict) -> Figure:
    """Spam F1 against obfuscation strength, mean ± std over seeds."""
    fig = _figure(record, w=5.6, h=3.8)
    if not any(v["aggregate"]["robustness"] for v in record["variants"].values()):
        return _empty(fig, "No obfuscation strengths configured in this run")
    ax = fig.add_subplot()
    for name, v in record["variants"].items():
        rob = v["aggregate"]["robustness"]
        ax.errorbar([r["strength"] for r in rob], [r["metrics"]["f1"]["mean"] for r in rob],
                    yerr=[r["metrics"]["f1"]["std"] for r in rob], marker="o", capsize=3, label=name)
    ax.set(xlabel="obfuscation strength (fraction of words perturbed)", ylabel="spam F1",
           title="Robustness to deliberate misspellings")
    ax.legend(fontsize=7)
    return fig


def dataset_figure(record: dict) -> Figure:
    stats = record["dataset"]
    fig = _figure(record, w=8.0, h=3.2, title="Dataset")
    ax1, ax2 = fig.subplots(1, 2)
    splits = list(stats["splits"])
    ham = [stats["splits"][s]["ham"] for s in splits]
    spam = [stats["splits"][s]["spam"] for s in splits]
    ax1.bar(splits, ham, label="ham")
    ax1.bar(splits, spam, bottom=ham, label="spam")
    for i, s in enumerate(splits):
        ax1.text(i, ham[i] + spam[i], f"{stats['splits'][s]['spam_ratio']:.1%} spam", ha="center", va="bottom",
                 fontsize=7)
    ax1.set(title="Class balance per split", ylabel="messages")
    ax1.legend()
    hist = stats["length_histogram"]
    edges = hist["bin_edges_words"]
    for label in ("ham", "spam"):
        total = sum(hist[label]) or 1
        ax2.stairs([c / total for c in hist[label]], edges, label=label, fill=False, linewidth=1.5)
    ax2.set(title="Message length", xlabel="words per message", ylabel="share of class")
    ax2.legend()
    return fig


FIGURES = {
    "learning_curves": learning_curves_figure,
    "roc_curves": roc_figure,
    "pr_curves": pr_figure,
    "confusion_matrices": confusion_figure,
    "robustness": robustness_figure,
    "dataset_stats": dataset_figure,
}


def write_figures(record: dict, out: Path, dpi: int = 200) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    written = []
    for name, fn in FIGURES.items():
        fig = fn(record)
        for ext in ("png", "svg"):
            path = out / f"{name}.{ext}"
            fig.savefig(path, dpi=dpi, metadata={"Title": f"{name} (run {record['run_id']})"})
            written.append(path)
    return written


def write_report(source: str | Path | dict, out_dir: str | Path | None = None) -> list[Path]:
    """Write every table and figure for a record; default folder ``<run folder>/report``. Returns the paths."""
    record = load_record(source)
    out = Path(out_dir) if out_dir else Path(record["path"]).parent / "report"
    written = write_tables(record, out / "tables") + write_figures(record, out / "figures")
    manifest = out / "manifest.json"
    manifest.write_text(json.dumps({"run_id": record["run_id"], "results_record": record.get("path"),
                                    "files": [p.relative_to(out).as_posix() for p in written]}, indent=1),
                        encoding="utf-8")
    return written

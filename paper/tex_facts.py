"""Generates everything numeric in the LaTeX report from the results records, so no number is typed by hand.

Reads results/<FULL_RUN>/results.json, results/<SWEEP_RUN>/results.json and paper/analysis.json; writes
paper/generated/numbers.tex (the \\V{key} macros), paper/generated/tab_*.tex (table bodies) and
paper/figures/*.pdf. Run from the repository root:  uv run python paper/tex_facts.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from spamdet.obfuscation import obfuscate  # noqa: E402

FULL_RUN = "full-20261212-161324"
SWEEP_RUN = "sweep-20261214-202548"
GEN = ROOT / "paper" / "generated"
FIG = ROOT / "paper" / "figures"

R = json.loads((ROOT / "results" / FULL_RUN / "results.json").read_text(encoding="utf-8"))
S = json.loads((ROOT / "results" / SWEEP_RUN / "results.json").read_text(encoding="utf-8"))
A = json.loads((ROOT / "paper" / "analysis.json").read_text(encoding="utf-8"))
if A["run_id"] != R["run_id"]:
    raise SystemExit(f"analysis.json is for {A['run_id']}, not {R['run_id']}: rerun paper/analysis.py")

V, SV = R["variants"], S["variants"]
SHORT = {"naive_bayes": "nb", "cnn_lstm_word": "word", "cnn_lstm_bpe": "bpe", "naive_bayes_aug": "nbaug",
         "cnn_lstm_word_aug": "wordaug", "cnn_lstm_bpe_aug": "bpeaug",
         "cnn_lstm_small": "small", "cnn_lstm_medium": "medium", "cnn_lstm_large": "large"}
NAMES = {"naive_bayes": "Naive Bayes", "cnn_lstm_word": "CNN-LSTM (word)", "cnn_lstm_bpe": "CNN-LSTM (BPE)",
         "naive_bayes_aug": "Naive Bayes + aug.", "cnn_lstm_word_aug": "CNN-LSTM (word) + aug.",
         "cnn_lstm_bpe_aug": "CNN-LSTM (BPE) + aug.",
         "cnn_lstm_small": "Small", "cnn_lstm_medium": "Medium (default)", "cnn_lstm_large": "Large"}
ALL = list(V)
NETS = [v for v in ALL if "cnn" in v]
SWEEP = list(SV)
METRICS = ["accuracy", "precision", "recall", "f1", "roc_auc", "pr_auc"]
STRENGTHS = R["config"]["obfuscation"]["strengths"]
ds, sp, env = R["dataset"], R["dataset"]["splits"], R["environment"]

facts: dict[str, str] = {}


def put(key, value):
    facts[key] = str(value)


def f(x, d=3):
    return f"{x:.{d}f}"


def integer(x):
    return f"{int(x):,}".replace(",", "{,}")


def pct(x, d=0):
    return f"{100 * x:.{d}f}\\%"


def pm(a, d=3):
    return f"{f(a['mean'], d)} {{\\scriptsize$\\pm$\\,{f(a['std'], d)}}}"


def esc(text):
    out = []
    for ch in text:
        out.append({"&": "\\&", "%": "\\%", "$": "\\$", "#": "\\#", "_": "\\_", "{": "\\{", "}": "\\}",
                    "~": "\\textasciitilde{}", "^": "\\textasciicircum{}", "\\": "\\textbackslash{}",
                    "£": "\\pounds{}", "*": "{*}", "-": "{-}", "'": "'", "\u2019": "'"}.get(ch, ch))
    return "".join(out)


def rob(v, s, m="f1"):
    return next(r for r in V[v]["aggregate"]["robustness"] if r["strength"] == s)["metrics"][m]


def write(name, lines):
    (GEN / name).write_text("\n".join(lines) + "\n", encoding="utf-8")


# ------------------------------------------------------------------------------------------- scalar facts
def scalar_facts():
    nb_train = V["naive_bayes"]["aggregate"]["timings"]["train_s"]["mean"]
    for name, rec in list(V.items()) + list(SV.items()):
        k, agg, seeds = SHORT[name], rec["aggregate"], rec["seeds"]
        for m, a in agg["metrics"].items():
            put(f"{k}.{m}", f(a["mean"]))
            put(f"{k}.{m}.two", f(a["mean"], 2))
            put(f"{k}.{m}.std", f(a["std"]))
        put(f"{k}.train", f(agg["timings"]["train_s"]["mean"], 2))
        put(f"{k}.infer", f(agg["timings"]["infer_ms_per_message"]["mean"], 3))
        put(f"{k}.speedup", round(agg["timings"]["train_s"]["mean"] / nb_train))
        put(f"{k}.fp", ", ".join(str(s["confusion_matrix"][0][1]) for s in seeds))
        put(f"{k}.fn", ", ".join(str(s["confusion_matrix"][1][0]) for s in seeds))
        d = seeds[0]["description"]
        if d["kind"] == "cnn_lstm":
            put(f"{k}.params", integer(d["trainable_parameters"]))
            put(f"{k}.paramsM", f(d["trainable_parameters"] / 1e6, 2))
            put(f"{k}.maxlen", d["tokenizer"]["max_len"])
            put(f"{k}.best", ", ".join(str(s["description"]["best_epoch"]) for s in seeds))
            put(f"{k}.ran", ", ".join(str(len(s["history"])) for s in seeds))
        if name in V:
            for s in STRENGTHS:
                for m in ("f1", "precision", "recall", "accuracy"):
                    put(f"{k}.rob{round(s * 100)}.{m}", f(rob(name, s, m)["mean"]))
                    put(f"{k}.rob{round(s * 100)}.{m}.two", f(rob(name, s, m)["mean"], 2))
                    put(f"{k}.rob{round(s * 100)}.{m}.pct", pct(rob(name, s, m)["mean"]))
            for t, a in A["per_type"][name].items():
                put(f"{k}.type.{t}", f(a["mean"], 2))

    put("run.full", FULL_RUN)
    put("run.sweep", SWEEP_RUN)
    put("data.raw", integer(ds["messages"] + ds["duplicates_removed"]))
    put("data.dups", integer(ds["duplicates_removed"]))
    put("data.unique", integer(ds["messages"]))
    put("data.spam", integer(sum(sp[k]["spam"] for k in sp)))
    put("data.spamshare", pct(sum(sp[k]["spam"] for k in sp) / ds["messages"], 1))
    for k in sp:
        for m in ("messages", "ham", "spam"):
            put(f"data.{k}.{m}", integer(sp[k][m]))
    put("data.vocab", integer(ds["vocabulary_size"]["train"]))
    put("data.ham.median", round(ds["length"]["ham"]["words"]["p50"]))
    put("data.spam.median", round(ds["length"]["spam"]["words"]["p50"]))
    pos_weight = sp["train"]["ham"] / sp["train"]["spam"]
    put("posweight", f(pos_weight, 2))
    put("hamshare", pct(sp["test"]["ham"] / sp["test"]["messages"], 1))
    batch = V["cnn_lstm_word"]["seeds"][0]["description"]["params"]["batch_size"]
    put("updates", -(-sp["train"]["messages"] // batch))
    put("updates.aug", -(-2 * sp["train"]["messages"] // batch))
    put("data.train.aug", integer(V["cnn_lstm_word_aug"]["seeds"][0]["train_messages"]))

    # epochs over all twelve network trainings of the full run
    best = [s["description"]["best_epoch"] for v in NETS for s in V[v]["seeds"]]
    ran = [len(s["history"]) for v in NETS for s in V[v]["seeds"]]
    put("epochs.best.min", min(best)); put("epochs.best.max", max(best))
    put("epochs.ran.min", min(ran)); put("epochs.ran.max", max(ran))
    put("epochs.trainings", len(best))
    sbest = [s["description"]["best_epoch"] for v in SWEEP for s in SV[v]["seeds"]]
    sran = [len(s["history"]) for v in SWEEP for s in SV[v]["seeds"]]
    put("epochs.sweep.best.max", max(sbest)); put("epochs.sweep.ran.max", max(sran))
    h = V["cnn_lstm_word"]["seeds"][0]["history"]
    b = V["cnn_lstm_word"]["seeds"][0]["description"]["best_epoch"]
    put("word.s0.best", b)
    put("word.s0.val.best", f(h[b - 1]["val_loss"]))
    put("word.s0.train.first", f(h[0]["train_loss"])); put("word.s0.train.last", f(h[-1]["train_loss"]))
    put("word.s0.val.last", f(h[-1]["val_loss"]))
    put("word.s0.ran", len(h))

    put("emb.share", pct(5000 * 128 / V["cnn_lstm_word"]["seeds"][0]["description"]["trainable_parameters"]))
    T = A["tokens"]
    for name in ("cnn_lstm_word", "cnn_lstm_bpe"):
        for state in ("clean", "obfuscated"):
            for m in ("truncated_share", "unknown_share"):
                put(f"{SHORT[name]}.tok.{state}.{m.split('_')[0]}", pct(T[name][state][m]))
            put(f"{SHORT[name]}.tok.{state}.mean", T[name][state]["mean_tokens"])
    put("cues.share", pct(A["untouched_cues"]["spam_share"]))
    put("test.spam", A["test_spam"])

    probs = {v: mean_probs(v) for v in ("naive_bayes", "cnn_lstm_word", "cnn_lstm_bpe")}
    labels = R["test_set"]["labels"]
    put("missed.all", sum(1 for i, y in enumerate(labels) if y == 1 and all(p[i] < 0.5 for p in probs.values())))
    sw = [SV[v]["aggregate"]["metrics"]["f1"]["mean"] for v in SWEEP]
    put("sweep.f1.range", f(max(sw) - min(sw)))
    put("sweep.f1.minstd", f(min(SV[v]["aggregate"]["metrics"]["f1"]["std"] for v in SWEEP)))
    same = all(abs(SV["cnn_lstm_medium"]["aggregate"]["metrics"][m]["mean"]
                   - V["cnn_lstm_word"]["aggregate"]["metrics"][m]["mean"]) < 5e-7 for m in METRICS)
    put("sweep.medium.reproduces", "yes" if same else "NO")
    put("env.torch", env["torch"].split("+")[0]); put("env.cuda", env["cuda"]); put("env.python", env["python"])
    put("env.gpu", env["gpu"].replace("NVIDIA ", ""))
    for lib in ("scikit-learn", "tokenizers", "streamlit", "numpy", "pandas", "matplotlib"):
        put(f"env.{lib}", env["libraries"][lib])
    put("cfg.splitseed", R["config"]["split_seed"]); put("cfg.obfseed", R["config"]["obfuscation"]["seed"])
    put("cfg.seeds", ", ".join(map(str, R["config"]["seeds"])))
    put("cfg.strengths", ", ".join(f"{s:g}" for s in STRENGTHS))
    ex = A["example"]["probs"]
    for v, p in ex.items():
        put(f"{SHORT[v]}.ex.clean", f(p["clean"])); put(f"{SHORT[v]}.ex.attacked", f(p["attacked"]))


def mean_probs(v):
    seeds = [s["test_probs"] for s in V[v]["seeds"]]
    return [sum(p[i] for p in seeds) / len(seeds) for i in range(len(seeds[0]))]


# ------------------------------------------------------------------------------------------------ tables
def tables():
    rows = [f"{NAMES[v]} & " + " & ".join(pm(V[v]["aggregate"]["metrics"][m]) for m in METRICS) + r" \\" for v in ALL]
    rows.insert(3, r"\addlinespace")
    write("tab_clean.tex", rows)

    rows = []
    for v in ALL:
        t, s0 = V[v]["aggregate"]["timings"], V[v]["seeds"][0]
        ratio = t["train_s"]["mean"] / V["naive_bayes"]["aggregate"]["timings"]["train_s"]["mean"]
        rows.append(f"{NAMES[v]} & {integer(s0['train_messages'])} & {pm(t['train_s'], 2)} & "
                    f"{ratio:.1f}$\\times$ & {pm(t['infer_ms_per_message'], 3)} \\\\")
    rows.insert(3, r"\addlinespace")
    write("tab_time.tex", rows)

    rows = []
    for v in NETS:
        seeds = V[v]["seeds"]
        best = [s["description"]["best_epoch"] for s in seeds]
        ran = [len(s["history"]) for s in seeds]
        vl = [s["history"][b - 1]["val_loss"] for s, b in zip(seeds, best)]
        tl = [s["history"][b - 1]["train_loss"] for s, b in zip(seeds, best)]
        updates = -(-seeds[0]["train_messages"] // seeds[0]["description"]["params"]["batch_size"])
        rows.append(f"{NAMES[v]} & {updates} & " + " & ".join(f"{b} / {r}" for b, r in zip(best, ran))
                    + f" & {f(sum(tl) / 3)} & {f(sum(vl) / 3)} \\\\")
    write("tab_epochs.tex", rows)

    rows = []
    for v in ALL:
        cms = [s["confusion_matrix"] for s in V[v]["seeds"]]
        rows.append(f"{NAMES[v]} & " + " & ".join(str(c[0][1]) for c in cms) + " & "
                    + " & ".join(str(c[1][0]) for c in cms) + r" \\")
    rows.insert(3, r"\addlinespace")
    write("tab_errors.tex", rows)

    rows = [f"{NAMES[v]} & " + " & ".join(f(rob(v, s)["mean"]) for s in STRENGTHS) + r" \\" for v in ALL]
    rows.insert(3, r"\addlinespace")
    write("tab_rob.tex", rows)

    rows = []
    for v in ("naive_bayes", "cnn_lstm_word", "cnn_lstm_bpe", "cnn_lstm_word_aug", "cnn_lstm_bpe_aug"):
        rows.append(f"{NAMES[v]} & {f(rob(v, 0, 'precision')['mean'])} & {f(rob(v, 0.5, 'precision')['mean'])} & "
                    f"{f(rob(v, 0, 'recall')['mean'])} & {f(rob(v, 0.5, 'recall')['mean'])} \\\\")
    write("tab_pr.tex", rows)

    types = ["clean", "swap", "leet", "separator", "drop_vowels", "homoglyph"]
    rows = [f"{NAMES[v]} & " + " & ".join(f(A["per_type"][v][t]["mean"]) for t in types) + r" \\"
            for v in ("naive_bayes", "cnn_lstm_word", "cnn_lstm_bpe", "cnn_lstm_word_aug", "cnn_lstm_bpe_aug")]
    write("tab_types.tex", rows)

    T = A["tokens"]
    rows = []
    for v, label in (("cnn_lstm_word", "Word"), ("cnn_lstm_bpe", "BPE")):
        c, o = T[v]["clean"], T[v]["obfuscated"]
        rows.append(f"{label} & {T[v]['max_len']} & {c['mean_tokens']} & {o['mean_tokens']} & "
                    f"{pct(c['truncated_share'])} & {pct(o['truncated_share'])} & "
                    f"{pct(c['unknown_share'])} & {pct(o['unknown_share'])} \\\\")
    write("tab_tokens.tex", rows)

    rows = []
    for v in SWEEP:
        p = SV[v]["seeds"][0]["description"]
        q, a = p["params"], SV[v]["aggregate"]
        best = ", ".join(str(s["description"]["best_epoch"]) for s in SV[v]["seeds"])
        rows.append(f"{NAMES[v]} & {q['embedding_dim']} & {q['filters']} & {q['kernel_size']} & {q['lstm_units']} & "
                    f"{q['dropout']} & {integer(p['trainable_parameters'])} & {best} & {pm(a['metrics']['f1'])} & "
                    f"{pm(a['metrics']['accuracy'])} & {pm(a['timings']['train_s'], 2)} \\\\")
    write("tab_sweep.tex", rows)

    rows = []
    for k in ("train", "val", "test"):
        use = {"train": "weight updates; tokenizer vocabularies", "val": "early stopping (model selection)",
               "test": "all reported results"}[k]
        label = {"train": "Training", "val": "Validation", "test": "Test"}[k]
        rows.append(f"{label} & {integer(sp[k]['messages'])} & {integer(sp[k]['ham'])} & {integer(sp[k]['spam'])} & "
                    f"{pct(sp[k]['spam_ratio'], 1)} & {use} \\\\")
    write("tab_splits.tex", rows)

    probs = {v: mean_probs(v) for v in ("naive_bayes", "cnn_lstm_word", "cnn_lstm_bpe", "cnn_lstm_bpe_aug")}
    texts, labels = R["test_set"]["texts"], R["test_set"]["labels"]
    rows = []
    for prefix in ("Sorry I missed your call let's talk", "LookAtMe!: Thanks for your purchase",
                   "Yes.. now only saw your message", "Glad to see your reply."):
        i = next(i for i, t in enumerate(texts) if t.startswith(prefix))
        t = texts[i] if len(texts[i]) <= 58 else texts[i][:56].rstrip() + "\u2026"
        rows.append(f"{esc(t)} & {'spam' if labels[i] else 'ham'} & "
                    + " & ".join(f(probs[v][i], 2) for v in probs) + r" \\")
    write("tab_examples.tex", rows)

    what = {"swap": "two adjacent letters exchanged", "leet": "letters replaced by look-alike digits",
            "separator": "a symbol inserted between letters", "drop_vowels": "vowels removed, first letter kept",
            "homoglyph": "Latin letters replaced by Cyrillic look-alikes"}
    sample = "You have won a FREE prize"
    rows = []
    for t in R["config"]["obfuscation"]["types"]:
        out = obfuscate(sample, [t], 1.0, R["config"]["obfuscation"]["seed"])
        if t == "homoglyph":  # mark the replaced letters, since they look identical in print
            latin = dict(zip("\u0430\u0435\u043e\u0440\u0441\u0445\u0443\u0456\u0410\u0412\u0415\u041a\u041c\u041d\u041e\u0420\u0421\u0422\u0425",
                             "aeopcxyiABEKMHOPCTX"))  # printed as the Latin look-alike, underlined
            out = "".join(f"\\underline{{{latin[c]}}}" if ord(c) > 127 else c for c in out)
        else:
            out = esc(out)
        rows.append(f"\\texttt{{{esc(t)}}} & {what[t]} & \\texttt{{{out}}} \\\\")
    write("tab_obf.tex", rows)

    rows = []
    for v in ALL:
        d = V[v]["seeds"][0]["description"]
        p = d["params"]
        aug = next(x for x in R["config"]["variants"] if x["name"] == v).get("augment")
        if d["kind"] == "naive_bayes":
            tok = "TF-IDF, 1--2-grams, sublinear tf"
            hp = f"Multinomial NB, $\\alpha = {p['alpha']}$, min.\\ document frequency {p['min_df']}"
        else:
            t = d["tokenizer"]
            tok = f"{'BPE' if t['kind'] == 'bpe' else 'word'}, vocabulary {integer(t['vocab_size'])}, length {t['max_len']}"
            hp = (f"embedding {p['embedding_dim']}, conv.\\ {p['filters']}$\\times${p['kernel_size']}, pool {p['pool_size']}, "
                  f"LSTM {p['lstm_units']}, dropout {p['dropout']}; Adam, $\\eta = {p['learning_rate']}$, batch "
                  f"{p['batch_size']}, $\\le {p['epochs']}$ epochs, patience {p['patience']}")
        rows.append(f"{NAMES[v]} & {tok} & {hp} & {'1 copy, $s = %s$' % aug['strength'] if aug else 'none'} \\\\")
    write("tab_hyper.tex", "\n\\addlinespace\n".join(rows).split("\n"))


# ----------------------------------------------------------------------------------------------- figures
C = {"naive_bayes": "#0072B2", "cnn_lstm_word": "#D55E00", "cnn_lstm_bpe": "#009E73"}
for _v in list(C):
    C[_v + "_aug"] = C[_v]


def style():
    plt.rcParams.update({
        "font.family": "serif", "font.serif": ["STIXGeneral", "DejaVu Serif"], "mathtext.fontset": "stix",
        "font.size": 8.5, "axes.labelsize": 8.5, "axes.titlesize": 9, "legend.fontsize": 7.5,
        "xtick.labelsize": 7.5, "ytick.labelsize": 7.5, "axes.spines.top": False, "axes.spines.right": False,
        "axes.linewidth": 0.6, "xtick.major.width": 0.6, "ytick.major.width": 0.6, "lines.linewidth": 1.3,
        "axes.grid": True, "grid.color": "#DDDDDD", "grid.linewidth": 0.5, "legend.frameon": False,
        "pdf.fonttype": 42, "savefig.bbox": "tight", "savefig.pad_inches": 0.02,
    })


def fig_dataset():
    fig, (a, b) = plt.subplots(1, 2, figsize=(6.3, 2.2), gridspec_kw={"width_ratios": [1, 1.6]})
    keys, labels = ["train", "val", "test"], ["Training", "Validation", "Test"]
    ham = [sp[k]["ham"] for k in keys]; spam = [sp[k]["spam"] for k in keys]
    a.bar(labels, ham, color="#9BB7D4", label="ham", width=0.6)
    a.bar(labels, spam, bottom=ham, color="#D55E00", label="spam", width=0.6)
    for i, k in enumerate(keys):
        a.text(i, ham[i] + spam[i] + 60, f"{sp[k]['messages']:,}", ha="center", fontsize=7.5)
    a.set_ylabel("Messages"); a.set_ylim(0, 4100); a.legend(loc="upper right"); a.grid(axis="x", visible=False)
    a.set_title("(a) Class balance per split")
    h = ds["length_histogram"]; edges = h["bin_edges_words"]
    x = range(len(h["ham"]))
    hs, ss = sum(h["ham"]), sum(h["spam"])
    b.bar([i - 0.2 for i in x], [100 * c / hs for c in h["ham"]], width=0.4, color="#9BB7D4", label="ham")
    b.bar([i + 0.2 for i in x], [100 * c / ss for c in h["spam"]], width=0.4, color="#D55E00", label="spam")
    ticks = [f"{edges[i]}\u2013{edges[i + 1] - 1}" for i in range(len(edges) - 1)]
    ticks[-1] = f"{edges[-2]}\u2013{edges[-1]}"  # numpy's last bin includes its right edge
    b.set_xticks(list(x)); b.set_xticklabels(ticks[:len(h["ham"])], fontsize=6)
    b.set_xlabel("Words per message"); b.set_ylabel("Share of class (%)"); b.legend(); b.grid(axis="x", visible=False)
    b.set_title("(b) Message length by class")
    fig.tight_layout(w_pad=2); fig.savefig(FIG / "dataset.pdf"); plt.close(fig)


def fig_learning():
    fig, axes = plt.subplots(1, 2, figsize=(6.3, 2.35), sharey=True)
    seed_colors = ["#0072B2", "#D55E00", "#009E73"]
    for ax, v, title in zip(axes, ("cnn_lstm_word", "cnn_lstm_bpe"), ("(a) Word tokens", "(b) BPE tokens")):
        for s, col in zip(V[v]["seeds"], seed_colors):
            ep = [h["epoch"] for h in s["history"]]
            ax.plot(ep, [h["train_loss"] for h in s["history"]], color=col, ls="--", lw=1)
            ax.plot(ep, [h["val_loss"] for h in s["history"]], color=col, marker="o", ms=2.5)
            b = s["description"]["best_epoch"]
            ax.plot([b], [s["history"][b - 1]["val_loss"]], marker="o", ms=7, mfc="none", mec=col, mew=1.2)
        ax.set_title(title); ax.set_xlabel("Epoch"); ax.set_xticks(range(1, 7)); ax.set_ylim(0, 0.72)
    axes[0].set_ylabel("Class-weighted BCE loss")
    from matplotlib.lines import Line2D
    handles = [Line2D([], [], color="k", ls="--", lw=1, label="training loss"),
               Line2D([], [], color="k", marker="o", ms=2.5, label="validation loss"),
               Line2D([], [], color="k", marker="o", ms=7, mfc="none", ls="", label="epoch kept by early stopping")]
    handles += [Line2D([], [], color=c, lw=2, label=f"seed {i}") for i, c in enumerate(seed_colors)]
    axes[1].legend(handles=handles, loc="upper right")
    fig.tight_layout(w_pad=1.5); fig.savefig(FIG / "learning.pdf"); plt.close(fig)


def fig_robustness():
    fig, axes = plt.subplots(1, 3, figsize=(6.3, 2.5), sharey=True)
    for ax, m, title in zip(axes, ("f1", "precision", "recall"), ("(a) F1", "(b) Precision", "(c) Recall")):
        for v in ALL:
            mean = [rob(v, s, m)["mean"] for s in STRENGTHS]; std = [rob(v, s, m)["std"] for s in STRENGTHS]
            aug = v.endswith("_aug")
            ax.plot(STRENGTHS, mean, color=C[v], ls="--" if aug else "-", marker="s" if aug else "o", ms=2.8,
                    mfc="white" if aug else C[v], label=NAMES[v])
            if m == "f1":
                ax.fill_between(STRENGTHS, [a - b for a, b in zip(mean, std)], [a + b for a, b in zip(mean, std)],
                                color=C[v], alpha=0.10, lw=0)
        ax.set_title(title); ax.set_xlabel("Obfuscation strength $s$"); ax.set_xticks(STRENGTHS)
        ax.set_xticklabels([f"{s:g}" for s in STRENGTHS], fontsize=6.5); ax.set_ylim(0, 1.02)
    axes[0].set_ylabel("Score on the spam class")
    h, l = axes[0].get_legend_handles_labels()
    fig.legend(h, l, loc="lower center", ncol=3, bbox_to_anchor=(0.5, -0.13), columnspacing=1.5)
    fig.tight_layout(w_pad=1); fig.savefig(FIG / "robustness.pdf"); plt.close(fig)


def fig_curves():
    fig, (a, b) = plt.subplots(1, 2, figsize=(6.3, 2.5))
    for v in ("naive_bayes", "cnn_lstm_word", "cnn_lstm_bpe", "cnn_lstm_bpe_aug"):
        s = V[v]["seeds"][0]; aug = v.endswith("_aug")
        a.plot(s["curves"]["roc"]["fpr"], s["curves"]["roc"]["tpr"], color=C[v], ls="--" if aug else "-",
               label=f"{NAMES[v]} (AUC {s['metrics']['roc_auc']:.3f})")
        b.plot(s["curves"]["pr"]["recall"], s["curves"]["pr"]["precision"], color=C[v], ls="--" if aug else "-",
               label=f"{NAMES[v]} (AP {s['metrics']['pr_auc']:.3f})")
    a.set_xlim(0, 0.2); a.set_ylim(0.6, 1.005); a.set_xlabel("False positive rate"); a.set_ylabel("True positive rate")
    a.set_title("(a) ROC, false positive rate up to 0.2"); a.legend(loc="lower right")
    b.set_xlim(0.5, 1.005); b.set_ylim(0.5, 1.01); b.set_xlabel("Recall"); b.set_ylabel("Precision")
    b.set_title("(b) Precision\u2013recall"); b.legend(loc="lower left")
    fig.tight_layout(w_pad=2); fig.savefig(FIG / "curves.pdf"); plt.close(fig)


def main():
    GEN.mkdir(exist_ok=True); FIG.mkdir(exist_ok=True)
    scalar_facts()
    lines = ["% Generated by paper/tex_facts.py from the results records. Do not edit.",
             r"\makeatletter",
             r"\newcommand{\V}[1]{\@ifundefined{fact@#1}{\PackageError{report}{Unknown fact #1}{}\textbf{??}}{\@nameuse{fact@#1}}}"]
    lines += [f"\\@namedef{{fact@{k}}}{{{v}}}" for k, v in sorted(facts.items())]
    lines.append(r"\makeatother")
    write("numbers.tex", lines)
    (GEN / "facts.txt").write_text("\n".join(f"{k} = {v}" for k, v in sorted(facts.items())) + "\n", encoding="utf-8")
    tables()
    style()
    fig_dataset(); fig_learning(); fig_robustness(); fig_curves()
    print(f"{len(facts)} facts, tables and figures written to {GEN} and {FIG}")


if __name__ == "__main__":
    main()

"""Look inside trained models, for the interactive presentation (``spamdet explore``). Pure functions over
classifiers.

Each function returns plain JSON-safe data computed by the real models, never a re-implementation:

- ``tokenize``: how every model splits a message, with ids, out-of-vocabulary flags and character spans.
- ``bpe_trace``: the BPE merges replayed step by step on a message, ending in the tokenizer's own output.
- ``nb_explain``: Naive Bayes's log-odds per feature; they sum exactly to the model's probability.
- ``cnn_trace``: every layer of the CNN-LSTM for one message: embeddings, convolution, pooling, the LSTM's
  gates and states per step (recomputed from its weights and checked against PyTorch), and token occlusion.
- ``embedding_map``: the embedding table projected to 2D, with each token's spam score on its own.
- ``dataset_overview``, ``game_wave``, ``results_view``: label-specific words, obfuscated test messages with
  every model's verdict, and the record's results.
- ``trace``: all of the above for one message, the shape of a preset and of ``/api/trace``.
- ``presentation_data`` / ``to_js``: the snapshot the presentation reads (``spamdet/web/data.js``), including
  how many epochs each seed trained and which epoch was kept.
"""
from __future__ import annotations

import json
import math
import re
from collections import Counter

import numpy as np

from .evaluation import THRESHOLD
from .obfuscation import TYPES, obfuscate, obfuscate_all

# The presentation's preset messages (the keys of ``FIXTURE.presets``).
PROBE_MESSAGES = {
    "Clear spam": "WINNER!! You have been selected to receive a £900 cash prize. To claim call 09061701461 now.",
    "Clear ham": "Hey, are you still coming over for dinner tonight? I'm making pasta",
    "Borderline": "Your parcel could not be delivered today. Please call us back to arrange a new delivery time.",
    "Obfuscated spam": "C0ngr4tulati0ns! U h4ve w0n a FR33 pr1ze. Ca11 n0w to c.l.a.i.m ur £1000 c4sh",
}


def _r(x, digits=4):
    return round(float(x), digits)


def _rows(a, digits=3):
    return np.round(np.asarray(a, dtype=np.float64), digits).tolist()


# ---------------------------------------------------------------- tokens

def _nb_pieces(model, text):
    vec = model.vectorizer
    pattern = re.compile(vec.token_pattern)
    vocab = vec.vocabulary_
    return [(m.group().lower(), vocab.get(m.group().lower()), m.start(), m.end()) for m in pattern.finditer(text)]


def tokenize(models: dict, text: str) -> dict:
    """name -> {kind, tokens: [{text, id, known, start, end}], max_len, ids (padded, CNN only), truncated}."""
    out = {}
    for name, model in models.items():
        if model.kind == "naive_bayes":
            pieces = _nb_pieces(model, text)
            out[name] = {"kind": "tfidf", "vocab_size": len(model.vectorizer.vocabulary_),
                         "tokens": [{"text": t, "id": i, "known": i is not None, "start": a, "end": b}
                                    for t, i, a, b in pieces], "max_len": None, "ids": None, "truncated": 0}
            continue
        tok = model.tokenizer
        unknown = 1
        pieces = tok.pieces(text)
        ids = tok.encode([text])[0].tolist()
        out[name] = {"kind": tok.kind, "vocab_size": tok.vocab_size, "max_len": tok.max_len, "ids": ids,
                     "truncated": max(0, len(pieces) - tok.max_len),
                     "tokens": [{"text": t, "id": i, "known": i != unknown, "start": a, "end": b}
                                for t, i, a, b in pieces]}
    return out


def predict(models: dict, texts: list[str]) -> dict:
    """name -> [P(spam)] for each text."""
    return {name: [_r(p) for p in model.predict_proba(list(texts))] for name, model in models.items()}


# ---------------------------------------------------------------- BPE

def bpe_trace(model, text: str, max_words: int = 40) -> dict:
    """Replay BPE on each word of ``text``: start from characters, apply the lowest-ranked learned merge
    present, repeat. The final pieces are the tokenizer's own (``tokens``), which the tests check."""
    from .tokenizers import PREFIX

    tok = model.tokenizer
    cached = getattr(tok, "_merge_ranks", None)  # parsing the merges out of the tokenizer costs ~10 ms a call
    if cached is None:
        merges = tok.merges()
        cached = tok._merge_ranks = (merges, {pair: i for i, pair in enumerate(merges)})
    merges, rank = cached
    words = []
    for word, (start, end) in tok.pre_tokenize(text)[:max_words]:
        seq = [word[0]] + [PREFIX + ch for ch in word[1:]]
        steps = [{"rank": None, "pair": None, "pieces": list(seq)}]
        while len(seq) > 1:
            best = min(((rank[p], i) for i, p in enumerate(zip(seq, seq[1:])) if p in rank), default=None)
            if best is None:
                break
            r, _ = best
            a, b = merges[r]
            out, j = [], 0
            while j < len(seq):
                if j + 1 < len(seq) and seq[j] == a and seq[j + 1] == b:
                    out.append(a + b[len(PREFIX):])
                    j += 2
                else:
                    out.append(seq[j])
                    j += 1
            seq = out
            steps.append({"rank": r, "pair": [a, b], "pieces": list(seq)})
        final = [p if tok.token_id(p) is not None else "[UNK]" for p in seq]
        words.append({"word": word, "start": start, "end": end, "steps": steps, "final": final})
    return {"words": words, "merges_total": len(merges),
            "first_merges": [list(m) for m in merges[:60]], "tokens": [t for t, _ in tok.split(text)]}


# ---------------------------------------------------------------- Naive Bayes

def nb_explain(model, text: str) -> dict:
    """Multinomial NB as a sum of log-odds: logit = prior + Σ tfidf_i · (log P(f_i|spam) − log P(f_i|ham)).
    The returned ``prob`` is sigmoid(logit), equal to ``model.predict_proba``."""
    x = model.vectorizer.transform([text])
    names = model.vectorizer.get_feature_names_out()
    flp = model.model.feature_log_prob_
    prior = model.model.class_log_prior_
    weight = flp[1] - flp[0]
    features = []
    for i, v in zip(x.indices, x.data):
        features.append({"feature": names[i], "tfidf": _r(v), "weight": _r(weight[i]), "contribution": _r(v * weight[i]),
                         "p_spam": float(np.exp(flp[1, i])), "p_ham": float(np.exp(flp[0, i])),
                         "bigram": " " in names[i]})
    features.sort(key=lambda f: -abs(f["contribution"]))
    prior_logit = float(prior[1] - prior[0])
    logit = prior_logit + float(x.multiply(weight).sum())
    prob = 1 / (1 + math.exp(-logit)) if logit > -700 else 0.0
    return {"prior_logit": _r(prior_logit), "logit": _r(logit), "prob": _r(prob, 6), "features": features,
            "unknown": [t for t, i, _, _ in _nb_pieces(model, text) if i is None]}


def nb_top_words(model, n: int = 30) -> dict:
    names = model.vectorizer.get_feature_names_out()
    flp = model.model.feature_log_prob_
    weight = flp[1] - flp[0]
    uni = np.array([" " not in f for f in names])
    idx = np.where(uni)[0]
    order = idx[np.argsort(weight[idx])]
    pick = lambda ids: [{"word": names[i], "weight": _r(weight[i])} for i in ids]  # noqa: E731
    return {"spam": pick(order[::-1][:n]), "ham": pick(order[:n])}


# ---------------------------------------------------------------- CNN-LSTM

def _sigmoid(z):
    return 1 / (1 + np.exp(-z))


def cnn_trace(model, text: str) -> dict:
    """Every layer of the CNN-LSTM for one message (see the module docstring). Shapes: L = max_len token slots
    (pre-padded), E embedding dims, F conv filters, P = ceil(L / pool) LSTM steps, H LSTM units."""
    import torch

    net, tok = model.net, model.tokenizer
    net.eval()
    ids = tok.encode([text])[0]
    pieces = tok.pieces(text)[: tok.max_len]
    pad = tok.max_len - len(pieces)
    slots = [None] * pad + [{"text": t, "id": int(i), "known": i != 1} for t, i, _, _ in pieces]
    device = next(net.parameters()).device
    with torch.no_grad():
        x = torch.from_numpy(ids)[None].to(device)
        emb = net.embedding(x)  # (1, L, E)
        conv = torch.relu(net.conv(emb.transpose(1, 2)))  # (1, F, L)
        pooled = net.pool(conv)  # (1, F, P)
        seq = pooled.transpose(1, 2)[0].cpu().numpy()  # (P, F)
        _, (h_torch, _) = net.lstm(pooled.transpose(1, 2))
        w_ih, w_hh = net.lstm.weight_ih_l0.cpu().numpy(), net.lstm.weight_hh_l0.cpu().numpy()
        b = (net.lstm.bias_ih_l0 + net.lstm.bias_hh_l0).cpu().numpy()
        w_out, b_out = net.out.weight[0].cpu().numpy(), float(net.out.bias[0])
        conv_np = conv[0].cpu().numpy()

    hidden = w_hh.shape[1]
    h, c = np.zeros(hidden), np.zeros(hidden)
    gates = {k: [] for k in ("input", "forget", "candidate", "output", "cell", "hidden")}
    readout = []
    for x_t in seq:  # PyTorch's LSTM, written out: gate rows are ordered input, forget, cell (g), output
        z = w_ih @ x_t + w_hh @ h + b
        i, f, g, o = _sigmoid(z[:hidden]), _sigmoid(z[hidden:2 * hidden]), np.tanh(z[2 * hidden:3 * hidden]), \
            _sigmoid(z[3 * hidden:])
        c = f * c + i * g
        h = o * np.tanh(c)
        for k, v in zip(gates, (i, f, g, o, c, h)):
            gates[k].append(v)
        readout.append(float(_sigmoid(w_out @ h + b_out)))
    logit = float(w_out @ h + b_out)
    pool_size = net.pool.kernel_size if isinstance(net.pool.kernel_size, int) else net.pool.kernel_size[0]
    length = conv_np.shape[1]
    # Which conv position won each max-pool window, per filter: the pooled value came from there.
    winners = np.zeros(seq.T.shape, dtype=int)
    for p in range(seq.shape[0]):
        lo, hi = p * pool_size, min(length, (p + 1) * pool_size)
        winners[:, p] = lo + np.argmax(conv_np[:, lo:hi], axis=1)

    real = [j for j in range(tok.max_len) if slots[j] is not None]
    occlusion = [None] * tok.max_len
    if real:  # drop one token at a time (the rest shift right, as pre-padding would) and re-score
        batch = np.stack([np.concatenate([[0], np.delete(ids, j)]) for j in real])
        with torch.no_grad():
            probs = torch.sigmoid(net(torch.from_numpy(batch).to(device))).cpu().numpy()
        full = float(_sigmoid(logit))
        for j, p in zip(real, probs):
            occlusion[j] = _r(full - p)

    return {
        "slots": slots, "pad": pad, "truncated": max(0, len(tok.pieces(text)) - tok.max_len),
        "kernel_size": net.conv.kernel_size[0], "pool_size": pool_size,
        "embedding": _rows(emb[0].cpu().numpy()), "conv": _rows(conv_np), "pooled": _rows(seq.T),
        "pool_from": winners.tolist(), "lstm": {k: _rows(v) for k, v in gates.items()},
        "readout": [_r(p) for p in readout], "out_weight": _rows(w_out), "out_bias": _r(b_out),
        "neuron_push": _rows(w_out * h), "logit": _r(logit), "prob": _r(_sigmoid(logit), 6),
        "torch_hidden_matches": bool(np.allclose(h, h_torch[-1, 0].cpu().numpy(), atol=1e-4)),
        "occlusion": occlusion,
    }


def embedding_map(model, n: int = 400) -> dict:
    """PCA of the embedding table to 2D for ``n`` tokens, each with P(spam) for a message of just that token."""
    import torch

    tok, net = model.tokenizer, model.net
    if tok.kind == "word":
        vocab = sorted(tok.vocab.items(), key=lambda kv: kv[1])[:n]  # ids follow training frequency
    else:
        vocab = sorted(((t, i) for t, i in tok._tok.get_vocab().items()
                        if not t.startswith(("##", "[")) and len(t) >= 3), key=lambda kv: kv[1])[:n]
    ids = np.array([i for _, i in vocab])
    with torch.no_grad():
        table = net.embedding.weight.detach().cpu().numpy()[ids]
        rows = np.zeros((len(ids), tok.max_len), dtype=np.int64)
        rows[:, -1] = ids
        probs = torch.sigmoid(net(torch.from_numpy(rows).to(next(net.parameters()).device))).cpu().numpy()
    centred = table - table.mean(axis=0)
    _, _, vt = np.linalg.svd(centred, full_matrices=False)
    xy = centred @ vt[:2].T
    xy *= np.sign(xy[np.argmax(np.abs(xy), axis=0), range(2)])  # fix the arbitrary sign of each axis
    xy /= np.abs(xy).max(axis=0)
    return {"points": [{"token": t, "id": int(i), "rank": k, "x": _r(x), "y": _r(y), "p": _r(p)}
                       for k, ((t, i), (x, y), p) in enumerate(zip(vocab, xy, probs))]}


# ---------------------------------------------------------------- data, game, results

def dataset_overview(record: dict, texts: list[str] | None = None, labels=None, n_words: int = 60) -> dict:
    """Counts, lengths and the most label-specific words (smoothed log-odds) from ``texts`` (the training
    split when the dataset is on disk, else the record's test set)."""
    if texts is None:
        texts, labels = record["test_set"]["texts"], record["test_set"]["labels"]
    counts = {0: Counter(), 1: Counter()}
    for t, y in zip(texts, labels):
        counts[int(y)].update(set(re.findall(r"[a-z]{2,}", t.lower())))
    n = {y: sum(1 for l in labels if int(l) == y) for y in (0, 1)}
    words = set(w for w, c in (counts[0] + counts[1]).items() if c >= 5)

    def odds(w):
        return math.log((counts[1][w] + 1) / (n[1] + 2)) - math.log((counts[0][w] + 1) / (n[0] + 2))

    ranked = sorted(words, key=lambda w: (odds(w), w))  # the word breaks ties: a set has no stable order
    pick = lambda ws, y: [{"word": w, "count": counts[y][w], "log_odds": _r(odds(w), 3)} for w in ws]  # noqa: E731
    return {"dataset": record["dataset"], "source": "training split" if texts is not record["test_set"]["texts"]
            else "test split", "spam_words": pick(ranked[::-1][:n_words], 1), "ham_words": pick(ranked[:n_words], 0)}


def game_wave(models: dict, record: dict, level: int, n: int = 10, seed: int = 0) -> dict:
    """``n`` test messages (about 40 % spam), obfuscated more each level, with every model's live verdict."""
    rng = np.random.default_rng(seed * 7919 + level)
    texts, labels = record["test_set"]["texts"], np.array(record["test_set"]["labels"])
    texts_ok = np.array([8 <= len(t) <= 160 for t in texts])
    spam = rng.permutation(np.where((labels == 1) & texts_ok)[0])
    ham = rng.permutation(np.where((labels == 0) & texts_ok)[0])
    k = max(1, round(n * 0.4))
    idx = rng.permutation(np.concatenate([spam[:k], ham[:n - k]]))
    strength = min(0.6, 0.12 * (level - 1))
    shown = obfuscate_all([texts[i] for i in idx], TYPES, strength, seed=int(seed * 31 + level))
    probs = predict(models, shown)
    return {"level": level, "strength": _r(strength, 2), "items": [
        {"text": t, "original": texts[i], "label": int(labels[i]),
         "models": {name: probs[name][j] for name in probs}} for j, (i, t) in enumerate(zip(idx, shown))]}


def obfuscate_word(word: str, kind: str, seed: int = 0) -> str:
    """One word through one perturbation type (strength 1): the game's spammer tools."""
    return obfuscate(word, [kind], 1.0, seed)


def results_view(record: dict) -> dict:
    """What the results page needs: per variant seed 0's test probabilities, aggregate metrics, robustness,
    learning curves; and the test messages with their labels."""
    variants = {}
    for name, v in record["variants"].items():
        s0 = v["seeds"][0]
        variants[name] = {"probs": s0["test_probs"], "metrics": v["aggregate"]["metrics"],
                          "timings": v["aggregate"]["timings"], "robustness": v["aggregate"]["robustness"],
                          "history": s0["history"], "description": s0["description"],
                          "seeds": len(v["seeds"])}
    return {"run_id": record["run_id"], "created": record["created"], "environment": record["environment"],
            "threshold": THRESHOLD, "texts": record["test_set"]["texts"], "labels": record["test_set"]["labels"],
            "variants": variants, "strengths": record["config"]["obfuscation"]["strengths"]}


# ---------------------------------------------------------------- one message, every model

EMBEDDING_DIMS_SHOWN = 24  # embedding rows are cut to this many dimensions: enough to draw, a fifth of the size


def _role(models: dict, preferred: str, kind: str, tokenizer: str | None = None) -> str | None:
    """The model playing one part in the presentation: ``preferred`` when the run has it, else the first model of
    that kind (and tokenizer), so runs with other variant names still work."""
    def fits(m):
        return m.kind == kind and (tokenizer is None or m.tokenizer.kind == tokenizer)

    if preferred in models and fits(models[preferred]):
        return preferred
    return next((n for n, m in models.items() if fits(m)), None)


def base_models(models: dict) -> dict:
    """The three models the presentation walks through: Naive Bayes, the word CNN-LSTM and the BPE CNN-LSTM."""
    names = [_role(models, "naive_bayes", "naive_bayes"), _role(models, "cnn_lstm_word", "cnn_lstm", "word"),
             _role(models, "cnn_lstm_bpe", "cnn_lstm", "bpe")]
    return {n: models[n] for n in names if n is not None}


def trace(models: dict, text: str) -> dict:
    """Everything the presentation shows for one message: ``text``, ``tokens`` (the three base models),
    ``predict`` (every model), ``nb`` (Naive Bayes log-odds), ``bpe`` (merge replay) and ``cnn`` (one layer-by-layer
    trace per base CNN-LSTM, embedding rows cut to ``EMBEDDING_DIMS_SHOWN``). A part is None when the run has no
    model for it."""
    base = base_models(models)
    nb = next((m for m in base.values() if m.kind == "naive_bayes"), None)
    bpe = next((m for m in base.values() if m.kind == "cnn_lstm" and m.tokenizer.kind == "bpe"), None)
    cnn = {}
    for name, model in base.items():
        if model.kind == "cnn_lstm":
            t = cnn_trace(model, text)
            t["embedding"] = [row[:EMBEDDING_DIMS_SHOWN] for row in t["embedding"]]
            cnn[name] = t
    return {"text": text, "tokens": tokenize(base, text), "predict": predict(models, [text]),
            "nb": nb_explain(nb, text) if nb else None, "bpe": bpe_trace(bpe, text) if bpe else None, "cnn": cnn}


# ---------------------------------------------------------------- the presentation's data snapshot

def training_epochs(record: dict) -> tuple[dict, dict]:
    """Per CNN-LSTM variant and seed: (``epochs``, ``history``). ``epochs`` says how long training ran and which
    epoch's weights were kept (early stopping on validation loss); ``history`` is the per-epoch record as stored."""
    epochs, history = {}, {}
    for name, v in record["variants"].items():
        if not any(s["history"] for s in v["seeds"]):
            continue  # trained in one step (Naive Bayes): no epochs
        epochs[name], history[name] = [], []
        for s in v["seeds"]:
            h, params = s["history"], s["description"].get("params", {})
            best = s["description"].get("best_epoch") or (min(h, key=lambda e: e["val_loss"])["epoch"] if h else None)
            epochs[name].append({"seed": s["seed"], "epochs_run": len(h), "best_epoch": best,
                                 "max_epochs": params.get("epochs"), "patience": params.get("patience"),
                                 "stopped_early": len(h) < params.get("epochs", len(h)),
                                 "test_f1": s["metrics"]["f1"], "train_s": s["timings"]["train_s"]})
            history[name].append({"seed": s["seed"], "history": h})
    return epochs, history


def seed_scores(record: dict) -> dict:
    """Per variant and seed: the test F1 and the training time, so a live run can be set against its stored twin."""
    return {name: [{"seed": s["seed"], "test_f1": s["metrics"]["f1"], "train_s": s["timings"]["train_s"]}
                   for s in v["seeds"]] for name, v in record["variants"].items()}


def presentation_data(record: dict, models: dict, analysis: dict | None = None) -> dict:
    """``{"fixture": ..., "extra": ...}``: everything ``spamdet/web`` reads from ``window.FIXTURE`` and
    ``window.EXTRA``, computed from a results record and its first-seed models. ``analysis`` is
    ``paper/analysis.json`` (per-attack-type F1); without it ``extra["per_type"]`` is empty."""
    base = base_models(models)
    nb = next((m for m in base.values() if m.kind == "naive_bayes"), None)
    word = next((m for m in base.values() if m.kind == "cnn_lstm" and m.tokenizer.kind == "word"), None)
    res = results_view(record)
    fixture = {
        "run_id": record["run_id"], "dataset": record["dataset"],
        "presets": {name: trace(models, text) for name, text in PROBE_MESSAGES.items()},
        "nb_prior": None, "nb_weights": {}, "word_vocab": [], "nb_top": {"spam": [], "ham": []},
        "overview": dataset_overview(record),
        "game": [game_wave(base, record, level, 8, seed=3)["items"] for level in (1, 3, 5)],
        "results": {k: v for k, v in res.items() if k != "variants"} | {"variants": {
            n: {"probs": v["probs"], "metrics": v["metrics"], "robustness": v["robustness"], "history": v["history"]}
            for n, v in res["variants"].items()}},
        "embedding": embedding_map(word, 300)["points"] if word else [],
    }
    if nb:
        names = nb.vectorizer.get_feature_names_out()
        weight = nb.model.feature_log_prob_[1] - nb.model.feature_log_prob_[0]
        fixture["nb_prior"] = _r(nb.model.class_log_prior_[1] - nb.model.class_log_prior_[0])
        fixture["nb_weights"] = {n: _r(w, 3) for n, w in zip(names, weight) if " " not in n}
        fixture["nb_top"] = nb_top_words(nb, 20)
    if word:
        fixture["word_vocab"] = sorted(word.tokenizer.vocab, key=word.tokenizer.vocab.get)

    if analysis is not None and analysis.get("run_id") != record["run_id"]:
        raise ValueError(f"The analysis is from run {analysis.get('run_id')}, not {record['run_id']}.")
    extra = {"run_id": record["run_id"], "analysis_strength": analysis["strength"] if analysis else None,
             "per_type": analysis["per_type"] if analysis else {}, "variants": {}}
    for name, v in record["variants"].items():
        s0, t = v["seeds"][0], v["aggregate"]["timings"]
        extra["variants"][name] = {
            "train_s": t["train_s"]["mean"], "infer_ms": t["infer_ms_per_message"]["mean"],
            "params": s0["description"].get("trainable_parameters"), "best_epoch": s0["description"].get("best_epoch"),
            "hyper": s0["description"].get("params"), "confusion_seed0": s0["confusion_matrix"],
        }
    extra["epochs"], extra["history"] = training_epochs(record)
    extra["seeds"] = seed_scores(record)
    return {"fixture": fixture, "extra": extra}


def to_js(data: dict) -> str:
    """``presentation_data`` as the script ``spamdet/web/data.js``. ASCII only (non-ASCII characters such as "£"
    become ``\\uXXXX`` escapes), so the file reads the same whatever encoding a browser guesses for it."""
    def dump(obj):
        return json.dumps(obj, ensure_ascii=True, separators=(",", ":"), allow_nan=False)

    return (f"// Generated by `spamdet explore --export` from run {data['fixture']['run_id']}. Do not edit.\n"
            f"window.FIXTURE = {dump(data['fixture'])};\nwindow.EXTRA = {dump(data['extra'])};\n")

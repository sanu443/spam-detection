"""``spamdet.explain`` on real models (the session's smoke run on the sample data): every function's shape, and
that each trace agrees with the model it explains."""
import json
import math

import numpy as np
import pytest

from spamdet import explain
from spamdet.obfuscation import TYPES
from spamdet.reporting import first_seed_models

SPAM = "WINNER!! You have won a £900 cash prize. To claim call 09061701461 now."
MESSAGES = [SPAM, "Hey, are you coming over for dinner tonight?", "c.l.a.i.m ur FR33 pr1ze n0w zzqxj", "", "   "]
CNN = ("cnn_lstm_word", "cnn_lstm_bpe")
PRESET_KEYS = {"text", "tokens", "predict", "nb", "bpe", "cnn"}


@pytest.fixture(scope="module")
def models(fixture_record):
    return first_seed_models(fixture_record["path"], device="cpu")


@pytest.fixture(scope="module")
def snapshot(fixture_record, models):
    return explain.presentation_data(fixture_record, models)


def test_tokenize_gives_spans_that_point_back_into_the_message(models):
    out = explain.tokenize(models, SPAM)
    assert set(out) == set(models)
    for name, t in out.items():
        assert t["tokens"], name
        for tok in t["tokens"]:
            assert set(tok) == {"text", "id", "known", "start", "end"}
            assert 0 <= tok["start"] < tok["end"] <= len(SPAM)
        if models[name].kind == "cnn_lstm":
            assert len(t["ids"]) == t["max_len"] and t["truncated"] >= 0
    word = out["cnn_lstm_word"]["tokens"]
    assert [SPAM[t["start"]:t["end"]].lower() for t in word] == [t["text"] for t in word]
    assert not explain.tokenize(models, "zzqxj")["cnn_lstm_word"]["tokens"][0]["known"]


def test_predict_matches_predict_proba(models):
    out = explain.predict(models, MESSAGES)
    for name, model in models.items():
        assert len(out[name]) == len(MESSAGES)
        assert all(0.0 <= p <= 1.0 for p in out[name])
        assert out[name] == pytest.approx(model.predict_proba(MESSAGES), abs=1e-4)


@pytest.mark.parametrize("text", MESSAGES)
def test_bpe_trace_ends_in_the_tokenizers_own_pieces(models, text):
    from spamdet.tokenizers import PREFIX

    model = models["cnn_lstm_bpe"]
    out = explain.bpe_trace(model, text)
    assert out["tokens"] == [t for t, _ in model.tokenizer.split(text)]
    assert [p for w in out["words"] for p in w["final"]] == out["tokens"]
    assert out["merges_total"] >= len(out["first_merges"]) > 0
    for w in out["words"]:
        first, last = w["steps"][0], w["steps"][-1]
        assert first["rank"] is None and len(first["pieces"]) == len(w["word"])
        for step in w["steps"]:  # at every step the pieces rejoin to the word
            assert step["pieces"][0] + "".join(p[len(PREFIX):] for p in step["pieces"][1:]) == w["word"]
        assert [s["rank"] for s in w["steps"][1:]] == sorted(s["rank"] for s in w["steps"][1:]) or len(w["steps"]) > 1
        assert len(last["pieces"]) == len(w["final"])
        assert text[w["start"]:w["end"]].lower() == w["word"]


@pytest.mark.parametrize("text", MESSAGES)
def test_nb_explain_sums_to_the_models_probability(models, text):
    model = models["naive_bayes"]
    out = explain.nb_explain(model, text)
    assert out["prob"] == pytest.approx(model.predict_proba([text])[0], abs=1e-5)
    assert 0.0 <= out["prob"] <= 1.0
    total = out["prior_logit"] + sum(f["contribution"] for f in out["features"])
    assert total == pytest.approx(out["logit"], abs=1e-3 * (1 + len(out["features"])))
    for f in out["features"]:
        assert 0.0 < f["p_spam"] < 1.0 and 0.0 < f["p_ham"] < 1.0
        assert f["bigram"] == (" " in f["feature"])
    sizes = [abs(f["contribution"]) for f in out["features"]]
    assert sizes == sorted(sizes, reverse=True)


def test_nb_explain_lists_unknown_words_and_top_words(models):
    model = models["naive_bayes"]
    assert "zzqxj" in explain.nb_explain(model, "free zzqxj")["unknown"]
    top = explain.nb_top_words(model, 5)
    assert len(top["spam"]) == len(top["ham"]) == 5
    assert top["spam"][0]["weight"] > 0 > top["ham"][0]["weight"]
    assert all(" " not in w["word"] for w in top["spam"] + top["ham"])


@pytest.mark.parametrize("name", CNN)
@pytest.mark.parametrize("text", MESSAGES)
def test_cnn_trace_reproduces_the_network(models, name, text):
    model = models[name]
    p = model.params
    length = model.tokenizer.max_len
    steps = math.ceil(length / p["pool_size"])  # the pool keeps a last, shorter window (ceil_mode)
    t = explain.cnn_trace(model, text)
    assert t["torch_hidden_matches"]
    assert t["prob"] == pytest.approx(model.predict_proba([text])[0], abs=1e-5)
    assert t["readout"][-1] == pytest.approx(t["prob"], abs=1e-3)
    assert 1 / (1 + math.exp(-t["logit"])) == pytest.approx(t["prob"], abs=1e-3)
    assert sum(t["neuron_push"]) + t["out_bias"] == pytest.approx(t["logit"], abs=0.05)
    assert np.shape(t["embedding"]) == (length, p["embedding_dim"])
    assert np.shape(t["conv"]) == (p["filters"], length)
    assert np.shape(t["pooled"]) == np.shape(t["pool_from"]) == (p["filters"], steps)
    for gate in ("input", "forget", "candidate", "output", "cell", "hidden"):
        assert np.shape(t["lstm"][gate]) == (steps, p["lstm_units"])
    for gate in ("input", "forget", "output"):
        assert 0.0 <= np.min(t["lstm"][gate]) and np.max(t["lstm"][gate]) <= 1.0
    assert len(t["readout"]) == steps and all(0.0 <= r <= 1.0 for r in t["readout"])
    assert (t["kernel_size"], t["pool_size"]) == (p["kernel_size"], p["pool_size"])
    # padding comes first; the real slots are the tokenizer's pieces, in order
    assert len(t["slots"]) == len(t["occlusion"]) == length
    assert all(s is None for s in t["slots"][:t["pad"]]) and all(s is not None for s in t["slots"][t["pad"]:])
    pieces = model.tokenizer.pieces(text)
    assert [s["text"] for s in t["slots"][t["pad"]:]] == [x[0] for x in pieces[:length]]
    assert t["truncated"] == max(0, len(pieces) - length)
    assert [o is None for o in t["occlusion"]] == [s is None for s in t["slots"]]
    # every pooled value is the conv value at the position recorded as the window's winner
    conv, pooled, winners = np.array(t["conv"]), np.array(t["pooled"]), np.array(t["pool_from"])
    assert np.allclose(np.take_along_axis(conv, winners, axis=1), pooled)
    assert np.all(winners // p["pool_size"] == np.arange(steps))
    json.dumps(t, allow_nan=False)


def test_cnn_trace_occlusion_is_the_drop_in_probability_without_that_token(models):
    model = models["cnn_lstm_word"]
    text = "free prize call now"
    t = explain.cnn_trace(model, text)
    words = text.split()
    for j, word in enumerate(words):
        without = " ".join(w for k, w in enumerate(words) if k != j)
        expected = t["prob"] - model.predict_proba([without])[0]
        assert t["occlusion"][t["pad"] + j] == pytest.approx(expected, abs=1e-3), word


def test_embedding_map_points(models):
    for name in CNN:
        points = explain.embedding_map(models[name], 40)["points"]
        assert 2 <= len(points) <= 40
        for p in points:
            assert -1.0 <= p["x"] <= 1.0 and -1.0 <= p["y"] <= 1.0 and 0.0 <= p["p"] <= 1.0
        assert max(abs(p["x"]) for p in points) == pytest.approx(1.0)
        assert [p["rank"] for p in points] == list(range(len(points)))


def test_dataset_overview_is_deterministic_and_separates_the_labels(fixture_record, sample_dataset):
    out = explain.dataset_overview(fixture_record)
    assert out == explain.dataset_overview(fixture_record) and out["source"] == "test split"
    train = explain.dataset_overview(fixture_record, sample_dataset.texts, list(sample_dataset.labels), n_words=5)
    assert train["source"] == "training split"
    assert train["spam_words"] and train["ham_words"]
    assert train["spam_words"][0]["log_odds"] > 0 > train["ham_words"][0]["log_odds"]
    odds = [w["log_odds"] for w in train["spam_words"]]
    assert odds == sorted(odds, reverse=True)


def test_game_wave_is_seeded_and_scored_by_every_model(models, fixture_record):
    wave = explain.game_wave(models, fixture_record, level=3, n=6, seed=1)
    assert wave == explain.game_wave(models, fixture_record, level=3, n=6, seed=1)
    assert wave["strength"] == 0.24 and 1 <= len(wave["items"]) <= 6
    tests = dict(zip(fixture_record["test_set"]["texts"], fixture_record["test_set"]["labels"]))
    for item in wave["items"]:
        assert tests[item["original"]] == item["label"]
        assert set(item["models"]) == set(models) and all(0 <= p <= 1 for p in item["models"].values())
    clean = explain.game_wave(models, fixture_record, level=1, n=6, seed=1)
    assert all(i["text"] == i["original"] for i in clean["items"])


def test_obfuscate_word_applies_one_type_deterministically():
    assert explain.obfuscate_word("free", "leet") == explain.obfuscate_word("free", "leet") != "free"
    assert explain.obfuscate_word("prize", "separator").replace(".", "").replace("-", "").replace(" ", "") \
        .replace("_", "").replace("*", "") == "prize"
    for kind in TYPES:
        assert isinstance(explain.obfuscate_word("congratulations", kind, seed=2), str)
    with pytest.raises(ValueError):
        explain.obfuscate_word("free", "no-such-type")


def test_results_view(fixture_record):
    view = explain.results_view(fixture_record)
    n = len(view["texts"])
    assert view["run_id"] == fixture_record["run_id"] and len(view["labels"]) == n > 0
    assert view["strengths"] == fixture_record["config"]["obfuscation"]["strengths"]
    assert set(view["variants"]) == set(fixture_record["variants"])
    for name, v in view["variants"].items():
        assert len(v["probs"]) == n and all(0 <= p <= 1 for p in v["probs"])
        assert v["seeds"] == 2 and "f1" in v["metrics"] and v["robustness"]
        assert bool(v["history"]) == (v["description"]["kind"] == "cnn_lstm")


def test_trace_is_one_preset_entry(models):
    t = explain.trace(models, SPAM)
    assert set(t) == PRESET_KEYS and t["text"] == SPAM
    assert set(t["tokens"]) == {"naive_bayes", *CNN} and set(t["predict"]) == set(models)
    assert set(t["cnn"]) == set(CNN)
    for name in CNN:
        assert t["cnn"][name]["prob"] == pytest.approx(t["predict"][name][0], abs=1e-4)
        assert all(len(row) <= explain.EMBEDDING_DIMS_SHOWN for row in t["cnn"][name]["embedding"])
    assert t["nb"]["prob"] == pytest.approx(t["predict"]["naive_bayes"][0], abs=1e-4)
    assert t["bpe"]["tokens"] == [x["text"] for x in t["tokens"]["cnn_lstm_bpe"]["tokens"]]


def test_trace_works_when_a_model_is_missing(models):
    only_nb = {"naive_bayes": models["naive_bayes"]}
    t = explain.trace(only_nb, SPAM)
    assert set(t) == PRESET_KEYS and t["bpe"] is None and t["cnn"] == {} and t["nb"]["features"]
    renamed = {"nb2": models["naive_bayes"], "w": models["cnn_lstm_word"], "b": models["cnn_lstm_bpe"]}
    assert set(explain.trace(renamed, SPAM)["cnn"]) == {"w", "b"}


def test_presentation_data_has_the_fixture_and_extra_shapes(snapshot, fixture_record, models):
    fixture, extra = snapshot["fixture"], snapshot["extra"]
    assert set(fixture) >= {"run_id", "dataset", "presets", "nb_prior", "nb_weights", "word_vocab", "nb_top",
                            "overview", "game", "results", "embedding"}
    assert fixture["run_id"] == extra["run_id"] == fixture_record["run_id"]
    assert set(fixture["presets"]) == set(explain.PROBE_MESSAGES)
    for name, preset in fixture["presets"].items():
        assert set(preset) == PRESET_KEYS and preset["text"] == explain.PROBE_MESSAGES[name]
    assert set(fixture["results"]) >= {"run_id", "created", "environment", "threshold", "texts", "labels",
                                       "strengths", "variants"}
    for v in fixture["results"]["variants"].values():
        assert set(v) == {"probs", "metrics", "robustness", "history"}
    assert len(fixture["game"]) == 3 and fixture["embedding"] and fixture["nb_weights"]
    vocab = models["cnn_lstm_word"].tokenizer.vocab
    assert [vocab[w] for w in fixture["word_vocab"]] == sorted(vocab.values())
    assert set(extra) >= {"run_id", "analysis_strength", "per_type", "variants", "epochs", "history"}
    assert extra["per_type"] == {} and extra["analysis_strength"] is None
    for name, v in extra["variants"].items():
        assert set(v) == {"train_s", "infer_ms", "params", "best_epoch", "hyper", "confusion_seed0"}
        assert np.shape(v["confusion_seed0"]) == (2, 2)
        assert (v["params"] is None) == (name == "naive_bayes")


def test_presentation_data_reports_epochs_and_history_per_seed(snapshot, fixture_record):
    extra = snapshot["extra"]
    assert set(extra["epochs"]) == set(extra["history"]) == set(CNN)  # Naive Bayes trains in one step
    for name in CNN:
        seeds = fixture_record["variants"][name]["seeds"]
        assert [e["seed"] for e in extra["epochs"][name]] == [h["seed"] for h in extra["history"][name]] == [0, 1]
        for e, h, s in zip(extra["epochs"][name], extra["history"][name], seeds):
            assert h["history"] == s["history"]
            assert e["epochs_run"] == len(s["history"]) == 2 and e["max_epochs"] == 2 and not e["stopped_early"]
            assert e["best_epoch"] == s["description"]["best_epoch"]
            assert e["best_epoch"] == min(s["history"], key=lambda x: x["val_loss"])["epoch"]
            assert {"epoch", "train_loss", "val_loss", "val_f1"} <= set(h["history"][0])
    assert extra["variants"]["cnn_lstm_word"]["best_epoch"] == extra["epochs"]["cnn_lstm_word"][0]["best_epoch"]


def test_presentation_data_takes_the_analysis_of_the_same_run_only(fixture_record, models):
    analysis = {"run_id": fixture_record["run_id"], "strength": 0.5, "per_type": {"naive_bayes": {"clean": {}}}}
    extra = explain.presentation_data(fixture_record, models, analysis)["extra"]
    assert extra["analysis_strength"] == 0.5 and extra["per_type"] == analysis["per_type"]
    with pytest.raises(ValueError, match="another-run"):
        explain.presentation_data(fixture_record, models, {**analysis, "run_id": "another-run"})


def test_to_js_is_ascii_and_keeps_the_pound_sign(snapshot, fixture_record):
    js = explain.to_js(snapshot)
    assert js == explain.to_js(snapshot) and js.isascii()
    header, fixture_line, extra_line = js.rstrip("\n").split("\n")
    assert header.startswith("//") and fixture_record["run_id"] in header
    fixture = json.loads(fixture_line.removeprefix("window.FIXTURE = ").removesuffix(";"))
    extra = json.loads(extra_line.removeprefix("window.EXTRA = ").removesuffix(";"))
    assert extra == json.loads(json.dumps(snapshot["extra"]))
    text = fixture["presets"]["Obfuscated spam"]["text"]
    assert text == explain.PROBE_MESSAGES["Obfuscated spam"] and "£1000" in text
    assert "\ufffd" not in json.dumps(fixture, ensure_ascii=False)
    assert "\\u00a3" in fixture_line

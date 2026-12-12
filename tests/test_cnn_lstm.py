"""The CNN-LSTM variants, reached through run_experiment like every other model."""
from pathlib import Path

import pytest

from spamdet.classifiers import load_classifier
from spamdet.runner import run_experiment


def variant(config, name, **params):
    v = next(v for v in config["variants"] if v["name"] == name)
    return {**config, "variants": [{**v, "params": {**v["params"], **params}}]}


def test_word_cnn_lstm_trains_and_records_per_epoch_history(smoke_config, sample_dataset):
    record = run_experiment(variant(smoke_config, "cnn_lstm_word", epochs=3, patience=5), sample_dataset)
    run = record["variants"]["cnn_lstm_word"]["seeds"][0]
    assert len(run["history"]) == 3
    assert {"epoch", "train_loss", "val_loss", "val_accuracy", "val_f1"} <= run["history"][0].keys()
    assert run["description"]["params"]["embedding_dim"] == 128  # spec default


def test_word_cnn_lstm_beats_chance_on_the_separable_sample(smoke_config, sample_dataset):
    record = run_experiment(variant(smoke_config, "cnn_lstm_word", epochs=25, patience=25), sample_dataset)
    metrics = record["variants"]["cnn_lstm_word"]["seeds"][0]["metrics"]
    assert metrics["f1"] > 0.6


@pytest.mark.parametrize("name", ["cnn_lstm_word", "cnn_lstm_bpe"])
def test_cnn_lstm_is_reproducible_for_a_seed(smoke_config, sample_dataset, name):
    # For BPE this also checks the tokenizer learns the same merges every time.
    config = variant(smoke_config, name, epochs=2)
    first = run_experiment(config, sample_dataset)["variants"][name]["seeds"][0]
    second = run_experiment(config, sample_dataset)["variants"][name]["seeds"][0]
    assert first["metrics"] == second["metrics"]
    assert first["test_probs"] == second["test_probs"]


def test_saved_cnn_lstm_reloads_with_its_tokenizer_and_identical_predictions(smoke_config, sample_dataset):
    record = run_experiment(variant(smoke_config, "cnn_lstm_word", epochs=2), sample_dataset)
    run = record["variants"]["cnn_lstm_word"]["seeds"][0]
    model = load_classifier(Path(record["path"]).parent / run["model_path"], device="cpu")
    reloaded = [round(float(p), 6) for p in model.predict_proba(record["test_set"]["texts"])]
    assert reloaded == run["test_probs"]


def test_bpe_variant_runs_beside_the_word_variant(smoke_config, sample_dataset):
    names = {"cnn_lstm_word", "cnn_lstm_bpe"}
    config = {**smoke_config, "variants": [v for v in smoke_config["variants"] if v["name"] in names]}
    record = run_experiment(config, sample_dataset)
    assert set(record["variants"]) == names
    bpe = record["variants"]["cnn_lstm_bpe"]["seeds"][0]
    assert bpe["description"]["tokenizer"]["kind"] == "bpe"
    assert {"accuracy", "f1"} <= bpe["metrics"].keys()


def test_bpe_tokenizer_reloads_and_splits_the_same_way(smoke_config, sample_dataset):
    record = run_experiment(variant(smoke_config, "cnn_lstm_bpe"), sample_dataset)
    run = record["variants"]["cnn_lstm_bpe"]["seeds"][0]
    folder = Path(record["path"]).parent / run["model_path"]
    first, second = load_classifier(folder, device="cpu"), load_classifier(folder, device="cpu")
    text = "Claim your fr33 pr1ze now"
    assert first.tokens(text) == second.tokens(text)
    pieces = [t for t, _ in first.tokens(text)]
    assert "claim" in pieces and any(p.startswith("##") for p in pieces)  # an unseen word splits into sub-words
    assert [round(float(p), 6) for p in first.predict_proba(record["test_set"]["texts"])] == run["test_probs"]


def test_tokens_mark_out_of_vocabulary_words(smoke_config, sample_dataset):
    record = run_experiment(variant(smoke_config, "cnn_lstm_word"), sample_dataset)
    run = record["variants"]["cnn_lstm_word"]["seeds"][0]
    model = load_classifier(Path(record["path"]).parent / run["model_path"], device="cpu")
    assert model.tokens("claim your zyxwvut") == [("claim", True), ("your", True), ("zyxwvut", False)]

"""Obfuscation: direct tests only for properties invisible from run_experiment; the rest goes through it."""
import pytest

from spamdet.obfuscation import TYPES, obfuscate
from spamdet.runner import run_experiment

TEXT = "Congratulations you won a free prize, call now to claim your cash reward"


def test_same_seed_gives_same_output():
    assert obfuscate(TEXT, TYPES, 0.5, seed=3) == obfuscate(TEXT, TYPES, 0.5, seed=3)


def test_different_seeds_usually_differ():
    outputs = {obfuscate(TEXT, TYPES, 0.5, seed=s) for s in range(5)}
    assert len(outputs) > 1


def test_strength_zero_leaves_text_unchanged():
    assert obfuscate(TEXT, TYPES, 0.0, seed=1) == TEXT


@pytest.mark.parametrize("kind", TYPES)
def test_each_type_changes_the_text_at_positive_strength(kind):
    assert obfuscate(TEXT, [kind], 0.3, seed=1) != TEXT


def test_examples_from_the_brief():
    assert obfuscate("free", ["leet"], 1.0, seed=0) == "fr33"
    assert obfuscate("free", ["separator"], 1.0, seed=0) in {"f.r.e.e", "f-r-e-e", "f*r*e*e", "f_r_e_e"}
    assert obfuscate("free", ["drop_vowels"], 1.0, seed=0) == "fr"


def test_strength_is_the_fraction_of_words_perturbed():
    words = "alpha bravo charlie delta echo foxtrot golf hotel india juliet".split()
    out = obfuscate(" ".join(words), ["separator"], 0.3, seed=2).split(" ")
    assert sum(a != b for a, b in zip(words, out)) == 3


def test_punctuation_and_spacing_survive():
    out = obfuscate("Call now!! Free, free.", ["leet"], 1.0, seed=0)
    assert out == "C4ll n0w!! Fr33, fr33."


def test_record_has_a_robustness_entry_per_strength(smoke_config, sample_dataset):
    config = {**smoke_config, "variants": smoke_config["variants"][:1],
              "obfuscation": {**smoke_config["obfuscation"], "strengths": [0.0, 0.25, 0.5]}}
    record = run_experiment(config, sample_dataset)
    robustness = record["variants"]["naive_bayes"]["seeds"][0]["robustness"]
    assert [r["strength"] for r in robustness] == [0.0, 0.25, 0.5]
    clean = record["variants"]["naive_bayes"]["seeds"][0]["metrics"]
    assert robustness[0]["metrics"]["f1"] == clean["f1"]  # strength 0 is the clean test set
    assert all({"accuracy", "f1", "recall"} <= r["metrics"].keys() for r in robustness)


def test_augmented_training_is_recorded_as_its_own_variant(smoke_config, sample_dataset):
    nb = smoke_config["variants"][0]
    augmented = {**nb, "name": "naive_bayes_aug", "augment": {"strength": 0.3, "copies": 1}}
    record = run_experiment({**smoke_config, "variants": [nb, augmented]}, sample_dataset)
    assert set(record["variants"]) == {"naive_bayes", "naive_bayes_aug"}
    assert record["config"]["variants"][1]["augment"]["strength"] == 0.3

"""Seam 1: run_experiment, the experiment API every face (CLI, notebook, dashboard) goes through."""
import json
from pathlib import Path

import pytest

from spamdet.classifiers import load_classifier
from spamdet.data import DatasetError, load_dataset
from spamdet.runner import run_experiment

SAMPLE_PATH = Path(__file__).parent / "data" / "sample_sms.tsv"


def only(config, *names):
    return {**config, "variants": [v for v in config["variants"] if v["name"] in names]}


def test_naive_bayes_run_writes_a_complete_results_record(smoke_config, sample_dataset):
    record = run_experiment(only(smoke_config, "naive_bayes"), sample_dataset)

    on_disk = json.loads(Path(record["path"]).read_text(encoding="utf-8"))
    assert on_disk["run_id"] == record["run_id"]
    assert on_disk["config"]["variants"][0]["name"] == "naive_bayes"
    assert {"python", "torch", "device"} <= on_disk["environment"].keys()
    run = on_disk["variants"]["naive_bayes"]["seeds"][0]
    assert {"accuracy", "precision", "recall", "f1"} <= run["metrics"].keys()
    assert run["metrics"]["accuracy"] > 0.8  # the sample is trivially separable
    assert (Path(record["path"]).parent / run["model_path"]).is_dir()


def test_same_seed_gives_same_metrics(smoke_config, sample_dataset):
    config = only(smoke_config, "naive_bayes")
    first = run_experiment(config, sample_dataset)
    second = run_experiment(config, sample_dataset)
    assert (first["variants"]["naive_bayes"]["seeds"][0]["metrics"]
            == second["variants"]["naive_bayes"]["seeds"][0]["metrics"])


def test_every_split_has_both_classes_and_duplicates_are_dropped(smoke_config, sample_dataset):
    record = run_experiment(only(smoke_config, "naive_bayes"), sample_dataset)
    stats = record["dataset"]
    assert stats["duplicates_removed"] == 1
    for split in ("train", "val", "test"):
        assert stats["splits"][split]["ham"] > 0
        assert stats["splits"][split]["spam"] > 0


def test_saved_model_reloads_with_identical_predictions(smoke_config, sample_dataset):
    record = run_experiment(only(smoke_config, "naive_bayes"), sample_dataset)
    run = record["variants"]["naive_bayes"]["seeds"][0]
    model = load_classifier(Path(record["path"]).parent / run["model_path"])
    reloaded = [round(float(p), 6) for p in model.predict_proba(record["test_set"]["texts"])]
    assert reloaded == run["test_probs"]


def test_missing_dataset_names_the_download_command(tmp_path):
    with pytest.raises(DatasetError, match="spamdet download"):
        load_dataset(tmp_path / "nope.tsv")


@pytest.mark.parametrize("content, problem", [
    ("ham\thello\nmaybe\tbuy now\nspam\twin cash\n", "label"),
    ("ham hello there no tab\n", "line 1"),
    ("ham\thello\nham\thi there\n", "both"),
])
def test_malformed_dataset_fails_with_a_clear_error(tmp_path, content, problem):
    path = tmp_path / "bad.tsv"
    path.write_text(content, encoding="utf-8")
    with pytest.raises(DatasetError, match=problem):
        load_dataset(path)


def test_duplicates_that_differ_only_in_case_or_spacing_are_dropped(smoke_config, tmp_path):
    from spamdet.data import deduplicate

    data = load_dataset(SAMPLE_PATH)
    texts = data.texts + ["  hey, ARE we still meeting   for lunch tomorrow at the cafe? "]
    import numpy as np
    extended = type(data)(texts, np.append(data.labels, 0))
    _, removed = deduplicate(extended)
    assert removed == 2  # the file's exact duplicate plus this re-cased, re-spaced copy

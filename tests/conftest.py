"""Shared fixtures: the checked-in sample dataset and a smoke config pointed at a temp folder, CPU only."""
from pathlib import Path

import pytest

from spamdet.config import load_config
from spamdet.data import load_dataset

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = Path(__file__).parent / "data" / "sample_sms.tsv"


@pytest.fixture
def sample_dataset():
    return load_dataset(SAMPLE)


@pytest.fixture
def smoke_config(tmp_path):
    """The shipped smoke config, aimed at the sample data and a temp output folder, forced to CPU."""
    return load_config(
        ROOT / "configs" / "smoke.toml",
        dataset_path=str(SAMPLE),
        output_dir=str(tmp_path / "results"),
        device="cpu",
    )


@pytest.fixture(scope="session")
def fixture_record(tmp_path_factory):
    """A real results record from the smoke config on the sample data: every variant, 2 seeds, 2 strengths."""
    from spamdet.runner import run_experiment

    config = load_config(ROOT / "configs" / "smoke.toml", dataset_path=str(SAMPLE), device="cpu",
                         output_dir=str(tmp_path_factory.mktemp("results")), seeds=[0, 1])
    for v in config["variants"]:
        if v["kind"] == "cnn_lstm":
            v["params"]["epochs"] = 2
    return run_experiment(config, load_dataset(SAMPLE), log=lambda *_: None)

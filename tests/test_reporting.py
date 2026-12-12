"""Reporting: a results record in, every table and figure file out, each naming its run."""
import csv
from pathlib import Path

import pytest

from spamdet.reporting import load_record, write_report

TABLES = ["comparison", "timings", "robustness", "hyperparameters"]
FIGURES = ["learning_curves", "roc_curves", "pr_curves", "confusion_matrices", "robustness", "dataset_stats"]


@pytest.fixture(scope="module")
def report(fixture_record, tmp_path_factory):
    """Rendering figures takes seconds, so the report is written once and shared."""
    out = tmp_path_factory.mktemp("report")
    return out, write_report(fixture_record["path"], out)


def test_report_writes_every_table_and_figure(report):
    out, written = report
    names = {p.relative_to(out).as_posix() for p in written}
    for t in TABLES:
        assert {f"tables/{t}.md", f"tables/{t}.csv", f"tables/{t}.tex"} <= names
    for f in FIGURES:
        assert {f"figures/{f}.png", f"figures/{f}.svg"} <= names
    assert all(p.stat().st_size > 0 for p in written)


def test_every_output_names_its_run(fixture_record, report):
    run_id = fixture_record["run_id"]
    _, written = report
    for p in written:
        if p.suffix in {".md", ".tex", ".svg"}:
            assert run_id in p.read_text(encoding="utf-8"), p
        elif p.suffix == ".csv":
            rows = list(csv.DictReader(p.open(encoding="utf-8")))
            assert rows and all(r["run_id"] == run_id for r in rows), p


def test_comparison_table_shows_mean_and_std_per_variant(fixture_record, report):
    out, _ = report
    md = (out / "tables" / "comparison.md").read_text(encoding="utf-8")
    for name in fixture_record["variants"]:
        assert name in md
    assert "±" in md


def test_a_results_folder_resolves_to_its_latest_run(fixture_record):
    results_dir = Path(fixture_record["path"]).parents[1]
    assert load_record(results_dir)["run_id"] == fixture_record["run_id"]


def test_latest_record_path_prefers_the_newest_full_run(tmp_path):
    import os
    import time

    from spamdet.reporting import latest_record_path

    assert latest_record_path(tmp_path) is None
    for i, run in enumerate(["full-1", "full-2", "smoke-3"]):
        (tmp_path / run).mkdir()
        path = tmp_path / run / "results.json"
        path.write_text("{}", encoding="utf-8")
        os.utime(path, (time.time() + i, time.time() + i))
    assert latest_record_path(tmp_path).parent.name == "full-2"
    assert latest_record_path(tmp_path, prefer=None).parent.name == "smoke-3"
    assert latest_record_path(tmp_path, prefer="sweep").parent.name == "smoke-3"  # no sweep run: newest of any

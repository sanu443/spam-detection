"""Seam 2: the Streamlit dashboard through AppTest, with fake classifiers and a fixture results record injected."""
import numpy as np
import pytest
from streamlit.testing.v1 import AppTest

from spamdet.dashboard import Services

SPAM_WORDS = {"free", "win", "won", "prize", "claim", "cash", "call", "urgent"}


class FakeClassifier:
    """Scores by the share of known spam words; its 'vocabulary' is the spam words plus a few ham words."""

    VOCAB = SPAM_WORDS | {"hey", "dinner", "tonight", "you", "are"}

    def __init__(self, bias=0.0):
        self.bias = bias

    def predict_proba(self, texts):
        out = []
        for t in texts:
            words = t.lower().split()
            out.append(min(1.0, self.bias + sum(w.strip("!.,?") in SPAM_WORDS for w in words) / max(len(words), 1) * 3))
        return np.array(out)

    def tokens(self, text):
        return [(w, w in self.VOCAB) for w in text.lower().split()]


def app(services):
    from spamdet.dashboard import render

    render(services)


def start(models=None, record=None) -> AppTest:
    services = Services(models=lambda: models or {}, record=lambda: record)
    return AppTest.from_function(app, kwargs={"services": services}, default_timeout=60).run()


MODELS = {"naive_bayes": FakeClassifier(), "cnn_lstm_word": FakeClassifier(0.1), "cnn_lstm_bpe": FakeClassifier(0.2)}


def scores(at):
    return {m.label: m.value for m in at.metric}


def test_a_typed_message_gets_one_probability_per_model():
    at = start(MODELS)
    at.text_area(key="message").input("WIN a FREE prize now, call to claim").run()
    assert not at.exception
    shown = scores(at)
    assert set(shown) == set(MODELS)
    assert all(v.endswith("% spam") for v in shown.values())


def test_presets_fill_the_message_box():
    at = start(MODELS)
    for option in ("Clear spam", "Clear ham", "Borderline", "Obfuscated spam"):
        at.selectbox(key="preset").select(option).run()
        assert at.text_area(key="message").value.strip(), option
    assert not at.exception


def test_missing_models_show_a_friendly_message_with_the_command():
    at = start(models={})
    assert not at.exception
    text = " ".join(w.value for w in at.warning)
    assert "spamdet run configs/full.toml" in text


def test_obfuscate_shows_the_perturbed_text_and_rescores_it():
    at = start(MODELS)
    at.text_area(key="message").input("Congratulations you won a free prize, call now to claim").run()
    at.slider(key="obf_strength").set_value(0.5)
    at.toggle(key="obfuscate").set_value(True).run()
    assert not at.exception
    perturbed = at.code[0].value
    assert perturbed != "Congratulations you won a free prize, call now to claim"
    assert {f"{name} (obfuscated)" for name in MODELS} <= set(scores(at))


def test_tokenizer_view_marks_out_of_vocabulary_tokens():
    at = start(MODELS)
    at.text_area(key="message").input("hey zyxw").run()
    lines = [m.value for m in at.markdown if m.value.startswith("**naive_bayes**:")]
    assert lines == ["**naive_bayes**: `hey` :red-background[`zyxw`]"]


def test_results_page_renders_the_tables(fixture_record):
    at = start(MODELS, record=fixture_record)
    at.sidebar.radio(key="page").set_value("Results").run()
    assert not at.exception
    assert len(at.table) == 4
    assert fixture_record["run_id"] in " ".join(c.value for c in at.caption)
    comparison = at.table[0].value
    assert set(comparison.index) == set(fixture_record["variants"])


def test_missing_results_show_a_friendly_message():
    at = start(MODELS, record=None)
    at.sidebar.radio(key="page").set_value("Results").run()
    assert not at.exception
    assert "spamdet run configs/full.toml" in " ".join(w.value for w in at.warning)


def test_default_services_load_the_latest_runs_real_models(fixture_record):
    from pathlib import Path

    from spamdet.dashboard import default_services

    services = default_services(Path(fixture_record["path"]).parents[1])
    at = AppTest.from_function(app, kwargs={"services": services}, default_timeout=60).run()
    assert not at.exception
    assert set(scores(at)) == set(fixture_record["variants"])


def test_the_real_entry_script_runs_on_a_saved_run(fixture_record, monkeypatch):
    # Runs the file `spamdet dashboard` starts, so script-path problems (e.g. a package module shadowing a
    # library once the script's folder is on sys.path) show up here and not in front of the professor.
    from pathlib import Path

    from spamdet.cli import DASHBOARD_SCRIPT

    monkeypatch.setenv("SPAMDET_RESULTS", str(Path(fixture_record["path"]).parents[1]))
    at = AppTest.from_file(str(DASHBOARD_SCRIPT), default_timeout=60).run()
    assert not at.exception
    assert set(scores(at)) == set(fixture_record["variants"])


def test_a_model_that_fails_to_load_shows_an_error_not_a_stack_trace():
    def broken():
        raise OSError("model.pt is truncated")

    at = AppTest.from_function(app, kwargs={"services": Services(models=broken, record=lambda: None)},
                               default_timeout=60).run()
    assert not at.exception
    assert "model.pt is truncated" in at.error[0].value

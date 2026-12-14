"""The Streamlit demo dashboard: "Try a message" and "Results" pages over the package.

``render(services)`` draws the whole app. ``Services`` is the injection point: it says how to get the trained
models and the results record, so tests pass fakes while ``default_services()`` loads the latest run from
``results/``. Started by ``uv run spamdet dashboard`` (which runs ``spamdet/app.py`` under Streamlit).
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import streamlit as st

from .evaluation import THRESHOLD
from .obfuscation import TYPES, obfuscate

RUN_COMMAND = "uv run spamdet run configs/full.toml --report"
MISSING_MODELS = (f"No trained models found. Train them first with `{RUN_COMMAND}` "
                  "(or `uv run spamdet run configs/smoke.toml` for a quick check), then reload this page.")
MISSING_RESULTS = f"No experiment results yet. Run `{RUN_COMMAND}`, then reload this page."

PRESETS = {
    "Clear spam": "WINNER!! You have been selected to receive a £900 cash prize. To claim call 09061701461 now. "
                  "Claim code KL341, valid 12 hours only.",
    "Clear ham": "Hey, are you still coming over for dinner tonight? I'm making pasta, bring the dessert :)",
    "Borderline": "Your parcel could not be delivered today. Please call us back to arrange a new delivery time.",
    "Obfuscated spam": "C0ngr4tulati0ns! U h4ve w0n a FR33 pr1ze. Ca11 n0w to c.l.a.i.m ur £1000 c4sh",
}
OWN = "(type your own)"
PAGES = ("Try a message", "Results")


@dataclass
class Services:
    models: Callable[[], dict]  # name -> classifier (predict_proba, tokens); {} when none are trained
    record: Callable[[], dict | None]  # the latest results record, or None


def default_services(results_dir: str | Path = "results") -> Services:
    """Load the newest full run under ``results_dir`` (else the newest run of any config); the models (first
    seed of each variant) are cached per run."""
    from .reporting import latest_record_path, load_record

    def latest_path() -> str | None:
        found = latest_record_path(results_dir)
        return str(found) if found else None

    @st.cache_resource(show_spinner="Loading models…")
    def models_for(path: str) -> dict:
        from .classifiers import load_classifier

        record = load_record(path)
        models = {}
        for name, variant in record["variants"].items():
            folder = Path(path).parent / variant["seeds"][0]["model_path"]
            if folder.is_dir():
                models[name] = load_classifier(folder, device="cpu")  # CPU: instant per message, no CUDA start-up
        return models

    @st.cache_data(show_spinner=False)
    def record_for(path: str) -> dict:
        return load_record(path)

    def models():
        path = latest_path()
        return models_for(path) if path else {}

    def record():
        path = latest_path()
        return record_for(path) if path else None

    return Services(models=models, record=record)


def render(services: Services) -> None:
    st.set_page_config(page_title="SMS spam detection", layout="wide")
    st.sidebar.title("SMS spam detection")
    page = st.sidebar.radio("Page", PAGES, key="page")
    st.sidebar.caption("CNN-LSTM (word and BPE tokens) vs. Naive Bayes, Deep Learning project 4.6")
    if page == PAGES[0]:
        try_page(services)
    else:
        results_page(services)


FAILED = object()


def _load(get, what: str):
    """Call a loader; on failure show the reason and the fix instead of a stack trace, and return FAILED."""
    try:
        return get()
    except Exception as e:  # noqa: BLE001 - anything here would otherwise be a stack trace in the demo
        st.error(f"Couldn't load {what}: {e}. Re-create them with `{RUN_COMMAND}`.")
        return FAILED


# ---------------------------------------------------------------- Try a message

def _apply_preset():
    preset = st.session_state["preset"]
    if preset in PRESETS:
        st.session_state["message"] = PRESETS[preset]


SCORE_COLUMNS = 3


def _verdict(p: float) -> str:
    return "**SPAM**" if p >= THRESHOLD else "ham"


def _show_scores(models: dict, text: str, baseline: dict | None = None, suffix: str = "") -> dict:
    probs = {name: float(model.predict_proba([text])[0]) for name, model in models.items()}
    items = list(probs.items())
    # At most SCORE_COLUMNS per row: six side by side truncate the values on a laptop or projector screen.
    for start in range(0, len(items), SCORE_COLUMNS):
        for col, (name, p) in zip(st.columns(SCORE_COLUMNS), items[start:start + SCORE_COLUMNS]):
            delta = None
            if baseline is not None:
                delta = f"{(p - baseline[name]) * 100:+.1f} pts"
            col.metric(f"{name}{suffix}", f"{p:.1%}", delta=delta, delta_color="inverse")
            col.markdown(_verdict(p))
    return probs


def _token_markdown(tokens: list[tuple[str, bool]]) -> str:
    parts = []
    for token, known in tokens:
        shown = token.replace("`", "'").replace("[", "").replace("]", "")
        parts.append(f"`{shown}`" if known else f":red-background[`{shown}`]")
    return " ".join(parts) if parts else "_(no tokens)_"


def _show_tokens(models: dict, text: str) -> None:
    for name, model in models.items():
        st.markdown(f"**{name}**: {_token_markdown(model.tokens(text))}")


def try_page(services: Services) -> None:
    st.header("Try a message")
    models = _load(services.models, "the trained models")
    if models is FAILED:
        return
    if not models:
        st.warning(MISSING_MODELS)
        return
    st.session_state.setdefault("message", PRESETS["Clear spam"])
    st.selectbox("Example message", [OWN, *PRESETS], key="preset", on_change=_apply_preset)
    message = st.text_area("SMS message", key="message", height=100)
    if not message.strip():
        st.info("Type or paste an SMS above.")
        return

    st.subheader("Spam probability per model")
    clean = _show_scores(models, message)

    st.subheader("Obfuscate")
    st.caption("Hide words the way spammers do, then score the perturbed message again.")
    c1, c2, c3 = st.columns([3, 2, 1])
    types = c1.multiselect("Perturbation types", list(TYPES), default=list(TYPES), key="obf_types")
    strength = c2.slider("Strength (fraction of words)", 0.0, 1.0, 0.3, 0.05, key="obf_strength")
    seed = c3.number_input("Seed", 0, 10_000, 0, key="obf_seed")
    perturbed = None
    if st.toggle("Obfuscate the message", key="obfuscate"):
        if not types:
            st.info("Pick at least one perturbation type.")
        else:
            perturbed = obfuscate(message, types, strength, int(seed))
            st.text("Obfuscated message:")
            st.code(perturbed, language=None, wrap_lines=True)
            _show_scores(models, perturbed, baseline=clean, suffix=" (obfuscated)")

    st.subheader("How each model tokenizes the message")
    st.caption("Grey: known token. Red: out of vocabulary (word models) or unknown character (BPE).")
    _show_tokens(models, message)
    if perturbed is not None:
        st.markdown("_Obfuscated message:_")
        _show_tokens(models, perturbed)


# ---------------------------------------------------------------- Results

def results_page(services: Services) -> None:
    from . import reporting

    st.header("Results")
    record = _load(services.record, "the results record")
    if record is FAILED:
        return
    if not record:
        st.warning(MISSING_RESULTS)
        return
    env = record["environment"]
    st.caption(f"Run `{record['run_id']}` · created {record['created']} · device {env['device']}"
               f"{' (' + env['gpu'] + ')' if env.get('gpu') else ''} · seeds {record['config']['seeds']} · "
               f"{record['dataset']['messages']} messages after removing {record['dataset']['duplicates_removed']} "
               "duplicates")
    for name, (fn, caption) in reporting.TABLES.items():
        st.subheader(caption)
        st.table(fn(record).set_index("Variant"))
    st.subheader("Figures")
    left, right = st.columns(2)
    for i, (name, fn) in enumerate(reporting.FIGURES.items()):
        (left if i % 2 == 0 else right).pyplot(fn(record))

"""Experiment configs: TOML files resolved into plain dicts with every default filled in.

The resolved dict is what the runner uses and what the results record embeds, so a record always shows
the exact settings behind its numbers.
"""
from __future__ import annotations

import copy
import tomllib
from pathlib import Path

DEFAULTS = {
    "name": "experiment",
    "dataset_path": "data/SMSSpamCollection",
    "output_dir": "results",
    "seeds": [0],
    "split_seed": 42,  # the split is fixed and shared by every variant and seed
    "split": {"val": 0.1, "test": 0.2},
    "subsample": None,  # keep at most this many messages (stratified), for smoke runs
    "device": "auto",  # auto | cpu | cuda
    "obfuscation": {
        "types": ["swap", "leet", "separator", "drop_vowels", "homoglyph"],
        "strengths": [],
        "seed": 1234,
    },
    "misclassified_limit": 200,  # per run, most confident mistakes first
    "variants": [],
}

KINDS = {"naive_bayes", "cnn_lstm"}


class ConfigError(ValueError):
    pass


def load_config(path: str | Path, **overrides) -> dict:
    """Read a TOML config, apply top-level overrides (e.g. ``device="cpu"``) and resolve it."""
    with open(path, "rb") as f:
        raw = tomllib.load(f)
    raw.update({k: v for k, v in overrides.items() if v is not None})
    return resolve_config(raw)


def resolve_config(raw: dict) -> dict:
    config = copy.deepcopy(DEFAULTS)
    for key, value in raw.items():
        if key not in DEFAULTS:
            raise ConfigError(f"Unknown config key {key!r}. Known keys: {', '.join(DEFAULTS)}")
        if isinstance(DEFAULTS[key], dict):
            config[key] = {**DEFAULTS[key], **value}
        else:
            config[key] = copy.deepcopy(value)

    if not config["variants"]:
        raise ConfigError("The config declares no [[variants]].")
    names = [v.get("name") for v in config["variants"]]
    if len(set(names)) != len(names) or None in names:
        raise ConfigError(f"Every variant needs a unique name, got {names}.")
    for variant in config["variants"]:
        if variant.get("kind") not in KINDS:
            raise ConfigError(f"Variant {variant['name']!r}: kind must be one of {sorted(KINDS)}.")
        variant.setdefault("params", {})
        if variant["kind"] == "cnn_lstm":
            variant.setdefault("tokenizer", {"kind": "word"})
    if config["device"] not in {"auto", "cpu", "cuda"}:
        raise ConfigError("device must be auto, cpu or cuda.")
    config["seeds"] = [int(s) for s in config["seeds"]]
    if not config["seeds"]:
        raise ConfigError("seeds must list at least one seed.")
    return config


def select_variants(config: dict, names: list[str]) -> dict:
    """A copy of the config that runs only the named variants (the CLI's ``--variant``)."""
    known = {v["name"] for v in config["variants"]}
    missing = set(names) - known
    if missing:
        raise ConfigError(f"No variant named {sorted(missing)}; the config has {sorted(known)}.")
    return {**config, "variants": [v for v in config["variants"] if v["name"] in names]}

"""The shared classifier interface, the Naive Bayes baseline, and the factory and loader for every kind.

Every model, deep or classic, is used the same way, and callers only ever pass lists of strings:

    model = build_classifier(variant, seed=0, device="cpu")
    model.fit(train, val, log=print)   # SmsDataset splits; log gets progress lines (per epoch for deep models)
    probs = model.predict_proba(texts) # numpy array of P(spam)
    model.save(folder); load_classifier(folder)

A saved model is a folder holding ``classifier.json`` (kind, params, seed) plus the kind's own files.
"""
from __future__ import annotations

import json
from abc import ABC, abstractmethod
from pathlib import Path

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.naive_bayes import MultinomialNB

from .data import SmsDataset

META_FILE = "classifier.json"


class Classifier(ABC):
    kind: str

    def __init__(self, params: dict | None = None, seed: int = 0):
        self.params = dict(params or {})
        self.seed = seed
        self.history: list[dict] = []  # per-epoch metrics; empty for models trained in one step

    @abstractmethod
    def fit(self, train: SmsDataset, val: SmsDataset, log=None, on_epoch=None) -> None:
        """``on_epoch(history_entry)`` is called after each epoch by models that train in epochs; returning
        False stops the training there."""

    @abstractmethod
    def predict_proba(self, texts: list[str]) -> np.ndarray:
        """P(spam) for each text."""

    @abstractmethod
    def tokens(self, text: str) -> list[tuple[str, bool]]:
        """How the model's tokenizer splits ``text``: (token, known) pairs; known=False marks out-of-vocabulary."""

    def describe(self) -> dict:
        return {"kind": self.kind, "params": self.params, "seed": self.seed}

    def save(self, folder: str | Path) -> Path:
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        (folder / META_FILE).write_text(json.dumps(self.describe(), indent=2), encoding="utf-8")
        self._save_files(folder)
        return folder

    @abstractmethod
    def _save_files(self, folder: Path) -> None: ...

    @classmethod
    @abstractmethod
    def _load_files(cls, folder: Path, meta: dict) -> Classifier: ...


class NaiveBayesClassifier(Classifier):
    """TF-IDF features (word unigrams and bigrams by default) into Multinomial Naive Bayes."""

    kind = "naive_bayes"
    DEFAULTS = {"alpha": 0.1, "ngram_max": 2, "min_df": 1, "max_features": None, "sublinear_tf": True}

    def __init__(self, params=None, seed=0):
        super().__init__({**self.DEFAULTS, **(params or {})}, seed)
        p = self.params
        self.vectorizer = TfidfVectorizer(lowercase=True, ngram_range=(1, p["ngram_max"]), min_df=p["min_df"],
                                          max_features=p["max_features"], sublinear_tf=p["sublinear_tf"])
        self.model = MultinomialNB(alpha=p["alpha"])

    def fit(self, train, val, log=None, on_epoch=None):  # one closed-form step: no validation use, no epochs
        self.model.fit(self.vectorizer.fit_transform(train.texts), train.labels)

    def predict_proba(self, texts):
        return self.model.predict_proba(self.vectorizer.transform(list(texts)))[:, 1]

    def tokens(self, text):
        analyzer = self.vectorizer.build_analyzer()
        vocab = self.vectorizer.vocabulary_
        return [(t, t in vocab) for t in analyzer(text) if " " not in t]  # unigrams only, for display

    def _save_files(self, folder):
        joblib.dump({"vectorizer": self.vectorizer, "model": self.model}, folder / "model.joblib")

    @classmethod
    def _load_files(cls, folder, meta):
        obj = cls(meta["params"], meta["seed"])
        parts = joblib.load(folder / "model.joblib")
        obj.vectorizer, obj.model = parts["vectorizer"], parts["model"]
        return obj


def _class_for(kind: str) -> type[Classifier]:
    if kind == "cnn_lstm":
        from .cnn_lstm import CnnLstmClassifier  # imports torch, so only when a deep model is needed

        return CnnLstmClassifier
    if kind == NaiveBayesClassifier.kind:
        return NaiveBayesClassifier
    raise ValueError(f"Unknown classifier kind {kind!r}.")


def build_classifier(variant: dict, seed: int, device: str = "auto") -> Classifier:
    """An untrained classifier for one config variant."""
    cls = _class_for(variant["kind"])
    if variant["kind"] == "cnn_lstm":
        return cls(variant["params"], seed, tokenizer_config=variant["tokenizer"], device=device)
    return cls(variant["params"], seed)


def load_classifier(folder: str | Path, device: str = "auto") -> Classifier:
    folder = Path(folder)
    meta_path = folder / META_FILE
    if not meta_path.is_file():
        raise FileNotFoundError(f"No saved classifier in {folder} (missing {META_FILE}).")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    cls = _class_for(meta["kind"])
    if meta["kind"] == "cnn_lstm":
        return cls._load_files(folder, meta, device=device)
    return cls._load_files(folder, meta)

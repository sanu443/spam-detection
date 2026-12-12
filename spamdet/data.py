"""The SMS Spam Collection: loading, validation, the duplicate policy, the stratified split and statistics.

Accepted files:
- UCI ``SMSSpamCollection``: one message per line, ``ham<TAB>text`` or ``spam<TAB>text``, no header.
- Kaggle ``spam.csv``: columns ``v1`` (label) and ``v2`` (text), latin-1 encoded.

Duplicate policy: messages are compared case-insensitively with runs of whitespace collapsed; only the
first copy is kept, before splitting, so the same text can never sit in both train and test.
"""
from __future__ import annotations

import csv
import io
import re
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from sklearn.model_selection import train_test_split

LABELS = {"ham": 0, "spam": 1}
UCI_URL = "https://archive.ics.uci.edu/static/public/228/sms+spam+collection.zip"
DOWNLOAD_HINT = "Run `uv run spamdet download` (or see README, 'Dataset') to fetch it."
MIN_MESSAGES = 10


class DatasetError(ValueError):
    pass


@dataclass
class SmsDataset:
    texts: list[str]
    labels: np.ndarray  # 1 = spam, 0 = ham

    def __len__(self):
        return len(self.texts)

    def subset(self, idx) -> SmsDataset:
        return SmsDataset([self.texts[i] for i in idx], self.labels[np.asarray(idx, dtype=int)])

    def counts(self) -> dict:
        spam = int(self.labels.sum())
        return {"ham": len(self) - spam, "spam": spam, "spam_ratio": round(spam / max(len(self), 1), 4)}


@dataclass
class Splits:
    train: SmsDataset
    val: SmsDataset
    test: SmsDataset
    duplicates_removed: int
    subsampled_from: int | None = None


def _read_text(path: Path) -> str:
    raw = path.read_bytes()
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("latin-1")


def load_dataset(path: str | Path) -> SmsDataset:
    """Load and validate the dataset; raise DatasetError with a clear message if it's missing or malformed."""
    path = Path(path)
    if not path.is_file():
        raise DatasetError(f"Dataset not found at {path}. {DOWNLOAD_HINT}")
    text = _read_text(path)
    rows = _parse_kaggle_csv(text, path) if path.suffix.lower() == ".csv" else _parse_tsv(text, path)

    if not rows:
        raise DatasetError(f"{path}: the file holds no messages.")
    labels = np.array([LABELS[label] for label, _ in rows], dtype=np.int64)
    if labels.min() == labels.max():
        raise DatasetError(f"{path}: every message has the same label; the file needs both ham and spam.")
    if len(rows) < MIN_MESSAGES:
        raise DatasetError(f"{path}: only {len(rows)} messages; expected the SMS Spam Collection (~5,500).")
    return SmsDataset([t for _, t in rows], labels)


def _check_label(label: str, where: str) -> str:
    label = label.strip().lower()
    if label not in LABELS:
        raise DatasetError(f"{where}: unknown label {label!r}; expected 'ham' or 'spam'.")
    return label


def _parse_tsv(text: str, path: Path) -> list[tuple[str, str]]:
    rows = []
    for n, line in enumerate(text.splitlines(), start=1):
        if not line.strip():
            continue
        if "\t" not in line:
            raise DatasetError(f"{path}, line {n}: expected 'ham<TAB>message' or 'spam<TAB>message'.")
        label, message = line.split("\t", 1)
        rows.append((_check_label(label, f"{path}, line {n}"), message))
    return rows


def _parse_kaggle_csv(text: str, path: Path) -> list[tuple[str, str]]:
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or not {"v1", "v2"} <= set(reader.fieldnames):
        raise DatasetError(f"{path}: expected the Kaggle columns 'v1' (label) and 'v2' (text).")
    return [(_check_label(r["v1"] or "", f"{path}, row {n}"), r["v2"] or "")
            for n, r in enumerate(reader, start=2)]


def deduplicate(dataset: SmsDataset) -> tuple[SmsDataset, int]:
    seen, keep = set(), []
    for i, text in enumerate(dataset.texts):
        key = " ".join(text.lower().split())
        if key not in seen:
            seen.add(key)
            keep.append(i)
    return dataset.subset(keep), len(dataset) - len(keep)


def split_dataset(dataset: SmsDataset, val: float, test: float, seed: int,
                  subsample: int | None = None) -> Splits:
    """Deduplicate, optionally subsample (stratified), then split train/val/test stratified by label."""
    data, removed = deduplicate(dataset)
    original = None
    if subsample and subsample < len(data):
        original = len(data)
        idx, _ = train_test_split(np.arange(len(data)), train_size=subsample,
                                  stratify=data.labels, random_state=seed)
        data = data.subset(sorted(idx))
    idx = np.arange(len(data))
    rest, test_idx = train_test_split(idx, test_size=test, stratify=data.labels, random_state=seed)
    train_idx, val_idx = train_test_split(rest, test_size=val / (1 - test),
                                          stratify=data.labels[rest], random_state=seed)
    splits = Splits(data.subset(train_idx), data.subset(val_idx), data.subset(test_idx), removed, original)
    for name in ("train", "val", "test"):
        part = getattr(splits, name)
        if part.labels.min() == part.labels.max():
            raise DatasetError(f"The {name} split has only one class; the dataset is too small to split.")
    return splits


WORD_RE = re.compile(r"\w+")


def dataset_stats(splits: Splits) -> dict:
    """Class balance per split, message-length distribution per class and vocabulary size."""
    everything = SmsDataset(splits.train.texts + splits.val.texts + splits.test.texts,
                            np.concatenate([splits.train.labels, splits.val.labels, splits.test.labels]))
    words = [len(WORD_RE.findall(t)) for t in everything.texts]
    chars = [len(t) for t in everything.texts]

    def describe(values):
        v = np.asarray(values)
        return {"mean": round(float(v.mean()), 2), "min": int(v.min()),
                **{f"p{q}": float(np.percentile(v, q)) for q in (25, 50, 75, 95)}, "max": int(v.max())}

    length = {}
    for name, label in LABELS.items():
        mask = everything.labels == label
        length[name] = {"words": describe(np.asarray(words)[mask]), "chars": describe(np.asarray(chars)[mask])}
    edges = list(range(0, int(np.percentile(words, 99)) + 6, 5))
    histogram = {"bin_edges_words": edges}
    for name, label in LABELS.items():
        counts, _ = np.histogram(np.asarray(words)[everything.labels == label], bins=edges)
        histogram[name] = counts.tolist()

    def vocab(texts):
        return len({w for t in texts for w in WORD_RE.findall(t.lower())})

    return {
        "messages": len(everything),
        "duplicates_removed": splits.duplicates_removed,
        "subsampled_from": splits.subsampled_from,
        "splits": {name: getattr(splits, name).counts() | {"messages": len(getattr(splits, name))}
                   for name in ("train", "val", "test")},
        "length": length,
        "length_histogram": histogram,
        "vocabulary_size": {"train": vocab(splits.train.texts), "all": vocab(everything.texts)},
    }


def download_dataset(dest: str | Path = "data") -> Path:
    """Download the UCI SMS Spam Collection zip and extract ``SMSSpamCollection`` into ``dest``."""
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(UCI_URL, timeout=60) as response:
        archive = zipfile.ZipFile(io.BytesIO(response.read()))
    target = dest / "SMSSpamCollection"
    target.write_bytes(archive.read("SMSSpamCollection"))
    return target

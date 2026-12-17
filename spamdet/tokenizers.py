"""Tokenizers for the CNN-LSTM: word-level (like the Keras tutorial) and BPE sub-words. Same interface:

    tok = make_tokenizer({"kind": "word", "vocab_size": 5000})
    tok.fit(train_texts)            # training split only; also fixes max_len from a length percentile
    ids = tok.encode(texts)         # int64 array (n, max_len): pre-padded with 0, truncated at the end
    tok.split(text)                 # [(token, known)], known=False for out-of-vocabulary hits
    tok.pieces(text)                # [(token, id, start, end)]: where each token sits in the original text
    tok.to_dict() / tokenizer_from_dict(d)   # JSON-safe save/load

Id 0 is padding and id 1 the unknown token in both.
"""
from __future__ import annotations

import re
from abc import ABC, abstractmethod
from collections import Counter

import numpy as np

PAD_ID, UNK_ID = 0, 1
WORD_RE = re.compile(r"\w+")


class Tokenizer(ABC):
    kind: str
    DEFAULTS: dict = {}

    def __init__(self, config: dict | None = None):
        self.config = {**self.DEFAULTS, **(config or {})}
        self.config["kind"] = self.kind
        self.max_len: int | None = self.config.get("max_len")

    @abstractmethod
    def _fit_vocab(self, texts: list[str]) -> None: ...

    @abstractmethod
    def ids(self, text: str) -> list[int]:
        """Unpadded token ids for one text."""

    @abstractmethod
    def split(self, text: str) -> list[tuple[str, bool]]: ...

    @abstractmethod
    def pieces(self, text: str) -> list[tuple[str, int, int, int]]:
        """(token, id, start, end) per token, unpadded and untruncated; ``text[start:end]`` is what it covers."""

    @property
    @abstractmethod
    def vocab_size(self) -> int: ...

    def fit(self, texts: list[str]) -> Tokenizer:
        self._fit_vocab(texts)
        if not self.max_len:
            lengths = [len(self.ids(t)) for t in texts]
            self.max_len = max(8, int(np.ceil(np.percentile(lengths, self.config["max_len_percentile"]))))
        return self

    def encode(self, texts: list[str]) -> np.ndarray:
        out = np.full((len(texts), self.max_len), PAD_ID, dtype=np.int64)
        for row, text in enumerate(texts):
            ids = self.ids(text)[: self.max_len]
            if ids:
                out[row, self.max_len - len(ids):] = ids
        return out

    def to_dict(self) -> dict:
        return {"config": self.config, "max_len": self.max_len, "state": self._state()}

    @abstractmethod
    def _state(self): ...

    @abstractmethod
    def _restore(self, state) -> None: ...


class WordTokenizer(Tokenizer):
    """Lower-cased ``\\w+`` words; the ``vocab_size - 2`` most frequent training words get ids, the rest are OOV."""

    kind = "word"
    DEFAULTS = {"vocab_size": 5000, "max_len_percentile": 95, "max_len": None}

    def __init__(self, config=None):
        super().__init__(config)
        self.vocab: dict[str, int] = {}

    @staticmethod
    def words(text: str) -> list[str]:
        return WORD_RE.findall(text.lower())

    def _fit_vocab(self, texts):
        counts = Counter(w for t in texts for w in self.words(t))
        ranked = sorted(counts, key=lambda w: (-counts[w], w))[: self.config["vocab_size"] - 2]
        self.vocab = {w: i + 2 for i, w in enumerate(ranked)}

    def ids(self, text):
        return [self.vocab.get(w, UNK_ID) for w in self.words(text)]

    def split(self, text):
        return [(w, w in self.vocab) for w in self.words(text)]

    def pieces(self, text):
        out = []
        for m in WORD_RE.finditer(text):
            word = m.group().lower()
            out.append((word, self.vocab.get(word, UNK_ID), m.start(), m.end()))
        return out

    @property
    def vocab_size(self):
        return len(self.vocab) + 2

    def _state(self):
        return self.vocab

    def _restore(self, state):
        self.vocab = dict(state)


class BpeTokenizer(Tokenizer):
    """Byte-pair encoding trained from scratch on the training split only, run by Hugging Face ``tokenizers``.

    Text is NFKC-normalised and lower-cased, pre-split on whitespace and punctuation; word-internal pieces
    carry a ``##`` prefix. Characters never seen in training become ``[UNK]``.

    The merges are learned by ``train_bpe_merges`` here rather than by ``tokenizers.trainers.BpeTrainer``:
    that trainer breaks ties between equally frequent pairs in hash-map order, so it learns a slightly
    different vocabulary on every run, which would break "same seed, same metrics". The learned merges are
    loaded into a ``tokenizers`` BPE model, which does the encoding, splitting and saving.
    """

    kind = "bpe"
    DEFAULTS = {"vocab_size": 4000, "min_frequency": 2, "max_len_percentile": 95, "max_len": None}

    def __init__(self, config=None):
        super().__init__(config)
        self._tok = None

    @staticmethod
    def _pipeline():
        from tokenizers import normalizers, pre_tokenizers

        return (normalizers.Sequence([normalizers.NFKC(), normalizers.Lowercase()]),
                pre_tokenizers.Whitespace())

    def _fit_vocab(self, texts):
        from tokenizers import Tokenizer as HfTokenizer
        from tokenizers import models

        normalizer, pre_tokenizer = self._pipeline()
        words = Counter(w for t in texts for w, _ in pre_tokenizer.pre_tokenize_str(normalizer.normalize_str(t)))
        vocab, merges = train_bpe_merges(words, self.config["vocab_size"], self.config["min_frequency"])
        tok = HfTokenizer(models.BPE(vocab=vocab, merges=merges, unk_token="[UNK]",
                                     continuing_subword_prefix=PREFIX))
        tok.normalizer, tok.pre_tokenizer = normalizer, pre_tokenizer
        self._tok = tok

    def ids(self, text):
        return self._tok.encode(text).ids

    def split(self, text):
        return [(t, t != "[UNK]") for t in self._tok.encode(text).tokens]

    def pieces(self, text):
        enc = self._tok.encode(text)
        return [(t, i, a, b) for t, i, (a, b) in zip(enc.tokens, enc.ids, enc.offsets)]

    def merges(self) -> list[tuple[str, str]]:
        """The learned merges in the order they were learned (rank 0 first)."""
        import json

        return [tuple(pair) for pair in json.loads(self._tok.to_str())["model"]["merges"]]

    def pre_tokenize(self, text: str) -> list[tuple[str, tuple[int, int]]]:
        """The normalised words BPE runs on, with their spans in ``text``."""
        return self._tok.pre_tokenizer.pre_tokenize_str(self._tok.normalizer.normalize_str(text))

    def token_id(self, token: str) -> int | None:
        return self._tok.token_to_id(token)

    @property
    def vocab_size(self):
        return self._tok.get_vocab_size()

    def _state(self):
        return self._tok.to_str()

    def _restore(self, state):
        from tokenizers import Tokenizer as HfTokenizer

        self._tok = HfTokenizer.from_str(state)


PREFIX = "##"


def train_bpe_merges(words: Counter, vocab_size: int, min_frequency: int = 2):
    """Learn BPE merges from word counts, deterministically: ties go to the alphabetically smallest pair.

    Returns ``(vocab, merges)`` in the form ``tokenizers.models.BPE`` takes: ids 0 and 1 are ``[PAD]`` and
    ``[UNK]``, then every character seen (``##``-prefixed inside a word), then one token per merge.
    """
    import heapq

    def merged(a, b):
        return a + b[len(PREFIX):]

    seqs = [[w[0]] + [PREFIX + ch for ch in w[1:]] for w in words]
    freqs = list(words.values())
    vocab = {"[PAD]": PAD_ID, "[UNK]": UNK_ID}
    for symbol in sorted({s for seq in seqs for s in seq}):
        vocab[symbol] = len(vocab)

    pair_counts: Counter = Counter()
    where: dict[tuple, set] = {}
    for i, seq in enumerate(seqs):
        for pair in zip(seq, seq[1:]):
            pair_counts[pair] += freqs[i]
            where.setdefault(pair, set()).add(i)
    heap = [(-c, pair) for pair, c in pair_counts.items()]
    heapq.heapify(heap)

    merges = []
    while len(vocab) < vocab_size and heap:
        neg, pair = heapq.heappop(heap)
        if pair_counts.get(pair, 0) != -neg:
            continue  # stale heap entry
        if -neg < min_frequency:
            break
        a, b = pair
        new = merged(a, b)
        merges.append(pair)
        if new not in vocab:
            vocab[new] = len(vocab)
        changed = set()
        for i in sorted(where.pop(pair, ())):
            seq, f = seqs[i], freqs[i]
            for p in zip(seq, seq[1:]):
                pair_counts[p] -= f
                changed.add(p)
            out, j = [], 0
            while j < len(seq):
                if j + 1 < len(seq) and seq[j] == a and seq[j + 1] == b:
                    out.append(new)
                    j += 2
                else:
                    out.append(seq[j])
                    j += 1
            seqs[i] = out
            for p in zip(out, out[1:]):
                pair_counts[p] += f
                where.setdefault(p, set()).add(i)
                changed.add(p)
        for p in changed:
            if pair_counts[p] > 0:
                heapq.heappush(heap, (-pair_counts[p], p))
            else:
                pair_counts.pop(p, None)
    return vocab, merges


KINDS = {WordTokenizer.kind: WordTokenizer, BpeTokenizer.kind: BpeTokenizer}


def make_tokenizer(config: dict) -> Tokenizer:
    kind = config.get("kind", "word")
    if kind not in KINDS:
        raise ValueError(f"Unknown tokenizer kind {kind!r}; expected one of {sorted(KINDS)}.")
    return KINDS[kind](config)


def tokenizer_from_dict(d: dict) -> Tokenizer:
    tok = make_tokenizer(d["config"])
    tok.max_len = d["max_len"]
    tok._restore(d["state"])
    return tok

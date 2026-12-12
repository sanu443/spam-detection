"""Seeded obfuscation that imitates how spammers hide words: a pure function of (text, types, strength, seed).

``strength`` is the fraction of words perturbed (alphabetic words of 2+ letters; numbers, punctuation and
spacing are left alone). Each chosen word gets one perturbation type picked at random from ``types``; if
that type can't change the word (e.g. no vowels to drop), the other types are tried.

Types: ``swap`` (two adjacent inner letters), ``leet`` ("free" → "fr33"), ``separator`` ("f.r.e.e"),
``drop_vowels`` ("free" → "fr", the first letter is kept) and ``homoglyph`` (Latin letters replaced by
Cyrillic look-alikes such as "о" for "o").
"""
from __future__ import annotations

import random
import re

TYPES = ("swap", "leet", "separator", "drop_vowels", "homoglyph")
WORD_RE = re.compile(r"[A-Za-z]{2,}")
LEET = str.maketrans("aeiostAEIOST", "431057431057")
SEPARATORS = (".", "-", "*", "_")
HOMOGLYPHS = {"a": "а", "c": "с", "e": "е", "i": "і", "o": "о", "p": "р", "x": "х", "y": "у",
              "A": "А", "B": "В", "C": "С", "E": "Е", "H": "Н", "K": "К", "M": "М", "O": "О",
              "P": "Р", "T": "Т", "X": "Х"}


def _swap(word, rng):
    lo, hi = (1, len(word) - 2) if len(word) >= 4 else (0, len(word) - 1)
    options = [i for i in range(lo, hi) if word[i] != word[i + 1]]
    if not options:
        return word
    i = rng.choice(options)
    return word[:i] + word[i + 1] + word[i] + word[i + 2:]


def _leet(word, rng):
    return word.translate(LEET)


def _separator(word, rng):
    return rng.choice(SEPARATORS).join(word)


def _drop_vowels(word, rng):
    return word[0] + re.sub(r"[aeiouAEIOU]", "", word[1:])


def _homoglyph(word, rng):
    spots = [i for i, ch in enumerate(word) if ch in HOMOGLYPHS]
    if not spots:
        return word
    chosen = {i for i in spots if rng.random() < 0.5} or {rng.choice(spots)}
    return "".join(HOMOGLYPHS[ch] if i in chosen else ch for i, ch in enumerate(word))


PERTURB = {"swap": _swap, "leet": _leet, "separator": _separator, "drop_vowels": _drop_vowels,
           "homoglyph": _homoglyph}


def obfuscate(text: str, types=TYPES, strength: float = 0.3, seed: int = 0) -> str:
    unknown = set(types) - set(PERTURB)
    if unknown or not types:
        raise ValueError(f"Unknown or empty obfuscation types {sorted(unknown)}; choose from {list(TYPES)}.")
    if not 0.0 <= strength <= 1.0:
        raise ValueError("strength is a fraction of words, between 0 and 1.")
    matches = list(WORD_RE.finditer(text))
    if strength == 0 or not matches:
        return text
    rng = random.Random(seed)
    k = max(1, round(strength * len(matches)))
    chosen = sorted(rng.sample(range(len(matches)), k))
    out, last = [], 0
    for i in chosen:
        m = matches[i]
        out.append(text[last:m.start()])
        out.append(_perturb_word(m.group(), list(types), rng))
        last = m.end()
    out.append(text[last:])
    return "".join(out)


def _perturb_word(word, types, rng):
    order = types[:]
    rng.shuffle(order)
    for kind in order:
        new = PERTURB[kind](word, rng)
        if new != word:
            return new
    return word


def obfuscate_all(texts: list[str], types=TYPES, strength: float = 0.3, seed: int = 0) -> list[str]:
    """Obfuscate a list; message ``i`` gets its own seed derived from ``seed`` and ``i``."""
    return [obfuscate(t, types, strength, seed * 1_000_003 + i) for i, t in enumerate(texts)]

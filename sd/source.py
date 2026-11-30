"""Locate a model's quoted evidence literally in the source paragraphs."""

import re
import unicodedata


def _squash(s):
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", s)).strip()


def anchor(evidence, paragraphs):
    """Locate a claimed quote in the given {pid: text}; return (pid, start, end, exact) or None.

    The quote must be a literal substring. Whitespace differences are tolerated and a wrong
    paragraph label inside the same chapter is corrected; anything else is rejected.
    """
    if not isinstance(evidence, dict):
        return None
    quote, pid = str(evidence.get("quote", "")), str(evidence.get("p", ""))
    if len(quote.strip()) < 2:
        return None
    order = [pid] + [p for p in paragraphs if p != pid] if pid in paragraphs else list(paragraphs)
    for p in order:
        i = paragraphs[p].find(quote)
        if i >= 0:
            return p, i, i + len(quote), p == pid
    words = _squash(quote).split(" ")
    pattern = re.compile(r"\s*".join(map(re.escape, "".join(words))))  # whitespace-insensitive
    for p in order:
        m = pattern.search(unicodedata.normalize("NFC", paragraphs[p]))
        if m:
            return p, m.start(), m.end(), False
    return None

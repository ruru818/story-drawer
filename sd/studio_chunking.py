"""Offsets are half-open Python Unicode code-point offsets in untouched UTF-8."""

import os
import re
from pathlib import Path
from dataclasses import dataclass
from itertools import groupby

import tiktoken

os.environ.setdefault(
    "TIKTOKEN_CACHE_DIR", str(Path(__file__).resolve().parents[1] / ".token-cache")
)
ENC = tiktoken.get_encoding("cl100k_base")
HEADING = re.compile(r"^\s*(?:<\d+(?:\.\d+)?편>|#{1,6}\s|\*\*\*\s*$)")
LIMITS = {"line": 8000, "group400": 400, "group800": 800}


def tokens(text):
    return len(ENC.encode_ordinary(text))


@dataclass(frozen=True)
class Chunk:
    start: int
    end: int
    section: int
    text: str


def split_long(text, limit):
    start = 0
    while start < len(text):
        hi = min(len(text), start + limit * 4)
        while tokens(text[start:hi]) <= limit:
            if hi == len(text):
                yield text[start:hi]
                return
            hi = min(len(text), start + 2 * (hi - start))
        lo = start + 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if tokens(text[start:mid]) <= limit:
                lo = mid
            else:
                hi = mid - 1
        prefix = text[start:lo]
        cut = len(prefix)
        for pattern in (r'[.!?。][”"]?\s+', r"\s+"):
            ends = [m.end() for m in re.finditer(pattern, prefix)]
            if ends:
                cut = ends[-1]
                break
        yield text[start : start + cut]
        start += cut


def chunks(body, recipe):
    limit = LIMITS[recipe]
    starts = [0]
    cursor = 0
    populated = False
    for line in body.splitlines(keepends=True):
        if line.strip():
            if populated:
                starts.append(cursor)
            populated = True
        cursor += len(line)
    spans = []
    section = 0
    for start, end in zip(starts, starts[1:] + [len(body)]):
        piece = body[start:end]
        if HEADING.match(piece):
            section += 1
        spans.extend((section, part) for part in split_long(piece, limit))
    cursor = 0
    for section, rows in groupby(spans, key=lambda item: item[0]):
        buffer = ""
        for _, part in rows:
            if buffer and (recipe == "line" or tokens(buffer + part) > limit):
                yield Chunk(cursor, cursor + len(buffer), section, buffer)
                cursor += len(buffer)
                buffer = ""
            buffer += part
        if buffer:
            yield Chunk(cursor, cursor + len(buffer), section, buffer)
            cursor += len(buffer)
    assert cursor == len(body)

"""Profile structural markers in a UTF-8 manuscript before choosing chunk boundaries."""

import argparse
from collections import Counter
import json
from pathlib import Path
import re

from chunking import tokens


def profile(text):
    lines = text.splitlines()
    nonblank = [s for s in lines if s.strip()]
    lengths = sorted(tokens(line) for line in nonblank)
    headers = [line for line in nonblank if re.match(r"^\s*<\d+(?:\.\d+)?편>", line)]
    quotes = [s for s in nonblank if s.lstrip().startswith(('"', "“", "‘"))]
    return {
        "characters": len(text),
        "lines": len(lines),
        "nonblank": len(nonblank),
        "blank": len(lines) - len(nonblank),
        "episode_markers": len(headers),
        "quote_initial_lines": len(quotes),
        "separators": dict(
            Counter(s.strip() for s in nonblank if re.fullmatch(r"[\s*#=─—-]+", s))
        ),
        "line_tokens": {
            "median": lengths[len(lengths) // 2],
            "p95": lengths[int(0.95 * (len(lengths) - 1))],
            "max": lengths[-1],
        }
        if lengths
        else {},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    print(
        json.dumps(
            profile(parser.parse_args().source.read_bytes().decode("utf-8")),
            ensure_ascii=False,
            indent=2,
        )
    )

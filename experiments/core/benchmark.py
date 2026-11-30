"""Evaluate retrieval using previously computed vectors."""

import argparse
import hashlib
import json
from pathlib import Path
import sqlite3

import numpy as np

from chunking import LIMITS, chunks, tokens

MODEL = "text-embedding-3-large"
DIM = 1536


def key(text):
    return hashlib.sha256((MODEL + ":" + str(DIM) + "\0" + text).encode()).hexdigest()


class MissingEmbeddings(RuntimeError):
    """The frozen vector cache does not cover the requested texts."""


def fill_cache(db, texts):
    db.execute("create table if not exists vectors(k text primary key, v blob not null)")
    known = {row[0] for row in db.execute("select k from vectors")}
    missing = {key(text) for text in texts} - known
    if missing:
        raise MissingEmbeddings(
            f"Missing {len(missing)} cached {MODEL} embeddings. "
            "Restore the matching vector cache. Codex subscription execution cannot generate embeddings."
        )


def covered(spans, gold):
    for start, end in gold:
        cursor = start
        for a, b in sorted(spans):
            if a <= cursor < b:
                cursor = b
        if cursor < end:
            return False
    return True


def evaluate(body, questions, db):
    recipes = {name: list(chunks(body, name)) for name in LIMITS}
    for name, cs in recipes.items():
        assert "".join(c.text for c in cs) == body
        print(name, len(cs), flush=True)
    texts = [q["question"] for q in questions]
    texts.extend(c.text for cs in recipes.values() for c in cs)
    fill_cache(db, texts)

    def matrix(texts):
        vectors = [
            np.frombuffer(
                db.execute("select v from vectors where k=?", (key(t),)).fetchone()[0],
                dtype="<f4",
            )
            for t in texts
        ]
        m = np.stack(vectors)
        return m / np.linalg.norm(m, axis=1, keepdims=True)

    queries = matrix([q["question"] for q in questions])
    results = {}
    for name, cs in recipes.items():
        scores = queries @ matrix([c.text for c in cs]).T
        hits = np.argsort(-scores, axis=1, kind="stable")[:, :5]
        for neighbors in (False, True):
            details = []
            for q, ids in zip(questions, hits):
                selected = set(map(int, ids))
                if neighbors:
                    for i in ids:
                        selected.update(
                            j
                            for j in (i - 1, i + 1)
                            if 0 <= j < len(cs) and cs[j].section == cs[i].section
                        )
                spans = [(cs[i].start, cs[i].end) for i in selected]
                details.append(
                    dict(
                        answer=covered(spans, q["answer"]),
                        context=covered(spans, q["context"]),
                        tokens=sum(tokens(cs[i].text) for i in selected),
                    )
                )
            results[name + ("+neighbor" if neighbors else "")] = dict(
                chunks=len(cs),
                rows=details,
                input_tokens=sum(tokens(c.text) for c in cs),
                answers=sum(d["answer"] for d in details),
                contexts=sum(d["context"] for d in details),
                retrieved_tokens=sum(d["tokens"] for d in details),
            )
    return results


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for name in ("source", "cache", "output"):
        p.add_argument(name, type=Path)
    a = p.parse_args()
    raw = a.source.read_bytes()
    gold = json.loads(Path(__file__).with_name("evaluation.json").read_text())
    assert hashlib.sha256(raw).hexdigest() == gold["source_sha256"]
    with sqlite3.connect(a.cache) as db:
        result = evaluate(raw.decode("utf-8"), gold["questions"], db)
    a.output.write_text(json.dumps(result, indent=2) + "\n")

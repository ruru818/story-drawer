"""Change one retrieval limit at a time on the frozen development questions."""

import argparse
import hashlib
import json
from pathlib import Path
import sqlite3

import numpy as np

from benchmark import covered
from chunking import chunks, tokens
from retrieval_eval import BM25, BUDGET, INSTRUCTIONS, RERANK_MODEL, context, fuse, rerank, vector
from experiments.runners.query_variants import ROOT, parallel


def evidence(question, indices, corpus):
    spans = [(corpus[i].start, corpus[i].end) for i in indices]
    return [covered(spans, [pair]) for pair in question["answer"]]


def evaluate_selection(q, pool, count, corpus, sizes, cache, instructions=INSTRUCTIONS):
    with sqlite3.connect(cache, timeout=60) as db:
        try:
            result = rerank(q["question"], pool, corpus, db, count, instructions)
        except ValueError as exc:
            if str(exc) != "Invalid reranker output":
                raise
            result = None
    chosen = result["hits"] if result else pool[:count]
    returned, cost = context(chosen, corpus, sizes)
    found = evidence(q, returned, corpus)
    return {"chosen": chosen, "returned": returned, "tokens": cost,
            "found": found, "complete": all(found), "fallback": result is None,
            "input_tokens": result["input_tokens"] if result else None,
            "rerank_ms": round(result["elapsed_ms"], 1) if result else None}


def run(source, cache, output, workers):
    if output.exists():
        raise FileExistsError(output)
    gold_path = ROOT / "questions/development.json"
    previous_path = ROOT / "results/development/exp_003_query_variants.json"
    previous = json.loads(previous_path.read_text())
    gold = json.loads(gold_path.read_text())
    raw = source.read_bytes()
    if (hashlib.sha256(raw).hexdigest() != gold["source_sha256"]
            or hashlib.sha256(gold_path.read_bytes()).hexdigest() != previous["dataset_sha256"]
            or previous["model"] != RERANK_MODEL or previous["stage"] != "development"):
        raise ValueError("The development data or baseline does not match")
    corpus = list(chunks(raw.decode(), "group400"))
    sizes = [tokens(c.text) for c in corpus]
    lexical = BM25([c.text for c in corpus])
    qs = gold["questions"]
    with sqlite3.connect(cache) as db:
        matrix = np.stack([vector(db, c.text) for c in corpus])
        queries = {q["id"]: vector(db, q["question"]) for q in qs}
    rows = []
    jobs = []
    for q, old_row in zip(qs, previous["rows"], strict=True):
        old = old_row["methods"]["original"]
        dense = np.argsort(-(matrix @ queries[q["id"]]), kind="stable").tolist()
        words = lexical.rank(q["question"], 60)
        pool30 = fuse(dense, words)
        pool60 = list(dict.fromkeys(pool30 + fuse(dense, words, 60)))[:60]
        returned, cost = context(old["top5"], corpus, sizes)
        found = evidence(q, returned, corpus)
        if (old_row["id"] != q["id"] or pool30 != old["candidate_ids"]
                or len(pool60) != 60 or returned != old["returned_ids"] or cost != old["tokens"]
                or found != old["found_spans"] or all(found) != old["answer"]):
            raise ValueError(f"Failed to reproduce baseline for {q['id']}")
        row = {"id": q["id"], "type": q["type"], "pool60": pool60,
               "methods": {"30_to_5": {
                   "chosen": old["top5"], "returned": returned, "tokens": cost,
                   "found": found, "complete": all(found), "fallback": old["fallback"],
                   "input_tokens": old["input_tokens"], "rerank_ms": old["rerank_ms"]}}}
        rows.append(row)
        jobs.extend([(q, pool60, 5), (q, pool30, 10)])
    print(f"Verified {len(rows)} baselines. Running {len(jobs)} model selections.", flush=True)

    def evaluate(job):
        q, pool, count = job
        return evaluate_selection(q, pool, count, corpus, sizes, cache)

    results = parallel(jobs, evaluate, workers)
    for i, row in enumerate(rows):
        row["methods"]["60_to_5"], row["methods"]["30_to_10"] = results[2*i:2*i+2]
    report = {"stage": "development", "gold_sha256": previous["dataset_sha256"],
              "source_sha256": gold["source_sha256"], "model": RERANK_MODEL,
              "budget": BUDGET, "baseline_sha256": hashlib.sha256(previous_path.read_bytes()).hexdigest(),
              "rows": rows}
    temp = output.with_suffix(".tmp")
    temp.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    temp.replace(output)
    for method in rows[0]["methods"]:
        print(method, sum(row["methods"][method]["complete"] for row in rows), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "results/development/exp_004_candidate_count.json")
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    run(args.source, args.cache, args.output, args.workers)

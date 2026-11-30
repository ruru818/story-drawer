"""Compare QKV timelines and raw Top 100 under the same Luna and blind episode grader."""

import argparse
import hashlib
import json
import random
import re
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median
from time import perf_counter

import numpy as np
from benchmark import covered, fill_cache
from openai_config import LUNA
from retrieval_eval import BM25, fuse, vector

from ana.index import passages, save_json
from ana.timeline import EVIDENCE_MARGIN, Timeline
from experiments.runners.answer_context import api, grade_answers
from experiments.runners.episode_grading import INSTRUCTIONS
from experiments.runners.query_variants import ROOT, parallel


def evaluate(source, index, cache, raw_cache, split, output, workers):
    if output.exists():
        raise FileExistsError(output)
    manuscript = source.read_bytes()
    body = manuscript.decode()
    qbytes = (ROOT / f"questions/{split}.json").read_bytes()
    gold = json.loads(qbytes)
    if hashlib.sha256(manuscript).hexdigest() != gold["source_sha256"]:
        raise ValueError("Source mismatch")
    heads = list(re.finditer(r"^<(\d+)편>", body, re.MULTILINE))
    sections = {
        int(h.group(1)): body[h.start() : end]
        for h, end in zip(heads, [h.start() for h in heads[1:]] + [len(body)], strict=True)
    }
    qs = gold["questions"]
    engine = Timeline(source, index, cache)
    corpus, episodes = engine.corpus, engine.episodes
    lexical = BM25([c.text for c in corpus])
    questions = [q["question"] for q in qs]
    with sqlite3.connect(raw_cache, timeout=90) as db:
        fill_cache(db, [c.text for c in corpus] + questions)
        matrix = np.stack([vector(db, c.text) for c in corpus])
        queries = {s: vector(db, s) for s in questions}
    with sqlite3.connect(cache, timeout=90) as db:
        fill_cache(db, questions)
    controls = {}
    if split == "development":
        saved = json.loads((ROOT / "results/development/exp_008_luna_candidates.json").read_bytes())
        if saved["fixture_hashes"]["development"] != hashlib.sha256(qbytes).hexdigest():
            raise ValueError("Baseline question mismatch")
        controls = {r["id"]: r for r in saved["rows"]}

    def compare(q):
        text = q["question"]
        started = perf_counter()
        dense = np.argsort(-(matrix @ queries[text]), kind="stable").tolist()
        terms = lexical.rank(text, 100)
        ids = fuse(dense, terms)
        for k in (60, 100):
            ids = list(dict.fromkeys(ids + fuse(dense, terms, k)))[:k]
        base_lookup = 1000 * (perf_counter() - started)
        if controls:
            old = controls[q["id"]]
            if old["pool100"] != ids:
                raise ValueError("Raw search differs from saved baseline")
            base = old["answers"]["luna100"]
        else:
            excerpts = [{"회차": episodes[i], "본문": corpus[i].text} for i in ids]
            base = api(
                {
                    "input": [
                        {
                            "role": "user",
                            "content": "원고 발췌\n" + json.dumps(excerpts, ensure_ascii=False),
                        },
                        {"role": "user", "content": text},
                    ],
                    "store": False,
                    "max_output_tokens": 3000,
                },
                cache,
            )
        result = engine.answer(text)
        answers = {"top100": base, "qkv": result["answer"]}
        order = list(answers)
        random.Random("qkv:" + q["id"]).shuffle(order)
        item = {
            "질문": text,
            "기준답": q["reference_answer"],
            "근거 원문": [sections[e] for e in dict.fromkeys(q["evidence_episodes"])],
            "답변": [answers[k]["text"] for k in order],
        }
        grades, _ = grade_answers(item, INSTRUCTIONS, 4400, cache)
        spans = {"top100": [(corpus[i].start, corpus[i].end) for i in ids], "qkv": result["spans"]}
        coverage = {k: [covered(s, [g]) for g in q["answer"]] for k, s in spans.items()}
        return {
            "id": q["id"],
            "type": q["type"],
            "answers": answers,
            "keys": result["keys"],
            "spans": result["spans"],
            "base_chunks": ids,
            "coverage": coverage,
            "lookup_ms": {"top100": base_lookup, "qkv": result["lookup_ms"]},
            "grades": dict(zip(order, grades, strict=True)),
        }

    rows = parallel(qs, compare, workers)
    save_json(
        output,
        {
            "source_sha256": gold["source_sha256"],
            "dataset_sha256": hashlib.sha256(qbytes).hexdigest(),
            "index_sha256": hashlib.sha256(index.read_bytes()).hexdigest(),
            "split": split,
            "judge": LUNA,
            "rows": rows,
        },
    )
    print(
        split,
        {k: sum(r["grades"][k]["grade"] == "complete" for r in rows) for k in ("top100", "qkv")},
        flush=True,
    )


def merged(spans):
    intervals = []
    for start, end in sorted(spans):
        if intervals and start <= intervals[-1][1]:
            intervals[-1][1] = max(intervals[-1][1], end)
        else:
            intervals.append([start, end])
    return intervals


def key_evidence(corpus, values):
    key_spans = []
    for value in values:
        refs = (r for delta in value["deltas"] for r in delta["seen"])
        key_spans.append(
            merged(
                (max(corpus[i].start, a - EVIDENCE_MARGIN), min(corpus[i].end, b + EVIDENCE_MARGIN))
                for _, i, a, b in refs
            )
        )
    return key_spans


def summarize(source, index, split, output):
    """Recompute completeness and locate where the annotated passages became unavailable."""
    raw = source.read_bytes()
    index_bytes = index.read_bytes()
    questions = (ROOT / f"questions/{split}.json").read_bytes()
    results = json.loads(output.read_bytes())
    for field, content in (
        ("source_sha256", raw),
        ("dataset_sha256", questions),
        ("index_sha256", index_bytes),
    ):
        if results[field] != hashlib.sha256(content).hexdigest():
            raise ValueError(f"Input mismatch: {field}")
    corpus, _ = passages(raw.decode())
    values = json.loads(index_bytes)["values"]
    key_spans = key_evidence(corpus, values)
    whole_index = merged(s for spans in key_spans for s in spans)
    totals = defaultdict(Counter)
    timing = defaultdict(list)
    for q, row in zip(json.loads(questions)["questions"], results["rows"], strict=True):
        if q["id"] != row["id"]:
            raise ValueError("Question order mismatch")
        for method, grade in row["grades"].items():
            for group in ("전체", q["type"]):
                totals[group][method] += grade["grade"] == "complete"
                totals[group][method + "_evidence"] += all(row["coverage"][method])
            timing[method + "_input_tokens"].append(row["answers"][method]["usage"]["input_tokens"])
            timing[method + "_model_ms"].append(row["answers"][method]["ms"])
        base, ana = (row["grades"][method]["grade"] == "complete" for method in ("top100", "qkv"))
        selected = merged(s for k in row["keys"] for s in key_spans[k])
        available = [
            covered(whole_index, q["answer"]),
            covered(selected, q["answer"]),
            all(row["coverage"]["qkv"]),
        ]
        for stage, hit in zip(("all_keys", "selected_keys", "delivered_evidence"), available):
            totals["evidence"][stage] += hit
        if base and not ana:
            stage = next(
                (name for name, hit in zip(("index", "keys", "rows"), available) if not hit),
                "answer",
            )
            totals["top100_only"][stage] += 1
        totals["전체"]["qkv_only"] += ana and not base
        totals["전체"]["top100_only"] += base and not ana
    print(
        json.dumps(
            {"counts": totals, "medians": {k: median(v) for k, v in timing.items()}},
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("source", "index", "cache", "raw_cache"):
        p.add_argument(name, type=Path)
    p.add_argument("split", choices=("development", "final"))
    p.add_argument("--output", type=Path)
    p.add_argument("--workers", type=int, default=12)
    p.add_argument(
        "--report-only", action="store_true", help="Summarize saved answers without model calls"
    )
    a = p.parse_args()
    output = a.output or ROOT / f"results/{a.split}/exp_013_qkv_timeline.json"
    if not a.report_only:
        evaluate(a.source, a.index, a.cache, a.raw_cache, a.split, output, a.workers)
    summarize(a.source, a.index, a.split, output)

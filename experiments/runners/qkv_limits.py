"""Freeze one candidate ranking per question and compare four retrieval limits."""

import argparse
import json
import sqlite3
from collections import Counter
from hashlib import sha256
from pathlib import Path
from statistics import median

import tiktoken

from ana.index import save_json
from ana.timeline import Timeline
from benchmark import covered, fill_cache
from experiments.runners.qkv_timeline import key_evidence, merged
from retrieval_eval import vector

LIMITS = ((12, 48), (24, 48), (12, 96), (24, 96))


def retrieve(engine, cache, prompts):
    encoder = tiktoken.get_encoding("o200k_base")
    predictions = []
    with sqlite3.connect(cache.resolve().as_uri() + "?mode=ro", uri=True) as db:
        for item_id, question in prompts:
            ranked = engine.rank_records(question, vector(db, question))
            conditions = {}
            for keys, records in LIMITS:
                payload, selected, spans = engine.evidence(question, ranked, keys, records)
                conditions[f"{keys}/{records}"] = {
                    "keys": selected,
                    "spans": spans,
                    "text_tokens": sum(len(encoder.encode_ordinary(m["content"])) for m in payload["input"]),
                }
            predictions.append({"id": item_id, "ranked_records": ranked, "conditions": conditions})
    return predictions


def score(engine, questions, predictions):
    key_spans = key_evidence(engine.corpus, engine.values)
    all_spans = merged(s for spans in key_spans for s in spans)
    for q, row in zip(questions, predictions, strict=True):
        if q["id"] != row["id"]:
            raise ValueError("Prediction order does not match the workbook")
        row["type"] = q["type"]
        row["in_index"] = covered(all_spans, q["answer"])
        for condition in row["conditions"].values():
            eligible = merged(span for k in condition["keys"] for span in key_spans[k])
            condition["in_keys"] = covered(eligible, q["answer"])
            condition["in_excerpt"] = covered(condition["spans"], q["answer"])

    baseline = "12/48"
    summary = {}
    for keys, records in LIMITS:
        label = f"{keys}/{records}"
        tokens = []
        gains, losses = [], []
        by_type, stages = Counter(), Counter()
        for row in predictions:
            c = row["conditions"][label]
            tokens.append(c["text_tokens"])
            stages["in_index"] += row["in_index"]
            stages["in_keys"] += c["in_keys"]
            stages["in_excerpt"] += c["in_excerpt"]
            by_type[row["type"]] += c["in_excerpt"]
            previous = row["conditions"][baseline]["in_excerpt"]
            if c["in_excerpt"] and not previous:
                gains.append(row["id"])
            if previous and not c["in_excerpt"]:
                losses.append(row["id"])
        summary[label] = {
            **stages, "by_type": by_type, "text_tokens_total": sum(tokens),
            "text_tokens_median": median(tokens), "gains": gains, "losses": losses,
        }
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("source", "dataset", "index", "cache"):
        parser.add_argument(name, type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--prepare-cache", action="store_true")
    mode.add_argument("--output", type=Path)
    args = parser.parse_args()
    dataset_bytes = args.dataset.read_bytes()
    dataset = json.loads(dataset_bytes)
    questions = dataset["questions"]
    if dataset["source_sha256"] != sha256(args.source.read_bytes()).hexdigest():
        raise ValueError("Question set and manuscript version do not match")
    if len(questions) != 100 or len({q["id"] for q in questions}) != 100:
        raise ValueError("Expected 100 distinct question IDs")
    engine = Timeline(args.source, args.index, args.cache, cached_only=not args.prepare_cache)
    prompts = [(q["id"], q["question"]) for q in questions]
    if args.prepare_cache:
        with sqlite3.connect(args.cache) as db:
            fill_cache(db, [question for _, question in prompts])
        return
    predictions = retrieve(engine, args.cache, prompts)
    summary = score(engine, questions, predictions)
    save_json(args.output, {
        "version": dataset["version"], "source_sha256": dataset["source_sha256"],
        "dataset_sha256": sha256(dataset_bytes).hexdigest(),
        "index_sha256": sha256(args.index.read_bytes()).hexdigest(),
        "cache_sha256": sha256(args.cache.read_bytes()).hexdigest(),
        "tokenizer": "o200k_base", "summary": summary, "rows": predictions,
    })
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

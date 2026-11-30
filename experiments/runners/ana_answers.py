"""Compare an independently built ana index to the saved top-100 Luna answers."""

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import re
import sqlite3
from statistics import median

from ana.index import Analyzer, save_json
from openai_config import LUNA
from benchmark import fill_cache
from experiments.runners.answer_context import grade_answers
from experiments.runners.candidate_count import evidence
from experiments.runners.episode_grading import INSTRUCTIONS
from experiments.runners.query_variants import ROOT, parallel


# Assigned from the development question wording before grading, one primary topic per question.
PERSON = {2,3,6,7,8,9,10,11,12,15,17,19,20,23,24,25,30,37,41,44,46,50,51,
          56,63,64,74,76,78,80,83,85,89,93,99}
OBJECT = {1,4,18,26,33,35,36,39,42,48,49,52,53,54,55,58,65,66,68,69,71,77,79,
          88,90,91,92,95,96,97,98,100}


def run(source, index, cache, output, workers, supplement=False, compare_additions=False):
    if output.exists():
        raise FileExistsError(output)
    raw = source.read_bytes()
    body = raw.decode()
    gold_path = ROOT / "questions/development.json"
    gold_bytes = gold_path.read_bytes()
    gold = json.loads(gold_bytes)
    control_path = ROOT / "results/development/exp_008_luna_candidates.json"
    control_bytes = control_path.read_bytes()
    control = json.loads(control_bytes)
    if (hashlib.sha256(raw).hexdigest() != gold["source_sha256"]
            or control["source_sha256"] != gold["source_sha256"]
            or hashlib.sha256(gold_bytes).hexdigest() != control["fixture_hashes"]["development"]):
        raise ValueError("Manuscript or question set changed")
    extended = {}
    if compare_additions:
        previous = json.loads((ROOT / "results/development/exp_009_token_budget.json").read_bytes())
        if (previous["source_sha256"] != gold["source_sha256"] or
                previous["fixture_hashes"]["fixed_candidates"] != hashlib.sha256(control_bytes).hexdigest()):
            raise ValueError("Extended ranking provenance mismatch")
        extended = {r["id"]: r["share_ids"] for r in previous["rows"]}
    heads = list(re.finditer(r"^<(\d+)편>", body, re.M))
    episodes = {int(h.group(1)): body[h.start():end] for h, end in
                zip(heads, [h.start() for h in heads[1:]] + [len(body)], strict=True)}
    engine = Analyzer(source, index, cache)
    with sqlite3.connect(cache) as db:
        fill_cache(db, [q["question"] for q in gold["questions"]])

    def compare(pair):
        q, base = pair
        if base["id"] != q["id"]:
            raise ValueError("Question mismatch")
        if supplement or compare_additions:
            result = engine.supplement(q["question"], base["pool100"], append=compare_additions)
        else:
            result = engine.answer(q["question"])
        hits = evidence(q, result["chunks"], engine.corpus)
        scores = {"ana": result["answer"], "top100": base["answers"]["luna100"]}
        raw_ids = []
        if compare_additions:
            raw_ids = extended[q["id"]][:110]
            if (len(set(raw_ids)) != 110 or len(set(result["chunks"])) != 110
                    or raw_ids[:100] != base["pool100"] or result["chunks"][:100] != base["pool100"]):
                raise ValueError("The three conditions must share the same original 100 passages")
            scores["raw110"] = engine.read_passages(q["question"], raw_ids)
        order = list(scores)
        random.Random("ana:" + q["id"]).shuffle(order)
        item = {"질문": q["question"], "기준답": q["reference_answer"],
                "근거 원문": [episodes[i] for i in dict.fromkeys(q["evidence_episodes"])],
                "답변": [scores[k]["text"] for k in order]}
        grades, _ = grade_answers(item, INSTRUCTIONS, 4400, cache)
        n = int(q["id"][1:])
        topic = "인물" if n in PERSON else "사물" if n in OBJECT else "사건"
        shortlist_chunks = {engine.facts[f]["chunk"] for f in result["shortlist"]}
        matched_ids = raw_ids if compare_additions else base["pool100"][:len(result["chunks"])]
        matched_coverage = evidence(q, matched_ids, engine.corpus)
        extra = {}
        if compare_additions:
            extra = {"raw110_ids": raw_ids, "raw110_answer": scores["raw110"],
                     "raw110_coverage": matched_coverage}
        return {"id": q["id"], "topic": topic, "type": q["type"], **result, **extra,
                "baseline_coverage": base["coverage"]["100"], "coverage": hits,
                "matched_depth_coverage": matched_coverage,
                "shortlist_coverage": evidence(q, shortlist_chunks, engine.corpus),
                "grades": dict(zip(order, grades, strict=True))}

    rows = parallel(list(zip(gold["questions"], control["rows"], strict=True)), compare, workers)
    report = {"source_sha256": gold["source_sha256"], "index_sha256": hashlib.sha256(index.read_bytes()).hexdigest(),
              "control_sha256": hashlib.sha256(control_bytes).hexdigest(), "judge": LUNA, "rows": rows, "supplement": supplement, "compare_additions": compare_additions}
    save_json(output, report)
    for method in rows[0]["grades"]:
        print(method, Counter(r["grades"][method]["grade"] for r in rows))
    print("source passages p50:", median(len(r["chunks"]) for r in rows))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("index", type=Path)
    p.add_argument("cache", type=Path)
    p.add_argument("--output", type=Path)
    modes = p.add_mutually_exclusive_group()
    modes.add_argument("--compare-additions", action="store_true", help="Compare extending Top 100 by ten raw or fact-linked passages")
    modes.add_argument("--supplement", action="store_true", help="Replace up to ten raw passages with fact-linked passages")
    p.add_argument("--workers", type=int, default=8)
    args = p.parse_args()
    name = "exp_011_ana_supplement" if args.supplement else "exp_010_ana_answers"
    if args.compare_additions:
        name = "exp_012_candidate_extension"
    output = args.output or ROOT / "results/development" / (name + ".json")
    run(args.source, args.index, args.cache, output, args.workers, args.supplement, args.compare_additions)

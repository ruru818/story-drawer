"""Compare answer quality at fixed chunk counts or with 10% of the manuscript as context."""

import argparse
import bisect
import hashlib
import json
from pathlib import Path
import random
import re
import sqlite3

import numpy as np
import tiktoken

from chunking import chunks
from experiments.runners.episode_grading import INSTRUCTIONS
from openai_config import LUNA
from retrieval_eval import BM25, fuse, vector
from experiments.runners.answer_context import api, grade_answers
from experiments.runners.candidate_count import evidence
from experiments.runners.query_variants import ROOT, parallel


def token_limited_pool(dense, lexical, pool100, sizes, budget):
    """Keep the existing retrieval order; extend it until the next whole chunk cannot fit."""
    selected = []
    used = 0
    seen = set()
    depth = len(pool100)
    ranking = pool100
    while True:
        for i in ranking:
            if i in seen:
                continue
            seen.add(i)
            if used + sizes[i] > budget:
                return selected, used
            selected.append(i)
            used += sizes[i]
        if depth >= len(dense):
            return selected, used
        depth = min(depth * 2, len(dense))
        ranking = fuse(dense, lexical, depth)


def run(source, vectors, cache, output, workers, token_budget=False):
    if output.exists():
        raise FileExistsError(output)
    raw = source.read_bytes()
    body = raw.decode()
    fixtures = {}
    hashes = {}
    paths = {
        "development": "questions/development.json",
        "development-counts": "results/development/exp_004_candidate_count.json",
        "development-answers": "results/development/exp_006_answer_context.json",
        "development-full": "results/development/exp_007_full_manuscript.json",
    }
    if token_budget:
        paths["fixed_candidates"] = "results/development/exp_008_luna_candidates.json"
    for name, path in paths.items():
        data = (ROOT / path).read_bytes()
        fixtures[name] = json.loads(data)
        hashes[name] = hashlib.sha256(data).hexdigest()
    gold = fixtures["development"]
    counts = fixtures["development-counts"]
    baseline = fixtures["development-answers"]
    full = fixtures["development-full"]
    digest = hashlib.sha256(raw).hexdigest()
    if (digest != gold["source_sha256"] or baseline["source_sha256"] != digest
            or hashes["development"] != baseline["gold_sha256"]
            or hashes["development-counts"] != baseline["baseline_sha256"]
            or hashes["development-answers"] != full["baseline_sha256"]):
        raise ValueError("Source or comparison fixtures changed")
    corpus = list(chunks(body, "group400"))
    saved_model = "luna" if "luna" in baseline["models"] else "sol"
    conditions = {"luna100": (LUNA, 100)}
    if saved_model != "luna":
        conditions["luna60"] = (LUNA, 60)
    budget_info = {}
    if token_budget:
        encoder = tiktoken.get_encoding("o200k_base")
        total = len(encoder.encode_ordinary(body))
        sizes = [len(encoder.encode_ordinary(c.text)) for c in corpus]
        budget_info = {"encoding": encoder.name, "source_tokens": total, "budget": total // 10}
        conditions = {"luna_share": (LUNA, "share")}
    heads = list(re.finditer(r"^<(\d+(?:\.\d+)?)편>", body, re.M))
    starts = [h.start() for h in heads]
    passages = []
    for c in corpus:
        at = bisect.bisect_right(starts, c.start + len(c.text) - len(c.text.lstrip())) - 1
        passages.append({"회차": heads[at].group(1) if at >= 0 else "머리말", "본문": c.text})
    whole_heads = [h for h in heads if h.group(1).isdigit()]
    ends = [h.start() for h in whole_heads[1:]] + [len(body)]
    episodes = {int(h.group(1)): body[h.start():end] for h, end in zip(whole_heads, ends, strict=True)}
    bm25 = BM25([c.text for c in corpus])
    qs = gold["questions"]
    rows = []
    jobs = []
    with sqlite3.connect(vectors.resolve().as_uri() + "?mode=ro", uri=True) as db:
        matrix = np.stack([vector(db, c.text) for c in corpus])
        for q, old, base, control in zip(qs, counts["rows"], baseline["rows"], full["rows"], strict=True):
            if not q["id"] == old["id"] == base["id"] == control["id"]:
                raise ValueError("Question order mismatch")
            dense = np.argsort(-(matrix @ vector(db, q["question"])), kind="stable").tolist()
            terms = bm25.rank(q["question"], len(corpus) if token_budget else 100)
            pool30 = fuse(dense, terms)
            pool60 = list(dict.fromkeys(pool30 + fuse(dense, terms, 60)))[:60]
            pool100 = list(dict.fromkeys(pool60 + fuse(dense, terms, 100)))[:100]
            if old["pool60"] != pool60 or pool100[:60] != pool60 or len(set(pool100)) != 100:
                raise ValueError(f"Candidate mismatch for {q['id']}")
            pools = {60: pool60, 100: pool100}
            controls = {saved_model + "60": base["answers"][saved_model + "_all60"],
                        saved_model + "_full": control["answer"]}
            details = {}
            if token_budget:
                saved = fixtures["fixed_candidates"]["rows"][len(rows)]
                if saved["id"] != q["id"] or saved["pool100"] != pool100:
                    raise ValueError("Fixed candidate baseline differs")
                selected, used = token_limited_pool(dense, terms, pool100, sizes, budget_info["budget"])
                pools["share"] = selected
                controls = {"luna100": saved["answers"]["luna100"]}
                details = {"share_ids": selected, "share_tokens": used,
                           "fixed_tokens": sum(sizes[i] for i in pool100)}
            coverage = {str(n): evidence(q, ids, corpus) for n, ids in pools.items()}
            if coverage["60"] != base["input_covers_gold"]["all60"]:
                raise ValueError("Existing evidence does not match")
            catalogs = {n: json.dumps([passages[i] for i in ids], ensure_ascii=False) for n, ids in pools.items()}
            for label, (_, size) in conditions.items():
                payload = {"input": [{"role": "user", "content": "원고 발췌\n"+catalogs[size]},
                           {"role": "user", "content": q["question"]}], "store": False, "max_output_tokens": 3000}
                jobs.append((len(rows), label, payload))
            rows.append({"id": q["id"], "type": q["type"], "pool100": pool100, "coverage": coverage,
                         "answers": controls, **details})
    print("Complete evidence in 60/100:",
          [sum(all(r["coverage"][str(n)]) for r in rows) for n in (60,100)], flush=True)
    with sqlite3.connect(cache) as db:
        db.execute("pragma journal_mode=wal")
        db.execute("create table if not exists answers(tag text primary key, result text not null)")

    def answer(job):
        i, label, payload = job
        return i, label, api(payload,cache)

    for i, label, result in parallel(jobs, answer, workers):
        rows[i]["answers"][label] = result

    def grade(pair):
        q, row = pair
        for ep, (a,b) in zip(q["evidence_episodes"], q["answer"], strict=True):
            if body[a:b] not in episodes[ep]:
                raise ValueError("Reference text missing")
        order = list(row["answers"])
        random.Random("luna-candidates-"+q["id"]).shuffle(order)
        item = {"질문": q["question"], "기준답": q["reference_answer"],
                "근거 원문": [episodes[i] for i in dict.fromkeys(q["evidence_episodes"])],
                "답변": [row["answers"][k]["text"] for k in order]}
        grades, usage = grade_answers(item, INSTRUCTIONS, 4400, cache)
        row["grades"] = dict(zip(order, grades, strict=True))
        row["judge_usage"] = usage
        return row

    rows = parallel(list(zip(qs,rows,strict=True)), grade, workers)
    report = {"stage": "development", "source_sha256": digest, "fixture_hashes": hashes,
              "new_conditions": conditions, "judge": LUNA, "judge_instructions": INSTRUCTIONS,
              **budget_info, "rows": rows}
    temp = output.with_suffix(".tmp")
    temp.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    temp.replace(output)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source",type=Path)
    p.add_argument("vectors",type=Path)
    p.add_argument("cache",type=Path)
    p.add_argument("--workers",type=int,default=8)
    p.add_argument("--token-budget", action="store_true", help="Compare a fixed 100 chunks with one tenth of the manuscript tokens")
    p.add_argument("--output",type=Path)
    args=p.parse_args()
    name = "exp_009_token_budget" if args.token_budget else "exp_008_luna_candidates"
    output = args.output or ROOT / "results/development" / (name + ".json")
    run(args.source,args.vectors,args.cache,output,args.workers,args.token_budget)

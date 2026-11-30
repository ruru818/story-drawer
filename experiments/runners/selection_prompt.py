"""Test one evidence-selection instruction on the same ordered 60 candidates."""

import argparse
import hashlib
import json
from pathlib import Path

from chunking import chunks, tokens
from retrieval_eval import BUDGET, INSTRUCTIONS, RERANK_MODEL, context
from experiments.runners.candidate_count import evaluate_selection, evidence
from experiments.runners.query_variants import ROOT, parallel


FACT_INSTRUCTIONS = INSTRUCTIONS + (
    " 선택하기 전에 질문에 답하려면 따로 확인해야 하는 사실들을 속으로 구분한다. "
    "각 사실마다 그 사실을 직접 확인할 수 있는 후보를 하나씩 먼저 고른다. "
    "시점마다 상태가 다르거나 여러 사람의 말이나 행동을 비교한다면 각각의 시점과 사람을 확인한다. "
    "한 후보가 여러 사실을 보여 주면 한 자리만 쓴다. 같은 사실을 반복하는 후보는 "
    "다른 사실의 직접 근거를 고른 뒤에만 남는 자리에 넣는다. 하나만 묻는 질문은 "
    "그 사실의 직접 근거를 우선한다. 최종 출력은 선택한 번호들뿐이다."
)


def run(source, cache, output, workers):
    if output.exists():
        raise FileExistsError(output)
    baseline_bytes = (ROOT / "results/development/exp_004_candidate_count.json").read_bytes()
    baseline = json.loads(baseline_bytes)
    gold_bytes = (ROOT / "questions/development.json").read_bytes()
    raw = source.read_bytes()
    if (hashlib.sha256(raw).hexdigest() != baseline["source_sha256"]
            or hashlib.sha256(gold_bytes).hexdigest() != baseline["gold_sha256"]
            or baseline["stage"] != "development" or baseline["model"] != RERANK_MODEL
            or baseline["budget"] != BUDGET):
        raise ValueError("Development data or baseline settings do not match")
    corpus = list(chunks(raw.decode(), "group400"))
    sizes = [tokens(c.text) for c in corpus]
    jobs = list(zip(json.loads(gold_bytes)["questions"], baseline["rows"], strict=True))
    for q, row in jobs:
        old = row["methods"]["60_to_5"]
        returned, cost = context(old["chosen"], corpus, sizes)
        found = evidence(q, returned, corpus)
        if (q["id"] != row["id"] or len(set(row["pool60"])) != len(row["pool60"])
                or len(row["pool60"]) != 60 or cost != old["tokens"]
                or returned != old["returned"] or found != old["found"] or all(found) != old["complete"]):
            raise ValueError(f"Baseline verification failed for {q['id']}")

    def evaluate(job):
        q, row = job
        result = evaluate_selection(q, row["pool60"], 5, corpus, sizes, cache, FACT_INSTRUCTIONS)
        return {"id": q["id"], "type": q["type"], **result}

    print(f"Verified {len(jobs)} baseline results. Testing the new instruction.", flush=True)
    rows = parallel(jobs, evaluate, workers)
    report = {"stage": "development", "baseline_sha256": hashlib.sha256(baseline_bytes).hexdigest(),
              "source_sha256": baseline["source_sha256"], "gold_sha256": baseline["gold_sha256"],
              "model": RERANK_MODEL, "budget": BUDGET, "candidates": 60, "count": 5,
              "instructions": FACT_INSTRUCTIONS.format(count=5), "rows": rows}
    temp = output.with_suffix(".tmp")
    temp.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    temp.replace(output)
    print("Complete:", sum(r["complete"] for r in rows), "/", len(rows), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "results/development/exp_005_selection_prompt.json")
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    run(args.source, args.cache, args.output, args.workers)

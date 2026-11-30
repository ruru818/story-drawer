"""Compare whole-manuscript answers with the saved Luna top-60 development answers."""

import argparse
import hashlib
import json
import random
import sqlite3
from pathlib import Path

from openai_config import LUNA
from experiments.runners.answer_context import JUDGE_INSTRUCTIONS, api, grade_answers
from experiments.runners.query_variants import ROOT, parallel


def answer_payload(manuscript, question, digest):
    return {"store": False, "max_output_tokens": 3000, "prompt_cache_key": "sd-full-" + digest[:20],
            "input": [{"role": "user", "content": [{"type": "input_text", "text": manuscript,
                       "prompt_cache_breakpoint": {"mode": "explicit"}}]},
                      {"role": "user", "content": question}]}


def run(source, cache, output, workers, preview):
    if output.exists() and not preview:
        raise FileExistsError(output)
    gold_bytes = (ROOT / "questions/development.json").read_bytes()
    previous_bytes = (ROOT / "results/development/exp_006_answer_context.json").read_bytes()
    previous = json.loads(previous_bytes)
    raw = source.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if (digest != previous["source_sha256"] or hashlib.sha256(gold_bytes).hexdigest() != previous["gold_sha256"]
            or previous["models"].get("luna") != LUNA or previous["judge"] != LUNA
            or previous["judge_instructions"] != JUDGE_INSTRUCTIONS):
        raise ValueError("The manuscript, questions or baseline settings changed")
    manuscript = raw.decode("utf-8")
    qs = json.loads(gold_bytes)["questions"]
    with sqlite3.connect(cache) as db:
        db.execute("pragma journal_mode=wal")
        db.execute("create table if not exists answers(tag text primary key, result text not null)")

    def answer(q):
        return api(answer_payload(manuscript, q["question"], digest), cache)

    if preview:
        for q in qs[:preview]:
            result = answer(q)
            print(q["id"], result["ms"], result["usage"], flush=True)
        return
    answers = parallel(qs, answer, workers)

    def grade(item):
        q, old, full = item
        if q["id"] != old["id"]:
            raise ValueError("Baseline ID mismatch")
        retrieved = old["answers"]["luna_all60"]
        entries = {"retrieved": retrieved, "full": full}
        order = list(entries)
        random.Random(q["id"]).shuffle(order)
        item = {"질문": q["question"], "기준답": q["reference_answer"],
                "근거": [[str(ep), manuscript[a:b]] for ep, (a,b) in zip(q["evidence_episodes"], q["answer"], strict=True)],
                "답변": [entries[k]["text"] for k in order]}
        scores, _ = grade_answers(item, JUDGE_INSTRUCTIONS, 3600, cache)
        grades = dict(zip(order, scores, strict=True))
        return {"id": q["id"], "type": q["type"], "answer": full,
                "retrieved_grade_previous": retrieved["grade"], "grades": grades}

    rows = parallel(list(zip(qs, previous["rows"], answers, strict=True)), grade, workers)
    report = {"stage": "development", "model": LUNA, "judge": LUNA, "source_sha256": digest,
              "gold_sha256": previous["gold_sha256"], "baseline_sha256": hashlib.sha256(previous_bytes).hexdigest(),
              "manuscript_characters": len(manuscript), "rows": rows}
    tmp = output.with_suffix(".tmp")
    tmp.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(output)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("cache", type=Path)
    p.add_argument("--output", type=Path, default=ROOT / "results/development/exp_007_full_manuscript.json")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--preview", type=int, default=0)
    args = p.parse_args()
    run(args.source, args.cache, args.output, args.workers, args.preview)

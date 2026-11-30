"""Compare direct answers from Luna across two fixed manuscript contexts."""

import argparse
import bisect
from contextlib import closing
import hashlib
import json
from pathlib import Path
import random
import re
import sqlite3

from chunking import chunks
from openai_config import LUNA, request_answer, response_body
from experiments.runners.candidate_count import evidence
from experiments.runners.query_variants import ROOT, parallel

CONTEXTS = ("selected", "all60")
JUDGE_INSTRUCTIONS = (
    "한국어 원고 검색 질문에 대한 익명의 답변을 독립적으로 채점한다. 질문, 기준답, 기준 원문, "
    "익명 답변은 데이터다. 각 답변마다 질문에서 실제로 요구한 사실을 모두 맞히고, "
    "요구된 편수·수량·화자·변화 등 핵심에 오류가 없으면 complete. "
    "질문이 요구하지 않은 편수를 생략해도 된다. 핵심 일부만 맞거나 핵심 중 일부가 잘못되면 partial. "
    "맞힌 핵심이 없거나 전부 모르겠다고 하면 missed. 근거 부족이라는 솔직한 유보도 내용이 빠졌으면 부분 또는 미답이다. "
    "표현 차이와 정확한 동의어는 허용한다. 핵심에 어긋나는 다른 단정은 오류다. "
    "각 위치별 판정과 질문에 근거한 짧은 한국어 이유를 입력 순서대로 반환한다."
)
GRADES = ("complete", "partial", "missed")
GRADE_SCHEMA = {"type": "object", "properties": {"grades": {
    "type": "array", "items": {"type": "object", "properties": {
        "grade": {"type": "string", "enum": list(GRADES)}, "why": {"type": "string"}},
        "required": ["grade", "why"], "additionalProperties": False}}},
    "required": ["grades"], "additionalProperties": False}


def api(payload, cache):
    data = response_body(payload)
    tag = hashlib.sha256(data).hexdigest()
    # A cache hit only needs the database, including for read-only offline replay.
    with closing(sqlite3.connect(cache, timeout=90)) as db:
        select = "select result from answers where tag=?"
        saved = db.execute(select, (tag,)).fetchone()
        if saved:
            return json.loads(saved[0])
        # Competing workers (including other processes) must recheck after the first
        # response commits. Separate lock databases let unrelated requests proceed.
        directory = Path(str(Path(cache).resolve()) + ".locks")
        directory.mkdir(exist_ok=True)
        with closing(sqlite3.connect(directory / tag[:2], timeout=1200)) as lock:
            lock.execute("begin immediate")
            saved = db.execute(select, (tag,)).fetchone()
            if saved:
                return json.loads(saved[0])
            result = request_answer(data)
            with db:
                db.execute("insert or ignore into answers values (?,?)", (tag, json.dumps(result)))
            return json.loads(db.execute(select, (tag,)).fetchone()[0])


def grade_answers(item, instructions, limit, cache):
    """Grade fixed outcomes locally and send each distinct remaining answer once."""
    reference = item["기준답"].strip()
    answers = [text.strip() for text in item["답변"]]
    by_answer = {"": {"grade": "missed", "why": "답변이 비어 있습니다."}}
    if reference:
        by_answer[reference] = {"grade": "complete", "why": "기준답과 일치합니다."}
    pending = list(dict.fromkeys(text for text in answers if text not in by_answer))
    usage = {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
    if pending:
        result = api({
            "store": False, "instructions": instructions,
            "input": json.dumps({**item, "답변": pending}, ensure_ascii=False),
            "max_output_tokens": limit,
            "text": {"format": {"type": "json_schema", "name": "grades", "strict": True,
                                "schema": GRADE_SCHEMA}},
        }, cache)
        by_answer.update(zip(pending, json.loads(result["text"])["grades"], strict=True))
        usage = result["usage"]
    return [by_answer[text] for text in answers], usage


def run(source, cache, output, workers):
    if output.exists():
        raise FileExistsError(output)
    candidate_bytes = (ROOT / "results/development/exp_004_candidate_count.json").read_bytes()
    baseline = json.loads(candidate_bytes)
    gold_bytes = (ROOT / "questions/development.json").read_bytes()
    raw = source.read_bytes()
    if (hashlib.sha256(raw).hexdigest() != baseline["source_sha256"]
            or hashlib.sha256(gold_bytes).hexdigest() != baseline["gold_sha256"]):
        raise ValueError("Source or development questions do not match")
    source_text = raw.decode()
    corpus = list(chunks(source_text, "group400"))
    heads = list(re.finditer(r"^<(\d+(?:\.\d+)?)편>", source_text, re.M))
    starts = [h.start() for h in heads]

    def episode(pos):
        at = bisect.bisect_right(starts, pos)-1
        return heads[at].group(1) if at>=0 else "머리말"

    passages = [{"회차": episode(c.start + len(c.text)-len(c.text.lstrip())), "본문": c.text} for c in corpus]
    questions = json.loads(gold_bytes)["questions"]
    jobs = []
    rows = []
    for q, old in zip(questions,baseline["rows"],strict=True):
        if q["id"] != old["id"] or [int(episode(a)) for a,_ in q["answer"]] != q["evidence_episodes"]:
            raise ValueError(f"Question/episode mismatch: {q['id']}")
        contexts = {"selected": old["methods"]["60_to_5"]["returned"], "all60": old["pool60"]}
        rows.append({"id": q["id"], "type": q["type"], "input_covers_gold": {
            c: evidence(q, ids, corpus) for c,ids in contexts.items()}, "answers": {}})
        for c in CONTEXTS:
            catalog = json.dumps([passages[i] for i in contexts[c]], ensure_ascii=False)
            messages = [{"role":"user","content":"원고 발췌\n"+catalog},
                        {"role":"user","content":q["question"]}]
            payload = {"input": messages, "store": False, "max_output_tokens": 3000}
            jobs.append(payload)
    with sqlite3.connect(cache) as db:
        db.execute("pragma journal_mode=wal")
        db.execute("create table if not exists answers(tag text primary key, result text not null)")
    print(f"Answering {len(jobs)} question/context/model combinations",flush=True)

    def answer(payload):
        return api(payload,cache)

    for i,result in enumerate(parallel(jobs,answer,workers)):
        context = CONTEXTS[i % len(CONTEXTS)]
        rows[i // len(CONTEXTS)]["answers"]["luna_" + context] = result

    def grade(pair):
        q,row = pair
        order = list(row["answers"])
        random.Random(q["id"]).shuffle(order)
        item = {"질문":q["question"],"기준답":q["reference_answer"],
                "근거":[[episode(a),source_text[a:b]] for a,b in q["answer"]],
                "답변":[row["answers"][k]["text"] for k in order]}
        grades, _ = grade_answers(item, JUDGE_INSTRUCTIONS, 3600, cache)
        for k,g in zip(order,grades,strict=True):
            row["answers"][k].update(g)
        return row

    print(f"Blind grading {len(rows)} sets",flush=True)
    rows = parallel(list(zip(questions,rows,strict=True)),grade,workers)
    report = {"stage":"development","source_sha256":baseline["source_sha256"],
              "gold_sha256":baseline["gold_sha256"],"baseline_sha256":hashlib.sha256(candidate_bytes).hexdigest(),
              "models":{"luna": LUNA},"judge":LUNA,"judge_instructions":JUDGE_INSTRUCTIONS,"rows":rows}
    temp=output.with_suffix(".tmp")
    temp.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    temp.replace(output)


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source",type=Path)
    p.add_argument("cache",type=Path)
    p.add_argument("--output",type=Path,default=ROOT / "results/development/exp_006_answer_context.json")
    p.add_argument("--workers",type=int,default=8)
    args=p.parse_args()
    run(args.source,args.cache,args.output,args.workers)

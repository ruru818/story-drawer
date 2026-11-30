"""Audit the paired grades against complete source episodes for both answer methods."""

import argparse
import hashlib
import json
from pathlib import Path
import random
import re

from openai_config import LUNA
from experiments.runners.answer_context import JUDGE_INSTRUCTIONS, grade_answers
from experiments.runners.query_variants import ROOT, parallel

INSTRUCTIONS = JUDGE_INSTRUCTIONS + (
    " 두 답변의 출처나 작성 방법은 추측하지 않는다. 모범 발췌 밖의 내용도 확인할 수 있도록 "
    "정답 장면이 실린 회차의 원문 전체를 제공한다. 무엇이 필수인지는 질문의 문구로 정한다. "
    "사람과 장소를 물었는데 기준답의 부가 묘사를 빼는 등 질문이 요구하지 않은 생략은 감점하지 않는다. "
    "추가 말이 기준답에 없다는 이유만으로 틀렸다고 추정하지 않는다. "
    "질문에 대한 핵심 주장과 원문이 실제로 모순되거나 핵심 요구를 빠뜨렸을 때 감점한다. "
    "다른 회차에 대해 덧붙인 내용을 제공한 원문만으로 확인할 수 없으면 그 사유만으로 감점하지 않는다. "
    "판단 근거를 쓸 때 틀리면 어느 진술이 원문과 다른지, 누락이면 질문이 어떤 사실을 요구했는지 명시한다."
)


def run(source, cache, output):
    if output.exists():
        raise FileExistsError(output)
    full_bytes = (ROOT / "results/development/exp_007_full_manuscript.json").read_bytes()
    full = json.loads(full_bytes)
    old_bytes = (ROOT / "results/development/exp_006_answer_context.json").read_bytes()
    gold_bytes = (ROOT / "questions/development.json").read_bytes()
    raw = source.read_bytes()
    if (hashlib.sha256(raw).hexdigest() != full["source_sha256"]
            or hashlib.sha256(old_bytes).hexdigest() != full["baseline_sha256"]
            or hashlib.sha256(gold_bytes).hexdigest() != full["gold_sha256"]):
        raise ValueError("Source or answers changed")
    manuscript = raw.decode()
    heads = list(re.finditer(r"^<(\d+)편>", manuscript, re.M))
    episodes = {int(h.group(1)): manuscript[h.start():end] for h, end in
                zip(heads, [h.start() for h in heads[1:]]+[len(manuscript)], strict=True)}

    def grade(job):
        q, n, o = job
        if not q["id"] == n["id"] == o["id"]:
            raise ValueError("Question mismatch")
        ep = list(dict.fromkeys(q["evidence_episodes"]))
        for i,(a,b) in zip(q["evidence_episodes"],q["answer"],strict=True):
            if manuscript[a:b] not in episodes[i]:
                raise ValueError(f"Evidence not found in episode {i}")
        saved = o["answers"]
        retrieved = saved["luna_all60"] if "luna_all60" in saved else saved["sol_all60"]
        texts = {"retrieved": retrieved["text"], "full": n["answer"]["text"]}
        order = list(texts)
        random.Random("episode:"+q["id"]).shuffle(order)
        item = {"질문": q["question"], "기준답": q["reference_answer"], "근거 원문": [episodes[i] for i in ep],
                "답변": [texts[k] for k in order]}
        scores, _ = grade_answers(item, INSTRUCTIONS, 3600, cache)
        return {"id":q["id"],"grades":dict(zip(order,scores,strict=True))}
    jobs = list(zip(json.loads(gold_bytes)["questions"],full["rows"],json.loads(old_bytes)["rows"],strict=True))
    rows=parallel(jobs,grade,8)
    result={"answer_report_sha256":hashlib.sha256(full_bytes).hexdigest(),"judge":LUNA,
            "instructions":INSTRUCTIONS,"rows":rows}
    tmp=output.with_suffix(".tmp")
    tmp.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    tmp.replace(output)


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source",type=Path)
    p.add_argument("cache",type=Path)
    p.add_argument("--output",type=Path,default=ROOT / "results/development/exp_007_episode_grades.json")
    args=p.parse_args()
    run(args.source,args.cache,args.output)

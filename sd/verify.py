"""A second model checks each claim against its chapter text.

Literal anchoring proves the quote exists; this pass asks whether the quote supports the claim.
Author analysis keeps only claims judged supported.
"""

from .llm import MODELS

VERDICTS = ["지지", "부분", "불일치"]
TOOL = {
    "name": "record_verdicts",
    "description": "각 주장이 인용과 본문으로 뒷받침되는지 판정한다.",
    "input_schema": {
        "type": "object",
        "properties": {
            "verdicts": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string"},
                        "verdict": {"type": "string", "enum": VERDICTS},
                        "reason": {"type": "string", "description": "지지가 아닐 때만 30자 이내"},
                    },
                    "required": ["id", "verdict"],
                },
            }
        },
        "required": ["verdicts"],
    },
}
SYSTEM = """너는 소설 지식 그래프의 검증자다. 다른 분석가가 소설 한 장에서 뽑은 주장들을 본문과 대조한다.

- 지지: 인용 대목(필요하면 같은 장 본문)이 주장을 분명히 뒷받침한다.
- 부분: 대체로 맞지만 과장되었거나, 관계의 방향·종류가 조금 어긋나거나, 인용만으로는 약하다.
- 불일치: 본문과 다르거나, 본문에 근거가 없거나, 다른 인물의 일을 잘못 연결했다.
- 본문에 적힌 것만 기준으로 판정한다. 작품에 대한 배경지식은 쓰지 않는다.
- 모든 주장 번호에 대해 빠짐없이 판정한다.
"""


def claim_text(c):
    if "temporal_mode" in c:
        return (f"사건: {c['title']} | 참여 대상: {', '.join(c['participants'])} | "
                f"장소: {c['place']} | 시점 표현: {c['time']} | 서술 방식: {c['temporal_mode']}")
    if "source" in c:
        return f"{c['source']} → {c['target']} [{c['type']}] {c['predicate']}"
    origin = f" (출처: {c['origin']})" if c.get("origin") else ""
    return f"{c['entity']}의 {c['attribute']}: {c['value']}{origin}"


def verify_chapter(llm, chapter, claims):
    lines = [f"제{chapter['n']}장 본문:"] + [f"[{pid}] {t}" for pid, t in chapter["paragraphs"]]
    if chapter.get("surrounding"):
        lines.insert(0, chapter["surrounding"])
    lines.append("\n주장 목록(번호 | 주장 | 인용 문단 | 인용):")
    lines += [f"{cid} | {claim_text(c)} | {c['evidence']['p']} | {c['evidence']['quote']}" for cid, c in claims]
    lines.append("\nrecord_verdicts 도구로 모든 번호를 판정하라.")
    ids = {cid for cid, _ in claims}

    def validate(raw):
        got = {v.get("id"): v for v in raw.get("verdicts", []) if v.get("verdict") in VERDICTS}
        missing = ids - set(got)
        if len(missing) > max(1, len(ids) // 20):
            raise ValueError(f"missing verdicts: {sorted(missing)[:15]}")
        return got

    return llm.tool_call(stage="verify", model=MODELS["verify"], system=SYSTEM, user="\n".join(lines), tool=TOOL,
                         max_tokens=12000, validate=validate)


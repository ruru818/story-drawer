"""Extraction schema and literal grounding for entities, relations and character states in one chapter."""

from .schema import ENTITY_TYPES, RELATION_TYPES, SENTIMENTS
from .source import anchor

EVIDENCE = {
    "type": "object",
    "properties": {
        "p": {"type": "string", "description": "문단 번호(예: ch3_p5)"},
        "quote": {"type": "string", "description": "그 문단 원문을 그대로 복사한 연속 문자열(10~80자)"},
    },
    "required": ["p", "quote"],
}
TOOL = {
    "name": "record_chapter",
    "description": "한 장에서 확인한 대상·관계·상태를 기록한다.",
    "input_schema": {
        "type": "object",
        "properties": {
            "entities": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "type": {"type": "string", "enum": ENTITY_TYPES},
                        "aliases": {"type": "array", "items": {"type": "string"}},
                        "desc": {"type": "string"},
                        "evidence": EVIDENCE,
                    },
                    "required": ["name", "type", "aliases", "desc", "evidence"],
                },
            },
            "relations": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "source": {"type": "string"},
                        "target": {"type": "string"},
                        "type": {"type": "string", "enum": list(RELATION_TYPES)},
                        "predicate": {"type": "string"},
                        "sentiment": {"type": "string", "enum": SENTIMENTS},
                        "evidence": EVIDENCE,
                    },
                    "required": ["source", "target", "type", "predicate", "sentiment", "evidence"],
                },
            },
            "states": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "entity": {"type": "string"},
                        "attribute": {"type": "string"},
                        "value": {"type": "string"},
                        "evidence": EVIDENCE,
                    },
                    "required": ["entity", "attribute", "value", "evidence"],
                },
            },
        },
        "required": ["entities", "relations", "states"],
    },
}
def clean_chapter(raw, chapter):
    """Keep only items whose evidence is literally in the chapter and whose references resolve."""
    paragraphs = dict(chapter["paragraphs"])
    stats = {"claims": 0, "exact": 0, "repaired": 0, "dropped": 0}

    def ground(item):
        stats["claims"] += 1
        hit = anchor(item.get("evidence"), paragraphs)
        if hit is None:
            stats["dropped"] += 1
            return None
        pid, start, end, exact = hit
        stats["exact" if exact else "repaired"] += 1
        return {"p": pid, "start": start, "end": end, "quote": paragraphs[pid][start:end]}

    entities, names = [], {}
    for e in raw.get("entities", []):
        name = str(e.get("name", "")).strip()
        if not name or e.get("type") not in ENTITY_TYPES or name in names:
            continue
        ev = ground(e)
        if ev is None:
            continue
        aliases = sorted({str(a).strip() for a in e.get("aliases", []) if str(a).strip() and str(a).strip() != name})
        entities.append({"name": name, "type": e["type"], "aliases": aliases, "desc": str(e.get("desc", "")), "evidence": ev})
        names[name] = name
    for e in entities:
        for a in e["aliases"]:
            names.setdefault(a, e["name"])

    relations = []
    for r in raw.get("relations", []):
        s, t = names.get(str(r.get("source", "")).strip()), names.get(str(r.get("target", "")).strip())
        if not s or not t or s == t or r.get("type") not in RELATION_TYPES:
            stats["claims"] += 1
            stats["dropped"] += 1
            continue
        ev = ground(r)
        if ev is not None:
            relations.append({"source": s, "target": t, "type": r["type"], "predicate": str(r.get("predicate", "")),
                              "sentiment": r.get("sentiment") if r.get("sentiment") in SENTIMENTS else "중립", "evidence": ev})

    states = []
    for s in raw.get("states", []):
        who = names.get(str(s.get("entity", "")).strip())
        if not who or not str(s.get("value", "")).strip():
            stats["claims"] += 1
            stats["dropped"] += 1
            continue
        ev = ground(s)
        if ev is not None:
            state = {"entity": who, "attribute": str(s.get("attribute", "")).strip(), "value": str(s["value"]).strip(), "evidence": ev}
            if isinstance(s.get("origin"), str):
                state["origin"] = s["origin"].strip()
            states.append(state)

    return {"n": chapter["n"], "entities": entities, "relations": relations, "states": states, "stats": stats}


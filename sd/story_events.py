"""Evidence-backed events in reading order. No inferred calendar is imposed on the manuscript."""

import re
from copy import deepcopy

from .extract import EVIDENCE

TEMPORAL_MODES = ["현재 장면", "회상", "예상", "불명"]
EVENT_TOOL = {
    "type": "array",
    "items": {
        "type": "object",
        "properties": {
            "title": {
                "type": "string",
                "description": "사건 한 가지의 구체적인 행동·변화·결과",
            },
            "participants": {"type": "array", "items": {"type": "string"}},
            "place": {
                "type": "string",
                "description": "인용 안에 명시된 사건 장소의 원문 표현, 없으면 빈 문자열",
            },
            "time": {
                "type": "string",
                "description": "인용 안에 명시된 사건 시점의 원문 표현, 없으면 빈 문자열",
            },
            "temporal_mode": {"type": "string", "enum": TEMPORAL_MODES},
            "evidence": deepcopy(EVIDENCE),
        },
        "required": [
            "title",
            "participants",
            "place",
            "time",
            "temporal_mode",
            "evidence",
        ],
    },
}


def sentence_evidence(text, quote):
    """Keep the quotation in its original sentence, including any reported speech."""
    start = text.index(quote)
    end = start + len(quote)
    left, right = 0, len(text)
    for gap in re.finditer(r"""[.!?。](?:[”’"']*)(\s+)""", text):
        if gap.end(1) <= start:
            left = gap.end(1)
        elif gap.start(1) >= end:
            right = gap.start(1)
            break
    return text[left:right].strip()


def grounded_events(items, paragraphs, names):
    """Only unambiguous quotations enter the semantic verification pass."""
    events = []
    seen = set()
    for item in items:
        if not isinstance(item, dict):
            continue
        title = item.get("title")
        mode = item.get("temporal_mode")
        ev = item.get("evidence")
        if (
            not isinstance(title, str)
            or not title.strip()
            or mode not in TEMPORAL_MODES
            or not isinstance(ev, dict)
        ):
            continue
        pid, quote = ev.get("p"), ev.get("quote")
        if not isinstance(quote, str) or len(quote.strip()) < 2:
            continue
        if not isinstance(pid, str) or paragraphs.get(pid, "").count(quote) != 1:
            hits = [p for p, text in paragraphs.items() if quote in text]
            if len(hits) != 1 or paragraphs[hits[0]].count(quote) != 1:
                continue
            pid = hits[0]
        quote = sentence_evidence(paragraphs[pid], quote)
        key = pid, quote, title.strip()
        if key in seen:
            continue
        seen.add(key)
        people = item.get("participants")
        participants = (
            [
                n
                for n in people
                if isinstance(n, str) and n and (n in names or n in quote)
            ]
            if isinstance(people, list)
            else []
        )
        event = {
            "title": title.strip(),
            "participants": list(dict.fromkeys(participants)),
            "temporal_mode": mode,
        }
        for field in ("place", "time"):
            literal = item.get(field)
            event[field] = (
                literal if isinstance(literal, str) and literal in quote else ""
            )
        event["evidence"] = {
            "p": pid,
            "quote": quote,
            "start": paragraphs[pid].index(quote),
        }
        events.append(event)
    return events


def restore_events(row):
    """Older stored results already carry verified predicates; retain them as dated-by-position actions."""
    analysis = row["result"]
    if "events" in analysis:
        return row
    events = []
    for relation in analysis["relations"]:
        if relation["type"] not in (
            "소유·전달",
            "거처·이동",
            "갈등·가해",
            "만남·대화",
            "참여",
            "인과",
            "은혜·도움",
        ):
            continue
        for claim in relation["evidence"]:
            if not claim.get("predicate"):
                continue
            events.append(
                {
                    **claim,
                    "title": claim["predicate"],
                    "participants": [relation["source"], relation["target"]],
                    "place": "",
                    "time": "",
                    "temporal_mode": "불명",
                }
            )
    for entity in analysis["entities"]:
        if entity["type"] == "사건":
            for state in entity["states"]:
                events.append(
                    {
                        **state,
                        "title": state["value"],
                        "participants": [entity["name"]],
                        "place": "",
                        "time": "",
                        "temporal_mode": "불명",
                    }
                )
    return {
        **row,
        "result": {**analysis, "events": sorted(events, key=lambda e: e["start"])},
    }

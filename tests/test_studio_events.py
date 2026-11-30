from unittest.mock import Mock
from uuid import uuid4

from sd import studio
from sd.story_events import restore_events
from sd.studio_chunking import Chunk


def test_ground_events_and_aliases_against_literal_text_and_verify_claims(monkeypatch):
    source = "🌧 어제 부두에서 연화는 편지를 받았다. 연화의 별명은 은별이었다."
    passage = "어제 부두에서 연화는 편지를 받았다."
    alias_text = "연화의 별명은 은별이었다."
    pid = "ch1_p0"
    event = {
        "title": "연화가 편지를 받음",
        "participants": ["연화", "무관한 사람"],
        "place": "부두",
        "time": "어제",
        "temporal_mode": "회상",
        "evidence": {"p": pid, "quote": passage},
    }
    model = Mock()

    def respond(**call):
        if call["stage"] == "extract":
            return {
                "entities": [
                    {
                        "name": "연화",
                        "type": "인물",
                        "aliases": ["은별", "근거 없는 이름"],
                        "evidence": {"p": pid, "quote": alias_text},
                    }
                ],
                "states": [],
                "relations": [],
                "events": [
                    event,
                    {**event, "title": "배가 도착함"},
                    {**event, "evidence": {"p": pid, "quote": "원고에 없는 문장"}},
                ],
            }
        assert "연화가 편지를 받음" in call["user"] and "부두" in call["user"]
        assert (
            "무관한 사람" not in call["user"] and "원고에 없는 문장" not in call["user"]
        )
        return call["validate"](
            {
                "verdicts": [
                    {"id": "e0", "verdict": "지지"},
                    {"id": "e1", "verdict": "부분"},
                    {"id": "a0_1", "verdict": "지지"},
                ]
            }
        )

    model.tool_call.side_effect = respond
    monkeypatch.setattr(studio, "Model", lambda rows: model)
    result = studio.section_analysis(0, Chunk(14, 14 + len(source), 0, source))
    (found,) = result["events"]
    assert found["start"] == 14
    assert found["end"] == 14 + source.index(passage) + len(passage)
    assert (found["time"], found["place"], found["participants"]) == (
        "어제",
        "부두",
        ["연화"],
    )
    (character,) = result["entities"]
    assert character["aliases"] == ["은별"]
    (hit,) = character["alias_evidence"]
    assert hit["start"] == 14 + source.index(alias_text)


def test_bundled_timeline_points_to_original_text_and_separates_recollection():
    draft = studio.sample()
    source = draft["source"]
    events = [e for row in draft["analysis"] for e in row["result"]["events"]]
    assert {"회상", "예상", "현재 장면"} <= {e["temporal_mode"] for e in events}
    for event in events:
        assert event["quote"] and source[event["start"]:event["end"]] == event["quote"]
        assert event["time"] in event["quote"] and event["place"] in event["quote"]


def test_legacy_actions_keep_their_original_evidence_and_do_not_invent_dates():
    quote = {
        "start": 44,
        "end": 53,
        "quote": "편지를 건넸다.",
        "predicate": "편지를 전달함",
    }
    row = {
        "ordinal": 0,
        "result": {
            "entities": [],
            "relations": [
                {
                    "source": "연화",
                    "target": "은결",
                    "type": "소유·전달",
                    "evidence": [quote],
                }
            ],
        },
    }
    derived = restore_events(row)
    (event,) = derived["result"]["events"]
    assert event["quote"] == quote["quote"] and event["start"] == 44
    assert event["time"] == event["place"] == "" and event["temporal_mode"] == "불명"
    assert restore_events(derived) is derived
    assert "events" not in row["result"]


def test_stored_draft_can_chat_with_only_the_configured_openai_key(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setenv("OPENAI_API_KEY", "test-only")
    db = Mock()
    db.user_id = str(uuid4())
    db.book.return_value = {"source": "원문.", "layout": [[0, 3, 0]]}
    db.rpc.return_value = [{"ordinal": 0}]
    turn = {"answer": "원문입니다.", "citations": []}
    db.select.side_effect = [[], [], [turn]]
    monkeypatch.setattr(studio, "embed", lambda _: [[0.5]])
    monkeypatch.setattr(studio, "ranked_sections", lambda *args: [0])
    monkeypatch.setattr(studio, "answer_question", lambda *args: (turn["answer"], []))
    assert (
        studio.ask(uuid4(), studio.Ask(id=uuid4(), question="무슨 글이야?"), db) == turn
    )

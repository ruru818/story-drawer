from sd.extract import clean_chapter
from sd.source import anchor

CHAPTER = {
    "n": 1,
    "paragraphs": [
        ["ch1_p1", "경성학교 영어 교사 이형식은 오후 두시 사년급 영어 시간을 마치고."],
        ["ch1_p2", "“미스터 리, 어디로 가는가” 하는 소리에 놀라 고개를 들었다. 신우선이 내려온다."],
        ["ch1_p3", "“그러니 어디로 갈지 길을 알아야"],
        ["ch1_p4", "아니합니까.” 하고 ‘이 사람이 누구인가’ 하였다. ‘월향’이라 하였다."],
    ],
}


def test_anchor_exact_repaired_and_rejected():
    paras = dict(CHAPTER["paragraphs"])
    assert anchor({"p": "ch1_p1", "quote": "영어 교사 이형식은"}, paras)[3] is True
    pid, s, e, exact = anchor({"p": "ch1_p2", "quote": "영어  교사이형식은"}, paras)
    assert (pid, exact) == ("ch1_p1", False) and paras[pid][s:e] == "영어 교사 이형식은"
    assert anchor({"p": "ch1_p1", "quote": "수학 교사 이형식은"}, paras) is None


def test_clean_chapter_drops_ungrounded_claims_and_maps_aliases():
    raw = {
        "entities": [
            {"name": "이형식", "type": "인물", "aliases": ["미스터 리", "형식"], "desc": "영어 교사",
             "evidence": {"p": "ch1_p1", "quote": "영어 교사 이형식은"}},
            {"name": "신우선", "type": "인물", "aliases": [], "desc": "친구", "evidence": {"p": "ch1_p2", "quote": "신우선이 내려온다"}},
            {"name": "유령", "type": "인물", "aliases": [], "desc": "없음", "evidence": {"p": "ch1_p2", "quote": "원문에 없는 말"}},
        ],
        "relations": [
            {"source": "신우선", "target": "미스터 리", "type": "만남·대화", "predicate": "말을 건다", "sentiment": "긍정",
             "evidence": {"p": "ch1_p2", "quote": "어디로 가는가"}},
            {"source": "유령", "target": "이형식", "type": "만남·대화", "predicate": "x", "sentiment": "중립",
             "evidence": {"p": "ch1_p2", "quote": "어디로 가는가"}},
        ],
        "states": [{"entity": "형식", "attribute": "직업", "value": "영어 교사", "evidence": {"p": "ch1_p1", "quote": "경성학교 영어 교사"}}],
    }
    out = clean_chapter(raw, CHAPTER)
    assert [e["name"] for e in out["entities"]] == ["이형식", "신우선"]
    assert out["relations"][0]["target"] == "이형식" and len(out["relations"]) == 1
    assert out["states"][0]["entity"] == "이형식"
    assert out["stats"]["dropped"] == 2


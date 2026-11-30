import unittest
from unittest.mock import Mock

from sd import author_analysis as analysis


class AuthorAnalysisTest(unittest.TestCase):
    def setUp(self):
        self.chapter = {"n": 2, "title": "다리", "paragraphs": [
            ["ch2_p1", "🌙 은새는 은빛 열쇠를 주웠다. 문은 닫혔다. 문은 닫혔다."],
            ["ch2_p2", "은새는 열쇠를 소매에 달았다."],
        ]}

    def test_returns_only_supported_unambiguous_anchored_evidence(self):
        def evidence(p, quote):
            return {"p": p, "quote": quote}

        first = evidence("ch2_p1", "은새는 은빛 열쇠를 주웠다.")
        last = evidence("ch2_p2", "열쇠를 소매에 달았다.")
        bad = evidence("ch2_p1", "문은 닫혔다.")
        entities = [{"name": n, "type": kind, "aliases": [], "desc": "", "evidence": first}
                    for n, kind in [("은새", "인물"), ("열쇠", "사물")]]
        states = [{"entity": "열쇠", "attribute": "위치", "value": value, "origin": "서술", "evidence": ev}
                  for value, ev in [("문", bad), ("소매", last), ("책상", first)]]
        model = Mock()

        def respond(**kw):
            if kw["stage"] == "extract":
                return {"entities": entities, "states": states, "relations": [
                    {"source": "은새", "target": "열쇠", "type": "소유·전달", "predicate": "주웠다", "evidence": first}]}
            self.assertIn("출처: 서술", kw["user"])
            return kw["validate"]({"verdicts": [
                {"id": "s0", "verdict": "지지"}, {"id": "s1", "verdict": "부분"}, {"id": "r0", "verdict": "지지"}]})

        model.tool_call.side_effect = respond
        result = analysis.analyze(self.chapter, model)
        result_entities = {e["name"]: e for e in result["entities"]}
        self.assertEqual(result_entities["열쇠"]["states"], [{
            "ch": 2, **last, "start": 4, "end": 4 + len(last["quote"]), "attribute": "위치", "value": "소매", "source": "서술",
        }])
        self.assertEqual(result["relations"][0]["evidence"][0]["start"], 3)
        self.assertEqual(set(result_entities), {"은새", "열쇠"})


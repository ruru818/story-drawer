"""Run from the repository root:
PYTHONPATH=.:experiments:experiments/core python -m unittest discover -s experiments/tests
"""

import json
import sqlite3
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from types import SimpleNamespace
from unittest.mock import patch

from ana import timeline
from experiments.runners import answer_context, query_variants
import benchmark
import openai_config
import retrieval_eval


class ApiCostTests(unittest.TestCase):
    def test_fixed_and_duplicate_grades(self):
        item = {"기준답": "삼십 전", "답변": ["삼십 전", " ", "삼십 전"]}
        with patch.object(answer_context, "api") as call:
            grades, usage = answer_context.grade_answers(item, "", 1000, None)
            call.assert_not_called()
            self.assertEqual([g["grade"] for g in grades], ["complete", "missed", "complete"])
            self.assertEqual(usage["total_tokens"], 0)
            item["답변"] = ["삼십 전이다.", "삼십 전", "오십 전", "삼십 전이다."]
            call.return_value = {"text": json.dumps({"grades": [
                {"grade": "complete", "why": "A"}, {"grade": "missed", "why": "B"}]}),
                "usage": {"total_tokens": 18}}
            grades, usage = answer_context.grade_answers(item, "", 1000, None)
            call.assert_called_once()
            sent = json.loads(call.call_args.args[0]["input"])
            self.assertEqual(sent["답변"], ["삼십 전이다.", "오십 전"])
            self.assertEqual([g["grade"] for g in grades], ["complete", "complete", "missed", "complete"])
            self.assertEqual(grades[0], grades[3])
            self.assertEqual(usage["total_tokens"], 18)

    def test_simultaneous_identical_requests_share_one_answer(self):
        workers = 8
        barrier = Barrier(workers)
        with tempfile.TemporaryDirectory() as tmp:
            cache = Path(tmp) / "cache.sqlite"
            with sqlite3.connect(cache) as db:
                db.execute("create table answers(tag text primary key, result text not null)")

            def worker(_):
                barrier.wait(timeout=5)
                return answer_context.api({"input": "example"}, cache)

            def respond(_):
                time.sleep(0.05)
                return {"text": "example result"}

            with patch.object(answer_context, "request_answer", side_effect=respond) as call:
                with ThreadPoolExecutor(workers) as pool:
                    answers = list(pool.map(worker, range(workers)))
                self.assertEqual(answers, [{"text": "example result"}] * workers)
                call.assert_called_once()

    def test_episode_prefix_is_shared_while_focus_changes(self):
        chunks = [SimpleNamespace(text=f"구절 {i}", start=10*i) for i in range(7)]
        episodes = ["1"]*6 + ["2"]
        sent = []

        def answer(payload, _):
            shared, task = payload["input"]
            prefix = shared["content"][0]
            self.assertEqual(prefix["prompt_cache_breakpoint"], {"mode": "explicit"})
            episode = json.loads(prefix["text"])
            focus = json.loads(task["content"])["대상구간"]
            sent.append((episode["회차"], prefix["text"], focus))
            rows = [{"chunk": i, "quote": chunks[i].text, "name": "김 첨지", "attribute": "상태",
                     "value": "등장", "source": "서술", "aliases": []} for i in focus]
            return {"text": json.dumps({"rows": rows})}

        with tempfile.TemporaryDirectory() as tmp, patch.object(timeline, "passages", return_value=(chunks, episodes)):
            with patch.object(timeline, "api", side_effect=answer):
                records, dropped = timeline.extract_observations(b"sample", Path(tmp)/"index.sqlite", 2)
        first = [row for row in sent if row[0] == "1"]
        self.assertEqual(first[0][1], first[1][1])
        self.assertEqual([row[2] for row in first], [[0, 1, 2, 3, 4], [5]])
        self.assertEqual([r["chunk"] for r in records], list(range(7)))
        self.assertEqual(dropped, 0)

    def test_subscription_rejects_api_login_before_sending_prompt(self):
        status = SimpleNamespace(returncode=0, stdout="", stderr="Logged in using an API key")
        with patch.dict("os.environ", {"OPENAI_API_KEY": "offline", "CODEX_API_KEY": "offline"}):
            with patch("openai_config.subprocess.run", return_value=status) as call:
                with self.assertRaisesRegex(openai_config.SubscriptionUnavailable, "Sign in with ChatGPT"):
                    openai_config.request_answer(openai_config.response_body({"input": "test"}))
        call.assert_called_once()
        self.assertEqual(call.call_args.args[0], ["codex", "login", "status"])
        self.assertNotIn("OPENAI_API_KEY", call.call_args.kwargs["env"])
        self.assertNotIn("CODEX_API_KEY", call.call_args.kwargs["env"])

    def test_subscription_limit_stops_after_one_attempt(self):
        login = SimpleNamespace(returncode=0, stdout="Logged in using ChatGPT", stderr="")
        quota = SimpleNamespace(returncode=1, stdout=json.dumps({
            "type": "turn.failed", "error": {"message": "usage_limit_reached"}}), stderr="")
        with patch("openai_config.subprocess.run", side_effect=[login, quota]) as call:
            with self.assertRaisesRegex(openai_config.SubscriptionUnavailable, "usage limit"):
                openai_config.request_answer(openai_config.response_body({"input": "test"}))
        self.assertEqual([c.args[0][:2] for c in call.call_args_list],
                         [["codex", "login"], ["codex", "exec"]])

    def test_rejected_network_or_tool_use_does_not_save_an_answer(self):
        def cli(cmd, **opts):
            if cmd[1] == "login":
                return SimpleNamespace(returncode=0, stdout="Logged in using ChatGPT", stderr="")
            if "network" in opts["input"]:
                return SimpleNamespace(returncode=1, stdout="", stderr="403 Domain forbidden")
            Path(cmd[cmd.index("-o") + 1]).write_text("unusable answer")
            events = [{"type": "item.completed", "item": {"type": "command_execution"}},
                      {"type": "turn.completed", "usage": {"input_tokens": 1, "output_tokens": 1}}]
            return SimpleNamespace(returncode=0, stdout="\n".join(map(json.dumps, events)), stderr="")

        with tempfile.TemporaryDirectory() as folder, patch("openai_config.subprocess.run", side_effect=cli):
            path = Path(folder) / "cache.sqlite"
            with sqlite3.connect(path) as db:
                db.execute("create table answers(tag text primary key, result text)")
                for prompt, message in (("network", "chatgpt.com"), ("tool", "attempted to use a tool")):
                    with self.assertRaisesRegex(openai_config.SubscriptionUnavailable, message):
                        answer_context.api({"input": prompt}, path)
                self.assertEqual(db.execute("select count(*) from answers").fetchone()[0], 0)

    def test_structured_cli_result_reaches_rewrite_and_rerank(self):
        def cli(cmd, **opts):
            if cmd[1] == "login":
                return SimpleNamespace(returncode=0, stdout="", stderr="Logged in using ChatGPT")
            self.assertEqual(cmd[cmd.index("--model") + 1], "gpt-6-luna")
            self.assertIn('model_reasoning_effort="high"', cmd)
            self.assertIn('forced_login_method="chatgpt"', cmd)
            self.assertEqual(cmd[-1], "-")
            self.assertEqual(Path(cmd[cmd.index("-o") + 1]).parent, opts["cwd"])
            self.assertIn("상자", opts["input"])
            schema = json.loads(Path(cmd[cmd.index("--output-schema") + 1]).read_text())
            value = {"ids": [2, 1]} if "ids" in schema["properties"] else {"rewrite": "상자 색", "parts": []}
            Path(cmd[cmd.index("-o") + 1]).write_text(json.dumps(value))
            return SimpleNamespace(returncode=0, stderr="", stdout=json.dumps({
                "type": "turn.completed", "usage": {"input_tokens": 11, "output_tokens": 3}}))

        with tempfile.TemporaryDirectory() as folder, patch("openai_config.subprocess.run", side_effect=cli) as call:
            path = Path(folder) / "cache.sqlite"
            with sqlite3.connect(path) as db:
                db.execute("create table transforms(tag text primary key, value text)")
                db.execute("create table reranks(tag text primary key, result text)")
                corpus = [SimpleNamespace(text="빨간 상자"), SimpleNamespace(text="파란 상자")]
                for _ in range(2):
                    self.assertEqual(query_variants.transform("상자의 색은?", path)["rewrite"], "상자 색")
                    result = retrieval_eval.rerank("상자의 색은?", [0, 1], corpus, db, count=2)
                    self.assertEqual(result["hits"], [1, 0])
                    self.assertEqual(result["provider"], "codex_subscription")
                    self.assertEqual(result["input_tokens"], 11)
            self.assertEqual(sum(c.args[0][1] == "exec" for c in call.call_args_list), 2)

    def test_embeddings_use_existing_vectors_and_stop_on_cache_miss(self):
        with sqlite3.connect(":memory:") as db:
            benchmark.fill_cache(db, [])
            db.execute("insert into vectors values (?,?)", (benchmark.key("cached"), b"stored"))
            benchmark.fill_cache(db, ["cached", "cached"])
            with self.assertRaisesRegex(benchmark.MissingEmbeddings, "Missing 1 cached"):
                benchmark.fill_cache(db, ["cached", "new", "new"])
            self.assertEqual(db.execute("select count(*) from vectors").fetchone()[0], 1)

"""Public edition, author upload and source grounding contracts for the Render service."""

import hashlib
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from sd import studio, studio_providers as providers
from sd.studio_chunking import Chunk
from sd.studio_retrieval import context, hybrid_rank


def test_public_workspace_has_only_the_half_edition_and_verified_evidence():
    client = TestClient(studio.app)
    assert client.get("/").status_code == 200
    sample = client.get("/api/sample").json()
    source = sample["source"]
    assert len(source) == sample["edition"]["full_chars"] // 2 == 5085
    assert hashlib.sha256(source.encode()).hexdigest() == sample["edition"]["sha256"]
    assert "".join(source[s:e] for s, e, _ in sample["layout"]) == source
    assert {r["ordinal"] for r in sample["analysis"]} == set(
        range(len(sample["layout"]))
    )
    evidence = []
    for row in sample["analysis"]:
        evidence.extend(s for e in row["result"]["entities"] for s in e["states"])
        evidence.extend(
            hit for edge in row["result"]["relations"] for hit in edge["evidence"]
        )
    assert evidence and all(
        source[e["start"] : e["end"]] == e["quote"] for e in evidence
    )
    assert client.get("/api/books").status_code == 401
    assert (
        client.post("/api/books?title=test", content="원고".encode()).status_code == 401
    )
    assert client.get("/data/demo/lucky-half.json").status_code == 404
    for row in sample["analysis"]:
        data = row["result"]
        evidence = [s for ent in data["entities"] for s in ent["states"]]
        evidence += [s for edge in data["relations"] for s in edge["evidence"]]
        for ev in evidence:
            assert source[ev["start"] : ev["end"]] == ev["quote"]


class FakeDB:
    def __init__(self):
        self.user_id = str(uuid4())
        self.id = str(uuid4())
        self.row = None
        self.vecs = []
        self.turns = []
        self.lease = None

    def rpc(self, name, **v):
        if name == "begin_book":
            if self.row is None:
                layout = v["p_layout"]
                self.row = dict(
                    id=self.id,
                    title=v["p_title"],
                    source=v["p_source"],
                    layout=layout,
                    indexed=0,
                    chunk_count=len(layout),
                )
            return self.id
        if name == "claim_batch":
            assert not self.lease
            self.lease = v["p_lease"]
            return self.row["indexed"]
        if name == "release_batch":
            self.lease = None
            return
        if name == "store_batch":
            assert self.lease == v["p_lease"]
            self.vecs.extend(v["p_rows"])
            self.row["indexed"] = len(self.vecs)
            self.lease = None
            return len(self.vecs)
        if name == "match_chunks":
            return [{"ordinal": i} for i in range(len(self.vecs))]
        raise AssertionError(name)

    def book(self, book_id, **_):
        assert str(book_id) == self.id
        return self.row.copy()

    def select(self, table, **v):
        if table == "turns":
            return [
                row
                for row in self.turns
                if not v.get("id") or "eq." + row["id"] == v["id"]
            ]
        if table == "analysis":
            return []
        if table == "books":
            return [self.row]
        raise AssertionError(table)

    def insert_once(self, table, conflict, record):
        assert table == "turns"
        self.turns.append(record)


def test_upload_index_and_ask_through_the_author_routes(monkeypatch):
    db = FakeDB()
    studio.app.dependency_overrides[studio.author] = lambda: db
    monkeypatch.setenv("OPENAI_API_KEY", "test-only")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-only")
    calls = []

    def network(method, url, **kw):
        calls.append(url)
        if url.endswith("/embeddings"):
            assert kw["json"]["model"] == "text-embedding-3-large"
            return {
                "data": [
                    {"index": i, "embedding": [1.0] + [0.0] * 1535}
                    for i, _ in enumerate(kw["json"]["input"])
                ]
            }
        tool = kw["json"]["tools"][0]["name"]
        return {
            "stop_reason": "tool_use",
            "content": [
                {
                    "type": "tool_use",
                    "name": tool,
                    "input": {
                        "answer": "등불을 들었다.",
                        "citations": [
                            {"ordinal": 0, "quote": "등불을 들었다."},
                            {"ordinal": 0, "quote": "없는 문장"},
                        ],
                    },
                }
            ],
        }

    monkeypatch.setattr(providers, "network", network)
    try:
        client = TestClient(studio.app)
        raw = "\ufeff🌧\r\n그는 등불을 들었다.\r\n".encode()
        assert client.post("/api/books?title=새벽", content=raw).status_code == 422
        assert db.row is None
        client.headers.update({"X-Story-Index-Recipe": "group400-v1"})
        assert client.post("/api/books?title=새벽", content=raw).status_code == 201
        url = "/api/books/" + db.id
        assert client.get(url).json()["source"].encode() == raw
        client.headers.pop("X-Story-Index-Recipe")
        assert client.post(url + "/index").status_code == 422
        assert not calls
        client.headers.update({"X-Story-Index-Recipe": "group400-v1"})
        assert client.post(url + "/index").json()["indexed"] == 1
        client.headers.pop("X-Story-Index-Recipe")
        assert client.post(url + "/index").json()["indexed"] == 1
        client.headers.update({"X-Story-Index-Recipe": "group400-v1"})
        req = {"id": str(uuid4()), "question": "무엇을 들었어?"}
        answer = client.post(url + "/chat", json=req).json()
        assert answer["answer"] == "등불을 들었다."
        assert len(answer["citations"]) == 1
        hit = answer["citations"][0]
        assert raw.decode()[hit["start"] : hit["end"]] == hit["quote"]
        assert client.post(url + "/chat", json=req).json() == answer
        assert client.get(url).json()["turns"] == [answer]
        assert len(calls) == 3
        for invalid in [b"\xff", b"  ", b"\x00"]:
            assert client.post("/api/books?title=x", content=invalid).status_code == 422
        assert (
            client.post(
                "/api/books?title=x", content=b"a" * (studio.MAX_UPLOAD + 1)
            ).status_code
            == 413
        )
    finally:
        studio.app.dependency_overrides.pop(studio.author, None)


def test_hybrid_and_neighbor_budget():
    parts = [
        Chunk(i, i + 1, 0 if i < 2 else 1, t)
        for i, t in enumerate(["등불의 위치", "등불과 사람", "바다"])
    ]
    assert hybrid_rank("등불", parts, [0, 2, 1])[0] == 0
    assert context([1], parts) == [1, 0]
    assert context([1], parts, budget=0) == []


def test_render_text_provider_matches_disclosure_and_uses_named_function(monkeypatch):
    import json

    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "managed-reference")
    monkeypatch.setenv("OPENAI_API_KEY", "test-only")
    assert TestClient(studio.app).get("/api/config").json()["text_provider"] == "OpenAI"

    def network(method, url, **options):
        assert method == "POST" and url == "https://api.openai.com/v1/responses"
        request = options["json"]
        assert request["tool_choice"] == {"type": "function", "name": "answer_author"}
        assert request["store"] is False and request["tools"][0]["strict"] is False
        return {
            "status": "completed",
            "output": [
                {
                    "type": "function_call",
                    "name": "answer_author",
                    "arguments": json.dumps(
                        {
                            "answer": "등불입니다.",
                            "citations": [{"ordinal": 0, "quote": "등불을 들었다."}],
                        }
                    ),
                }
            ],
        }

    monkeypatch.setattr(providers, "network", network)
    chunk = Chunk(0, 10, 0, "그는 등불을 들었다.")
    answer, quotes = providers.answer_question(
        "무엇을 들었어?", [], [chunk], [0], providers.Model()
    )
    assert answer == "등불입니다." and quotes[0]["quote"] == "등불을 들었다."
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test-only")
    assert providers.text_provider() == "Anthropic"


def test_browser_config_refuses_privileged_keys(monkeypatch):
    import base64
    import json

    client = TestClient(studio.app)
    for role in ("anon", "service_role"):
        payload = (
            base64.urlsafe_b64encode(json.dumps({"role": role}).encode())
            .decode()
            .rstrip("=")
        )
        key = f"header.{payload}.test"
        monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", key)
        expected = key if role == "anon" else ""
        assert client.get("/api/config").json()["publishable_key"] == expected
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_secret_local_fixture")
    assert client.get("/api/config").json()["publishable_key"] == ""


def test_public_sample_publisher_reuses_a_completed_index(monkeypatch):
    from sd import studio_sample

    public = studio.sample()
    saved = []
    calls = []
    writes = []
    monkeypatch.setenv("SD_SAMPLE_SEED_TOKEN", str(uuid4()))

    def rpc(name, **params):
        if name == "claim_lucky_sample":
            return "ready" if saved else "claimed"
        assert name == "store_lucky_sample"
        assert params["p_source"] == public["source"]
        assert params["p_layout"] == public["layout"]
        writes.append(name)
        if len(writes) == 1:
            raise ValueError("temporary database failure")
        saved.extend(params["p_vectors"])
        return len(saved)

    def embeddings(parts):
        assert "".join(parts) == public["source"]
        calls.append(len(parts))
        return [[1.0] + [0.0] * 1535 for _ in parts]

    monkeypatch.setattr(studio_sample, "rpc", rpc)
    monkeypatch.setattr(studio_sample, "embed", embeddings)
    with pytest.raises(ValueError, match="temporary database failure"):
        studio_sample.publish_once(studio.sample)
    assert studio_sample.publish_once(studio.sample)
    assert studio_sample.publish_once(studio.sample)
    assert len(saved) == 19 and calls == [19]
    monkeypatch.setattr(studio_sample, "rpc", lambda name, **params: "busy")
    assert studio_sample.publish_once(studio.sample) is False


def test_an_author_can_open_the_seeded_sample_without_embedding_again(monkeypatch):
    class SampleDB(FakeDB):
        def rpc(self, name, **params):
            if name == "attach_lucky_sample":
                assert params["p_book"] == self.id
                self.row["indexed"] = self.row["chunk_count"]
                return self.row["indexed"]
            return super().rpc(name, **params)

    db = SampleDB()
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    studio.app.dependency_overrides[studio.author] = lambda: db
    try:
        client = TestClient(studio.app)
        added = client.post("/api/books/sample")
        assert added.status_code == 201
        path = "/api/books/" + added.json()["id"]
        opened = client.get(path).json()
        assert opened["source"] == studio.sample()["source"]
        assert opened["indexed"] == opened["chunk_count"] == 19
        assert client.post(path + "/index").json()["indexed"] == 19
        assert (
            client.post(path + "/analysis/0").json() == studio.sample()["analysis"][0]
        )
        assert client.post("/api/books/sample").json() == added.json()
    finally:
        studio.app.dependency_overrides.pop(studio.author, None)


def test_anthropic_requests_leave_room_for_thinking_and_fall_back(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test-only")
    sent = []

    def network(method, url, **kw):
        sent.append(kw)
        name = kw["json"]["tools"][0]["name"]
        return {
            "stop_reason": "tool_use",
            "content": [
                {"type": "thinking", "thinking": ""},
                {"type": "tool_use", "name": name, "input": {"ok": True}},
            ],
        }

    monkeypatch.setattr(providers, "network", network)
    tool = {"name": "answer", "description": "d", "input_schema": {"type": "object"}}
    data = providers.Model().tool_call(
        stage="chat", model="claude-sonnet-5-5", system="s", user="u", tool=tool, max_tokens=2200
    )
    assert data == {"ok": True}
    body, headers = sent[0]["json"], sent[0]["headers"]
    assert body["tool_choice"] == {"type": "auto"}
    assert body["max_tokens"] >= 4096 and body["output_config"] == {"effort": "medium"}
    assert body["fallbacks"] == "default"
    assert headers["anthropic-beta"] == "server-side-fallback-2026-07-01"
    assert "thinking" not in body and "temperature" not in body

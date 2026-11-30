"""Render entry point for the private author workspace and the public first-half reading sample."""

import asyncio
from contextlib import asynccontextmanager, suppress
from functools import lru_cache
import hashlib
import json
from pathlib import Path
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from .author_analysis import analyze
from . import studio_sample
from .story_events import restore_events
from .studio_chunking import Chunk, chunks
from .studio_providers import (
    AuthorDB,
    Model,
    answer_question,
    embed,
    env,
    google_login_enabled,
    provider_turn,
    ranked_sections,
    require_provider,
    supabase_config,
    text_provider,
)

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
DEMO = ROOT / "data/demo"
PUBLIC_EXAMPLE = ROOT / ".studio-build/sample-answer.json"
MAX_UPLOAD = 2 * 1024 * 1024


@asynccontextmanager
async def lifespan(_app):
    publisher = asyncio.create_task(studio_sample.publish_when_ready(sample))
    try:
        yield
    finally:
        publisher.cancel()
        with suppress(asyncio.CancelledError):
            await publisher


app = FastAPI(
    title="스토리드로어",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    if request.url.path.startswith("/api"):
        response.headers["Cache-Control"] = "no-store"
    return response


def author(authorization: Annotated[str | None, Header()] = None):
    prefix, _, token = (authorization or "").partition(" ")
    if prefix.lower() != "bearer" or not token or len(token) > 16000:
        raise HTTPException(401, "작가 계정으로 로그인해 주세요.")
    return AuthorDB(token)


DB = Annotated[AuthorDB, Depends(author)]


def layout_for(source):
    return [[p.start, p.end, p.section] for p in chunks(source, "group400")]


def parts_for(book):
    return [
        Chunk(s, e, section, book["source"][s:e]) for s, e, section in book["layout"]
    ]


@app.get("/")
def studio():
    return FileResponse(WEB / "index.html", media_type="text/html")


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/config")
def config():
    url, key = supabase_config()
    return {
        "supabase_url": url,
        "publishable_key": key,
        "google_login_enabled": google_login_enabled(url, key),
        "text_provider": text_provider(),
    }


@app.get("/api/sample")
@lru_cache(maxsize=1)
def sample():
    meta = json.loads((DEMO / "lucky-half.json").read_text(encoding="utf-8"))
    raw = (DEMO / "lucky-half.txt").read_bytes()
    if hashlib.sha256(raw).hexdigest() != meta["sha256"]:
        raise RuntimeError("Public edition checksum mismatch.")
    source = raw.decode("utf-8")
    layout = layout_for(source)
    annotations = json.loads((DEMO / "lucky-analysis.json").read_text(encoding="utf-8"))
    if annotations["sha256"] != meta["sha256"]:
        raise RuntimeError("Public annotation checksum mismatch.")
    example = None
    if PUBLIC_EXAMPLE.is_file():
        saved = json.loads(PUBLIC_EXAMPLE.read_text(encoding="utf-8"))
        if saved["sha256"] == meta["sha256"]:
            example = saved
    return {
        "id": "sample",
        "title": meta["title"],
        "source": source,
        "edition": meta,
        "chunk_count": len(layout),
        "layout": layout,
        "analysis": annotations["rows"],
        "example": example,
        "turns": [],
    }


@app.get("/api/books")
def books(db: DB):
    rows = db.select(
        "books",
        select="id,title,chunk_count,indexed,created_at,content_hash",
        order="created_at.desc",
    )
    edition = sample()
    for row in rows:
        digest = row.pop("content_hash", None)
        row["current_manuscript"] = digest == edition["edition"]["sha256"]
        if row["current_manuscript"] and row["title"] == "운수 좋은 날 · 앞 50%":
            row["title"] = edition["title"]
    return rows


@app.get("/api/sample/status")
def sample_status():
    count = studio_sample.rpc("lucky_sample_status") if all(supabase_config()) else None
    return {"indexed": count, "chunk_count": sample()["chunk_count"]}


def ingest(raw, title, db):
    try:
        source = raw.decode(
            "utf-8"
        )  # Preserve BOM, CRLF, spacing and non-BMP characters.
    except UnicodeDecodeError:
        raise HTTPException(
            422, "텍스트 파일을 UTF-8로 저장한 뒤 다시 올려 주세요."
        ) from None
    if not source.lstrip("\ufeff").strip() or "\0" in source:
        raise HTTPException(422, "내용이 있는 UTF-8 TXT 파일을 선택해 주세요.")
    title = title.strip()
    if not title or "\0" in title:
        raise HTTPException(422, "작품 제목을 입력해 주세요.")
    layout = layout_for(source)
    book_id = db.rpc(
        "begin_book",
        p_title=title,
        p_source=source,
        p_hash=hashlib.sha256(raw).hexdigest(),
        p_layout=layout,
    )
    if source == sample()["source"]:
        db.rpc("attach_lucky_sample", p_book=book_id)
    return {"id": book_id}


@app.post("/api/books/sample", status_code=201)
def add_sample(db: DB):
    public = sample()
    return ingest(public["source"].encode("utf-8"), public["title"], db)


def require_index_approval(request: Request):
    if request.headers.get("X-Story-Index-Recipe") != "group400-v1":
        raise HTTPException(422, "검색 색인을 만드는 기준을 확인하고 승인해 주세요.")


@app.post("/api/books", status_code=201)
async def new_book(
    request: Request, db: DB, title: Annotated[str, Query(min_length=1, max_length=160)]
):
    require_index_approval(request)
    raw = bytearray()
    async for data in request.stream():
        if len(raw) + len(data) > MAX_UPLOAD:
            raise HTTPException(413, "2 MiB 이하의 TXT 파일을 선택해 주세요.")
        raw.extend(data)
    return await run_in_threadpool(ingest, bytes(raw), title, db)


def paged_analysis(db, book_id):
    rows = []
    # Supabase's default PostgREST cap is 1,000 rows.
    while True:
        page = db.select(
            "analysis",
            book_id=f"eq.{book_id}",
            select="ordinal,result",
            order="ordinal",
            offset=len(rows),
            limit=250,
        )
        rows.extend(page)
        if len(page) < 250:
            return rows


@app.get("/api/books/{book_id}")
def open_book(book_id: UUID, db: DB):
    book = db.book(book_id)
    turns = db.select(
        "turns",
        book_id=f"eq.{book_id}",
        select="id,question,answer,citations",
        order="created_at.desc,id.desc",
        limit=60,
    )
    rows = paged_analysis(db, book_id)
    public = sample()
    edition = None
    if book["source"] == public["source"]:
        edition = public["edition"]
        if book["title"] == "운수 좋은 날 · 앞 50%":
            book = book | {"title": public["title"]}
        saved = {r["ordinal"]: r for r in rows}
        # Older private copies of this same pinned text can reuse its verified events.
        rows = []
        for row in public["analysis"]:
            previous = saved.get(row["ordinal"])
            if previous and "events" not in previous["result"]:
                previous = {**previous, "result": {**row["result"], **previous["result"]}}
            rows.append(previous or row)
    return book | {"turns": list(reversed(turns)), "analysis": [restore_events(row) for row in rows], "edition": edition}


@app.post("/api/books/{book_id}/index")
def index_batch(book_id: UUID, request: Request, db: DB):
    book = db.book(book_id)
    total = book["chunk_count"]
    if book["indexed"] == total:
        return {"indexed": total, "chunk_count": total}
    if book["source"] == sample()["source"]:
        copied = db.rpc("attach_lucky_sample", p_book=str(book_id))
        if copied == total:
            return {"indexed": copied, "chunk_count": total}
        if env("SD_SAMPLE_SEED_TOKEN"):
            require_provider("OPENAI")
            raise HTTPException(
                409, "원고 검색을 준비하고 있습니다. 잠시 후 다시 열어 주세요."
            )
    require_index_approval(request)
    require_provider("OPENAI")
    book_id = str(book_id)
    with provider_turn(db.user_id):
        lease = str(uuid4())
        first = db.rpc("claim_batch", p_book=book_id, p_lease=lease)
        if first == -1:
            raise HTTPException(
                409, "다른 창에서 임베딩하는 중입니다. 잠시 후 이어서 진행해 주세요."
            )
        if first == total:
            return {"indexed": total, "chunk_count": total}
        try:
            group = book["layout"][first : first + 32]
            vectors = embed([book["source"][s:e] for s, e, _ in group])
            rows = [
                {
                    "ordinal": i,
                    "start_pos": s,
                    "end_pos": e,
                    "section": sec,
                    "embedding": v,
                }
                for i, ((s, e, sec), v) in enumerate(
                    zip(group, vectors, strict=True), start=first
                )
            ]
            indexed = db.rpc("store_batch", p_book=book_id, p_lease=lease, p_rows=rows)
        except Exception:
            db.rpc("release_batch", p_book=book_id, p_lease=lease)
            raise
    return {"indexed": indexed, "chunk_count": total}


class Ask(BaseModel):
    id: UUID
    question: str = Field(min_length=1, max_length=3000)


@app.post("/api/books/{book_id}/chat")
def ask(book_id: UUID, body: Ask, db: DB):
    question = body.question.strip()
    if not question or "\0" in question:
        raise HTTPException(422, "질문을 입력해 주세요.")
    book = db.book(book_id, ready=True)
    params = {
        "book_id": f"eq.{book_id}",
        "id": f"eq.{body.id}",
        "select": "id,question,answer,citations",
    }
    existing = db.select("turns", **params)
    if existing:
        return existing[0]
    require_provider(text_provider().upper())
    with provider_turn(db.user_id):
        last = db.select(
            "turns",
            book_id=f"eq.{book_id}",
            select="question,answer",
            order="created_at.desc,id.desc",
            limit=4,
        )
        history = [
            {"question": t["question"][:800], "answer": t["answer"][:1200]}
            for t in reversed(last)
        ]
        # A short follow-up can refer to the previous subject.
        context = (last[0]["question"][:240] + "\n" if last else "") + question
        vector = embed([context])[0]
        nearest = db.rpc(
            "match_chunks", p_book=str(book_id), p_vector=vector, p_limit=30
        )
        parts = parts_for(book)
        selected = ranked_sections(context, parts, nearest)
        answer, citations = answer_question(question, history, parts, selected, Model())
        db.insert_once(
            "turns",
            "id",
            {
                "id": str(body.id),
                "book_id": str(book_id),
                "question": question,
                "answer": answer,
                "citations": citations,
            },
        )
        rows = db.select("turns", **params)
        if not rows:
            raise HTTPException(
                409, "질문 식별자가 중복되었습니다. 다시 시도해 주세요."
            )
        return rows[0]


def section_analysis(ordinal, part, source=None):
    rows, offsets = [], {}
    offset = part.start
    for i, line in enumerate(part.text.splitlines(keepends=True)):
        pid = f"ch{ordinal + 1}_p{i}"
        text = line.rstrip("\r\n")
        if text.strip():
            rows.append([pid, text])
            offsets[pid] = (offset, text)
        offset += len(line)
    if not rows:
        return {"entities": [], "relations": [], "events": []}
    chapter = {"n": ordinal + 1, "paragraphs": rows}
    if source is not None:
        before = source[max(0, part.start - 400):part.start]
        after = source[part.end:part.end + 400]
        chapter["surrounding"] = f"[직전 참고 원문] {before}\n[직후 참고 원문] {after}"
    result = analyze(chapter, Model(rows))
    # author_analysis verified a unique literal quote. Convert paragraph-local UTF-16
    # positions into the absolute Unicode code-point positions used by this reader.
    anchors = [s for entity in result["entities"] for s in entity["states"]]
    anchors += [e for edge in result["relations"] for e in edge["evidence"]]
    anchors += result.get("events", [])
    anchors += [a for entity in result["entities"] for a in entity.get("alias_evidence", [])]
    for anchor in anchors:
        base, line = offsets[anchor["p"]]
        start = base + line.index(anchor["quote"])
        anchor.update(start=start, end=start + len(anchor["quote"]), ordinal=ordinal)
    return result


@app.post("/api/books/{book_id}/analysis/{ordinal}")
def analyze_part(book_id: UUID, ordinal: int, db: DB):
    book = db.book(book_id, ready=True)
    if not 0 <= ordinal < book["chunk_count"]:
        raise HTTPException(404, "해당 원문을 찾을 수 없습니다.")
    params = {
        "book_id": f"eq.{book_id}",
        "ordinal": f"eq.{ordinal}",
        "select": "ordinal,result",
    }
    stored = db.select("analysis", **params)
    if stored:
        return restore_events(stored[0])
    public = sample()
    if book["source"] == public["source"]:
        for row in public["analysis"]:
            if row["ordinal"] == ordinal:
                return row
    with provider_turn(db.user_id):
        s, e, sec = book["layout"][ordinal]
        result = section_analysis(ordinal, Chunk(s, e, sec, book["source"][s:e]), book["source"])
        db.insert_once(
            "analysis",
            "book_id,ordinal",
            {"book_id": str(book_id), "ordinal": ordinal, "result": result},
        )
        return db.select("analysis", **params)[0]


app.mount("/app", StaticFiles(directory=WEB), name="app")

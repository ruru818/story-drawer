"""Prepare one public RAG example on Render. Never reads an author's workspace."""

import json

from fastapi import HTTPException

from sd import studio, studio_sample
from sd.studio_providers import (
    Model,
    answer_question,
    embed,
    env,
    ranked_sections,
    supabase_config,
    text_provider,
)

QUESTION = "아내가 먹고 싶어 한 음식은 무엇이고, 김 첨지의 반응은 어떻게 달라졌어?"


def prepare():
    if not env("OPENAI_API_KEY") or not all(supabase_config()):
        print(
            "Public RAG example pending: provider or database not configured.",
            flush=True,
        )
        return
    public = studio.sample()
    count = studio_sample.rpc("lucky_sample_status")
    if count != public["chunk_count"]:
        print(
            "Public RAG example pending: public edition is still indexing.", flush=True
        )
        return
    parts = studio.parts_for(public)
    nearest = studio_sample.rpc(
        "match_lucky_sample", p_vector=embed([QUESTION])[0], p_limit=30
    )
    if len({hit["ordinal"] for hit in nearest}) != count:
        raise ValueError("Public passage retrieval was incomplete.")
    selected = ranked_sections(QUESTION, parts, nearest)
    answer, citations = answer_question(QUESTION, [], parts, selected, Model())
    if not citations:
        raise ValueError("Public answer contained no verified source citation.")
    example = {
        "sha256": public["edition"]["sha256"],
        "question": QUESTION,
        "answer": answer,
        "citations": citations,
        "provider": text_provider(),
    }
    path = studio.PUBLIC_EXAMPLE
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(example, ensure_ascii=False), encoding="utf-8")
    temp.replace(path)
    print(
        f"Public RAG example ready: {text_provider()}, {count} Supabase candidates, "
        f"{len(citations)} exact citations.",
        flush=True,
    )


if __name__ == "__main__":
    try:
        prepare()
    except (HTTPException, ValueError) as exc:
        # A preview is optional when a provider is down. Never log user input, keys or bodies.
        print(
            f"Public RAG example unavailable: {type(exc).__name__} "
            f"{getattr(exc, 'status_code', '')}.",
            flush=True,
        )

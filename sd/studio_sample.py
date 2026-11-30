"""Publish just the checksum-pinned public edition, once per Supabase project."""

import asyncio
from functools import lru_cache
import logging
from uuid import uuid4

from fastapi import HTTPException

from .studio_providers import embed, env, network, supabase_config

logger = logging.getLogger(__name__)


def rpc(name, **args):
    url, key = supabase_config()
    if not url or not key:
        raise HTTPException(503, "원고 저장소를 연결하고 있습니다.")
    headers = {"apikey": key}
    if not key.startswith("sb_publishable_"):
        headers["Authorization"] = f"Bearer {key}"
    return network(
        "POST",
        f"{url}/rest/v1/rpc/sd_{name}",
        service="Supabase",
        headers=headers,
        json=args,
    )


@lru_cache(maxsize=1)
def _public_vectors(texts):
    # A temporary database outage should only retry the write that failed.
    return embed(list(texts))


def publish_once(sample):
    """A failed publish leaves the edition pending. A later worker may reclaim the lease."""
    lease = str(uuid4())
    state = rpc(
        "claim_lucky_sample", p_token=env("SD_SAMPLE_SEED_TOKEN"), p_lease=lease
    )
    if state == "ready":
        _public_vectors.cache_clear()
        return True
    if state == "busy":
        return False
    if state != "claimed":
        raise ValueError("Unrecognized sample lease response")
    entry = sample()
    source, layout = entry["source"], entry["layout"]
    vectors = _public_vectors(tuple(source[start:end] for start, end, _ in layout))
    count = rpc(
        "store_lucky_sample",
        p_lease=lease,
        p_source=source,
        p_layout=layout,
        p_vectors=vectors,
    )
    if count != len(layout):
        raise ValueError("Incomplete public sample index")
    _public_vectors.cache_clear()
    return True


async def publish_when_ready(sample):
    if not (
        env("SD_SAMPLE_SEED_TOKEN") and env("OPENAI_API_KEY") and all(supabase_config())
    ):
        return
    delay = 15
    while True:
        try:
            if await asyncio.to_thread(publish_once, sample):
                return
        except (HTTPException, ValueError) as exc:
            # Do not log raw HTTP responses, request headers or request bodies.
            logger.warning("Public edition indexing deferred (%s)", type(exc).__name__)
        await asyncio.sleep(delay)
        delay = min(delay * 2, 240)

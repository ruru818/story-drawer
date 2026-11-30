"""Cache the checksum-pinned cl100k_base vocabulary in the build output."""

import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
from urllib.request import urlopen

URL = "https://openaipublic.blob.core.windows.net/encodings/cl100k_base.tiktoken"
MIRROR = "https://registry.npmjs.org/@dqbd/tiktoken/-/tiktoken-1.0.22.tgz"
SHA256 = "223921b76ee99bde995b7ff738513eef100fb51d18c93597a113bcffe865b2a7"
CACHE = (
    Path(__file__).resolve().parents[1]
    / ".token-cache"
    / hashlib.sha1(URL.encode()).hexdigest()
)


def prepare():
    if CACHE.exists() and hashlib.sha256(CACHE.read_bytes()).hexdigest() == SHA256:
        return
    try:
        with urlopen(URL, timeout=15) as response:
            body = response.read()
    except OSError:
        with urlopen(MIRROR, timeout=40) as response:
            with tarfile.open(fileobj=io.BytesIO(response.read()), mode="r:gz") as tar:
                ranks = json.load(tar.extractfile("package/encoders/cl100k_base.json"))[
                    "bpe_ranks"
                ]
        _, first, *tokens = ranks.split()
        body = "".join(
            f"{token} {rank}\n" for rank, token in enumerate(tokens, int(first))
        ).encode()
    if hashlib.sha256(body).hexdigest() != SHA256:
        raise ValueError("cl100k_base checksum mismatch")
    CACHE.parent.mkdir(exist_ok=True)
    CACHE.write_bytes(body)


if __name__ == "__main__":
    prepare()
    # This is the build entry point on existing Render services. Generate a
    # shareable, source-grounded example once per build, before the app starts.
    if os.environ.get("RENDER") == "true":
        subprocess.run(
            [sys.executable, "-m", "scripts.check_studio_release"],
            cwd=CACHE.parents[1],
            check=True,
        )
        subprocess.run(
            [sys.executable, "-m", "scripts.prepare_studio_example"],
            cwd=CACHE.parents[1],
            check=True,
        )

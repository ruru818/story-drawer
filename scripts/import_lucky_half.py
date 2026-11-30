"""Import the public transcription only. Input is the pinned UTF-8 edition, including line endings."""

from hashlib import sha256
import json
from pathlib import Path
import sys

EDITION = "https://github.com/chobocho/treasure_house/blob/2db1e20298c8e47c5322c5a1536deb6a25d3fd4e/transformer/corpus/ko/현진건_운수_좋은_날.txt"
DIGEST = "a6fcaf6a6129fdf799631eed0bc410637f1a69da2513a99e93d3da1ddefaf7ec"
TARGET = Path(__file__).resolve().parents[1] / "data/demo"


def main(filename):
    raw = Path(filename).read_bytes()
    if sha256(raw).hexdigest() != DIGEST:
        raise ValueError("The input must match the pinned public transcription.")
    body = raw.decode("utf-8")
    half = body[: len(body) // 2]
    TARGET.mkdir(exist_ok=True, parents=True)
    encoded = half.encode("utf-8")
    (TARGET / "lucky-half.txt").write_bytes(encoded)
    meta = dict(
        title="운수 좋은 날",
        author="현진건",
        year=1924,
        source="https://ko.wikisource.org/w/index.php?oldid=457472",
        edition=EDITION,
        full_sha256=DIGEST,
        sha256=sha256(encoded).hexdigest(),
        full_chars=len(body),
        chars=len(half),
        method="전사본의 공백·줄바꿈을 포함한 유니코드 문자 수 기준 앞 50%",
    )
    (TARGET / "lucky-half.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main(sys.argv[1])

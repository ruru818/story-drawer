"""Prepare verified public sample annotations. Reads only the hard-coded half-edition."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json

from sd.studio import DEMO, layout_for, section_analysis
from sd.studio_chunking import Chunk


def build():
    meta = json.loads((DEMO / "lucky-half.json").read_text())
    raw = (DEMO / "lucky-half.txt").read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if meta["sha256"] != digest:
        raise ValueError("Source digest mismatch")
    source = raw.decode("utf-8")
    layout = layout_for(source)
    target = DEMO / "lucky-analysis.json"
    previous = json.loads(target.read_text()) if target.exists() else {}
    if previous.get("version") not in (2, 3):
        previous = {}
    rows = (
        {r["ordinal"]: r for r in previous.get("rows", [])}
        if previous.get("sha256") == digest
        else {}
    )

    def one(i):
        s, e, sec = layout[i]
        result = section_analysis(i, Chunk(s, e, sec, source[s:e]), source)
        if i in rows:
            # Keep previously verified facts when adding the event timeline.
            result = {**rows[i]["result"], "events": result["events"]}
        return {"ordinal": i, "result": result}

    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = {
            pool.submit(one, i): i
            for i in range(len(layout))
            if i not in rows or "events" not in rows[i]["result"]
        }
        failures = []
        for job in as_completed(jobs):
            i = jobs[job]
            try:
                rows[i] = job.result()
            except Exception as exc:
                failures.append(i)
                print(f"Section {i + 1} failed ({type(exc).__name__})", flush=True)
                continue
            data = {
                "sha256": digest,
                "version": 3,
                "rows": [rows[k] for k in sorted(rows)],
            }
            tmp = target.with_suffix(".tmp")
            tmp.write_text(
                json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
            )
            tmp.replace(target)
            print(f"{sum('events' in row['result'] for row in rows.values())}/{len(layout)}", flush=True)
        if failures:
            raise SystemExit(1)


if __name__ == "__main__":
    build()

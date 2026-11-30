"""Reproduce the candidate-coverage supplement from the frozen experiment 015 rankings."""

import argparse
import json
from hashlib import sha256
from pathlib import Path

from ana.index import passages
from benchmark import covered
from experiments.runners.qkv_timeline import key_evidence, merged
from experiments.runners.query_variants import ROOT


def verified_bytes(path, expected_hash):
    data = path.read_bytes()
    if sha256(data).hexdigest() != expected_hash:
        raise ValueError(f"Input differs from experiment 015: {path}")
    return data


def analyze(source):
    result_path = ROOT / "results/development/exp_015_qkv_limits.json"
    result_bytes = result_path.read_bytes()
    result = json.loads(result_bytes)
    corpus, _ = passages(verified_bytes(source, result["source_sha256"]).decode())
    index = json.loads(verified_bytes(ROOT / "results/exp_015_qkv_v2_index.json", result["index_sha256"]))
    dataset = json.loads(verified_bytes(ROOT / "questions/development.json", result["dataset_sha256"]))
    spans = key_evidence(corpus, index["values"])
    record_to_key = [key for key, value in enumerate(index["values"]) for _ in value["deltas"]]

    def covers(keys, question):
        return covered(merged(span for key in keys for span in spans[key]), question["answer"])

    complete, incomplete = [], []
    for row, question in zip(result["rows"], dataset["questions"], strict=True):
        ranked = row["ranked_records"]
        if row["id"] != question["id"] or len(set(ranked)) != 200 or len(ranked) != 200:
            raise ValueError(f"Invalid question or candidate list: {row['id']}")
        selected = row["conditions"]["24/96"]
        if covers(selected["keys"], question) != selected["in_keys"]:
            raise ValueError(f"Selected-key coverage differs from experiment 015: {row['id']}")
        if not selected["in_keys"]:
            candidates = {record_to_key[record] for record in ranked}
            group = complete if covers(candidates, question) else incomplete
            group.append(question["id"])

    return {
        "source_result": result_path.name,
        "source_result_sha256": sha256(result_bytes).hexdigest(),
        "condition": "24/96",
        "ranked_records_per_question": 200,
        "questions_missing_evidence_in_selected_key_histories": {
            "all_evidence_in_candidate_key_histories": complete,
            "missing_evidence_in_candidate_key_histories": incomplete,
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    print(json.dumps(analyze(parser.parse_args().source), ensure_ascii=False, indent=2))

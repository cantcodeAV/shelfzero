"""Shared data loading and verification for R3 tomato maturity vision."""
from __future__ import annotations

import hashlib
import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List

CLASSES: List[str] = ["raw", "half_ripe", "ripe", "rotten"]
CLASS_TO_IDX: Dict[str, int] = {c: i for i, c in enumerate(CLASSES)}
EXPECTED_SPLIT_SHA256 = "6feaf2de96c08c8d343cb5ed395e1177079f27d720a65f820a291310f9919f47"


def get_ml_root() -> Path:
    return Path(os.environ.get("SHELFZERO_ML_ROOT", "C:/shelfzero_ml"))


@dataclass(frozen=True)
class CropSample:
    path: Path
    rel_path: str
    label: str
    label_idx: int
    group: str
    src: str
    split: str
    md5: str


def verify_split_sha256(split_path: Path, expected: str = EXPECTED_SPLIT_SHA256) -> str:
    h = hashlib.sha256(split_path.read_bytes()).hexdigest()
    if h != expected:
        raise RuntimeError(f"Split sha256 mismatch: got {h}, expected {expected}")
    return h


def load_v01_crops(ml_root: Path | None = None) -> Dict[str, List[CropSample]]:
    root = ml_root or get_ml_root()
    split_path = root / "data" / "splits" / "V01_grouped_v2.jsonl"
    verify_split_sha256(split_path)
    extracted_dir = root / "data" / "extracted" / "V01"

    splits: Dict[str, List[CropSample]] = {
        "train": [],
        "val": [],
        "test_in_domain": [],
        "test_out_of_source": [],
    }
    with split_path.open("r", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            if row["kind"] != "crop":
                continue
            sp = row["split"]
            lbl = row["label"]
            splits[sp].append(
                CropSample(
                    path=extracted_dir / row["path"],
                    rel_path=row["path"],
                    label=lbl,
                    label_idx=CLASS_TO_IDX[lbl],
                    group=row["group"],
                    src=row["src"],
                    split=sp,
                    md5=row["md5"],
                )
            )
    return splits

"""Leakage and integrity tests for the V01_grouped_v2 vision split."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "vision"))
from data import load_v01_crops


def test_v01_grouped_v2_no_group_or_md5_leakage():
    splits = load_v01_crops()
    assert len(splits["train"]) == 44409
    assert len(splits["val"]) == 7900
    assert len(splits["test_in_domain"]) == 6449
    assert len(splits["test_out_of_source"]) == 576

    group_splits = {}
    md5_splits = {}
    for sp, items in splits.items():
        for item in items:
            group_splits.setdefault(item.group, set()).add(sp)
            md5_splits.setdefault(item.md5, set()).add(sp)

    assert all(len(v) == 1 for v in group_splits.values()), "Group crossed splits"
    assert all(len(v) == 1 for v in md5_splits.values()), "MD5 crossed splits"


def test_v01_srt_isolated_in_test_out_of_source():
    splits = load_v01_crops()
    for sp in ("train", "val", "test_in_domain"):
        assert all(x.src != "srt" for x in splits[sp]), f"srt leaked into {sp}"
    assert all(x.src == "srt" for x in splits["test_out_of_source"])
    assert all(x.label != "half_ripe" for x in splits["test_out_of_source"])

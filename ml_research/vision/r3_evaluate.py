"""R3 evaluation on VAL, test_in_domain, and test_out_of_source (srt) with group-bootstrap CIs."""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path
from typing import Dict, List

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np

from data import CLASS_TO_IDX, CropSample, get_ml_root, load_v01_crops
from metrics import compute_classification_metrics, group_bootstrap_ci

SRT_IDX = [CLASS_TO_IDX[c] for c in ("raw", "ripe", "rotten")]
SRT_NAMES = ["raw", "ripe", "rotten"]


def eval_npz(
    name: str,
    npz_path: Path,
    splits: Dict[str, List[CropSample]],
    n_boot: int = 1000,
    seed: int = 42,
) -> Dict[str, object]:
    data = np.load(npz_path)
    out: Dict[str, object] = {"model": name}
    for sp in ("val", "test_in_domain"):
        ys = np.array([s.label_idx for s in splits[sp]], dtype=np.int64)
        gs = [s.group for s in splits[sp]]
        probs = data[sp]
        m = compute_classification_metrics(ys, probs)
        if sp == "test_in_domain":
            m["ci95"] = group_bootstrap_ci(ys, probs, gs, n_boot=n_boot, seed=seed)
        out[sp] = m

    ys_srt = np.array([s.label_idx for s in splits["test_out_of_source"]], dtype=np.int64)
    gs_srt = [s.group for s in splits["test_out_of_source"]]
    probs_srt = data["test_out_of_source"]
    m_srt_3 = compute_classification_metrics(
        ys_srt, probs_srt, class_indices=SRT_IDX, class_names=SRT_NAMES
    )
    m_srt_3["ci95"] = group_bootstrap_ci(
        ys_srt, probs_srt, gs_srt, class_indices=SRT_IDX, n_boot=n_boot, seed=seed
    )
    m_srt_4 = compute_classification_metrics(ys_srt, probs_srt)
    out["test_out_of_source_3cls"] = m_srt_3
    out["test_out_of_source_4cls_strict"] = m_srt_4
    return out


def main() -> None:
    root = get_ml_root()
    r3_dir = root / "r3"
    spec = json.loads((Path(__file__).resolve().parent / "R3_SPEC.json").read_text(encoding="utf-8"))
    splits = load_v01_crops(root)

    baselines = json.loads((r3_dir / "r3_baseline_metrics.json").read_text(encoding="utf-8"))
    neural = []
    for cfg in spec["backbones"]:
        name = cfg["name"]
        npz = r3_dir / f"probs_{name}.npz"
        if npz.exists():
            neural.append(eval_npz(name, npz, splits, n_boot=spec["bootstrap_resamples"], seed=spec["seed"]))

    all_models = baselines + neural
    best_neural = max(neural, key=lambda x: x["val"]["macro_f1"]) if neural else None
    best_base = max(baselines, key=lambda x: x["val"]["macro_f1"])

    promotion = {}
    if best_neural is not None:
        tid_f1 = best_neural["test_in_domain"]["macro_f1"]
        base_tid_f1 = best_base["test_in_domain"]["macro_f1"]
        rotten_f1 = best_neural["test_in_domain"]["per_class"]["rotten"]["f1"]
        promotion = {
            "selected_by_val_macro_f1": best_neural["model"],
            "val_macro_f1": round(best_neural["val"]["macro_f1"], 4),
            "best_baseline": best_base["model"],
            "best_baseline_val_macro_f1": round(best_base["val"]["macro_f1"], 4),
            "test_in_domain_macro_f1": round(tid_f1, 4),
            "test_in_domain_macro_f1_ci95": best_neural["test_in_domain"]["ci95"]["macro_f1_ci95"],
            "best_baseline_test_in_domain_macro_f1": round(base_tid_f1, 4),
            "test_in_domain_rotten_f1": round(rotten_f1, 4),
            "test_in_domain_rotten_f1_ci95": best_neural["test_in_domain"]["ci95"]["rotten_f1_ci95"],
            "test_out_of_source_3cls_macro_f1": round(best_neural["test_out_of_source_3cls"]["macro_f1"], 4),
            "test_out_of_source_3cls_macro_f1_ci95": best_neural["test_out_of_source_3cls"]["ci95"]["macro_f1_ci95"],
            "beats_baselines_val_and_test": bool(
                best_neural["val"]["macro_f1"] > best_base["val"]["macro_f1"] and tid_f1 > base_tid_f1
            ),
            "meets_rotten_f1_bar": bool(rotten_f1 >= spec["promotion_criteria"]["min_in_domain_rotten_f1"]),
        }

    report = {"models": all_models, "promotion_check": promotion}
    (r3_dir / "r3_eval_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    rows = []
    for r in all_models:
        rows.append({
            "model": r["model"],
            "val_macro_f1": round(r["val"]["macro_f1"], 4),
            "val_bal_acc": round(r["val"]["balanced_accuracy"], 4),
            "val_rotten_f1": round(r["val"]["per_class"]["rotten"]["f1"], 4),
            "test_id_macro_f1": round(r["test_in_domain"]["macro_f1"], 4),
            "test_id_bal_acc": round(r["test_in_domain"]["balanced_accuracy"], 4),
            "test_id_rotten_f1": round(r["test_in_domain"]["per_class"]["rotten"]["f1"], 4),
            "test_id_ece": round(r["test_in_domain"]["ece"], 4),
            "test_srt_3cls_macro_f1": round(r["test_out_of_source_3cls"]["macro_f1"], 4),
            "test_srt_3cls_bal_acc": round(r["test_out_of_source_3cls"]["balanced_accuracy"], 4),
        })
    with (r3_dir / "r3_eval_summary.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    print("Promotion check:", json.dumps(promotion, indent=2))
    for row in rows:
        print(row)


if __name__ == "__main__":
    main()

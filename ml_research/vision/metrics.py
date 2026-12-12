"""Shared evaluation metrics and group-bootstrap confidence intervals for R3."""
from __future__ import annotations

from collections import defaultdict
from pathlib import Path
import sys
from typing import Dict, Iterable, List, Sequence, Tuple

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
)

from data import CLASSES, CLASS_TO_IDX


def expected_calibration_error(probs: np.ndarray, y_true: np.ndarray, n_bins: int = 10) -> float:
    conf = probs.max(axis=1)
    pred = probs.argmax(axis=1)
    acc = (pred == y_true).astype(float)
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    for i in range(n_bins):
        mask = (conf > bins[i]) & (conf <= bins[i + 1]) if i > 0 else (conf >= bins[i]) & (conf <= bins[i + 1])
        if mask.any():
            ece += (mask.sum() / n) * abs(acc[mask].mean() - conf[mask].mean())
    return float(ece)


def compute_classification_metrics(
    y_true: np.ndarray,
    probs: np.ndarray,
    class_indices: Sequence[int] = (0, 1, 2, 3),
    class_names: Sequence[str] = CLASSES,
) -> Dict[str, object]:
    sub_probs = probs[:, class_indices]
    sub_probs = sub_probs / np.clip(sub_probs.sum(axis=1, keepdims=True), 1e-12, None)
    idx_map = {c: i for i, c in enumerate(class_indices)}
    y_mapped = np.array([idx_map[int(y)] for y in y_true], dtype=np.int64)
    y_pred = sub_probs.argmax(axis=1)

    labels = list(range(len(class_indices)))
    prec, rec, f1, sup = precision_recall_fscore_support(
        y_mapped, y_pred, labels=labels, zero_division=0
    )
    per_class = {
        class_names[i]: {
            "precision": float(prec[i]),
            "recall": float(rec[i]),
            "f1": float(f1[i]),
            "support": int(sup[i]),
        }
        for i in range(len(class_indices))
    }
    return {
        "n": int(len(y_true)),
        "accuracy": float(accuracy_score(y_mapped, y_pred)),
        "balanced_accuracy": float(balanced_accuracy_score(y_mapped, y_pred)),
        "macro_f1": float(f1_score(y_mapped, y_pred, labels=labels, average="macro", zero_division=0)),
        "ece": expected_calibration_error(sub_probs, y_mapped),
        "per_class": per_class,
        "confusion_matrix": confusion_matrix(y_mapped, y_pred, labels=labels).tolist(),
    }


def group_bootstrap_ci(
    y_true: np.ndarray,
    probs: np.ndarray,
    groups: Sequence[str],
    class_indices: Sequence[int] = (0, 1, 2, 3),
    n_boot: int = 1000,
    seed: int = 42,
) -> Dict[str, Tuple[float, float]]:
    rng = np.random.default_rng(seed)
    by_group: Dict[str, List[int]] = defaultdict(list)
    for idx, g in enumerate(groups):
        by_group[g].append(idx)
    uniq_groups = list(by_group.keys())
    n_g = len(uniq_groups)
    group_arrays = [np.array(by_group[g], dtype=np.int64) for g in uniq_groups]

    sub_probs = probs[:, class_indices]
    sub_probs = sub_probs / np.clip(sub_probs.sum(axis=1, keepdims=True), 1e-12, None)
    idx_map = {c: i for i, c in enumerate(class_indices)}
    y_mapped = np.array([idx_map[int(y)] for y in y_true], dtype=np.int64)
    y_pred = sub_probs.argmax(axis=1)
    labels = list(range(len(class_indices)))
    rotten_pos = idx_map.get(CLASS_TO_IDX["rotten"])

    macro_f1s = []
    bal_accs = []
    rotten_f1s = []
    for _ in range(n_boot):
        picked = rng.integers(0, n_g, size=n_g)
        sel = np.concatenate([group_arrays[i] for i in picked])
        yt = y_mapped[sel]
        yp = y_pred[sel]
        f1s = f1_score(yt, yp, labels=labels, average=None, zero_division=0)
        macro_f1s.append(float(np.mean(f1s)))
        bal_accs.append(float(balanced_accuracy_score(yt, yp)))
        if rotten_pos is not None:
            rotten_f1s.append(float(f1s[rotten_pos]))

    out = {
        "macro_f1_ci95": (float(np.percentile(macro_f1s, 2.5)), float(np.percentile(macro_f1s, 97.5))),
        "balanced_accuracy_ci95": (float(np.percentile(bal_accs, 2.5)), float(np.percentile(bal_accs, 97.5))),
    }
    if rotten_f1s:
        out["rotten_f1_ci95"] = (float(np.percentile(rotten_f1s, 2.5)), float(np.percentile(rotten_f1s, 97.5)))
    return out

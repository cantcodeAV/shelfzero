"""R3 tomato ripeness baselines: majority, HSV+Logistic, and frozen ImageNet probe."""
from __future__ import annotations

import csv
import json
import sys
import time
from pathlib import Path
from typing import Dict, List, Tuple

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np
import timm
import torch
from PIL import Image
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms

from data import CLASSES, CLASS_TO_IDX, CropSample, get_ml_root, load_v01_crops
from metrics import compute_classification_metrics, group_bootstrap_ci

SRT_IDX = [CLASS_TO_IDX[c] for c in ("raw", "ripe", "rotten")]
SRT_NAMES = ["raw", "ripe", "rotten"]


def extract_hsv_features(samples: List[CropSample]) -> np.ndarray:
    feats = np.empty((len(samples), 38), dtype=np.float32)
    h_bins = np.linspace(0, 256, 17)
    sv_bins = np.linspace(0, 256, 9)
    for i, s in enumerate(samples):
        with Image.open(s.path) as im:
            rgb = np.asarray(im.convert("RGB").resize((96, 96)), dtype=np.float32) / 255.0
            hsv = np.asarray(im.convert("HSV").resize((96, 96)), dtype=np.uint8)
        h_hist, _ = np.histogram(hsv[:, :, 0], bins=h_bins)
        s_hist, _ = np.histogram(hsv[:, :, 1], bins=sv_bins)
        v_hist, _ = np.histogram(hsv[:, :, 2], bins=sv_bins)
        hist = np.concatenate([h_hist, s_hist, v_hist]).astype(np.float32)
        hist /= max(float(hsv.shape[0] * hsv.shape[1]), 1.0)
        stats = np.concatenate([rgb.mean(axis=(0, 1)), rgb.std(axis=(0, 1))]).astype(np.float32)
        feats[i] = np.concatenate([hist, stats])
    return feats


class CropDataset(Dataset):
    def __init__(self, samples: List[CropSample], transform: transforms.Compose):
        self.samples = samples
        self.transform = transform

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int):
        s = self.samples[idx]
        with Image.open(s.path) as im:
            img = self.transform(im.convert("RGB"))
        return img, s.label_idx


@torch.no_grad()
def extract_frozen_features(
    samples: List[CropSample],
    backbone_name: str = "mobilenetv3_large_100",
    batch_size: int = 128,
) -> np.ndarray:
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = timm.create_model(backbone_name, pretrained=True, num_classes=0).to(device)
    model.eval()
    tf = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
    ])
    ds = CropDataset(samples, tf)
    dl = DataLoader(ds, batch_size=batch_size, shuffle=False, num_workers=4, pin_memory=(device.type == "cuda"))
    chunks = []
    for xb, _ in dl:
        xb = xb.to(device, non_blocking=True)
        with torch.autocast(device.type, dtype=torch.float16, enabled=(device.type == "cuda")):
            fb = model(xb)
        chunks.append(fb.float().cpu().numpy())
    return np.concatenate(chunks, axis=0)


def eval_all_splits(
    name: str,
    split_probs: Dict[str, np.ndarray],
    splits: Dict[str, List[CropSample]],
) -> Dict[str, object]:
    out: Dict[str, object] = {"model": name}
    for sp in ("val", "test_in_domain"):
        ys = np.array([s.label_idx for s in splits[sp]], dtype=np.int64)
        gs = [s.group for s in splits[sp]]
        m = compute_classification_metrics(ys, split_probs[sp])
        if sp == "test_in_domain":
            m["ci95"] = group_bootstrap_ci(ys, split_probs[sp], gs)
        out[sp] = m

    ys_srt = np.array([s.label_idx for s in splits["test_out_of_source"]], dtype=np.int64)
    gs_srt = [s.group for s in splits["test_out_of_source"]]
    m_srt_3 = compute_classification_metrics(
        ys_srt, split_probs["test_out_of_source"], class_indices=SRT_IDX, class_names=SRT_NAMES
    )
    m_srt_3["ci95"] = group_bootstrap_ci(
        ys_srt, split_probs["test_out_of_source"], gs_srt, class_indices=SRT_IDX
    )
    m_srt_4 = compute_classification_metrics(ys_srt, split_probs["test_out_of_source"])
    out["test_out_of_source_3cls"] = m_srt_3
    out["test_out_of_source_4cls_strict"] = m_srt_4
    return out


def fit_logistic_select_on_val(
    X_tr: np.ndarray,
    y_tr: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
    X_tid: np.ndarray,
    X_srt: np.ndarray,
) -> Tuple[str, Dict[str, np.ndarray]]:
    scaler = StandardScaler()
    X_tr_s = scaler.fit_transform(X_tr)
    X_val_s = scaler.transform(X_val)
    X_tid_s = scaler.transform(X_tid)
    X_srt_s = scaler.transform(X_srt)

    best_tag = ""
    best_f1 = -1.0
    best_probs: Dict[str, np.ndarray] = {}
    for cw in (None, "balanced"):
        for C in (0.1, 1.0, 10.0):
            clf = LogisticRegression(C=C, max_iter=1000, class_weight=cw, random_state=42)
            clf.fit(X_tr_s, y_tr)
            p_val = clf.predict_proba(X_val_s)
            m_val = compute_classification_metrics(y_val, p_val)
            if m_val["macro_f1"] > best_f1:
                best_f1 = float(m_val["macro_f1"])
                best_tag = f"cw={cw}_C={C}"
                best_probs = {
                    "val": p_val,
                    "test_in_domain": clf.predict_proba(X_tid_s),
                    "test_out_of_source": clf.predict_proba(X_srt_s),
                }
    return best_tag, best_probs


def main() -> None:
    t0 = time.perf_counter()
    root = get_ml_root()
    out_dir = root / "r3"
    out_dir.mkdir(parents=True, exist_ok=True)
    splits = load_v01_crops(root)

    y_tr = np.array([s.label_idx for s in splits["train"]], dtype=np.int64)
    y_val = np.array([s.label_idx for s in splits["val"]], dtype=np.int64)

    # 1. Majority class
    maj = int(np.bincount(y_tr).argmax())
    maj_probs = {}
    for sp in ("val", "test_in_domain", "test_out_of_source"):
        p = np.zeros((len(splits[sp]), len(CLASSES)), dtype=np.float32)
        p[:, maj] = 1.0
        maj_probs[sp] = p
    results = [eval_all_splits("majority_class", maj_probs, splits)]

    # 2. HSV + Logistic
    print("Extracting HSV features...", flush=True)
    hsv_tr = extract_hsv_features(splits["train"])
    hsv_val = extract_hsv_features(splits["val"])
    hsv_tid = extract_hsv_features(splits["test_in_domain"])
    hsv_srt = extract_hsv_features(splits["test_out_of_source"])
    hsv_tag, hsv_probs = fit_logistic_select_on_val(hsv_tr, y_tr, hsv_val, y_val, hsv_tid, hsv_srt)
    res_hsv = eval_all_splits(f"hsv_logistic({hsv_tag})", hsv_probs, splits)
    results.append(res_hsv)

    # 3. Frozen MobileNetV3-Large ImageNet probe
    print("Extracting frozen MobileNetV3-Large ImageNet features...", flush=True)
    emb_tr = extract_frozen_features(splits["train"])
    emb_val = extract_frozen_features(splits["val"])
    emb_tid = extract_frozen_features(splits["test_in_domain"])
    emb_srt = extract_frozen_features(splits["test_out_of_source"])
    probe_tag, probe_probs = fit_logistic_select_on_val(emb_tr, y_tr, emb_val, y_val, emb_tid, emb_srt)
    res_probe = eval_all_splits(f"frozen_mobilenetv3_probe({probe_tag})", probe_probs, splits)
    results.append(res_probe)

    with (out_dir / "r3_baseline_metrics.json").open("w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)

    rows = []
    for r in results:
        rows.append({
            "model": r["model"],
            "val_macro_f1": round(r["val"]["macro_f1"], 4),
            "val_bal_acc": round(r["val"]["balanced_accuracy"], 4),
            "val_rotten_f1": round(r["val"]["per_class"]["rotten"]["f1"], 4),
            "test_id_macro_f1": round(r["test_in_domain"]["macro_f1"], 4),
            "test_id_bal_acc": round(r["test_in_domain"]["balanced_accuracy"], 4),
            "test_id_rotten_f1": round(r["test_in_domain"]["per_class"]["rotten"]["f1"], 4),
            "test_srt_3cls_macro_f1": round(r["test_out_of_source_3cls"]["macro_f1"], 4),
            "test_srt_3cls_bal_acc": round(r["test_out_of_source_3cls"]["balanced_accuracy"], 4),
        })
    with (out_dir / "r3_baseline_metrics.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    print(f"Done in {time.perf_counter() - t0:.1f}s")
    for row in rows:
        print(row)


if __name__ == "__main__":
    main()

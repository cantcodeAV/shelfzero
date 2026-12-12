"""R3 fine-tuning of lightweight timm backbones with FP16 AMP on RTX 4050 6 GB."""
from __future__ import annotations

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
import torch.nn as nn
from PIL import Image
from safetensors.torch import load_file, save_file
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms

from data import CLASSES, CropSample, get_ml_root, load_v01_crops
from metrics import compute_classification_metrics


def set_seed(seed: int = 42) -> None:
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


class V01CropDataset(Dataset):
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
def predict_probs(
    model: nn.Module,
    loader: DataLoader,
    device: torch.device,
) -> np.ndarray:
    model.eval()
    chunks = []
    for xb, _ in loader:
        xb = xb.to(device, non_blocking=True)
        with torch.autocast(device.type, dtype=torch.float16, enabled=(device.type == "cuda")):
            logits = model(xb)
        probs = torch.softmax(logits.float(), dim=1).cpu().numpy()
        chunks.append(probs)
    return np.concatenate(chunks, axis=0)


def train_backbone(
    backbone_name: str,
    batch_size: int,
    lr: float,
    epochs: int,
    splits: Dict[str, List[CropSample]],
    out_dir: Path,
    seed: int = 42,
) -> Dict[str, object]:
    set_seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    # No hue/saturation jitter: preserve raw (green) / half_ripe (orange) / ripe (red) signal.
    train_tf = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomVerticalFlip(p=0.5),
        transforms.RandomRotation(15),
        transforms.ColorJitter(brightness=0.15, contrast=0.15),
        transforms.ToTensor(),
        transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
    ])
    eval_tf = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
    ])

    tr_ds = V01CropDataset(splits["train"], train_tf)
    val_ds = V01CropDataset(splits["val"], eval_tf)
    tid_ds = V01CropDataset(splits["test_in_domain"], eval_tf)
    srt_ds = V01CropDataset(splits["test_out_of_source"], eval_tf)

    pin = device.type == "cuda"
    tr_dl = DataLoader(tr_ds, batch_size=batch_size, shuffle=True, num_workers=4, pin_memory=pin, persistent_workers=True)
    val_dl = DataLoader(val_ds, batch_size=128, shuffle=False, num_workers=4, pin_memory=pin, persistent_workers=True)
    tid_dl = DataLoader(tid_ds, batch_size=128, shuffle=False, num_workers=4, pin_memory=pin)
    srt_dl = DataLoader(srt_ds, batch_size=128, shuffle=False, num_workers=4, pin_memory=pin)

    y_tr = np.array([s.label_idx for s in splits["train"]], dtype=np.int64)
    y_val = np.array([s.label_idx for s in splits["val"]], dtype=np.int64)
    counts = np.bincount(y_tr, minlength=len(CLASSES)).astype(np.float32)
    weights = (counts.sum() / counts) ** 0.25
    weights = weights / weights.mean()
    class_weights = torch.tensor(weights, dtype=torch.float32, device=device)

    model = timm.create_model(backbone_name, pretrained=True, num_classes=len(CLASSES), drop_rate=0.2).to(device)
    criterion = nn.CrossEntropyLoss(weight=class_weights, label_smoothing=0.05)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs, eta_min=lr * 0.05)
    scaler = torch.amp.GradScaler("cuda", enabled=(device.type == "cuda"))

    ckpt_dir = out_dir / "checkpoints"
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    ckpt_path = ckpt_dir / f"{backbone_name}.safetensors"

    best_val_f1 = -1.0
    best_epoch = 0
    history = []
    if device.type == "cuda":
        torch.cuda.reset_peak_memory_stats()

    t_start = time.perf_counter()
    for epoch in range(1, epochs + 1):
        model.train()
        ep_loss = 0.0
        n_batches = 0
        t_ep = time.perf_counter()
        for xb, yb in tr_dl:
            xb = xb.to(device, non_blocking=True)
            yb = yb.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device.type, dtype=torch.float16, enabled=(device.type == "cuda")):
                logits = model(xb)
                loss = criterion(logits, yb)
            scaler.scale(loss).backward()
            scaler.step(optimizer)
            scaler.update()
            ep_loss += float(loss.item())
            n_batches += 1
        scheduler.step()

        val_probs = predict_probs(model, val_dl, device)
        val_m = compute_classification_metrics(y_val, val_probs)
        val_f1 = float(val_m["macro_f1"])
        val_rotten_f1 = float(val_m["per_class"]["rotten"]["f1"])
        rec = {
            "epoch": epoch,
            "train_loss": round(ep_loss / max(n_batches, 1), 4),
            "val_macro_f1": round(val_f1, 4),
            "val_bal_acc": round(float(val_m["balanced_accuracy"]), 4),
            "val_rotten_f1": round(val_rotten_f1, 4),
            "epoch_sec": round(time.perf_counter() - t_ep, 1),
        }
        history.append(rec)
        print(f"[{backbone_name}] ep {epoch}/{epochs}: {rec}", flush=True)

        if val_f1 > best_val_f1:
            best_val_f1 = val_f1
            best_epoch = epoch
            save_file(model.state_dict(), str(ckpt_path))

    peak_vram_gb = round(torch.cuda.max_memory_allocated() / (2**30), 2) if device.type == "cuda" else 0.0
    total_sec = round(time.perf_counter() - t_start, 1)

    # Load best checkpoint on VAL and save predictions on val + both test splits
    state = load_file(str(ckpt_path), device=str(device))
    model.load_state_dict(state)
    p_val = predict_probs(model, val_dl, device)
    p_tid = predict_probs(model, tid_dl, device)
    p_srt = predict_probs(model, srt_dl, device)
    np.savez_compressed(
        out_dir / f"probs_{backbone_name}.npz",
        val=p_val,
        test_in_domain=p_tid,
        test_out_of_source=p_srt,
    )

    return {
        "backbone": backbone_name,
        "batch_size": batch_size,
        "lr": lr,
        "epochs": epochs,
        "best_epoch": best_epoch,
        "best_val_macro_f1": round(best_val_f1, 4),
        "peak_vram_gb": peak_vram_gb,
        "train_sec": total_sec,
        "checkpoint": str(ckpt_path),
        "history": history,
    }


def main() -> None:
    root = get_ml_root()
    out_dir = root / "r3"
    out_dir.mkdir(parents=True, exist_ok=True)
    spec = json.loads((Path(__file__).resolve().parent / "R3_SPEC.json").read_text(encoding="utf-8"))
    splits = load_v01_crops(root)

    summaries = []
    for cfg in spec["backbones"]:
        res = train_backbone(
            backbone_name=cfg["name"],
            batch_size=cfg["batch_size"],
            lr=cfg["lr"],
            epochs=cfg["epochs"],
            splits=splits,
            out_dir=out_dir,
            seed=spec["seed"],
        )
        summaries.append(res)

    (out_dir / "train_summary.json").write_text(json.dumps(summaries, indent=2), encoding="utf-8")
    print("Saved train_summary.json", flush=True)


if __name__ == "__main__":
    main()

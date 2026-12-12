"""R3b: field-photo tomato classifier (3 classes: unripe / ripe / reject) trained on V01 crops + V02 photos.
Label mapping (fixed before training): V01 raw,half_ripe->unripe; ripe->ripe; rotten->reject.
V02 Unripe->unripe, Ripe->ripe, Reject->reject. Splits: V01_grouped_v2 (sha-verified) and V02_grouped_v1 (dHash groups).
Model selection on V02 VAL macro-F1 only. Test once on: V02 test, V01 test_in_domain, V01 srt (out-of-source).
Usage: python r3b_train_field.py [backbone=efficientnet_b0] [epochs=12] [bs=64]"""
import os, sys, json, time, numpy as np, torch, torch.nn as nn, timm
from pathlib import Path
from PIL import Image
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler
from torchvision import transforms
from safetensors.torch import save_file, load_file
from sklearn.metrics import f1_score, balanced_accuracy_score, confusion_matrix, average_precision_score
sys.path.insert(0, str(Path(__file__).resolve().parent))
from data import load_v01_crops

ROOT = Path(os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml"))
BB = sys.argv[1] if len(sys.argv) > 1 else "efficientnet_b0"
EP = int(sys.argv[2]) if len(sys.argv) > 2 else 12
BS = int(sys.argv[3]) if len(sys.argv) > 3 else 64
C3 = ["unripe", "ripe", "reject"]
MAP1 = {"raw": 0, "half_ripe": 0, "ripe": 1, "rotten": 2}
MAP2 = {"Unripe": 0, "Ripe": 1, "Reject": 2}
OUT = ROOT / "r3b" / BB; OUT.mkdir(parents=True, exist_ok=True)
MEAN, STD = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)


def samples():
    v1 = load_v01_crops(ROOT)
    S = {k: [(str(s.path), MAP1[s.label], "V01") for s in v] for k, v in v1.items()}
    base = ROOT / "data" / "extracted" / "V02" / "Dataset" / "Three Classes"
    v2 = {"train": [], "val": [], "test": []}
    for line in open(ROOT / "data" / "splits" / "V02_grouped_v1.jsonl", encoding="utf-8"):
        r = json.loads(line)
        if r["split"] in v2: v2[r["split"]].append((str(base / r["path"]), MAP2[r["label"]], "V02"))
    return S, v2


class DS(Dataset):
    def __init__(self, items, tf): self.items, self.tf = items, tf
    def __len__(self): return len(self.items)
    def __getitem__(self, i):
        p, y, _ = self.items[i]
        with Image.open(p) as im: return self.tf(im.convert("RGB")), y


TR_TF = transforms.Compose([transforms.RandomResizedCrop(224, scale=(0.6, 1.0)), transforms.RandomHorizontalFlip(), transforms.RandomVerticalFlip(),
                            transforms.RandomRotation(15), transforms.ColorJitter(brightness=0.2, contrast=0.2), transforms.ToTensor(), transforms.Normalize(MEAN, STD)])
EV_TF = transforms.Compose([transforms.Resize((224, 224)), transforms.ToTensor(), transforms.Normalize(MEAN, STD)])


@torch.no_grad()
def predict(model, items, bs=128):
    model.eval(); P = []
    for x, _ in DataLoader(DS(items, EV_TF), batch_size=bs, num_workers=int(os.environ.get("NW", "8"))):
        with torch.autocast("cuda", dtype=torch.float16): P.append(torch.softmax(model(x.cuda()).float(), 1).cpu())
    return torch.cat(P).numpy()


def metrics(items, P, labels=(0, 1, 2)):
    y = np.array([t[1] for t in items]); pr = P.argmax(1); labs = sorted(set(y))
    out = {"n": int(len(y)), "macro_F1": float(f1_score(y, pr, labels=labs, average="macro")), "balanced_acc": float(balanced_accuracy_score(y, pr)),
           "per_class_F1": {C3[k]: float(v) for k, v in zip(labs, f1_score(y, pr, labels=labs, average=None))},
           "confusion_rows_true": confusion_matrix(y, pr, labels=list(labels)).tolist()}
    if 2 in labs: out["reject_PR_AUC"] = float(average_precision_score(y == 2, P[:, 2])); out["reject_prevalence"] = float((y == 2).mean())
    return out


def main():
    # hard VRAM cap so this job can share the GPU without spilling to system RAM
    torch.cuda.set_per_process_memory_fraction(float(os.environ.get("VRAM_FRAC", "0.95")))
    torch.manual_seed(0); np.random.seed(0)
    S, V2 = samples()
    train = S["train"] + V2["train"]
    # balance sources and classes: V02 is small but is the target domain
    y = np.array([t[1] for t in train]); src = np.array([t[2] for t in train])
    w = np.zeros(len(train))
    for s in ("V01", "V02"):
        for c in range(3):
            m = (src == s) & (y == c)
            if m.any(): w[m] = 1.0 / m.sum()
    sampler = WeightedRandomSampler(torch.tensor(w), num_samples=len(train) // 2, replacement=True)
    dl = DataLoader(DS(train, TR_TF), batch_size=BS, sampler=sampler, num_workers=int(os.environ.get("NW", "12")), persistent_workers=True, prefetch_factor=4, drop_last=True)
    model = timm.create_model(BB, pretrained=True, num_classes=3, drop_rate=0.2).cuda()
    opt = torch.optim.AdamW(model.parameters(), lr=3e-4, weight_decay=1e-4)
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-4, total_steps=EP * len(dl), pct_start=0.1)
    crit = nn.CrossEntropyLoss(label_smoothing=0.05); scaler = torch.amp.GradScaler()
    best, hist, t0 = -1, [], time.time()
    for ep in range(EP):
        model.train()
        for x, yb in dl:
            with torch.autocast("cuda", dtype=torch.float16): loss = crit(model(x.cuda(non_blocking=True)), yb.cuda(non_blocking=True))
            opt.zero_grad(set_to_none=True); scaler.scale(loss).backward(); scaler.step(opt); scaler.update(); sch.step()
        mv = metrics(V2["val"], predict(model, V2["val"]))
        mv1 = metrics(S["val"], predict(model, S["val"]))
        hist.append({"epoch": ep + 1, "V02_val_macro_F1": mv["macro_F1"], "V01_val_macro_F1": mv1["macro_F1"], "loss": float(loss), "s": round(time.time() - t0)})
        print(hist[-1], flush=True)
        if mv["macro_F1"] > best:
            best = mv["macro_F1"]; save_file(model.state_dict(), str(OUT / "best.safetensors"))
    model.load_state_dict(load_file(str(OUT / "best.safetensors")))
    rep = {"backbone": BB, "epochs": EP, "history": hist, "selected_epoch": int(max(hist, key=lambda h: h["V02_val_macro_F1"])["epoch"]),
           "V02_val": metrics(V2["val"], predict(model, V2["val"])), "V02_test": metrics(V2["test"], predict(model, V2["test"])),
           "V01_test_in_domain_3cls": metrics(S["test_in_domain"], predict(model, S["test_in_domain"])),
           "V01_srt_out_of_source_3cls": metrics(S["test_out_of_source"], predict(model, S["test_out_of_source"])),
           "peak_vram_gb": round(torch.cuda.max_memory_allocated() / 2 ** 30, 2), "seconds": round(time.time() - t0)}
    json.dump(rep, open(OUT / "report.json", "w"), indent=1)
    print(json.dumps({k: v for k, v in rep.items() if k != "history"}, indent=1))


if __name__ == "__main__":
    main()

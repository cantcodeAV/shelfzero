"""Leakage-safe split of V02 (Mendeley x4s2jz55dx, CC BY 4.0) for R3 retraining.
Uses the 'Three Classes' folder (Unripe / Ripe / Reject). Near-duplicates are grouped as connected components of
256-bit dHash Hamming distance <= 2; groups whose images carry different labels are excluded (label conflict) (also catches the same photo reused in 'Two Classes'). Groups are assigned
to train/val/test (60/20/20) stratified by majority label, seed 0. Writes <ROOT>/data/splits/V02_grouped_v1.jsonl."""
import os, glob, json, hashlib, numpy as np
from PIL import Image

ROOT = os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml")
BASE = os.path.join(ROOT, "data", "extracted", "V02", "Dataset", "Three Classes")
CLS = ["Unripe", "Ripe", "Reject"]


def dhash256(p):
    a = np.asarray(Image.open(p).convert("L").resize((17, 16), Image.BILINEAR), np.int16)
    return (a[:, 1:] > a[:, :-1]).flatten()


from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
items = [{"path": p, "label": c} for c in CLS for p in sorted(glob.glob(os.path.join(BASE, c, "*")))]
X = np.array([dhash256(it["path"]) for it in items]); D = (X[:, None, :] != X[None, :, :]).sum(2)
THR = 2  # chosen from the component-size sweep: <=2 bits merges re-encoded copies without chaining distinct fruit
ng, comp = connected_components(csr_matrix(D <= THR), directed=False)
labels = np.array([it["label"] for it in items])
mixed = {k for k in range(ng) if len(set(labels[comp == k])) > 1}
rng = np.random.default_rng(0); assign = {}
for c in CLS:
    gs = sorted({int(k) for k in comp[labels == c]} - mixed); gs = [g for g in gs if labels[comp == g][0] == c]
    rng.shuffle(gs); a_, b_ = int(.6 * len(gs)), int(.8 * len(gs))
    for k, g in enumerate(gs): assign[g] = "train" if k < a_ else ("val" if k < b_ else "test")
out = os.path.join(ROOT, "data", "splits", "V02_grouped_v1.jsonl")
with open(out, "w", encoding="utf-8") as f:
    for i, it in enumerate(items):
        g = int(comp[i]); sp = "excluded_label_conflict" if g in mixed else assign[g]
        f.write(json.dumps({"path": os.path.relpath(it["path"], BASE).replace("\\", "/"), "label": it["label"], "group": f"g{g}", "split": sp}) + "\n")
sha = hashlib.sha256(open(out, "rb").read()).hexdigest()
sizes = {sp: {c: int(sum(1 for i in range(len(items)) if int(comp[i]) not in mixed and assign[int(comp[i])] == sp and labels[i] == c)) for c in CLS} for sp in ("train", "val", "test")}
print(json.dumps({"images": len(items), "groups": int(ng), "label_conflict_groups": len(mixed),
                  "excluded_images": int(sum(int(comp[i]) in mixed for i in range(len(items)))), "sizes": sizes, "sha256": sha}, indent=1))

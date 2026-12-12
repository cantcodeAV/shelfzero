"""R3 external test: frozen tomato-r3-v1 ONNX model on V02 (Mendeley 'Tomato fruits dataset', CC BY 4.0).
V02 was never used for training or selection. Mapping (decided before scoring):
  3-class: Unripe <- {raw, half_ripe}, Ripe <- {ripe}, Reject <- {rotten}
  2-class: Reject <- {rotten}, Healthy <- {raw, half_ripe, ripe}"""
import os, sys, json, glob, numpy as np, onnxruntime as ort
from PIL import Image
from sklearn.metrics import f1_score, confusion_matrix, balanced_accuracy_score, average_precision_score

ROOT = os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml")
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ART = os.path.join(REPO, "ml_research", "artifacts", "vision", "tomato-r3-v1")
V02 = os.path.join(ROOT, "data", "extracted", "V02", "Dataset")
OUT = os.path.join(ROOT, "r3"); os.makedirs(OUT, exist_ok=True)
meta = json.load(open(os.path.join(ART, "metadata.json")))
C = meta["classes"]; mu = np.array(meta["normalization"]["mean"], np.float32); sd = np.array(meta["normalization"]["std"], np.float32)
sess = ort.InferenceSession(os.path.join(ART, "model.onnx"), providers=["CUDAExecutionProvider", "CPUExecutionProvider"])


def probs(paths):
    P = []
    for i in range(0, len(paths), 64):
        x = np.stack([(np.asarray(Image.open(p).convert("RGB").resize((224, 224), Image.BILINEAR), np.float32) / 255 - mu) / sd for p in paths[i:i + 64]]).transpose(0, 3, 1, 2)
        l = sess.run(None, {"image": x})[0]; e = np.exp(l - l.max(1, keepdims=True)); P.append(e / e.sum(1, keepdims=True))
    return np.concatenate(P)


rep = {}
for setname, classes in [("Three Classes", ["Unripe", "Ripe", "Reject"]), ("Two Classes", ["Healthy", "Reject"])]:
    paths, y = [], []
    for k, c in enumerate(classes):
        fs = sorted(glob.glob(os.path.join(V02, setname, c, "*"))); paths += fs; y += [k] * len(fs)
    y = np.array(y); P = probs(paths)
    if setname == "Three Classes":
        S = np.stack([P[:, C.index("raw")] + P[:, C.index("half_ripe")], P[:, C.index("ripe")], P[:, C.index("rotten")]], 1)
    else:
        S = np.stack([1 - P[:, C.index("rotten")], P[:, C.index("rotten")]], 1)
    pred = S.argmax(1)
    r = {"n": int(len(y)), "counts": {c: int((y == k).sum()) for k, c in enumerate(classes)},
         "macro_F1": float(f1_score(y, pred, average="macro")), "balanced_acc": float(balanced_accuracy_score(y, pred)),
         "per_class_F1": dict(zip(classes, np.round(f1_score(y, pred, average=None), 4).tolist())),
         "confusion_rows_true": confusion_matrix(y, pred).tolist()}
    rj = classes.index("Reject"); r["reject_PR_AUC"] = float(average_precision_score(y == rj, S[:, rj])); r["reject_prevalence"] = float((y == rj).mean())
    rep[setname] = r
json.dump(rep, open(os.path.join(OUT, "r3_v02_external.json"), "w"), indent=1)
print(json.dumps(rep, indent=1))

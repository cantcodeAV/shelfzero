import os, re, sys, json, hashlib, collections, numpy as np
from PIL import Image
import imagehash
R = sys.argv[1]; OUT = sys.argv[2]
def grp(fn):  # original-image key before Roboflow export/augmentation suffix
    b = os.path.basename(fn); src = b.split("__")[0]
    stem = b.split("__", 1)[1] if "__" in b else b
    stem = re.split(r"\.rf\.", stem)[0]
    return src, src + "::" + stem
rec = []
for part in sorted(os.listdir(f"{R}/unified")):
    for split in ("train", "valid", "test"):
        d = f"{R}/unified/{part}/{split}/images"
        if not os.path.isdir(d): continue
        for fn in os.listdir(d):
            p = f"{d}/{fn}"; lab = f"{R}/unified/{part}/{split}/labels/" + os.path.splitext(fn)[0] + ".txt"
            cls = [int(l.split()[0]) for l in open(lab)] if os.path.exists(lab) else None
            src, g = grp(fn)
            rec.append(dict(kind="det", part=part, split=split, path=p, src=src, group=g, ncls=cls))
for split in ("train", "val", "test"):
    for c in ("raw", "half_ripe", "ripe", "rotten"):
        d = f"{R}/cls_tomato/{split}/{c}"
        for fn in os.listdir(d):
            src, g = grp(re.sub(r"_\d+(_a\d+)?\.jpg$", ".jpg", fn))
            rec.append(dict(kind="crop", split=split, cls=c, path=f"{d}/{fn}", src=src, group=g, aug=bool(re.search(r"_a\d+\.jpg$", fn))))
bad = 0
for r in rec:
    try:
        b = open(r["path"], "rb").read(); r["md5"] = hashlib.md5(b).hexdigest()
        im = Image.open(r["path"]); im.load(); r["wh"] = im.size; r["dhash"] = str(imagehash.dhash(im.convert("L"), 8))
    except Exception as e: r["err"] = str(e); bad += 1
S = {"corrupt": bad}
for kind in ("det", "crop"):
    R2 = [r for r in rec if r["kind"] == kind and "md5" in r]
    S[kind] = {"n": len(R2), "by_split_src": collections.Counter(f"{r['split']}|{r['src']}" for r in R2)}
    # exact dup across splits
    m = collections.defaultdict(set)
    for r in R2: m[r["md5"]].add(r["split"])
    S[kind]["md5_cross_split"] = sum(1 for v in m.values() if len(v) > 1)
    md = collections.Counter(r["md5"] for r in R2); S[kind]["md5_duplicate_files"] = sum(v - 1 for v in md.values() if v > 1)
    gs = collections.defaultdict(set)
    for r in R2: gs[r["group"]].add(r["split"])
    S[kind]["groups"] = len(gs); S[kind]["groups_cross_split"] = sum(1 for v in gs.values() if len(v) > 1)
    # near-dup dhash (hamming<=4) between test and train/val
    H = {s: np.array([int(r["dhash"], 16) for r in R2 if r["split"] == s], dtype=np.uint64) for s in set(r["split"] for r in R2)}
    def near(a, b, t=4):
        if len(a) == 0 or len(b) == 0: return 0
        cnt = 0
        for x in a:
            d = np.bitwise_xor(b, x); pc = np.unpackbits(d.view(np.uint8).reshape(-1, 8), axis=1).sum(1)
            cnt += int((pc <= t).any())
        return cnt
    tr = H.get("train", np.array([], np.uint64))
    for s in H:
        if s != "train": S[kind][f"near_dup_{s}_vs_train_h4"] = near(H[s], tr)
    if kind == "crop":
        S[kind]["aug_in_split"] = collections.Counter(f"{r['split']}|{r['aug']}" for r in R2)
        S[kind]["cls_split"] = collections.Counter(f"{r['split']}|{r['cls']}" for r in R2)
        S[kind]["cls_src_test"] = collections.Counter(f"{r['src']}|{r['cls']}" for r in R2 if r["split"] == "test")
        S[kind]["size_wh"] = collections.Counter(str(r["wh"]) for r in R2).most_common(3)
    else:
        S[kind]["box_class_counts"] = collections.Counter(f"{r['part']}|{c}" for r in R2 for c in (r["ncls"] or []))
        S[kind]["no_label_file"] = sum(1 for r in R2 if r["ncls"] is None)
        S[kind]["empty_label"] = sum(1 for r in R2 if r["ncls"] == [])
        S[kind]["size_wh"] = collections.Counter(str(r["wh"]) for r in R2).most_common(5)
json.dump({k: v for k, v in S.items()}, open(OUT + ".summary.json", "w"), indent=1, default=lambda o: dict(o))
with open(OUT + ".records.jsonl", "w") as f:
    for r in rec: f.write(json.dumps(r) + "\n")
print(json.dumps(S, indent=1, default=lambda o: dict(o)))

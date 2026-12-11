"""Deterministic grouped splits for V01. Group = source::original-image-stem (before Roboflow '.rf.' suffix),
so augmented copies and all crops of one photo stay together. Source 'srt' (post-harvest tabletop) is held out
entirely as an out-of-source test. Published README holdout images are forced into test_in_domain."""
import json, hashlib, sys, collections, os
REC, OUT = sys.argv[1], sys.argv[2]
R = [json.loads(l) for l in open(REC)]
hold = set()
for f in ("conveyor_holdout.txt", "sxsc7_holdout.txt"):
    for l in open(os.path.join(os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml"), "data", "raw", "V01", f)): hold.add(os.path.basename(l.strip()))
hold_groups = {r["group"] for r in R if r["kind"] == "det" and os.path.basename(r["path"]) in hold}
# also merge groups whose images are exact-md5 duplicates (union-find)
par = {}
def f(x):
    while par.setdefault(x, x) != x: x = par[x]
    return x
by_md5 = collections.defaultdict(list)
for r in R: by_md5[(r["kind"], r["md5"])].append(r["group"])
for gs in by_md5.values():
    for g in gs[1:]: par[f(g)] = f(gs[0])
# v2: merge groups whose detection images are near-identical (dHash hamming <= NEAR); crops inherit parent group
import numpy as np
NEAR = int(os.environ.get("V01_NEAR", "2"))
D = [r for r in R if r["kind"] == "det"]
H = np.array([int(r["dhash"], 16) for r in D], dtype=np.uint64)
for i, r in enumerate(D):
    d = np.bitwise_xor(H[i+1:], H[i]); pc = np.unpackbits(d.view(np.uint8).reshape(-1, 8), axis=1).sum(1)
    for j in np.nonzero(pc <= NEAR)[0]: par[f(D[i+1+j]["group"])] = f(r["group"])
def bucket(g):
    return int(hashlib.sha256(("v01-split-seed-20261211|" + g).encode()).hexdigest(), 16) % 100
assign = {}
for r in R:
    g = f(r["group"])
    if r["src"] == "srt": s = "test_out_of_source"
    elif r["group"] in hold_groups or g in {f(h) for h in hold_groups}: s = "test_in_domain"
    else:
        b = bucket(g); s = "train" if b < 70 else ("val" if b < 85 else "test_in_domain")
    assign[r["path"]] = s
rows = []
for r in R:
    s = assign[r["path"]]
    if r["kind"] == "crop" and r.get("aug") and s != "train": continue  # drop offline-augmented crops outside train
    rows.append({"kind": r["kind"], "path": os.path.relpath(r["path"], os.path.join(os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml"), "data", "extracted", "V01")).replace("\\", "/"),
                 "src": r["src"], "group": f(r["group"]), "label": r.get("cls"), "split": s, "md5": r["md5"]})
rows.sort(key=lambda x: x["path"])
blob = "\n".join(json.dumps(x, sort_keys=True) for x in rows).encode()
open(OUT, "wb").write(blob)
h = hashlib.sha256(blob).hexdigest()
# verification
gsplit = collections.defaultdict(set)
for x in rows: gsplit[(x["group"])].add(x["split"])
md5split = collections.defaultdict(set)
for x in rows: md5split[x["md5"]].add(x["split"])
summ = {"split_manifest_sha256": h, "rows": len(rows), "groups_crossing_splits": sum(len(v) > 1 for v in gsplit.values()),
        "md5_crossing_splits": sum(len(v) > 1 for v in md5split.values()),
        "crop_counts": collections.Counter(f"{x['split']}|{x['label']}" for x in rows if x["kind"] == "crop"),
        "crop_groups": collections.Counter(x["split"] for x in {(x["group"], x["split"]): x for x in rows if x["kind"] == "crop"}.values()),
        "det_counts": collections.Counter(f"{x['split']}|{x['src']}" for x in rows if x["kind"] == "det")}
json.dump(summ, open(OUT + ".summary.json", "w"), indent=1)
print(json.dumps(summ, indent=1))

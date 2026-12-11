import json, os, hashlib, glob, sys, datetime
RAW = os.path.join(os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml"), "data", "raw"); PACK = os.environ.get("SHELFZERO_DATA_PACK", os.path.join(os.path.dirname(__file__), "..", "..", "ShelfZero_Real_Data_Pack"))
def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 22), b""): h.update(b)
    return h.hexdigest()
def files(paths):
    out = []
    for p in paths:
        for f in sorted(glob.glob(p, recursive=True)):
            if os.path.isfile(f) and not f.endswith(".part"):
                out.append({"path": f.replace("\\", "/"), "bytes": os.path.getsize(f), "sha256": sha(f)})
    return out
M = json.load(open(sys.argv[1], encoding="utf-8"))
for d in M["datasets"]:
    d["files"] = files(d.pop("globs", []))
M["generated_utc"] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
json.dump(M, open(sys.argv[2], "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print({d["id"]: (d["status"], len(d["files"]), sum(f["bytes"] for f in d["files"])) for d in M["datasets"]})

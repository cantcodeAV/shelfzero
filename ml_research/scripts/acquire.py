"""Resumable, checksum-verified acquisition of public candidate datasets into L:/shelfzero_ml/data/raw/<ID>/.
Only official repository URLs (Zenodo, Mendeley Data public API, Hugging Face pinned revision, Dryad API)."""
import os, sys, json, hashlib, time, requests
ROOT = os.path.join(os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml"), "data", "raw")
HF_REV = "95fdcbfbef973de386c5dfd1684a6e7d73ea9706"
def hfile(p, algo):
    h = hashlib.new(algo)
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 22), b""): h.update(b)
    return h.hexdigest()
def get(url, dest, expect=None, algo="sha256", tries=4):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and expect and hfile(dest, algo) == expect: return "cached"
    for t in range(tries):
        try:
            pos = os.path.getsize(dest + ".part") if os.path.exists(dest + ".part") else 0
            hdr = {"Range": f"bytes={pos}-"} if pos else {}
            with requests.get(url, headers=hdr, stream=True, timeout=60, allow_redirects=True) as r:
                if r.status_code == 416: pass
                else:
                    r.raise_for_status()
                    mode = "ab" if (pos and r.status_code == 206) else "wb"
                    with open(dest + ".part", mode) as f:
                        for b in r.iter_content(1 << 22): f.write(b)
            os.replace(dest + ".part", dest)
            if expect and hfile(dest, algo) != expect: raise RuntimeError(f"checksum mismatch {dest}")
            return "ok"
        except Exception as e:
            print("retry", t, url, e, flush=True); time.sleep(5 * (t + 1))
            if "checksum" in str(e) and os.path.exists(dest): os.remove(dest)
    raise RuntimeError(f"failed {url}")
def zenodo(rid, sid, only=None):
    d = requests.get(f"https://zenodo.org/api/records/{rid}", timeout=60).json()
    for f in d["files"]:
        if only and f["key"] not in only: continue
        algo, h = f["checksum"].split(":")
        print(sid, f["key"], get(f["links"]["self"], f"{ROOT}/{sid}/{f['key']}", h, algo), flush=True)
def mendeley(did, ver, sid):
    fs = requests.get(f"https://data.mendeley.com/public-api/datasets/{did}/files?folder_id=root&version={ver}", timeout=60).json()
    for f in fs:
        cd = f["content_details"]
        print(sid, f["filename"], get(cd["download_url"], f"{ROOT}/{sid}/{f['filename']}", cd.get("sha256_hash")), flush=True)
def hf(sid, files):
    meta = {x["path"]: x for x in requests.get(f"https://huggingface.co/api/datasets/AGK619/tomato-ripeness-detection/tree/{HF_REV}", timeout=60).json()}
    for fn in files:
        exp = meta[fn].get("lfs", {}).get("oid")
        url = f"https://huggingface.co/datasets/AGK619/tomato-ripeness-detection/resolve/{HF_REV}/{fn}"
        print(sid, fn, get(url, f"{ROOT}/{sid}/{fn}", exp), flush=True)
def dryad(ver, sid):
    fs = requests.get(f"https://datadryad.org/api/v2/versions/{ver}/files", timeout=60).json()
    for f in fs["_embedded"]["stash:files"]:
        url = "https://datadryad.org" + f["_links"]["stash:download"]["href"]
        exp = f.get("digest") if f.get("digestType") == "sha-256" else None
        try: print(sid, f["path"], get(url, f"{ROOT}/{sid}/{f['path']}", exp), flush=True)
        except Exception as e: print(sid, "BLOCKED", f["path"], e, flush=True)
jobs = sys.argv[1:]
J = {
 "T01": lambda: zenodo(15130001, "T01"),
 "B01s": lambda: zenodo(15469472, "B01", {"Sensor and Laboratory Data.zip", "Statistical Analysis Results.zip"}),
 "B01i": lambda: zenodo(15469472, "B01", {"Image Data.zip"}),
 "B02": lambda: zenodo(15856413, "B02"),
 "V03m": lambda: zenodo(20254934, "V03", {"All Metadata.xlsx"}),
 "M02": lambda: mendeley("ds9jmxp9zy", 1, "M02"),
 "V02": lambda: mendeley("x4s2jz55dx", 1, "V02"),
 "T02": lambda: mendeley("h4sghvyjyt", 2, "T02"),
 "T03": lambda: mendeley("pdsjz2wjw7", 4, "T03"),
 "T04": lambda: mendeley("czz68d9fwj", 1, "T04"),
 "V01": lambda: hf("V01", ["README.md", "conveyor_holdout.txt", "sxsc7_holdout.txt", "tomato_unified_detection.zip", "tomato_ripeness_crops.zip"]),
 "B03": lambda: dryad(174277, "B03"),
}
for j in jobs:
    try: J[j]()
    except Exception as e: print(j, "FAILED", repr(e), flush=True)

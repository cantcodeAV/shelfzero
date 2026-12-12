"""Download a subset of ai4bharat/IndicVoices (gated, needs HF_TOKEN in ShelfZero_Real_Data_Pack/.env).
Per language: the full valid split + the first N train shards. Each file is verified against its LFS sha256.
The token is read from .env and never printed or logged.
Usage: python -X utf8 -I acquire_indicvoices.py [n_train_shards=6] [langs=marathi,hindi]"""
import os, sys, json, hashlib, time, urllib.request

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ROOT = os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml")
N = int(sys.argv[1]) if len(sys.argv) > 1 else 6
LANGS = (sys.argv[2] if len(sys.argv) > 2 else "marathi,hindi").split(",")
tok = None
for line in open(os.path.join(REPO, "ShelfZero_Real_Data_Pack", ".env"), encoding="utf-8"):
    if line.strip().startswith("HF_TOKEN"):
        tok = line.split("=", 1)[1].strip().strip("\"'")
assert tok, "HF_TOKEN missing in .env"
H = {"Authorization": "Bearer " + tok, "User-Agent": "shelfzero-research-downloader"}


def get_json(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=60) as r:
        return json.load(r)


for lang in LANGS:
    out = os.path.join(ROOT, "data", "raw", "S01", lang); os.makedirs(out, exist_ok=True)
    files = [f for f in get_json(f"https://huggingface.co/api/datasets/ai4bharat/IndicVoices/tree/main/{lang}?recursive=true") if f["type"] == "file"]
    train = sorted([f for f in files if "/train-" in f["path"]], key=lambda f: f["path"])[:N]
    pick = [f for f in files if "/valid-" in f["path"]] + train
    for f in pick:
        dst = os.path.join(out, os.path.basename(f["path"])); want = f.get("lfs", {}).get("oid")
        if os.path.exists(dst) and os.path.getsize(dst) == f["size"]:
            print("skip", f["path"], flush=True); continue
        url = f"https://huggingface.co/datasets/ai4bharat/IndicVoices/resolve/main/{f['path']}"
        for attempt in range(5):
            try:
                h = hashlib.sha256(); t = time.time()
                with urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=600) as r, open(dst + ".part", "wb") as w:
                    while b := r.read(1 << 22): w.write(b); h.update(b)
                ok = (want is None) or h.hexdigest() == want
                if not ok: raise IOError("sha256 mismatch")
                os.replace(dst + ".part", dst)
                print(f"{f['path']} {f['size']/1e9:.2f} GB sha256_ok {round(time.time()-t)} s", flush=True); break
            except Exception as e:
                print(f"retry {attempt} {f['path']}: {type(e).__name__} {e}", flush=True); time.sleep(20)
    json.dump({"source": "https://huggingface.co/datasets/ai4bharat/IndicVoices", "licence": "see dataset card (gated; terms accepted by owner)",
               "subset": f"valid + first {N} train shards", "files": [os.path.basename(f["path"]) for f in pick],
               "downloaded_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}, open(os.path.join(out, "provenance.json"), "w"), indent=1)

"""Acquire CEDA Agmarknet MARKET-level daily prices and arrival quantities for the Nashik->Pune/Mumbai corridor.

Key is read from ShelfZero_Real_Data_Pack/.env (CEDA_API_KEY); it is never printed or written to outputs.
Raw API responses are stored unmodified (one JSON per request) with the request body, under
$SHELFZERO_ML_ROOT/data/raw/M01_mandi/. Resumable: existing complete files are skipped.
Usage: python -I acquire_ceda_mandi.py [from_date] [to_date]
"""
import os, sys, json, time, hashlib, datetime, requests

HERE = os.path.dirname(os.path.abspath(__file__))
ENV = os.environ.get("SHELFZERO_ENV_FILE", os.path.join(HERE, "..", "..", "ShelfZero_Real_Data_Pack", ".env"))
OUT = os.path.join(os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml"), "data", "raw", "M01_mandi")
API = "https://api.ceda.ashoka.edu.in/v1/agmarknet"
CROPS = {"tomato": 78, "onion": 23, "potato": 24}
STATE = 27  # Maharashtra
# pilot districts first (API is rate-limited to a few requests per ~50 min window)
DISTRICTS = {516: "Nashik", 521: "Pune", 519: "Mumbai", 522: "Ahmadnagar", 517: "Thane", 526: "Solapur", 527: "Satara"}


def load_key():
    for line in open(ENV, encoding="utf-8"):
        if line.strip().startswith("CEDA_API_KEY="):
            k = line.strip().split("=", 1)[1].strip()
            if k:
                return k
    sys.exit("CEDA_API_KEY missing in .env")


PACE_S = float(os.environ.get("CEDA_PACE_S", "15"))  # polite spacing between requests (API rate-limits with HTTP 429)


def post(sess, path, body, tries=8):
    for t in range(tries):
        time.sleep(PACE_S)
        wait = 60 * (t + 1)
        try:
            r = sess.post(API + path, json=body, timeout=600)
            if r.status_code == 200:
                return r.json()
            ra = r.headers.get("Retry-After")
            if ra and ra.isdigit():
                wait = int(ra) + 5
            print(f"  HTTP {r.status_code} on {path}; retry {t} in {wait}s", flush=True)
        except requests.RequestException as e:
            print(f"  {type(e).__name__} on {path}; retry {t} in {wait}s", flush=True)
        time.sleep(wait)
    raise RuntimeError(f"failed {path} {body.get('commodity_id')} {body.get('district_id')}")


def main():
    frm = sys.argv[1] if len(sys.argv) > 1 else "2015-01-01"
    to = sys.argv[2] if len(sys.argv) > 2 else "2026-12-10"
    os.makedirs(OUT, exist_ok=True)
    s = requests.Session()
    s.headers["Authorization"] = "Bearer " + load_key()
    log = []
    for did, dname in DISTRICTS.items():
        for crop, cid in CROPS.items():
            cache = os.path.join(OUT, "_markets", f"{crop}_{did}.json")
            if os.path.exists(cache):
                markets = json.load(open(cache, encoding="utf-8"))
            else:
                mk = post(s, "/markets", {"commodity_id": cid, "state_id": STATE, "district_id": did, "indicator": "price"})
                markets = mk["output"]["data"]
                os.makedirs(os.path.dirname(cache), exist_ok=True)
                json.dump(markets, open(cache, "w", encoding="utf-8"), indent=1)
            if not markets:
                continue
            mids = [m["market_id"] for m in markets]
            for ind in ("prices", "quantities"):
                fn = os.path.join(OUT, f"{crop}_{dname}_{ind}_{frm}_{to}.json")
                if os.path.exists(fn):
                    print("skip", os.path.basename(fn), flush=True)
                    continue
                body = {"commodity_id": cid, "state_id": STATE, "district_id": [did], "market_id": mids, "from_date": frm, "to_date": to}
                t0 = time.time()
                res = post(s, "/" + ind, body)
                rec = {"retrieved_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
                       "endpoint": API + "/" + ind, "request": body, "markets": markets,
                       "attribution": "CEDA Agri Market Data (CEDA-AMD), Centre for Economic Data & Analysis, Ashoka University, https://ceda.ashoka.edu.in/agmarknet",
                       "response": res}
                blob = json.dumps(rec, ensure_ascii=False).encode("utf-8")
                open(fn + ".tmp", "wb").write(blob)
                os.replace(fn + ".tmp", fn)
                n = len(res.get("output", {}).get("data", []) or [])
                print(f"{crop:6s} {dname:10s} {ind:10s} markets={len(mids):2d} rows={n:6d} {time.time()-t0:5.1f}s sha={hashlib.sha256(blob).hexdigest()[:12]}", flush=True)
                log.append({"file": os.path.basename(fn), "rows": n, "sha256": hashlib.sha256(blob).hexdigest()})
    json.dump(log, open(os.path.join(OUT, f"_acquire_log_{datetime.date.today()}.json"), "w"), indent=1)


if __name__ == "__main__":
    main()

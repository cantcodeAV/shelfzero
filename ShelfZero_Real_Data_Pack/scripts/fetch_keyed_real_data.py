"""
ShelfZero v2.0 — Keyed Real-Data Fetcher
Fetches the 3 gated real API feeds once the developer adds free API keys to .env:
  1. CEDA Ashoka Agri-Market API (historical prices + arrival tonnage for Tomato, Onion, Potato)
  2. data.gov.in OGD Agmarknet API (9ef84268-... & 35985678-... live prices + arrivals)
  3. MeitY Bhashini Dhruva pipeline config smoke test (Marathi & Hindi ASR/TTS)
"""

import os
import json
import csv
import urllib.request
import urllib.parse
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_env():
    env_path = os.path.join(ROOT, ".env")
    if os.path.exists(env_path):
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip())


def req_json(url, method="GET", headers=None, body=None, timeout=45):
    hdrs = {"User-Agent": "ShelfZero-RealData-Client/2.0", "Content-Type": "application/json"}
    if headers:
        hdrs.update(headers)
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def fetch_data_gov_in(api_key):
    if not api_key:
        print("[SKIP] DATA_GOV_IN_API_KEY not set.")
        return
    out_dir = os.path.join(ROOT, "01_mandi_prices_and_arrivals", "data_gov_in_snapshots")
    resources = [
        ("9ef84268-d588-465a-a308-a864a43d0070", "daily_prices_mh_live.json"),
        ("35985678-0d79-46b4-9ed6-6f13308a1d24", "variety_daily_prices_mh_live.json"),
    ]
    for rid, fname in resources:
        all_recs = []
        offset = 0
        while True:
            url = (
                f"https://api.data.gov.in/resource/{rid}?api-key={urllib.parse.quote(api_key)}"
                f"&format=json&limit=500&offset={offset}&filters[state]=Maharashtra"
            )
            try:
                res = req_json(url)
            except Exception as e:
                print(f"[ERR] data.gov.in {rid}: {e}")
                break
            recs = res.get("records", [])
            all_recs.extend(recs)
            total = int(res.get("total", len(all_recs)))
            offset += len(recs)
            if not recs or offset >= total:
                break
        if all_recs:
            with open(os.path.join(out_dir, fname), "w", encoding="utf-8") as f:
                json.dump({"fetched_at": datetime.utcnow().isoformat() + "Z", "resource_id": rid, "count": len(all_recs), "records": all_recs}, f, indent=2)
            print(f"[OK] data.gov.in {fname}: {len(all_recs)} records")


def fetch_ceda_commodities_and_mh(api_key):
    if not api_key:
        print("[SKIP] CEDA_API_KEY not set.")
        return
    hdrs = {"Authorization": f"Bearer {api_key}", "x-api-key": api_key}
    out_dir = os.path.join(ROOT, "01_mandi_prices_and_arrivals", "ceda_observed")
    try:
        commodities = req_json("https://api.ceda.ashoka.edu.in/v1/agmarknet/commodities", headers=hdrs)
        with open(os.path.join(out_dir, "ceda_commodities_catalog.json"), "w", encoding="utf-8") as f:
            json.dump(commodities, f, indent=2)
        geos = req_json("https://api.ceda.ashoka.edu.in/v1/agmarknet/geographies", headers=hdrs)
        with open(os.path.join(out_dir, "ceda_geographies_catalog.json"), "w", encoding="utf-8") as f:
            json.dump(geos, f, indent=2)
        print("[OK] CEDA commodities & geographies catalogs saved. Query POST /agmarknet/prices and /agmarknet/quantities with exact IDs for Tomato, Onion, and Potato.")
    except Exception as e:
        print(f"[ERR] CEDA: {e}")


def check_bhashini(user_id, ulca_key):
    if not user_id or not ulca_key:
        print("[SKIP] BHASHINI_USER_ID / BHASHINI_ULCA_API_KEY not set.")
        return
    body = {
        "pipelineTasks": [
            {"taskType": "asr", "config": {"language": {"sourceLanguage": "mr"}}},
            {"taskType": "tts", "config": {"language": {"sourceLanguage": "mr"}}},
        ],
        "pipelineRequestConfig": {"pipelineId": "64392f96daac500b55c543cd"},
    }
    try:
        cfg = req_json(
            "https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline",
            method="POST",
            headers={"userID": user_id, "ulcaApiKey": ulca_key},
            body=body,
        )
        out_path = os.path.join(ROOT, "05_verified_domain_configs", "bhashini_mr_pipeline_config.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2)
        print(f"[OK] Cached Bhashini Marathi ASR/TTS pipeline config -> {out_path}")
    except Exception as e:
        print(f"[ERR] Bhashini config: {e}")


if __name__ == "__main__":
    load_env()
    fetch_data_gov_in(os.environ.get("DATA_GOV_IN_API_KEY", ""))
    fetch_ceda_commodities_and_mh(os.environ.get("CEDA_API_KEY", ""))
    check_bhashini(os.environ.get("BHASHINI_USER_ID", ""), os.environ.get("BHASHINI_ULCA_API_KEY", ""))

# ML models wired into the app (2026-12-12)

| Feature | Endpoint | Model artifact | Where in the app | Honest limits |
|---|---|---|---|---|
| Voice intake (Marathi, Hindi) | `POST /api/ml/voice/transcribe` | `ml_research/artifacts/speech/asr-r7-v2` (Whisper-small fine-tuned on IndicVoices) | Farmer Home voice bar | Test WER 16.3% Hindi, 17.4% Marathi on 544 unseen speakers (zero-shot Whisper-small: 109%). English and unknown language still use openai-whisper. |
| Tomato photo check | `POST /api/ml/vision/assess` | `ml_research/artifacts/vision/tomato-r3b-v1` (EfficientNet-B0 ONNX) | Farmer Home and Log Harvest: "Check a Tomato Photo" | V02 test macro-F1 0.916, but reject recall 13/212 on an independent out-of-source set. `rotten_detection_usable: false`; the UI always shows a check-by-hand reminder. Falls back to `tomato-r3-v1` if r3b is missing. |
| Price range and risk | `GET /api/ml/market/outlook?crop=&market=` | `ml_research/artifacts/market/market-r2-v2/outlook_latest.json` | Sell / Buy (farmer) and the 7-day price panel (operator) | 80% ranges via static split-CQR (81% TEST coverage). Point forecast NOT promoted (+2.2% < 5% bar); shown only as range. Crash PR-AUC 0.67 vs 0.51 climatology; glut 0.46 vs 0.26. Scored offline on data up to 30 Oct 2025: re-run `ml_research/market/r2_score_latest.py --copy` after rebuilding the panel. |
| Cold-room temperature | `GET /api/ml/thermal/predict` | persistence | (backend only) | No learned model beat persistence on the tomato room (DL-027). |

## Speech weights are not in Git
`asr-r7-v2/model.safetensors` (~922 MB, SHA-256 `964e1cd7daf6729c267cf9685aec33c35fa92fcab7c6d2f6846ca82f3e084229`) and `asr-r7-v1/model.safetensors` (~922 MB, SHA-256 `87e748ab663b059cbc076527117d4534ffe477f3ae9363163cef0c812b284632`) are git-ignored; their `metadata.json` files (with SHA-256 checksums) are tracked.

To enable the fine-tuned model on another machine or deployment:
- Copy `asr-r7-v2/model.safetensors` into `ml_research/artifacts/speech/asr-r7-v2/` (or set `SHELFZERO_ASR_DIR`), **or**
- Set `SHELFZERO_ASR_URL` (e.g. a GitHub Release asset or object storage URL) and run:
  ```powershell
  python backend/scripts/fetch_models.py
  ```
  The fetcher downloads to a `.part` temp file, verifies the SHA-256 checksum from `metadata.json`, and atomically renames it into place. Set `SHELFZERO_SKIP_MODEL_DOWNLOAD=1` to skip downloading.

Without the weights the backend falls back to `openai-whisper` as before.

## Container & Deployment Notes
- To put the backend on Azure, follow `deploy/azure/STEPS.md`.
- `backend/Dockerfile` uses `python:3.12-slim` with `ffmpeg`, CPU-only PyTorch, fixed package versions, and `--workers 1` (required while SQLite stores operational workflow state).
- Mount a persistent disk at `/data` (`SHELFZERO_DB_PATH=/data/shelfzero.db`) and configure `SHELFZERO_CORS_ORIGINS` plus Supabase credentials in your platform's secret manager.
- On split-origin frontend hosts, set `VITE_API_BASE_URL` (WebSocket URL is automatically derived unless `VITE_WS_URL` is explicitly set) and configure SPA fallback rewrites (`/* -> /index.html`).

## Setup
`backend/requirements.txt` now also lists transformers, safetensors, onnxruntime and pillow.
With uv: `uv pip install --python backend/.venv/Scripts/python.exe -r backend/requirements.txt`.

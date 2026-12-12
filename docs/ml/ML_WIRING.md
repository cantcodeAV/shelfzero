# ML models wired into the app (2026-12-12)

| Feature | Endpoint | Model artifact | Where in the app | Honest limits |
|---|---|---|---|---|
| Voice intake (Marathi, Hindi) | `POST /api/ml/voice/transcribe` | `ml_research/artifacts/speech/asr-r7-v1` (Whisper-small fine-tuned on IndicVoices) | Farmer Home voice bar | Test WER 17.0% Hindi, 18.7% Marathi on 544 unseen speakers (zero-shot Whisper-small: 109%). English and unknown language still use openai-whisper. |
| Tomato photo check | `POST /api/ml/vision/assess` | `ml_research/artifacts/vision/tomato-r3b-v1` (EfficientNet-B0 ONNX) | Farmer Home and Log Harvest: "Check a Tomato Photo" | V02 test macro-F1 0.916, but reject recall 13/212 on an independent out-of-source set. `rotten_detection_usable: false`; the UI always shows a check-by-hand reminder. Falls back to `tomato-r3-v1` if r3b is missing. |
| Price range and risk | `GET /api/ml/market/outlook?crop=&market=` | `ml_research/artifacts/market/market-r2-v2/outlook_latest.json` | Sell / Buy (farmer) and the 7-day price panel (operator) | 80% ranges via static split-CQR (81% TEST coverage). Point forecast NOT promoted (+2.2% < 5% bar); shown only as range. Crash PR-AUC 0.67 vs 0.51 climatology; glut 0.46 vs 0.26. Scored offline on data up to 30 Oct 2025: re-run `ml_research/market/r2_score_latest.py --copy` after rebuilding the panel. |
| Cold-room temperature | `GET /api/ml/thermal/predict` | persistence | (backend only) | No learned model beat persistence on the tomato room (DL-027). |

## Speech weights are not in Git
`asr-r7-v1/model.safetensors` is about 0.9 GB and is git-ignored; `metadata.json` (with its sha256) is tracked.
To enable the fine-tuned model on another machine, copy the whole `asr-r7-v1` folder into
`ml_research/artifacts/speech/` or set `SHELFZERO_ASR_DIR`. Without it the backend uses openai-whisper as before.

## Setup
`backend/requirements.txt` now also lists transformers, safetensors, onnxruntime and pillow.
With uv: `uv pip install --python backend/.venv/Scripts/python.exe -r backend/requirements.txt`.

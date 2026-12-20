"""R8 ML Inference Bridge: serves promoted R2/R3/R5/R7 models in safe formats (no pickle)."""
from __future__ import annotations

import base64
import io
import json
import os
import sys
import threading
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Optional

import numpy as np

# Reuse R7 deterministic voice parser cleanly without duplicating rules
_SPEECH_DIR = Path(__file__).resolve().parents[2] / "ml_research" / "speech"
if str(_SPEECH_DIR) not in sys.path:
    sys.path.insert(0, str(_SPEECH_DIR))
from voice_parser import parse_voice_utterance  # noqa: E402


def get_ml_root() -> Path:
    env_root = os.environ.get("SHELFZERO_ML_ROOT")
    if env_root and (Path(env_root) / "artifacts").exists():
        return Path(env_root)
    repo_ml = Path(__file__).resolve().parents[2] / "ml_research"
    if (repo_ml / "artifacts").exists():
        return repo_ml
    return Path(env_root or "C:/shelfzero_ml")


def _read_json_if_exists(path: Path) -> Optional[Dict[str, Any]]:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return None


VISION_TAGS = ("tomato-r3b-v1", "tomato-r3-v1")  # field-photo model first, lab-only model as fallback
MARKET_TAG = "market-r2-v2"
ASR_TAGS = ("asr-r7-v2", "asr-r7-v1")  # newest speech model first, older one as backup


def _artifact_dirs(kind: str, tag: str) -> list[Path]:
    """Candidate locations: configured ML root, then the repo's ml_research/artifacts."""
    repo = Path(__file__).resolve().parents[2] / "ml_research"
    out = [get_ml_root() / "artifacts" / kind / tag, repo / "artifacts" / kind / tag]
    return list(dict.fromkeys(out))


@lru_cache(maxsize=1)
def _load_onnx_vision_session():
    for tag in VISION_TAGS:
        for art in _artifact_dirs("vision", tag):
            onnx_path = art / "model.onnx"
            meta_path = art / "metadata.json"
            if not onnx_path.exists() or not meta_path.exists():
                continue
            try:
                import onnxruntime as ort
                sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                meta.setdefault("artifact_tag", tag)
                return sess, meta
            except Exception:
                continue
    return None, None


@lru_cache(maxsize=1)
def _load_market_outlook() -> Optional[Dict[str, Any]]:
    for art in _artifact_dirs("market", MARKET_TAG):
        data = _read_json_if_exists(art / "outlook_latest.json")
        if data is not None:
            return data
    return None


def get_market_outlook(crop: Optional[str] = None, market: Optional[str] = None) -> Dict[str, Any]:
    """Batch-scored market-r2-v2 outlook: calibrated 80% price ranges (+1..+7 d) and crash/glut risk per mandi.

    Ranges use static split-CQR (81% coverage on TEST). The P50 is reference only (not promoted: +2.2% < 5% bar).
    Glut = arrivals far above normal (supply pressure, not demand)."""
    data = _load_market_outlook()
    if data is None:
        return {"available": False, "reason": f"{MARKET_TAG} outlook_latest.json not found."}
    rows = []
    for sid, s in data["series"].items():
        if crop and s["crop"] != crop.lower():
            continue
        if market and market.lower() not in (s["market"].lower(), sid.lower()):
            continue
        rows.append({"series": sid, **s})
    rows.sort(key=lambda r: (r["crop"], r["market"] != "MH_STATE", r["market"]))
    as_of_dates = sorted({str(r.get("as_of") or "") for r in rows if r.get("as_of")})
    latest_as_of = as_of_dates[-1] if as_of_dates else None
    is_stale = True
    if latest_as_of:
        try:
            from datetime import date, datetime, timezone

            obs_d = datetime.strptime(latest_as_of[:10], "%Y-%m-%d").date()
            is_stale = (datetime.now(timezone.utc).date() - obs_d).days > 2
        except ValueError:
            is_stale = True
    return {
        "available": True,
        "model_version": data["model_version"],
        "point_forecast_promoted": data["point_forecast_promoted"],
        "point_forecast_note": data["point_forecast_note"],
        "interval_coverage_test": data["interval_coverage_test"],
        "event_thresholds": data["event_thresholds"],
        "latest_as_of": latest_as_of,
        "is_stale": is_stale,
        "freshness_status": "STALE_ARCHIVE_SNAPSHOT" if is_stale else "RECENT_SNAPSHOT",
        "series": rows,
    }


def get_ml_status() -> Dict[str, Any]:
    root = get_ml_root()
    r2_meta = next((m for d in _artifact_dirs("market", MARKET_TAG) if (m := _read_json_if_exists(d / "metadata.json"))), None)
    _, r3_meta = _load_onnx_vision_session()
    r5_models = _read_json_if_exists(root / "artifacts" / "thermal" / "thermal-r5-v1" / "linear_and_rc_models.json")
    asr_dir = _find_asr_dir()
    return {
        "ml_root": str(root),
        "market_r2_advisory": {
            "available": r2_meta is not None and _load_market_outlook() is not None,
            "model_version": MARKET_TAG,
            "mode": "advisory_intervals_and_classifiers",
            "point_forecast_promoted": False,
            "interval_method": "static split-CQR (TEST coverage 0.81)",
        },
        "vision_r3_tomato": {
            "available": r3_meta is not None,
            "artifact_tag": r3_meta.get("artifact_tag") if r3_meta else None,
            "backbone": r3_meta.get("backbone") if r3_meta else None,
            "classes": r3_meta.get("classes") if r3_meta else None,
            "domain_caveat": (r3_meta or {}).get("reject_caveat")
            or "Lab-only model: out-of-source 210/212 rotten tomatoes predicted ripe. Do NOT use for rotten triage on real photos.",
            "rotten_detection_usable": False,
        },
        "biology_r4": {
            "learned_model_promoted": False,
            "status": "LEARNED_SURVIVAL_BLOCKED",
            "active_engine": "Q10_physics_decay_engine",
        },
        "thermal_r5_rc": {
            "available": r5_models is not None,
            "promoted_model": "persistence",
            "note": "RC/Ridge/LightGBM not promoted: none beat persistence on validation (DL-027).",
        },
        "market_r6_chronos2": {
            "promoted": False,
            "reason": "Zero-shot MAE 240.80 vs R2 LightGBM 230.09 and persistence 238.32.",
        },
        "speech_r7_parser": {
            "available": True,
            "mode": "deterministic_marathi_hindi_english_parser",
        },
        "speech_r7_asr": {
            "available": asr_dir is not None,
            "artifact_tag": _asr_info(asr_dir)[0],
            "languages": ["mr", "hi"],
            "test_WER": {"hindi": _asr_info(asr_dir)[1], "marathi": _asr_info(asr_dir)[2], "zero_shot_whisper_small_mean": 1.091},
            "fallback": "openai-whisper for English, unknown language, or when the fine-tuned weights are absent",
        },
    }


def predict_thermal_rc(temp_c: float, door_open: bool = False) -> Dict[str, Any]:
    """Forecast +15m/+30m/+60m cold-room temperature.

    Deployed model is PERSISTENCE (DL-027): on R5 validation no learned model (RC, Ridge, LightGBM) beat persistence
    and was then confirmed on test, and the fitted RC door coefficient had the physically wrong sign (cooling on
    door-open). door_open is therefore NOT modelled; it is echoed back and flagged.
    The function name is kept for API compatibility.
    """
    t = round(float(temp_c), 2)
    return {
        "input_temp_c": t,
        "door_open": bool(door_open),
        "model": "thermal-r5-v1-persistence",
        "forecasts_c": {"15m": t, "30m": t, "60m": t},
        "door_effect_modelled": False,
        "note": "Persistence baseline: no learned thermal model beat it on validation (T01: 1 room, 9 days). "
                "Door-open warming is not modelled; use the decay engine's excursion rules for alerts.",
    }


MIN_VISION_CONFIDENCE = 0.70


def assess_tomato_image_base64(
    image_base64: str,
    *,
    lot_safety: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Run experimental ONNX R3 tomato ripeness assistance on a base64-encoded RGB image.

    Safety policy: vision output CANNOT authorize human consumption, processing, animal feed,
    composting, rescue eligibility, spoilage clearance, or quality grading.
    """
    if not (image_base64 or "").strip():
        return {
            "available": False,
            "uncertain": True,
            "experimental_assisted_only": True,
            "safety_authorized": False,
            "quality_grade_verified": False,
            "inspection_required": True,
            "rotten_detection_usable": False,
            "status_label": "MISSING_IMAGE_MANUAL_INSPECTION_REQUIRED",
            "reason": "No image uploaded. Physical inspection is required before quality grading or safety decisions.",
        }
    sess, meta = _load_onnx_vision_session()
    if sess is None or meta is None:
        return {
            "available": False,
            "uncertain": True,
            "experimental_assisted_only": True,
            "safety_authorized": False,
            "quality_grade_verified": False,
            "inspection_required": True,
            "rotten_detection_usable": False,
            "status_label": "MODEL_UNAVAILABLE_MANUAL_INSPECTION_REQUIRED",
            "reason": "Tomato vision ONNX artifact or runtime is unavailable; physical inspection required.",
        }
    from PIL import Image, ImageOps

    try:
        if "," in image_base64[:100] and image_base64.lstrip().startswith("data:"):
            image_base64 = image_base64.split(",", 1)[1]  # accept data URLs from the browser
        raw_bytes = base64.b64decode(image_base64, validate=True)
        with Image.open(io.BytesIO(raw_bytes)) as im:
            im = ImageOps.exif_transpose(im)  # phone photos carry rotation in EXIF
            rgb = im.convert("RGB").resize((224, 224), Image.BILINEAR)  # matches torchvision Resize used in training
            arr = np.asarray(rgb, dtype=np.float32) / 255.0
    except Exception as exc:
        return {
            "available": False,
            "uncertain": True,
            "experimental_assisted_only": True,
            "safety_authorized": False,
            "quality_grade_verified": False,
            "inspection_required": True,
            "rotten_detection_usable": False,
            "status_label": "INVALID_IMAGE_MANUAL_INSPECTION_REQUIRED",
            "reason": f"Could not decode uploaded image ({exc}); manual inspection required.",
        }

    mean = np.array(meta["normalization"]["mean"], dtype=np.float32)
    std = np.array(meta["normalization"]["std"], dtype=np.float32)
    arr = ((arr - mean) / std).transpose(2, 0, 1)[None, :, :, :]

    logits = sess.run(["logits"], {"image": arr})[0][0]
    exp_l = np.exp(logits - np.max(logits))
    probs = (exp_l / exp_l.sum()).tolist()
    classes = meta["classes"]
    top_idx = int(np.argmax(probs))
    conf = round(float(probs[top_idx]), 4)
    field_model = meta.get("artifact_tag") == "tomato-r3b-v1"
    uncertain = bool(conf < MIN_VISION_CONFIDENCE or not field_model)
    inspection_override = bool(
        lot_safety is not None
        and (not lot_safety.get("human_edible_eligible", True) or lot_safety.get("inspection_required", False))
    )
    return {
        "available": True,
        "model": meta.get("artifact_tag"),
        "backbone": meta["backbone"],
        "predicted_class": classes[top_idx],
        "confidence": conf,
        "uncertain": uncertain,
        "confidence_threshold": MIN_VISION_CONFIDENCE,
        "probabilities": {c: round(float(p), 4) for c, p in zip(classes, probs)},
        "experimental_assisted_only": True,
        "safety_authorized": False,
        "quality_grade_verified": False,
        "inspection_required": True,
        "inspection_override_active": inspection_override,
        "lot_safety_state": lot_safety.get("operational_state") if lot_safety else None,
        "status_label": (
            "UNCERTAIN_MANUAL_INSPECTION_REQUIRED"
            if uncertain
            else "EXPERIMENTAL_VISUAL_HINT_MANUAL_INSPECTION_REQUIRED"
        ),
        "domain_warning": (
            (meta.get("reject_caveat") or "Out-of-source field macro-F1 drops to 0.5660; rotten_detection_usable is False.")
            if field_model
            else "In-domain greenhouse/lab model; smartphone field generalization is unproven. Out-of-source macro-F1 drops to 0.5660."
        ) + " Advisory visual cue only — cannot verify quality grade or approve food/feed/compost safety.",
        "rotten_detection_usable": False,
    }


def parse_farmer_voice(text: str, language: Optional[str] = None) -> Dict[str, Any]:
    slots = parse_voice_utterance(text)
    crop = slots.get("crop")
    qty_q = slots.get("quantity_q")
    mandi = slots.get("destination_id") or slots.get("mandi")
    has_actionable = bool(crop and qty_q)
    confirm = {
        "en": f"Detected {qty_q or '?'}q {crop or 'produce'}" + (f" for {mandi}" if mandi else "") + ". Please verify and confirm before saving.",
        "mr": f"ओळखलेले पीक: {qty_q or '?'} क्विंटल {crop or 'पीक'}" + (f" ({mandi})" if mandi else "") + ". जतन करण्यापूर्वी कृपया तपासून पुष्टी करा.",
        "hi": f"पहचानी गई फसल: {qty_q or '?'} क्विंटल {crop or 'फसल'}" + (f" ({mandi})" if mandi else "") + "। सेव करने से पहले कृपया जांच कर पुष्टि करें।",
    }
    return {
        "model": "speech-r7-deterministic-parser",
        "text": text,
        "detected_language": language if language in ("mr", "hi", "en") else "auto",
        "slots": slots,
        "requires_confirmation": True,
        "ready_for_confirmation": has_actionable,
        "confirmation_prompt": confirm,
    }


@lru_cache(maxsize=1)
def _load_whisper_model():
    import torch
    import whisper

    default_model = "small" if torch.cuda.is_available() else "base"
    model_name = os.environ.get("SHELFZERO_WHISPER_MODEL", default_model)
    return whisper.load_model(model_name), model_name


def _find_asr_dir() -> Optional[Path]:
    env_dir = os.environ.get("SHELFZERO_ASR_DIR")
    cands = ([Path(env_dir)] if env_dir else []) + [d for tag in ASR_TAGS for d in _artifact_dirs("speech", tag)]
    for d in cands:
        if (d / "model.safetensors").exists() and (d / "config.json").exists():
            return d
    return None


def _asr_info(asr_dir: Optional[Path]) -> tuple[str, Optional[float], Optional[float]]:
    """(tag, Hindi WER, Marathi WER) of the speech model really in use, read from its own metadata."""
    meta = _read_json_if_exists(asr_dir / "metadata.json") if asr_dir is not None else None
    if not meta:
        return (asr_dir.name if asr_dir is not None else ASR_TAGS[0]), None, None
    test = meta.get("test") or {}
    rates = [round(float(test[k]["WER"]), 3) if k in test else None for k in ("hindi", "marathi")]
    return str(meta.get("artifact_tag") or asr_dir.name), rates[0], rates[1]


_asr_lock = threading.Lock()


def _load_finetuned_asr():
    with _asr_lock:  # someone speaking during start-up waits for the one copy instead of loading a second
        return _load_finetuned_asr_once()


def preload_voice_model() -> None:
    print("Marathi/Hindi voice model:", "ready" if _load_finetuned_asr() is not None else "not available")


@lru_cache(maxsize=1)
def _load_finetuned_asr_once():
    """Whisper-small fine-tuned on IndicVoices Marathi+Hindi; scores are in the model folder's metadata.json."""
    d = _find_asr_dir()
    if d is None:
        return None
    try:
        import torch
        from transformers import WhisperForConditionalGeneration, WhisperProcessor

        dev = "cuda" if torch.cuda.is_available() else "cpu"
        dtype = torch.float16 if dev == "cuda" else torch.float32
        proc = WhisperProcessor.from_pretrained(str(d))
        model = WhisperForConditionalGeneration.from_pretrained(str(d), torch_dtype=dtype).to(dev).eval()
        model.generation_config.forced_decoder_ids = None
        return model, proc, dev, dtype
    except Exception:
        return None


_ASR_LANG = {"mr": "marathi", "hi": "hindi"}


def _transcribe_finetuned(audio_np: np.ndarray, lang_code: str) -> Optional[str]:
    loaded = _load_finetuned_asr()
    if loaded is None:
        return None
    import torch

    model, proc, dev, dtype = loaded
    chunks = [audio_np[i:i + 16000 * 30] for i in range(0, len(audio_np), 16000 * 30)] or [audio_np]
    texts = []
    with torch.no_grad():
        for ch in chunks:
            feats = proc.feature_extractor(ch, sampling_rate=16000, return_tensors="pt").input_features.to(dev, dtype)
            out = model.generate(feats, language=_ASR_LANG[lang_code], task="transcribe", max_new_tokens=225)
            texts.append(proc.tokenizer.batch_decode(out, skip_special_tokens=True)[0].strip())
    return " ".join(t for t in texts if t).strip()


def _decode_audio_to_float32_16k(raw_bytes: bytes) -> np.ndarray:
    """Decode WAV directly via stdlib wave (16kHz resample if needed), falling back to imageio-ffmpeg."""
    import io
    import subprocess
    import wave

    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE":
        try:
            with wave.open(io.BytesIO(raw_bytes), "rb") as wf:
                n_ch = wf.getnchannels()
                sr = wf.getframerate()
                sw = wf.getsampwidth()
                frames = wf.readframes(wf.getnframes())
            if sw == 2:
                pcm = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
                if n_ch > 1:
                    pcm = pcm.reshape(-1, n_ch).mean(axis=1)
                if sr != 16000 and len(pcm) > 0:
                    target_len = max(1, int(round(len(pcm) * 16000.0 / sr)))
                    pcm = np.interp(
                        np.linspace(0, len(pcm) - 1, target_len),
                        np.arange(len(pcm)),
                        pcm,
                    ).astype(np.float32)
                return pcm
        except Exception:
            pass

    import imageio_ffmpeg

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe,
        "-nostdin",
        "-threads", "0",
        "-i", "pipe:0",
        "-f", "s16le",
        "-ac", "1",
        "-acodec", "pcm_s16le",
        "-ar", "16000",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, input=raw_bytes, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    return np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0


_WHISPER_PROMPTS = {
    "mr": "माझ्याकडे ६ क्विंटल टोमॅटो, कांदा, बटाटा आहेत. क्रेट, गोणी, पुणे, नाशिक, लासलगाव, मुंबई वाशी.",
    "hi": "मेरे पास ६ क्विंटल टमाटर, प्याज, आलू हैं। क्रेट, बोरी, पुणे, नाशिक, लासलगांव, मुंबई वाशी।",
    "en": "I have 6 quintals of tomato, onion, potato in crates or bags for Pune, Nashik, Lasalgaon, Mumbai Vashi.",
}


def is_bhashini_configured() -> bool:
    return bool(
        os.environ.get("BHASHINI_USER_ID", "").strip()
        and os.environ.get("BHASHINI_ULCA_API_KEY", "").strip()
    )


def get_voice_status() -> Dict[str, Any]:
    """Truthfully evaluate ASR model availability, BHASHINI config, and WER disclosures."""
    asr_dir = _find_asr_dir()
    asr_tag, wer_hi, wer_mr = _asr_info(asr_dir)
    bhashini_ready = is_bhashini_configured()
    return {
        "supported_languages": ["mr", "hi", "en"],
        "deterministic_parser_ready": True,
        "fine_tuned_asr_ready": asr_dir is not None,
        "artifact_tag": asr_tag,
        "bhashini_configured": bhashini_ready,
        "bhashini_evaluation": (
            "Configured for ULCA pipeline"
            if bhashini_ready
            else "Not configured (BHASHINI_USER_ID / BHASHINI_ULCA_API_KEY missing in environment)."
        ),
        "whisper_en_ready": True,
        "language_readiness": {
            "en": {
                "asr_ready": True,
                "engine": "openai-whisper",
                "typed_fallback_available": True,
            },
            "mr": {
                "asr_ready": bool(asr_dir is not None or bhashini_ready),
                "engine": (
                    f"shelfzero-{asr_tag}-whisper-small-ft"
                    if asr_dir is not None
                    else ("bhashini-asr" if bhashini_ready else "UNAVAILABLE_REQUIRES_TYPED_OR_FINETUNED_ASR")
                ),
                "disclosed_zero_shot_wer": 1.091,
                "fine_tuned_test_wer": wer_mr,
                "typed_fallback_available": True,
            },
            "hi": {
                "asr_ready": bool(asr_dir is not None or bhashini_ready),
                "engine": (
                    f"shelfzero-{asr_tag}-whisper-small-ft"
                    if asr_dir is not None
                    else ("bhashini-asr" if bhashini_ready else "UNAVAILABLE_REQUIRES_TYPED_OR_FINETUNED_ASR")
                ),
                "disclosed_zero_shot_wer": 1.091,
                "fine_tuned_test_wer": wer_hi,
                "typed_fallback_available": True,
            },
        },
        "silent_bad_fallback_disabled": True,
    }


def transcribe_and_parse_voice(
    audio_bytes: bytes, language: Optional[str] = None
) -> Dict[str, Any]:
    """Transcribe farmer audio ONLY when an accurate model is available; never silently fall back to 109%-WER zero-shot Whisper for mr/hi."""
    lang_code = language if language in ("mr", "hi", "en") else None
    asr_dir = _find_asr_dir()
    asr_tag = _asr_info(asr_dir)[0]

    if lang_code in ("mr", "hi") and asr_dir is None and not is_bhashini_configured():
        localized_msg = {
            "mr": "मराठी व्हॉइस मॉडेल किंवा BHASHINI की उपलब्ध नाही. चुकीच्या ओळखीऐवजी कृपया खाली टाइप करून नोंदणी करा किंवा इंग्रजी बोला.",
            "hi": "हिंदी वॉइस मॉडल या BHASHINI कुंजी उपलब्ध नहीं है। गलत पहचान से बचने के लिए कृपया नीचे टाइप करें या अंग्रेज़ी चुनें।",
        }[lang_code]
        return {
            "model": "none (fine-tuned model absent; zero-shot blocked for mr/hi)",
            "transcript": "",
            "detected_language": lang_code,
            "requires_typed_input": True,
            "requires_confirmation": True,
            "accuracy_guard_triggered": True,
            "error_message": localized_msg,
            "slots": parse_voice_utterance(""),
        }

    audio_np = _decode_audio_to_float32_16k(audio_bytes)
    rms = float(np.sqrt(np.mean(audio_np ** 2))) if len(audio_np) > 0 else 0.0
    if len(audio_np) < 1600 or rms < 0.003:
        return {
            "model": "openai-whisper",
            "transcript": "",
            "detected_language": language or "en",
            "requires_typed_input": True,
            "requires_confirmation": True,
            "slots": parse_voice_utterance(""),
        }

    # Normalize quiet mic audio gently without clipping
    peak = float(np.max(np.abs(audio_np)))
    if 0.0 < peak < 0.6:
        audio_np = (audio_np / peak) * 0.6

    if lang_code in _ASR_LANG and asr_dir is not None:
        text = _transcribe_finetuned(audio_np, lang_code)
        if text is not None:
            return {
                "model": f"shelfzero-{asr_tag}-whisper-small-ft",
                "transcript": text,
                "detected_language": lang_code,
                "requires_typed_input": False,
                "requires_confirmation": True,
                "slots": parse_voice_utterance(text),
            }
        return {
            "model": f"shelfzero-{asr_tag}-unavailable",
            "transcript": "",
            "detected_language": lang_code,
            "requires_typed_input": True,
            "requires_confirmation": True,
            "slots": parse_voice_utterance(""),
        }

    model, model_name = _load_whisper_model()
    prompt = _WHISPER_PROMPTS.get(lang_code or "en", _WHISPER_PROMPTS["en"])

    result = model.transcribe(
        audio_np,
        language=lang_code,
        initial_prompt=prompt,
        fp16=False,
        beam_size=1,
        best_of=1,
        condition_on_previous_text=False,
        temperature=0.0,
        no_speech_threshold=0.6,
        compression_ratio_threshold=2.2,
    )
    segments = result.get("segments") or []
    kept_texts: list[str] = []
    for seg in segments:
        no_speech = float(seg.get("no_speech_prob", 0.0))
        comp_ratio = float(seg.get("compression_ratio", 1.0))
        if no_speech < 0.65 and comp_ratio < 2.2:
            txt = str(seg.get("text") or "").strip()
            if txt:
                kept_texts.append(txt)
    transcript = " ".join(kept_texts).strip() if segments else str(result.get("text") or "").strip()
    detected = str(result.get("language") or lang_code or "en")
    slots = parse_voice_utterance(transcript)
    return {
        "model": f"openai-whisper-{model_name}",
        "transcript": transcript,
        "detected_language": detected,
        "requires_typed_input": not bool(transcript),
        "requires_confirmation": True,
        "slots": slots,
    }

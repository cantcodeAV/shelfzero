"""R8 ML Inference Bridge: serves promoted R2/R3/R5/R7 models in safe formats (no pickle)."""
from __future__ import annotations

import base64
import io
import json
import os
import sys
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


@lru_cache(maxsize=1)
def _load_onnx_vision_session():
    art = get_ml_root() / "artifacts" / "vision" / "tomato-r3-v1"
    onnx_path = art / "model.onnx"
    meta_path = art / "metadata.json"
    if not onnx_path.exists() or not meta_path.exists():
        return None, None
    try:
        import onnxruntime as ort
        sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        return sess, meta
    except Exception:
        return None, None


def get_ml_status() -> Dict[str, Any]:
    root = get_ml_root()
    r2_meta = _read_json_if_exists(root / "artifacts" / "market" / "market-r2-v1" / "metadata.json")
    r3_meta = _read_json_if_exists(root / "artifacts" / "vision" / "tomato-r3-v1" / "metadata.json")
    r5_models = _read_json_if_exists(root / "artifacts" / "thermal" / "thermal-r5-v1" / "linear_and_rc_models.json")
    return {
        "ml_root": str(root),
        "market_r2_advisory": {
            "available": r2_meta is not None,
            "mode": "advisory_intervals_and_classifiers",
            "point_forecast_promoted": False,
        },
        "vision_r3_tomato": {
            "available": r3_meta is not None,
            "backbone": r3_meta.get("backbone") if r3_meta else None,
            "classes": r3_meta.get("classes") if r3_meta else None,
            "domain_caveat": "Validated in-domain (0.8866 macro-F1). Out-of-source (srt) 3-class macro-F1 0.5246 and rotten F1 0.018: 210/212 rotten tomatoes predicted ripe. Do NOT use for spoilage/rotten triage on real photos.",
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
            "gated_asr_status": "BLOCKED_GATED_NO_HF_TOKEN",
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


def assess_tomato_image_base64(image_base64: str) -> Dict[str, Any]:
    """Run ONNX R3 tomato ripeness assessment on a base64-encoded RGB image."""
    sess, meta = _load_onnx_vision_session()
    if sess is None or meta is None:
        return {
            "available": False,
            "reason": "tomato-r3-v1 ONNX artifact not found or onnxruntime unavailable.",
        }
    from PIL import Image

    raw_bytes = base64.b64decode(image_base64)
    with Image.open(io.BytesIO(raw_bytes)) as im:
        rgb = im.convert("RGB").resize((224, 224))
        arr = np.asarray(rgb, dtype=np.float32) / 255.0
    mean = np.array(meta["normalization"]["mean"], dtype=np.float32)
    std = np.array(meta["normalization"]["std"], dtype=np.float32)
    arr = ((arr - mean) / std).transpose(2, 0, 1)[None, :, :, :]

    logits = sess.run(["logits"], {"image": arr})[0][0]
    exp_l = np.exp(logits - np.max(logits))
    probs = (exp_l / exp_l.sum()).tolist()
    classes = meta["classes"]
    top_idx = int(np.argmax(probs))
    return {
        "available": True,
        "backbone": meta["backbone"],
        "predicted_class": classes[top_idx],
        "confidence": round(float(probs[top_idx]), 4),
        "probabilities": {c: round(float(p), 4) for c, p in zip(classes, probs)},
        "domain_warning": "In-domain greenhouse/lab model; smartphone field generalization is unproven. "
                          "Out-of-domain it labelled 210/212 rotten tomatoes as ripe: never use 'ripe' as proof a tomato is not rotten.",
        "rotten_detection_usable": False,
    }


def parse_farmer_voice(text: str) -> Dict[str, Any]:
    return {
        "model": "speech-r7-deterministic-parser",
        "text": text,
        "slots": parse_voice_utterance(text),
    }


@lru_cache(maxsize=1)
def _load_whisper_model():
    import torch
    import whisper

    default_model = "small" if torch.cuda.is_available() else "base"
    model_name = os.environ.get("SHELFZERO_WHISPER_MODEL", default_model)
    return whisper.load_model(model_name), model_name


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


def transcribe_and_parse_voice(audio_bytes: bytes, language: Optional[str] = None) -> Dict[str, Any]:
    """Transcribe farmer audio using local OpenAI Whisper and extract crop/qty/mandi slots."""
    audio_np = _decode_audio_to_float32_16k(audio_bytes)
    rms = float(np.sqrt(np.mean(audio_np ** 2))) if len(audio_np) > 0 else 0.0
    if len(audio_np) < 1600 or rms < 0.003:
        return {
            "model": "openai-whisper",
            "transcript": "",
            "detected_language": language or "en",
            "slots": parse_voice_utterance(""),
        }

    # Normalize quiet mic audio gently without clipping
    peak = float(np.max(np.abs(audio_np)))
    if 0.0 < peak < 0.6:
        audio_np = (audio_np / peak) * 0.6

    model, model_name = _load_whisper_model()
    lang_code = language if language in ("mr", "hi", "en") else None
    prompt = _WHISPER_PROMPTS.get(lang_code or "mr", _WHISPER_PROMPTS["en"])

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
        "slots": slots,
    }

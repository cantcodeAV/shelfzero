"""R7: Deterministic Marathi/Hindi/Hinglish voice-slot parser evaluation."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

from voice_parser import parse_voice_utterance

EVAL_CASES = [
    {"text": "माझ्याकडे 12 क्विंटल टोमॅटो आहे लासलगावला पाठवायचा", "crop": "tomato", "qty_quintals": 12.0, "mandi": "lasalgaon", "intent": "sell"},
    {"text": "आज नाशिक मध्ये कांदा 8 quintal विकायचा आहे", "crop": "onion", "qty_quintals": 8.0, "mandi": "nashik", "intent": "sell"},
    {"text": "पुणे गुलटेकडी कोल्ड स्टोरेज मध्ये 15 क्विंटल बटाटा ठेवायचा", "crop": "potato", "qty_quintals": 15.0, "mandi": "pune", "intent": "store"},
    {"text": "दहा गोणी कांदा पिंपळगावला विकायचा आहे", "crop": "onion", "qty_quintals": 5.0, "mandi": "pimpalgaon", "intent": "sell"},
    {"text": "20 क्रेट टोमॅटो वाशी मार्केटला पाठवायचा", "crop": "tomato", "qty_quintals": 5.0, "mandi": "mumbai_vashi", "intent": "sell"},
    {"text": "एक टेम्पो बटाटा नाशिक कोल्ड स्टोरेज मध्ये ठेवायचा", "crop": "potato", "qty_quintals": 12.0, "mandi": "nashik", "intent": "store"},
    {"text": "1 ट्रॉली कांदा लासलगावला विकायचा", "crop": "onion", "qty_quintals": 40.0, "mandi": "lasalgaon", "intent": "sell"},
    {"text": "आज मुंबई वाशी टमाटर भाव काय आहे", "crop": "tomato", "qty_quintals": None, "mandi": "mumbai_vashi", "intent": "price"},
    {"text": "पाच गोणी बटाटा पुणे स्टोरेज में रखना है", "crop": "potato", "qty_quintals": 2.5, "mandi": "pune", "intent": "store"},
    {"text": "10 bags tomato send to lasalgaon", "crop": "tomato", "qty_quintals": 5.0, "mandi": "lasalgaon", "intent": "sell"},
    {"text": "बारा क्रेट टमाटर नासिक मंडी बेचना है", "crop": "tomato", "qty_quintals": 3.0, "mandi": "nashik", "intent": "sell"},
    {"text": "हवामान कसं राहील उद्या", "crop": None, "qty_quintals": None, "mandi": None, "intent": None},
]


def main() -> None:
    root = Path(os.environ.get("SHELFZERO_ML_ROOT", "C:/shelfzero_ml"))
    out_dir = root / "r7"
    out_dir.mkdir(parents=True, exist_ok=True)

    slot_keys = ("crop", "qty_quintals", "mandi", "intent")
    slot_hits = {k: 0 for k in slot_keys}
    exact_match = 0

    for c in EVAL_CASES:
        pred = parse_voice_utterance(c["text"])
        all_ok = True
        for k in slot_keys:
            if pred[k] == c[k]:
                slot_hits[k] += 1
            else:
                all_ok = False
        if all_ok:
            exact_match += 1

    n = len(EVAL_CASES)
    hf_token_present = bool(os.environ.get("HF_TOKEN"))
    res = {
        "n_cases": n,
        "exact_utterance_match": round(exact_match / n, 4),
        "slot_accuracy": {k: round(v / n, 4) for k, v in slot_hits.items()},
        "gated_asr_status": "READY" if hf_token_present else "BLOCKED_GATED_NO_HF_TOKEN",
        "gated_asr_note": "IndicVoices (S01) requires gated Hugging Face access + HF_TOKEN; deterministic parser is production-ready without audio model.",
    }
    (out_dir / "r7_parser_eval.json").write_text(json.dumps(res, indent=2), encoding="utf-8")
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()

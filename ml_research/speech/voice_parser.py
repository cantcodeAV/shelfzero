"""Deterministic Marathi / Hindi / English agrarian voice-slot parser (R7).

Mirrors unit conversion & spoken-number rules from
ShelfZero_Real_Data_Pack/06_reusable_sic2_engines/voice-extraction.ts.
"""
from __future__ import annotations

import re
from typing import Any, Dict, Optional

UNIT_TO_QUINTALS = {
    "Bags": 0.5,
    "Crates": 0.25,
    "Quintals": 1.0,
    "Tempo": 12.0,
    "Trolley": 40.0,
}

UNIT_TOKENS = {
    "Bags": [
        "गोणी", "गोण्या", "गोनी", "बोरी", "बोरे", "बोरा", "कट्टा", "कट्टे",
        "पोते", "पोती", "bag", "bags", "goni", "bori", "katta", "sack", "sacks", "बैग", "बॅग",
    ],
    "Crates": [
        "क्रेट", "क्रेट्स", "पेटी", "पेट्या", "पेटियां", "डब्बा", "डब्बे",
        "crate", "crates", "peti", "box", "boxes", "carton",
    ],
    "Trolley": ["ट्रॉली", "ट्राली", "ट्रॅक्टर", "ट्रैक्टर", "trolley", "trolly", "tractor"],
    "Tempo": ["टेम्पो", "टेंपो", "छोटा हत्ती", "छोटा हाथी", "पिकअप", "tempo", "pickup"],
    "Quintals": ["क्विंटल", "क्विंटल्स", "कुंटल", "कुंतल", "quintal", "quintals", "qtl", "kuntal"],
}

WORD_NUMBERS = {
    "एक": 1, "ek": 1, "दोन": 2, "दो": 2, "don": 2, "do": 2,
    "तीन": 3, "तिन": 3, "teen": 3, "चार": 4, "char": 4,
    "पाच": 5, "पांच": 5, "पाँच": 5, "panch": 5, "paach": 5,
    "सहा": 6, "छह": 6, "saha": 6, "सात": 7, "saat": 7,
    "आठ": 8, "aath": 8, "नऊ": 9, "नौ": 9, "nau": 9,
    "दहा": 10, "दस": 10, "daha": 10, "das": 10,
    "बारा": 12, "बारह": 12, "barah": 12, "पंधरा": 15, "पंद्रह": 15, "pandrah": 15,
    "वीस": 20, "बीस": 20, "bees": 20, "पंचवीस": 25, "पच्चीस": 25,
    "तीस": 30, "tees": 30, "चाळीस": 40, "चालीस": 40, "chalis": 40,
    "पन्नास": 50, "पचास": 50, "pachas": 50, "शंभर": 100, "सौ": 100, "sau": 100,
    "डेढ़": 1.5, "dedh": 1.5, "ढाई": 2.5, "dhai": 2.5,
}

CROP_KEYWORDS = {
    "tomato": ["टोमॅटो", "टमाटर", "tomato", "tamatar", "tomatoes"],
    "onion": ["कांदा", "कांदे", "प्याज", "onion", "onions", "kanda", "pyaj"],
    "potato": ["बटाटा", "बटाटे", "आलू", "potato", "potatoes", "batata", "aloo"],
}

MANDI_KEYWORDS = {
    "lasalgaon": ["लासलगाव", "lasalgaon"],
    "pimpalgaon": ["पिंपळगाव", "पिंपलगांव", "pimpalgaon"],
    "nashik": ["नाशिक", "नासिक", "nashik", "nasik"],
    "pune": ["पुणे", "गुलटेकडी", "pune", "gultekdi"],
    "mumbai_vashi": ["वाशी", "मुंबई", "vashi", "mumbai"],
}

INTENT_KEYWORDS = {
    "store": ["ठेवायचा", "ठेवा", "स्टोरेज", "कोल्ड", "store", "storage", "hold", "रखना"],
    "sell": ["विकायचा", "विका", "पाठवायचा", "बेचना", "sell", "dispatch", "send"],
    "price": ["भाव", "दर", "rate", "price", "किंमत"],
}


def parse_voice_utterance(text: str) -> Dict[str, Any]:
    low = text.lower().strip()

    crop: Optional[str] = None
    for c_id, kws in CROP_KEYWORDS.items():
        if any(k in low for k in kws):
            crop = c_id
            break

    mandi: Optional[str] = None
    for m_id, kws in MANDI_KEYWORDS.items():
        if any(k in low for k in kws):
            mandi = m_id
            break

    intent: Optional[str] = None
    for in_id, kws in INTENT_KEYWORDS.items():
        if any(k in low for k in kws):
            intent = in_id
            break

    unit: Optional[str] = None
    for u_name, kws in UNIT_TOKENS.items():
        if any(k in low for k in kws):
            unit = u_name
            break

    raw_qty: Optional[float] = None
    m = re.search(r"(\d+(?:\.\d+)?)", low)
    if m:
        raw_qty = float(m.group(1))
    else:
        for tok in re.split(r"[\s,।?!]+", low):
            if tok in WORD_NUMBERS:
                raw_qty = float(WORD_NUMBERS[tok])
                break

    if unit is None and raw_qty is not None and re.search(r"\b\d+(?:\.\d+)?\s*q\b", low):
        unit = "Quintals"

    qty_quintals: Optional[float] = None
    if raw_qty is not None and unit is not None:
        qty_quintals = round(raw_qty * UNIT_TO_QUINTALS[unit], 3)

    return {
        "crop": crop,
        "raw_qty": raw_qty,
        "unit": unit,
        "qty_quintals": qty_quintals,
        "mandi": mandi,
        "intent": intent,
    }

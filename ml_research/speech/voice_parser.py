"""Deterministic + fuzzy Marathi / Hindi / English agrarian voice-slot parser (R7).

Mirrors unit conversion & spoken-number rules from
ShelfZero_Real_Data_Pack/06_reusable_sic2_engines/voice-extraction.ts,
extended for Marathi/Hindi inflections, kg conversion, and ASR phonetic variants.
"""
from __future__ import annotations

import difflib
import re
from typing import Any, Dict, Optional

UNIT_TO_QUINTALS = {
    "Bags": 0.5,
    "Crates": 0.25,
    "Quintals": 1.0,
    "Kilograms": 0.01,
    "Tempo": 12.0,
    "Trolley": 40.0,
}

UNIT_TOKENS = {
    "Bags": [
        "गोणी", "गोण्या", "गोनी", "बोरी", "बोरे", "बोरा", "बोरियां", "कट्टा", "कट्टे",
        "पोते", "पोती", "पोत्या", "bag", "bags", "goni", "bori", "katta", "sack", "sacks", "बैग", "बॅग",
    ],
    "Crates": [
        "क्रेट", "क्रेट्स", "पेटी", "पेट्या", "पेटियां", "डब्बा", "डब्बे", "डबा", "डबे",
        "crate", "crates", "peti", "box", "boxes", "carton",
    ],
    "Trolley": ["ट्रॉली", "ट्राली", "ट्रॅक्टर", "ट्रैक्टर", "trolley", "trolly", "tractor"],
    "Tempo": ["टेम्पो", "टेंपो", "छोटा हत्ती", "छोटा हाथी", "पिकअप", "tempo", "pickup"],
    "Kilograms": ["किलो", "किग्रॅ", "किलोग्राम", "kg", "kgs", "kilo", "kilos", "kilogram"],
    "Quintals": ["क्विंटल", "क्विंटल्स", "कुंटल", "कुंतल", "क्विंट", "quintal", "quintals", "qtl", "kuntal"],
}

WORD_NUMBERS = {
    "एक": 1, "ek": 1, "one": 1,
    "दोन": 2, "दो": 2, "don": 2, "do": 2, "two": 2,
    "तीन": 3, "तिन": 3, "teen": 3, "three": 3,
    "चार": 4, "char": 4, "four": 4,
    "पाच": 5, "पांच": 5, "पाँच": 5, "panch": 5, "paach": 5, "five": 5,
    "सहा": 6, "साहा": 6, "छह": 6, "छे": 6, "saha": 6, "chhah": 6, "six": 6,
    "सात": 7, "saat": 7, "seven": 7,
    "आठ": 8, "aath": 8, "eight": 8,
    "नऊ": 9, "नौ": 9, "nau": 9, "nine": 9,
    "दहा": 10, "दस": 10, "daha": 10, "das": 10, "ten": 10,
    "अकरा": 11, "ग्यारह": 11, "akara": 11,
    "बारा": 12, "बारह": 12, "barah": 12, "twelve": 12,
    "तेरा": 13, "तेरह": 13,
    "चौदा": 14, "चौदह": 14,
    "पंधरा": 15, "पंद्रह": 15, "pandrah": 15, "fifteen": 15,
    "सोळा": 16, "सोलह": 16,
    "सतरा": 17, "सत्रह": 17,
    "अठरा": 18, "अठारह": 18,
    "एकोणीस": 19, "उन्नीस": 19,
    "वीस": 20, "बीस": 20, "bees": 20, "twenty": 20,
    "पंचवीस": 25, "पच्चीस": 25, "pachis": 25,
    "तीस": 30, "tees": 30, "thirty": 30,
    "पस्तीस": 35, "पैंतीस": 35,
    "चाळीस": 40, "चालीस": 40, "chalis": 40, "forty": 40,
    "पंचेचाळीस": 45, "पैंतालीस": 45,
    "पन्नास": 50, "पचास": 50, "pachas": 50, "fifty": 50,
    "साठ": 60, "सत्तर": 70, "ऐंशी": 80, "अस्सी": 80, "नव्वद": 90, "नब्बे": 90,
    "शंभर": 100, "सौ": 100, "sau": 100, "hundred": 100,
    "दीड": 1.5, "डेढ़": 1.5, "dedh": 1.5, "अडीच": 2.5, "ढाई": 2.5, "dhai": 2.5,
}

CROP_KEYWORDS = {
    "tomato": [
        "टोमॅटो", "टोमॅटोचे", "टोमॅटोचा", "टोमॅटोला", "टमाटर", "टमाटो", "टमॅटो", "टोमेटो",
        "tomato", "tomatoes", "tamatar", "tamato", "tometo",
    ],
    "onion": [
        "कांदा", "कांदे", "कांद्याचे", "कांद्याचा", "कांद्याला", "प्याज", "प्याज़",
        "onion", "onions", "kanda", "kande", "pyaj", "pyaz",
    ],
    "potato": [
        "बटाटा", "बटाटे", "बटाट्याचे", "बटाट्याचा", "आलू", "आलु",
        "potato", "potatoes", "batata", "batate", "aloo", "alu",
    ],
}

MANDI_KEYWORDS = {
    "lasalgaon": ["लासलगाव", "लासलगांव", "लासलगावला", "lasalgaon", "lasalgao"],
    "pimpalgaon": ["पिंपळगाव", "पिंपलगांव", "पिंपळगावला", "pimpalgaon", "pimpalgao"],
    "nashik": ["नाशिक", "नासिक", "नाशिकला", "नासिकला", "nashik", "nasik"],
    "pune": ["पुणे", "पुण्याला", "पुने", "गुलटेकडी", "pune", "punyala", "gultekdi"],
    "mumbai_vashi": ["वाशी", "वाशीला", "मुंबई", "मुंबईला", "vashi", "mumbai", "mumbaila"],
}

INTENT_KEYWORDS = {
    "store": ["ठेवायचा", "ठेवायचे", "ठेवा", "साठवणूक", "स्टोरेज", "कोल्ड", "store", "storage", "hold", "रखना", "रखें"],
    "sell": ["विकायचा", "विकायचे", "विका", "पाठवायचा", "पाठवायचे", "पाठवा", "बेचना", "बेचें", "sell", "dispatch", "send"],
    "price": ["भाव", "दर", "रेट", "rate", "price", "किंमत"],
}

_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


def _fuzzy_lookup(tokens: list[str], kw_map: dict[str, list[str]], cutoff: float = 0.84) -> Optional[str]:
    all_kws: dict[str, str] = {}
    for key, kws in kw_map.items():
        for kw in kws:
            all_kws[kw] = key
    choices = list(all_kws.keys())
    for tok in tokens:
        if len(tok) < 4:
            continue
        matches = difflib.get_close_matches(tok, choices, n=1, cutoff=cutoff)
        if matches:
            return all_kws[matches[0]]
    return None


def parse_voice_utterance(text: str) -> Dict[str, Any]:
    low = text.translate(_DEVANAGARI_DIGITS).lower().strip()
    tokens = [tok for tok in re.split(r"[\s,।?!.;:]+", low) if tok]

    crop: Optional[str] = None
    for c_id, kws in CROP_KEYWORDS.items():
        if any(k in low for k in kws):
            crop = c_id
            break
    if crop is None:
        crop = _fuzzy_lookup(tokens, CROP_KEYWORDS, cutoff=0.84)

    mandi: Optional[str] = None
    for m_id, kws in MANDI_KEYWORDS.items():
        if any(k in low for k in kws):
            mandi = m_id
            break
    if mandi is None:
        mandi = _fuzzy_lookup(tokens, MANDI_KEYWORDS, cutoff=0.84)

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
    if unit is None:
        unit = _fuzzy_lookup(tokens, UNIT_TOKENS, cutoff=0.80)

    raw_qty: Optional[float] = None
    m = re.search(r"(\d+(?:\.\d+)?)", low)
    if m:
        raw_qty = float(m.group(1))
    else:
        for tok in tokens:
            if tok in WORD_NUMBERS:
                raw_qty = float(WORD_NUMBERS[tok])
                break

    if unit is None and raw_qty is not None and re.search(r"\b\d+(?:\.\d+)?\s*q\b", low):
        unit = "Quintals"

    # Default unit to Quintals if farmer spoke quantity + crop without unit word (e.g. "6 tomato pune")
    effective_unit = unit
    if effective_unit is None and raw_qty is not None and crop is not None:
        effective_unit = "Quintals"

    qty_quintals: Optional[float] = None
    if raw_qty is not None and effective_unit is not None:
        qty_quintals = round(raw_qty * UNIT_TO_QUINTALS[effective_unit], 3)

    return {
        "crop": crop,
        "raw_qty": raw_qty,
        "unit": unit,
        "qty_quintals": qty_quintals,
        "mandi": mandi,
        "intent": intent,
    }

"""Alerts for farmers: short whole sentences in English, Marathi and Hindi. No codes, no jargon."""
from __future__ import annotations

from typing import Any, Dict, Tuple

CROP: Dict[str, Tuple[str, str, str]] = {
    "tomato": ("tomato", "टोमॅटो", "टमाटर"),
    "onion": ("onion", "कांदा", "प्याज"),
    "potato": ("potato", "बटाटा", "आलू"),
}


def what(crop: str, qty: float) -> Tuple[str, str, str]:
    en, mr, hi = CROP.get(str(crop).lower(), (str(crop),) * 3)
    q = f"{float(qty):g}"
    return f"{q} quintal {en}", f"{q} क्विंटल {mr}", f"{q} क्विंटल {hi}"


def _time(hours: float) -> Tuple[str, str, str]:
    n = max(0, round(float(hours)))
    if n < 1:
        return "less than an hour", "एका तासापेक्षा कमी", "एक घंटे से कम"
    if n < 36:
        return f"about {n} hours", f"सुमारे {n} तास", f"लगभग {n} घंटे"
    d = round(n / 24)
    return f"about {d} days", f"सुमारे {d} दिवस", f"लगभग {d} दिन"


def _pack(title: str, en: str, mr: str, hi: str, url: str) -> Dict[str, Any]:
    return {"title": title, "message": en, "message_mr": mr, "message_hi": hi, "action_url": url}


def freshness(lot: Any, qty: float, urgent: bool) -> Dict[str, Any]:
    w, t = what(lot.crop, qty), _time(lot.effective_rsl_hours or lot.rsl_hours)
    url = f"/crop/{lot.lot_id}"
    if urgent:
        return _pack("Sell this crop soon", f"Sell your {w[0]} soon. It stays fresh for {t[0]}.",
                     f"तुमचे {w[1]} लवकर विका. पीक {t[1]} ताजे राहील.", f"अपना {w[2]} जल्दी बेचें। फसल {t[2]} ताज़ा रहेगी।", url)
    return _pack("Watch this crop", f"Your {w[0]} stays fresh for {t[0]}. Plan to sell it or keep it cold.",
                 f"तुमचे {w[1]} {t[1]} ताजे राहील. विकण्याची किंवा थंड ठेवण्याची तयारी करा.",
                 f"आपका {w[2]} {t[2]} ताज़ा रहेगा। बेचने या ठंडा रखने की तैयारी करें।", url)


def buyer_order(crop: str, qty: float, status: str, buyer: str, lot_id: str) -> Dict[str, Any]:
    w = what(crop, qty)
    b = buyer or "The buyer"
    lines = {
        "ACCEPTED": (f"A buyer is fixed for your {w[0]}: {b}.", f"तुमच्या {w[1]} साठी खरेदीदार ठरला: {b}.", f"आपके {w[2]} के लिए खरीदार तय हुआ: {b}।"),
        "REJECTED": (f"The sale of your {w[0]} to {b} did not happen. The farmer company is looking for another buyer.",
                     f"तुमचे {w[1]} {b} ला विकले गेले नाही. शेतकरी कंपनी दुसरा खरेदीदार शोधत आहे.",
                     f"आपका {w[2]} {b} को नहीं बिका। किसान कंपनी दूसरा खरीदार ढूँढ रही है।"),
        "COMPLETED": (f"{b} received your {w[0]}. Your money comes next.", f"{b} ला तुमचे {w[1]} मिळाले. आता पैसे येतील.", f"{b} को आपका {w[2]} मिल गया। अब पैसे आएँगे।"),
        "PARTIALLY_FULFILLED": (f"{b} received a part of your {w[0]}.", f"{b} ला तुमच्या {w[1]} पैकी काही भाग मिळाला.", f"{b} को आपके {w[2]} का कुछ हिस्सा मिला।"),
        "DISPUTED": (f"{b} reported a problem with your {w[0]}. Open it to see more.", f"{b} ने तुमच्या {w[1]} बद्दल तक्रार केली आहे. उघडून पहा.", f"{b} ने आपके {w[2]} के बारे में शिकायत की है। खोलकर देखें।"),
        "CANCELLED": (f"The order for your {w[0]} was cancelled.", f"तुमच्या {w[1]} ची मागणी रद्द झाली.", f"आपके {w[2]} का ऑर्डर रद्द हुआ।"),
    }
    en, mr, hi = lines.get(status, (f"There is news about your {w[0]}.", f"तुमच्या {w[1]} बद्दल नवीन माहिती आहे.", f"आपके {w[2]} के बारे में नई जानकारी है।"))
    return _pack("News about your sale", en, mr, hi, f"/crop/{lot_id}")


def money_ready(crop: str, qty: float, inr: float, lot_id: str) -> Dict[str, Any]:
    w, m = what(crop, qty), f"₹{inr:,.0f}"
    return _pack("Your money is worked out", f"You will get {m} for your {w[0]}. Open it to check the sum.",
                 f"{w[1]} साठी तुम्हाला {m} मिळतील. हिशोब पाहण्यासाठी उघडा.", f"{w[2]} के लिए आपको {m} मिलेंगे। हिसाब देखने के लिए खोलें।", "/passport")


def store_booking(status: str, crop: str, qty: float, store: str, lot_id: str) -> Dict[str, Any]:
    w = what(crop, qty)
    lines = {
        "APPROVED": (f"{store} said yes. Bring your {w[0]}.", f"{store} ने होकार दिला. तुमचे {w[1]} आणा.", f"{store} ने हाँ कहा। अपना {w[2]} लाएँ।"),
        "REJECTED": (f"{store} has no place for your {w[0]}. Choose another store.", f"{store} कडे {w[1]} साठी जागा नाही. दुसरे शीतगृह निवडा.", f"{store} में {w[2]} के लिए जगह नहीं है। दूसरा कोल्ड स्टोरेज चुनें।"),
        "RECEIVED_IN_STORAGE": (f"Your {w[0]} is safe in {store}.", f"तुमचे {w[1]} {store} मध्ये सुरक्षित आहे.", f"आपका {w[2]} {store} में सुरक्षित है।"),
        "RELEASED": (f"Your {w[0]} was taken out of {store}.", f"तुमचे {w[1]} {store} मधून बाहेर काढले.", f"आपका {w[2]} {store} से निकाला गया।"),
        "CANCELLED": (f"Your place in {store} was cancelled.", f"{store} मधील तुमची जागा रद्द झाली.", f"{store} में आपकी जगह रद्द हुई।"),
    }
    en, mr, hi = lines.get(status, (f"There is news about your {w[0]} in {store}.", f"{store} मधील तुमच्या {w[1]} बद्दल नवीन माहिती आहे.", f"{store} में आपके {w[2]} के बारे में नई जानकारी है।"))
    return _pack("News from the cold store", en, mr, hi, f"/crop/{lot_id}")


def join_group(crop: str, qty: float, truck_inr: float) -> Dict[str, Any]:
    w, m = what(crop, qty), f"₹{truck_inr:,.0f}"
    return _pack("A group asks you to join", f"Neighbours want to share a truck with your {w[0]}. Your part of the truck is about {m}. Say yes or no.",
                 f"शेजारी शेतकऱ्यांना तुमच्या {w[1]} सोबत ट्रक वाटून घ्यायचा आहे. तुमचा वाटा सुमारे {m}. हो किंवा नाही सांगा.",
                 f"पड़ोसी किसान आपके {w[2]} के साथ ट्रक बाँटना चाहते हैं। आपका हिस्सा लगभग {m}। हाँ या ना कहें।", "/collectives")


def together_confirmed(crop: str, qty: float) -> Dict[str, Any]:
    w = what(crop, qty)
    return _pack("Sell together is confirmed", f"The sell-together plan for your {w[0]} is confirmed.", f"तुमच्या {w[1]} ची एकत्र विक्रीची योजना पक्की झाली.", f"आपके {w[2]} की मिलकर बेचने की योजना पक्की हुई।", "/together")


def weather(crop: str, codes: list, lot_id: str) -> Dict[str, Any]:
    en, mr, hi = CROP.get(str(crop).lower(), (str(crop),) * 3)
    joined = " ".join(codes)
    if "RAIN" in joined:
        return _pack("Rain is coming", f"Rain is coming. Cover your {en} and keep it dry.", f"पाऊस येत आहे. तुमचा {mr} झाकून कोरडा ठेवा.", f"बारिश आ रही है। अपने {hi} को ढककर सूखा रखें।", "/weather")
    if "HEAT" in joined:
        return _pack("It will be very hot", f"It will be very hot. Keep your {en} in shade or a cold room.", f"खूप ऊन असेल. तुमचा {mr} सावलीत किंवा शीतगृहात ठेवा.", f"बहुत गर्मी होगी। अपने {hi} को छाँव या कोल्ड रूम में रखें।", "/weather")
    return _pack("The air is very damp", f"The air is very damp. Keep your {en} dry and give it air.", f"हवा खूप दमट आहे. तुमचा {mr} कोरडा आणि हवेशीर ठेवा.", f"हवा में बहुत नमी है। अपने {hi} को सूखा और हवादार रखें।", "/weather")

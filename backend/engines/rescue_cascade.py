from __future__ import annotations

from typing import Any, Dict, List, Optional

from engines.decay_engine import (
    compute_acceleration_factor,
    compute_effective_rsl,
    compute_spoilage_pct,
    step_rsl,
)
from engines.logistics_economics import (
    get_apmc_schedule_info,
    lookup_osrm_leg,
    resolve_osrm_node_id,
)
from engines.pooling_planner import haversine_km
from models import (
    CrisisType,
    ForecastResponse,
    Lot,
    MarketNode,
    RescueOption,
    SecondaryBuyer,
    WhatsAppMessage,
)


TIER_TO_STAGE: Dict[int, str] = {
    1: "RESCUE_REROUTE",
    2: "RESCUE_LIQUIDATION",
    3: "RESCUE_PROCESSING",
    4: "RESCUE_DONATION",
}


def hours_text(hours: float) -> str:
    """A travel time people can read: "50 minutes", "4.5 hours"."""
    if hours < 1.0:
        return f"{max(5, round(hours * 60 / 5) * 5)} minutes"
    half = round(hours * 2) / 2
    return "1 hour" if half == 1.0 else f"{half:g} hours"


def compute_rescue_cascade_options(
    lot: Lot,
    markets: List[MarketNode],
    buyers: List[SecondaryBuyer],
    crops_cfg: Dict[str, Any],
    forecast: ForecastResponse,
    allow_human_food: bool = True,
    allow_processing: bool = True,
    allow_feed: bool = True,
) -> List[RescueOption]:
    """
    Compute the ranked 4-Tier Autonomous Rescue Cascade for a RED-status lot:
      Tier 1: Dynamic Mandi Reroute (nearest reachable APMC maximizing net salvage before RSL=0)
      Tier 2: Hyperlocal Flash Liquidation (hotels/supermarkets/messes within 30 km)
      Tier 3: Secondary Processing Pivot (pulp/ketchup/dehydration plant, 40-60% value recovery)
      Tier 4: Zero-Waste Floor (food bank / animal feed -> ₹0 landfill waste)
    """
    crop_cfg = crops_cfg[lot.crop]
    base_rsl = float(crop_cfg["base_rsl_hours"])
    ref_price = float(crop_cfg["reference_price_inr_per_q"])
    day0_price = (
        forecast.crops[lot.crop].days[0].price_median_inr_q
        if lot.crop in forecast.crops
        else ref_price
    )
    af = max(
        lot.acceleration_factor,
        compute_acceleration_factor(lot.temp_c, lot.rh_pct, crop_cfg, lot.ethylene_exposure),
    )
    effective_rsl = compute_effective_rsl(lot.rsl_hours, af)

    # Counterfactual baseline if crisis goes unmanaged on original destination/condition:
    # Lot arrives past or at biological expiry -> catastrophic ~88% spoilage loss
    unmanaged_rsl = step_rsl(lot.rsl_hours, max(lot.eta_hours, 6.0) * 1.4, af)
    unmanaged_spoilage = max(85.0, compute_spoilage_pct(unmanaged_rsl, base_rsl))
    doomed_baseline = round(
        max(0.0, day0_price * (1.0 - unmanaged_spoilage / 100.0) * lot.quantity_q - 900.0),
        2,
    )
    full_fresh_value = max(1.0, day0_price * lot.quantity_q)
    food_kg = round(lot.quantity_q * 100.0, 1)

    options: List[RescueOption] = []

    # --- TIER 1: Dynamic Mandi Reroute ---
    candidate_markets = [m for m in markets if m.market_id != lot.destination_id] or markets
    best_t1: Optional[RescueOption] = None
    for mkt in candidate_markets:
        osrm_leg = lookup_osrm_leg(lot.location.node_id, mkt.market_id)
        if osrm_leg and osrm_leg["distance_km"] > 0:
            road_km = round(osrm_leg["distance_km"], 1)
            eta_h = round(max(0.3, osrm_leg["duration_hours"]), 2)
            route_tag = "OSRM road"
        else:
            air_km = haversine_km(lot.location.lat, lot.location.lng, mkt.lat, mkt.lng)
            road_km = round(max(12.0, air_km * 1.26), 1)
            eta_h = round(road_km / 42.0, 2)
            route_tag = "est. road"
        rsl_arrival = step_rsl(lot.rsl_hours, eta_h, af)
        feasible = allow_human_food and (eta_h < effective_rsl) and (rsl_arrival > 1.0)
        spoil_pct = compute_spoilage_pct(rsl_arrival, base_rsl) if feasible else 100.0
        unit_price = round(day0_price * float(mkt.price_multiplier.get(lot.crop, 1.0)), 2)
        transport_cost = round(max(650.0, road_km * 12.0), 2)
        salvage = (
            round(max(0.0, unit_price * (1.0 - spoil_pct / 100.0) * lot.quantity_q - transport_cost), 2)
            if feasible
            else 0.0
        )
        loss_avoided = round(max(0.0, salvage - doomed_baseline), 2)
        recovery_pct = round(min(100.0, (salvage / full_fresh_value) * 100.0), 1)
        sched = get_apmc_schedule_info(resolve_osrm_node_id(mkt.market_id) or "")
        closed_note = f" (closed {sched['weekly_closed_day']})" if sched.get("weekly_closed_day") else ""

        opt = RescueOption(
            tier=1,
            tier_name="Tier 1 — Dynamic Mandi Reroute",
            target_id=mkt.market_id,
            target_name=mkt.name,
            target_lat=mkt.lat,
            target_lng=mkt.lng,
            distance_km=road_km,
            eta_hours=eta_h,
            feasible=feasible,
            unit_price_inr_per_q=unit_price,
            transport_cost_inr=transport_cost,
            salvage_value_inr=salvage,
            baseline_value_inr=doomed_baseline,
            loss_avoided_inr=loss_avoided,
            value_recovery_pct=recovery_pct,
            food_saved_kg=food_kg if feasible else 0.0,
            reason=(
                f"Take it to {mkt.name}{closed_note}. It is {road_km} km, about {hours_text(eta_h)}. You get about ₹{salvage:,.0f}."
                if feasible
                else f"{mkt.name} is too far. The trip takes {hours_text(eta_h)} and the crop stays fresh for {effective_rsl:.1f} hours."
            ),
        )
        if best_t1 is None or (opt.feasible, opt.salvage_value_inr) > (
            best_t1.feasible,
            best_t1.salvage_value_inr,
        ):
            best_t1 = opt
    if best_t1 is not None:
        options.append(best_t1)

    # --- TIER 2: Hyperlocal Flash Liquidation (within 30 km) ---
    t2_buyers = [
        b
        for b in buyers
        if b.tier == 2
        and lot.crop in b.accepted_crops
        and b.intake_capacity_q >= lot.quantity_q
        and haversine_km(lot.location.lat, lot.location.lng, b.lat, b.lng) <= 30.0
    ]
    # Fallback to nearest Tier 2 if lot is at an unusual coordinate >30km from seeded nodes
    if not t2_buyers:
        all_t2 = [
            b for b in buyers if b.tier == 2 and lot.crop in b.accepted_crops and b.intake_capacity_q >= lot.quantity_q
        ]
        if all_t2:
            t2_buyers = [
                min(all_t2, key=lambda b: haversine_km(lot.location.lat, lot.location.lng, b.lat, b.lng))
            ]

    best_t2: Optional[RescueOption] = None
    for b in t2_buyers:
        air_km = haversine_km(lot.location.lat, lot.location.lng, b.lat, b.lng)
        road_km = round(max(4.0, air_km * 1.22), 1)
        eta_h = round(road_km / 34.0, 2)
        within_30km = air_km <= 30.0
        rsl_arrival = step_rsl(lot.rsl_hours, eta_h, af)
        feasible = allow_human_food and within_30km and (rsl_arrival > 0.25 or effective_rsl > eta_h)
        spoil_pct = min(15.0, compute_spoilage_pct(rsl_arrival, base_rsl)) if feasible else 100.0
        unit_price = float(b.offer_inr_per_q.get(lot.crop, day0_price * 0.78))
        transport_cost = round(max(250.0, road_km * 14.0), 2)
        salvage = (
            round(max(0.0, unit_price * (1.0 - spoil_pct / 100.0) * lot.quantity_q - transport_cost), 2)
            if feasible
            else 0.0
        )
        loss_avoided = round(max(0.0, salvage - doomed_baseline), 2) if feasible else 0.0
        recovery_pct = round(min(100.0, (salvage / full_fresh_value) * 100.0), 1) if feasible else 0.0

        opt = RescueOption(
            tier=2,
            tier_name="Tier 2 — Hyperlocal Flash Liquidation (<30 km)",
            target_id=b.buyer_id,
            target_name=b.name,
            target_lat=b.lat,
            target_lng=b.lng,
            distance_km=road_km,
            eta_hours=eta_h,
            feasible=feasible,
            unit_price_inr_per_q=unit_price,
            transport_cost_inr=transport_cost,
            salvage_value_inr=salvage,
            baseline_value_inr=doomed_baseline,
            loss_avoided_inr=loss_avoided,
            value_recovery_pct=recovery_pct,
            food_saved_kg=food_kg if feasible else 0.0,
            reason=(
                f"Sell it all to {b.name} at ₹{unit_price:,.0f} a quintal. It is {road_km} km, about {hours_text(eta_h)}."
                if feasible
                else f"{b.name} is too far. It is {road_km} km away. The crop stays fresh for {effective_rsl:.1f} hours."
            ),
        )
        if best_t2 is None or (opt.feasible, opt.salvage_value_inr) > (
            best_t2.feasible,
            best_t2.salvage_value_inr,
        ):
            best_t2 = opt
    if best_t2 is not None:
        options.append(best_t2)

    # --- TIER 3: Secondary Processing Pivot (40–60% value recovery) ---
    t3_buyers = [
        b
        for b in buyers
        if b.tier == 3
        and lot.crop in b.accepted_crops
        and b.intake_capacity_q >= lot.quantity_q
    ]
    best_t3: Optional[RescueOption] = None
    for b in t3_buyers:
        air_km = haversine_km(lot.location.lat, lot.location.lng, b.lat, b.lng)
        road_km = round(max(8.0, air_km * 1.24), 1)
        eta_h = round(road_km / 38.0, 2)
        rsl_arrival = step_rsl(lot.rsl_hours, eta_h, af)
        feasible = allow_processing and (eta_h < effective_rsl) and (rsl_arrival > 0.4)
        unit_price = float(
            b.offer_inr_per_q.get(
                lot.crop, day0_price * float(crop_cfg["processing_recovery_ratio"])
            )
        )
        transport_cost = round(max(350.0, road_km * 12.0), 2)
        # Processing plants accept cosmetically soft/ripe produce (minimal grade rejection)
        salvage = round(max(0.0, unit_price * 0.96 * lot.quantity_q - transport_cost), 2) if feasible else 0.0
        loss_avoided = round(max(0.0, salvage - doomed_baseline), 2) if feasible else 0.0
        recovery_pct = round(min(100.0, (salvage / full_fresh_value) * 100.0), 1) if feasible else 0.0

        opt = RescueOption(
            tier=3,
            tier_name="Tier 3 — Secondary Processing Pivot",
            target_id=b.buyer_id,
            target_name=b.name,
            target_lat=b.lat,
            target_lng=b.lng,
            distance_km=road_km,
            eta_hours=eta_h,
            feasible=feasible,
            unit_price_inr_per_q=unit_price,
            transport_cost_inr=transport_cost,
            salvage_value_inr=salvage,
            baseline_value_inr=doomed_baseline,
            loss_avoided_inr=loss_avoided,
            value_recovery_pct=recovery_pct,
            food_saved_kg=food_kg if feasible else 0.0,
            reason=(
                f"Sell it to {b.name} at ₹{unit_price:,.0f} a quintal. It is {road_km} km, about {hours_text(eta_h)}."
                if feasible
                else f"{b.name} is too far. It is {road_km} km away. The crop stays fresh for {effective_rsl:.1f} hours."
            ),
        )
        if best_t3 is None or (opt.feasible, opt.salvage_value_inr) > (best_t3.feasible, best_t3.salvage_value_inr):
            best_t3 = opt
    if best_t3 is not None:
        options.append(best_t3)

    # --- TIER 4: Zero-Waste Floor (Food Bank / Animal Feed) ---
    # Strict safety isolation: never fall back to food_bank when allow_human_food=False, and never fall back to animal_feed when allow_feed=False
    t4_buyers = [
        b
        for b in buyers
        if b.tier == 4
        and lot.crop in b.accepted_crops
        and b.intake_capacity_q >= lot.quantity_q
        and (
            (b.category == "food_bank" and allow_human_food)
            or (b.category == "animal_feed" and allow_feed)
        )
    ]
    if t4_buyers:
        chosen_t4 = next((b for b in t4_buyers if b.category == "food_bank"), t4_buyers[0]) if allow_human_food else next((b for b in t4_buyers if b.category == "animal_feed"), t4_buyers[0])
        air_km = haversine_km(lot.location.lat, lot.location.lng, chosen_t4.lat, chosen_t4.lng)
        road_km = round(max(5.0, air_km * 1.2), 1)
        eta_h = round(road_km / 35.0, 2)
        rsl_arrival = step_rsl(lot.rsl_hours, eta_h, af)
        feasible_t4 = (
            (eta_h < effective_rsl and rsl_arrival > 0.1)
            if chosen_t4.category == "food_bank"
            else (eta_h < max(effective_rsl + 2.0, 6.0))
        )
        unit_price = float(chosen_t4.offer_inr_per_q.get(lot.crop, 0.0))
        salvage = round(unit_price * lot.quantity_q, 2) if feasible_t4 else 0.0
        options.append(
            RescueOption(
                tier=4,
                tier_name="Tier 4 — Zero-Waste Floor (Food Bank / Feed)",
                target_id=chosen_t4.buyer_id,
                target_name=chosen_t4.name,
                target_lat=chosen_t4.lat,
                target_lng=chosen_t4.lng,
                distance_km=road_km,
                eta_hours=eta_h,
                feasible=feasible_t4,
                unit_price_inr_per_q=unit_price,
                transport_cost_inr=0.0,
                salvage_value_inr=salvage,
                baseline_value_inr=doomed_baseline,
                loss_avoided_inr=round(max(0.0, salvage - doomed_baseline), 2) if feasible_t4 else 0.0,
                value_recovery_pct=round((salvage / full_fresh_value) * 100.0, 1) if feasible_t4 else 0.0,
                food_saved_kg=food_kg if feasible_t4 else 0.0,
                reason=(
                    f"Give it to {chosen_t4.name}. It is {road_km} km, about {hours_text(eta_h)}. {food_kg:,.0f} kg of food is saved."
                    if feasible_t4
                    else f"{chosen_t4.name} is too far. It is {road_km} km away. The crop stays fresh for {effective_rsl:.1f} hours."
                ),
            )
        )
    elif any(b.tier == 4 and lot.crop in b.accepted_crops and b.intake_capacity_q >= lot.quantity_q for b in buyers):
        options.append(
            RescueOption(
                tier=4,
                tier_name="Tier 4 — Zero-Waste Floor (Food Bank / Feed)",
                target_id="NONE_SAFE",
                target_name="No Safe Food Bank or Animal Feed Destination",
                target_lat=lot.location.lat,
                target_lng=lot.location.lng,
                distance_km=0.0,
                eta_hours=0.0,
                feasible=False,
                unit_price_inr_per_q=0.0,
                transport_cost_inr=0.0,
                salvage_value_inr=0.0,
                baseline_value_inr=0.0,
                loss_avoided_inr=0.0,
                value_recovery_pct=0.0,
                food_saved_kg=0.0,
                reason="Blocked: batch failed both human food-bank and animal-feed safety checks; use Tier-5 safe compost/disposal.",
            )
        )

    options.sort(key=lambda o: o.tier)
    return options


def build_multilingual_whatsapp_alert(
    msg_id: str,
    ts: str,
    lot: Lot,
    crisis_type: CrisisType,
    top_option: RescueOption,
    crop_cfg: Dict[str, Any],
) -> WhatsAppMessage:
    """Create English, Marathi, and Hindi WhatsApp alerts for Farmer Lite simulator."""
    crop_en = crop_cfg["display_name"]
    crop_mr = crop_cfg["marathi_name"]
    crop_hi = crop_cfg["hindi_name"]

    crisis_labels = {
        "compressor_fail": ("Compressor Fault (+12°C)", "कंप्रेसर बिघाड (+12°C)", "कंप्रेसर खराब (+12°C)"),
        "door_open": ("Storage Door Open Alert", "कोल्ड रूम दरवाजा उघडा अलर्ट", "स्टोरेज दरवाज़ा खुला अलर्ट"),
        "highway_jam": ("6h Highway Jam Delay", "महामार्गावर ६ तास वाहतूक कोंडी", "हाईवे पर 6 घंटे ट्रैफिक जाम"),
        "ethylene_alert": ("Ethylene Gas Spike Alert", "इथिलीन वायू वाढीचा इशारा", "एथिलीन गैस बढ़ने का अलर्ट"),
    }
    c_en, c_mr, c_hi = crisis_labels[crisis_type]

    msg_en = (
        f"⚠️ ALERT [{lot.lot_id}]: {c_en} on your {lot.quantity_q}q {crop_en}. "
        f"Recommended: {top_option.tier_name} -> {top_option.target_name} "
        f"(saves ₹{top_option.loss_avoided_inr:,.0f}). Reply '1' to APPROVE."
    )
    msg_mr = (
        f"⚠️ सूचना [{lot.lot_id}]: तुमच्या {lot.quantity_q} क्विंटल {crop_mr} साठी {c_mr}. "
        f"सल्ला: {top_option.target_name} येथे वळवा (₹{top_option.loss_avoided_inr:,.0f} नुकसान वाचेल). "
        f"मंजुरीसाठी '1' पाठवा."
    )
    msg_hi = (
        f"⚠️ अलर्ट [{lot.lot_id}]: आपके {lot.quantity_q} क्विंटल {crop_hi} पर {c_hi}. "
        f"सुझाव: {top_option.target_name} भेजें (₹{top_option.loss_avoided_inr:,.0f} नुकसान बचेगा). "
        f"मंजूरी के लिए '1' दबाएं।"
    )

    return WhatsAppMessage(
        msg_id=msg_id,
        ts=ts,
        lot_id=lot.lot_id,
        farmer_name=lot.farmer_name,
        direction="OUTBOUND",
        message_en=msg_en,
        message_mr=msg_mr,
        message_hi=msg_hi,
        action_hint=f"Reply 1 to approve Tier {top_option.tier} Rescue",
        recommended_tier=top_option.tier,
        approved=False,
    )

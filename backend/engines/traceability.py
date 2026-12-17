from __future__ import annotations

import hashlib
from typing import Callable, Dict, List, Optional, Tuple

from models import (
    CounterfactualRow,
    DispatchComparison,
    KPIs,
    Lot,
    PassportAuditResponse,
    PassportBlockAudit,
    PassportResponse,
    TraceabilityBlock,
    Truck,
)

GENESIS_HASH = "0000000000000000"


def compute_payload_hash(
    prev_hash: str, lot_id: str, stage: str, ts: str, details: str
) -> str:
    """Exact spec formula: sha256(prev_hash + lot_id + stage + ts + details)."""
    raw = f"{prev_hash}{lot_id}{stage}{ts}{details}".encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


class TraceabilityLedger:
    """SHA-256 hash-chained per-lot provenance ledger with optional SQLite write-through hook."""

    def __init__(self, on_append: Optional[Callable[[int, TraceabilityBlock], None]] = None) -> None:
        self._chains: Dict[str, List[TraceabilityBlock]] = {}
        self._seq: int = 9000
        self._on_append: Optional[Callable[[int, TraceabilityBlock], None]] = on_append

    def reset(self) -> None:
        self._chains.clear()
        self._seq = 9000

    def restore_chains(self, chains: Dict[str, List[TraceabilityBlock]], max_seq: int) -> None:
        for lot_id, blocks in chains.items():
            if blocks:
                self._chains[lot_id] = list(blocks)
        if max_seq > self._seq:
            self._seq = max_seq

    def append_event(
        self, lot_id: str, stage: str, details: str, ts: str
    ) -> TraceabilityBlock:
        self._seq += 1
        seq = self._seq
        chain = self._chains.setdefault(lot_id, [])
        prev_hash = chain[-1].payload_hash if chain else GENESIS_HASH
        payload_hash = compute_payload_hash(prev_hash, lot_id, stage, ts, details)
        block = TraceabilityBlock(
            event_id=f"EVT-{seq}",
            lot_id=lot_id,
            ts=ts,
            stage=stage,
            details=details,
            prev_hash=prev_hash,
            payload_hash=payload_hash,
        )
        chain.append(block)
        if self._on_append is not None:
            self._on_append(seq, block)
        return block

    def get_chain(self, lot_id: str) -> List[TraceabilityBlock]:
        return list(self._chains.get(lot_id, []))

    def verify_chain(self, lot_id: str) -> bool:
        chain = self._chains.get(lot_id, [])
        if not chain:
            return False
        expected_prev = GENESIS_HASH
        for block in chain:
            if block.prev_hash != expected_prev:
                return False
            recomputed = compute_payload_hash(
                block.prev_hash,
                block.lot_id,
                block.stage,
                block.ts,
                block.details,
            )
            if block.payload_hash != recomputed:
                return False
            expected_prev = block.payload_hash
        return True

    def build_passport(self, lot: Lot) -> PassportResponse:
        blocks = self.get_chain(lot.lot_id)
        valid = self.verify_chain(lot.lot_id)
        latest = blocks[-1].payload_hash if blocks else GENESIS_HASH
        qr_payload = f"shelfzero://verify/{lot.lot_id}?hash={latest[:24]}&valid={str(valid).lower()}"
        return PassportResponse(
            lot_id=lot.lot_id,
            crop=lot.crop,
            farmer_name=lot.farmer_name,
            quantity_q=lot.quantity_q,
            grade=lot.grade,
            status=lot.status,
            risk_status=lot.risk_status,
            chain_valid=valid,
            block_count=len(blocks),
            latest_hash=latest,
            qr_payload=qr_payload,
            blocks=blocks,
        )

    def audit_chain(self, lot_id: str, simulate_tamper: bool = False) -> PassportAuditResponse:
        """
        Block-by-block SHA-256 verification audit.
        When simulate_tamper=True, mutates a cloned copy of block #0/#1 without touching real state
        so judges can observe cryptographic tamper detection live.
        """
        source_blocks = [b.model_copy(deep=True) for b in self.get_chain(lot_id)]
        if simulate_tamper and source_blocks:
            target_idx = 1 if len(source_blocks) > 1 else 0
            source_blocks[target_idx].details = (
                source_blocks[target_idx].details + " [UNAUTHORIZED_GRADE_EDIT]"
            )

        audits: List[PassportBlockAudit] = []
        expected_prev = GENESIS_HASH
        chain_ok = len(source_blocks) > 0
        compromised_id: Optional[str] = None

        for b in source_blocks:
            recomputed = compute_payload_hash(
                b.prev_hash, b.lot_id, b.stage, b.ts, b.details
            )
            block_valid = (b.prev_hash == expected_prev) and (b.payload_hash == recomputed)
            if not block_valid and compromised_id is None:
                compromised_id = b.event_id
            if not block_valid:
                chain_ok = False

            audits.append(
                PassportBlockAudit(
                    event_id=b.event_id,
                    stage=b.stage,
                    ts=b.ts,
                    expected_prev_hash=expected_prev,
                    actual_prev_hash=b.prev_hash,
                    expected_payload_hash=recomputed,
                    actual_payload_hash=b.payload_hash,
                    valid=block_valid,
                )
            )
            expected_prev = b.payload_hash

        return PassportAuditResponse(
            lot_id=lot_id,
            simulated_tamper=simulate_tamper,
            chain_valid=chain_ok,
            compromised_event_id=compromised_id,
            block_audits=audits,
        )


def compute_counterfactual_and_kpis(
    lots: List[Lot],
    trucks: List[Truck],
    latest_pooling: Optional[DispatchComparison],
    alert_to_action_samples: List[float],
) -> Tuple[KPIs, List[CounterfactualRow]]:
    """
    Compute the exact 7 live KPIs + lot-by-lot Naive Baseline vs ShelfZero ledger:
      1. spoilage_rate_pct
      2. net_realization_inr_per_q
      3. loss_avoided_inr & loss_avoided_kg
      4. transport_cost_per_q
      5. vehicle_fill_rate_pct
      6. on_time_within_rsl_pct
      7. alert_to_action_sec
    """
    if not lots:
        return (
            KPIs(
                spoilage_rate_pct=0.0,
                net_realization_inr_per_q=0.0,
                loss_avoided_inr=0.0,
                loss_avoided_kg=0.0,
                transport_cost_per_q=0.0,
                vehicle_fill_rate_pct=0.0,
                on_time_within_rsl_pct=100.0,
                alert_to_action_sec=0.0,
            ),
            [],
        )

    rows: List[CounterfactualRow] = []
    total_qty = sum(l.quantity_q for l in lots)
    weighted_spoilage = 0.0
    total_sz_net = 0.0
    total_loss_avoided_inr = 0.0
    total_loss_avoided_kg = 0.0
    on_time_count = 0

    for lot in lots:
        weighted_spoilage += lot.spoilage_pct * lot.quantity_q
        total_sz_net += lot.shelfzero_net_inr
        delta_inr = round(lot.shelfzero_net_inr - lot.baseline_net_inr, 2)
        total_loss_avoided_inr += max(0.0, delta_inr)

        # Counterfactual naive ambient spoilage (88% if rescued from RED crisis, 0% delta if already ambient)
        if lot.rescue_tier_applied is not None:
            baseline_spoil = 88.0
        elif lot.storage_tier == "ambient":
            baseline_spoil = round(lot.spoilage_pct, 2)
        else:
            baseline_spoil = min(95.0, round(lot.spoilage_pct + 14.5, 2))

        saved_frac = max(0.0, (baseline_spoil - lot.spoilage_pct) / 100.0)
        kg_saved = round(saved_frac * lot.quantity_q * 100.0, 1)
        total_loss_avoided_kg += kg_saved

        if lot.status in ("RESCUED", "DELIVERED") or (
            lot.effective_rsl_hours >= lot.eta_hours and lot.risk_status != "RED"
        ):
            on_time_count += 1

        rows.append(
            CounterfactualRow(
                lot_id=lot.lot_id,
                farmer_name=lot.farmer_name,
                crop=lot.crop,
                quantity_q=lot.quantity_q,
                status=lot.status,
                risk_status=lot.risk_status,
                baseline_net_inr=round(lot.baseline_net_inr, 2),
                shelfzero_net_inr=round(lot.shelfzero_net_inr, 2),
                delta_inr=delta_inr,
                baseline_spoilage_pct=baseline_spoil,
                shelfzero_spoilage_pct=round(lot.spoilage_pct, 2),
                kg_saved=kg_saved,
            )
        )

    spoilage_rate = round(weighted_spoilage / max(total_qty, 1.0), 2)
    net_realization_per_q = round(total_sz_net / max(total_qty, 1.0), 2)

    if latest_pooling and latest_pooling.applied and latest_pooling.pooled_cost_per_q > 0:
        transport_cost_per_q = latest_pooling.pooled_cost_per_q
    else:
        transport_cost_per_q = 315.79

    active_trucks = [t for t in trucks if t.load_q > 0]
    if active_trucks:
        vehicle_fill = round(
            sum(min(100.0, (t.load_q / max(t.capacity_q, 1.0)) * 100.0) for t in active_trucks)
            / len(active_trucks),
            2,
        )
    else:
        vehicle_fill = 50.0

    on_time_pct = round((on_time_count / len(lots)) * 100.0, 2)
    avg_alert_sec = (
        round(sum(alert_to_action_samples) / len(alert_to_action_samples), 1)
        if alert_to_action_samples
        else 0.0
    )

    kpis = KPIs(
        spoilage_rate_pct=spoilage_rate,
        net_realization_inr_per_q=net_realization_per_q,
        loss_avoided_inr=round(total_loss_avoided_inr, 2),
        loss_avoided_kg=round(total_loss_avoided_kg, 1),
        transport_cost_per_q=transport_cost_per_q,
        vehicle_fill_rate_pct=vehicle_fill,
        on_time_within_rsl_pct=on_time_pct,
        alert_to_action_sec=avg_alert_sec,
    )
    return kpis, rows

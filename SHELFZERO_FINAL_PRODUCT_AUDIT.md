# SHELFZERO — FINAL PRODUCT AUDIT

**Branch:** `shelfzero/platform-upgrade`  
**Audit Scope:** Public Landing, Public QR Verification, and all Six Role Workspaces (`Farmer`, `FPO / Aggregator`, `Commercial Buyer`, `Storage Owner`, `Transporter`, `Network Operator`).

---

## 1. Platform Capabilities & Architecture Status

| Role / Surface | Primary Routes | Auth & Isolation | Verified Status |
|---|---|---|---|
| Public Homepage & Login | `/`, `/login` | Public + 13 isolated demo accounts (`CONTINUE AS DEMO` -> `FRM-DEMO-01`) | Verified across EN/MR/HI, zero runtime errors |
| Farmer Flagship | `/farmer`, `/decisions`, `/storage`, `/dispatch`, `/verify`, `/passport/:lotId` | JWT `farmer` + `FRM-*` ownership scoping | Open vs harvested stock (`19.0q` / `10/14q` on `LOT-DEMO-101`), open Est. Net (`₹53,214`), 10-stage journey tracker, Q10 decisions |
| FPO / Aggregator | `/agg/listings`, `/agg/stock`, `/aggregator`, `/collectives` | JWT `aggregator` + `AGG-*` scoping | Collection accept/partial/collect, partial consignment pooling (`4q` pooled leaving `10q` farmer open), buyer offer acceptance, settlement payout controls |
| Commercial Buyer | `/buyer`, `/matching` | JWT `buyer` + `BUY-*` scoping | Consignment discovery excluding already-completed supply (`0 ready to bid` when settled), demand posting, offer submission, delivery receipt confirmation |
| Storage Owner | `/store/details`, `/storage/bookings` | JWT `storage` + `HUB-*` scoping | Chamber room twins (`CHM-DEMO-1A` `10.0q` occupied / `30.0q` free), approval/receipt/release workflow, chilling-injury blocks (`< 10°C` for tomato) |
| Transporter | `/transport/trips`, `/transport/bookings` | JWT `transport` + `TRN-*` scoping | Shared fleet load telemetry (`4.0 / 40.0 q`), canonical trip transitions (`ASSIGNED -> PICKUP_STARTED -> PICKED_UP -> IN_TRANSIT -> DELIVERED`), auto storage release |
| Network Operator | `/command`, `/twin`, `/analytics`, `/weather`, `/rescue` | JWT `operator` | Dark Command Center (`Live Maharashtra Post-Harvest Network`), separated Freshness Risk Alert vs Open Incidents, counterfactual impact & rescue cascade |
| Public QR Verification | `/public/verify/:lotId` | Unauthenticated public read-only | SHA-256 hash-chain verification (`HASH CHAIN VERIFIED`), farmer identity redaction (`Verified Smallholder (Private)`), explicit cryptographic scope notice |

---

## 2. Provenance & Data Truthfulness

- Live vs Seeded vs Simulated vs Modeled labels are preserved across the platform (e.g., `Simulated telemetry` on chamber views, `Historical Archive (30 Oct 2025)` & `Stale Snapshot: 2026-12-10` on Sell My Crop, `Modeled Counterfactual Estimate` on `/verify` and QR Passport, `Not recorded (Unverified)` when cultivar variety is unrecorded).
- Consequential actions (`SELL`, `STORE`, `COLLECT`, `ACCEPT OFFER`, `SETTLE`, `DISPATCH`) require explicit actor authorization and confirmation; AI provides recommendations without silent execution.

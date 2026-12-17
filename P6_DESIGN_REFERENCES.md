# SHELFZERO P6 DESIGN REFERENCES & VISUAL TOKENS

**Approved Foundation:** Extends `SHELFZERO_VISUAL_SYSTEM.md` across all six roles and 11 flagship modules.

## 1. Visual Inspiration & Product Tone
- **Commercial Reference:** Clean editorial AgriTech hierarchy (`Farmgate Mandi` visual standard — crisp photography, confident display headlines, generous whitespace, calm greens and ivory neutrals, zero clutter) fused with ShelfZero's deep forest identity and live network intelligence.
- **Core UX Mandate:** *Sophisticated engines underneath (Q10, OR-Tools CVRPTW, Rescue Cascade, SHA-256 Ledger); calm, human decision-making on top.*

## 2. Semantic Palette & Role Themes

### Light Editorial Workspace (Farmer, FPO/Aggregator, Buyer, Storage Owner, Transporter)
- **Canvas:** `#FAFAF7` (Porcelain Ivory — `--sz-bg`)
- **Elevated Surface:** `#FFFFFF` (`--sz-surface`)
- **Secondary Sage Surface:** `#F2F7F3` (`--sz-surface-2`)
- **Primary Brand Action:** `#155734` (Deep Forest Green — `--sz-moss`), hover `#0E3D24` (`--sz-moss-dark`)
- **Fresh Accent:** `#2D7A4D`, subtle hairline border `1px solid #E2EBE4` (`--sz-border`)
- **Semantic Status:** Safe (`#155734` / `#EBF5EF`), Attention (`#B45309` / `#FEF3C7`), Urgent (`#B91C1C` / `#FEE2E2`)

### Dark Control Tower (Network Operator)
- **Canvas:** `#09100C` (Obsidian Forest — `--sz-bg`)
- **Surface:** `#101B14` (`--sz-surface`), elevated `#16241B` (`--sz-surface-2`)
- **Emerald Accent:** `#34D399` (`--sz-moss`), restrained hairline border `#213428`

## 3. Component & Layout Restraint Rules
1. **No Nested Box Soup:** Avoid repeating identical white rounded boxes inside bordered boxes. Group related metrics via subtle divider lines, clean spacing, or calm `#F2F7F3` sage washes.
2. **Human-Readable Status Labels:** Translate raw enums (`OFFER_PENDING`, `ORDER_PENDING`, `DELIVERY_IN_PROGRESS`) into natural operational copy (`Offer Pending`, `Order Requested`, `Out for Delivery`).
3. **Structured Action Confirmation:** Keep complex actions (Partial quantity approval, Offer pricing, Dispute reporting, Storage chamber assignment, Crisis authorization) cleanly organized in focused drawers/panels rather than squeezing 4 inputs + 4 buttons on one inline row.
4. **Honest Provenance Tags:** Always preserve truthful data-origin pills (`LIVE`, `SEEDED`, `ESTIMATED`, `MODELED`, `SIMULATED`) without fabricating numbers.
5. **Lazy Performance Budget:** Split heavy chart (`recharts`), map (`leaflet`), QR, and flagship route bundles out of the initial `/` and `/farmer` entry chunk via `React.lazy`.

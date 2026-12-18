# Role Audit & Implementation Report — FPO / Aggregator & Commercial Buyer

**Routes Evaluated:** `/agg/listings`, `/agg/stock`, `/aggregator`, `/buyer`, `/matching`.

## Aggregator Findings & Fixes
- **PEI-P1-02 (`AggregatorStockPage.tsx`):** `My Stock & Sales` excluded `COLLECTED` lots (`status === 'IN_STOCK' || status === 'SOLD'`), leaving an empty state (`"0 in stock"`) immediately after collecting farmer produce. Fixed filter and metrics to include `COLLECTED` lots (`Collected · Ready`) with direct sale, storage, and transport booking actions (matching backend `record_listing_sale` support).
- **PEI-P2-03 (`AggregatorPage.tsx`):** Section 3 Buyer Offer composer squeezed unlabelled `₹/q` rate input into `w-28` (`240` visually truncated). Replaced with full-width labeled fields (`Consignment Lot`, `Commercial Buyer`, `Offer Rate (₹ / q)`), live gross value calculation (`remQ × rate`), and zero-remaining-qty guard disabling offers on fully allocated consignments.

## Commercial Buyer Findings & Verification
- Audited `BuyerPortalPage.tsx` across `BUY-DEMO-01` & `BUY-DEMO-02`: confirmed 3-tab procurement separation (`Wholesale Catalog & Demand Bench`, `Orders & Delivery Receipts`, `Procurement Ledger Feed`), procurement eligibility enforcement against already-allocated/delivered consignments, direct demand specification bench, and 100% pass across Playwright verification.

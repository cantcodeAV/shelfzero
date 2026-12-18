# ShelfZero — Milestone 2 Responsive, Localization & Accessibility Report

**Branch:** `shelfzero/platform-upgrade`  
**Audit Method:** Real Chrome headless Playwright checks + Python WCAG 2.1 sRGB contrast measurement on `frontend/src/index.css` tokens + direct visual screenshot inspection.

---

## 1. Measured Token Contrast Ratios (WCAG 2.1 Relative Luminance)

### Light Mode (`data-theme="light"`)
- `ink` (`15 28 20`) on `bg` (`248 247 242`): **16.36:1**
- `ink` (`15 28 20`) on `surface` (`255 255 255`): **17.55:1**
- `ink-muted` (`71 91 77`) on `bg` / `surface` / `soil-tint`: **6.82:1** / **7.31:1** / **6.51:1**
- `on-moss` (`255 255 255`) on `moss` (`19 78 46`): **9.74:1**
- `moss` (`19 78 46`) on `surface`: **9.74:1**; `moss-dark` on `moss-tint`: **11.59:1**
- `ochre` (`180 83 9`) on `surface` / `ochre-tint`: **5.02:1** / **4.71:1**
- `brick` (`185 28 28`) on `surface` / `brick-tint`: **6.47:1** / **5.91:1**
- `info` (`14 116 144`) on `surface` / `info-tint`: **5.36:1** / **5.15:1**

### Dark Mode (`data-theme="dark"`)
- `ink` (`240 247 242`) on `bg` (`7 13 10`) / `surface` (`12 21 16`): **18.01:1** / **17.07:1**
- `ink-muted` (`156 181 164`) on `bg` / `surface` / `soil-tint`: **8.93:1** / **8.46:1** / **7.90:1**
- `on-moss` (`7 13 10`) on `moss` (`52 211 153`): **10.20:1**
- `moss` (`52 211 153`) on `surface` / `moss-tint`: **9.66:1** / **7.79:1**
- `ochre` (`251 191 36`) on `surface` / `ochre-tint`: **11.13:1** / **9.33:1**
- `brick` (`248 113 113`) on `surface` / `brick-tint`: **6.72:1** / **6.03:1**
- `info` (`56 189 248`) on `surface` / `info-tint`: **8.67:1** / **6.69:1**

All measured token foreground/background combinations exceed **4.5:1** WCAG AA normal-text threshold (minimum measured pair is `ochre` on `ochre-tint` at `4.71:1` in light mode).

---

## 2. Responsive Matrix (`verify_m2_final.mjs`)

- **Operator `/command`:** `1920×1080`, `1440×900`, `1024×768`, `768×1024`, `430×932`, `390×844`, `360×800` — **`0` horizontal overflow**.
- **Farmer (`/farmer`, `/decisions`, `/storage`, `/dispatch`, `/passport`):** `1440×900` & `360×800` — **`0` horizontal overflow**; top header wordmark (`ShelfZero`) verified intact without truncation.
- **Aggregator (`/agg/listings`, `/agg/stock`, `/aggregator`), Buyer (`/buyer`, `/matching`), Storage (`/store/details`, `/store/bookings`), Transporter (`/transport/trips`, `/transport/bookings`):** `1440×900` & `360×800` — **`0` horizontal overflow**; long org header pill wrapping verified in `m2_final_transport_mobile_fixed.png`.

---

## 3. Localization & Keyboard Accessibility Checks

- **EN / MR / HI Localization:** Verified Devanagari (`U+0900..U+097F`) rendering across all 6 roles (`Farmer` HI/MR, `Aggregator` MR/HI, `Buyer` MR, `Storage` MR, `Transporter` MR, `Operator` MR) including `ProviderSidebar` after removing `data-no-translate="true"`. Added `:lang(mr), :lang(hi) { line-height: 1.62; }` in `frontend/src/index.css`.
- **Keyboard & Focus Indicators Verified:**
  - Global `2px solid rgb(var(--sz-focus))` outline on buttons, links, inputs, selects, textareas, `[role="tab"]`, and `[tabindex]` elements (`frontend/src/index.css`).
  - Sortable `DataTable` header button measured at **`44px`** vertical height, triggered via keyboard `Enter`, emitting polite announcement `"Sorted by Time, ascending"`.
  - `Switch Demo Account` modal opens and closes cleanly on keyboard `Escape` (`modalVisible: true`, `modalClosedEsc: true`).
  - `prefers-reduced-motion: reduce` CSS rule disables animations/transitions.
- **Honest Scope Limitation:** Automated keyboard, focus, semantic landmark, contrast, and DOM ARIA checks ran in headless Chromium; an interactive manual walkthrough using external desktop screen readers (**NVDA / JAWS / VoiceOver**) was **not** executed in this environment.

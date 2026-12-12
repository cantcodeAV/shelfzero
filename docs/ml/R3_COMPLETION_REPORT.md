# R3 — Tomato Ripeness & Maturity Vision (Completion Report)

Date: 2026-12-11 · Branch `main` (`3bbe452` + local R3 work) · Spec frozen before training: `ml_research/vision/R3_SPEC.json`.
All numbers below were produced by scripts in `ml_research/vision/`; raw outputs live in `C:/shelfzero_ml/r3/`.

## 0. Scope & Split Integrity
- **Dataset:** `V01` (`AGK619/tomato-ripeness-detection`, HF revision `95fdcbfbef973de386c5dfd1684a6e7d73ea9706`, 60,123 crops across 4 classes: `raw`, `half_ripe`, `ripe`, `rotten`).
- **Frozen grouped split:** `C:/shelfzero_ml/data/splits/V01_grouped_v2.jsonl`, reproduced bit-for-bit (`sha256: 6feaf2de96c08c8d343cb5ed395e1177079f27d720a65f820a291310f9919f47`):
  - `train`: 44,409 crops (`1,299` groups)
  - `val`: 7,900 crops (`281` groups; `rotten` = 67)
  - `test_in_domain`: 6,449 crops (`301` groups; `rotten` = 54)
  - `test_out_of_source` (`srt` tabletop post-harvest): 576 crops (`367` groups; 3 classes only: `raw` 199, `ripe` 165, `rotten` 212 — no `half_ripe` label).
- **Leakage tests:** `ml_research/tests/test_vision_leakage.py` passed (`2 passed`: 0 groups/MD5s cross splits; `srt` strictly isolated in `test_out_of_source`).

## 1. Results Summary (VAL, In-Domain Test, Out-of-Source `srt` Test)
Selection metric on `val`: **macro-F1**. Group-bootstrap 95% CIs (`1,000` group resamples) computed on `test_in_domain` and `test_out_of_source`.

| Model | VAL macro-F1 | VAL bal-acc | VAL rotten F1 | Test-ID macro-F1 | Test-ID bal-acc | Test-ID rotten F1 | Test-ID ECE | `srt` 3-cls macro-F1 | `srt` 3-cls bal-acc |
|---|---|---|---|---|---|---|---|---|---|
| `majority_class` | 0.1798 | 0.2500 | 0.0000 | 0.1788 | 0.2500 | 0.0000 | 0.4435 | 0.1712 | 0.3333 |
| `hsv_logistic(cw=None_C=0.1)` | 0.6732 | 0.6911 | 0.3200 | 0.6694 | 0.7273 | 0.2985 | 0.0127 | 0.4932 | 0.5877 |
| `frozen_mobilenetv3_probe(cw=None_C=0.1)` | 0.7752 | 0.8195 | 0.6171 | 0.7854 | 0.8289 | 0.6912 | 0.0529 | 0.5411 | 0.6521 |
| `mobilenetv3_large_100` (AMP) | 0.8625 | 0.8848 | 0.7808 | 0.8608 | 0.9031 | 0.7907 | 0.0118 | **0.5610** | 0.6690 |
| **`efficientnet_b0` (AMP, selected)** | **0.8793** | **0.8852** | **0.8467** | **0.8866** | **0.9094** | **0.8739** | **0.0133** | 0.5246 | 0.6397 |
| `convnext_nano` (AMP) | 0.8522 | 0.8807 | 0.7403 | 0.8756 | 0.9030 | 0.8525 | 0.0159 | 0.5467 | **0.6714** |

### Group-Bootstrap 95% CIs (`efficientnet_b0`)
- `test_in_domain` macro-F1: **0.8866** (95% CI `[0.8647, 0.9055]`) vs best baseline `0.7854` (`+0.1012`).
- `test_in_domain` `rotten` F1: **0.8739** (95% CI `[0.8108, 0.9248]`), exceeding the `0.40` pre-registered bar.
- `test_out_of_source` (`srt`, 3-class masked): **0.5246** (95% CI `[0.4945, 0.5497]`).

## 2. Training & Hardware Notes (RTX 4050 Laptop 6 GB)
- All three backbones trained for 8 epochs at `224x224` with `torch.autocast("cuda", dtype=torch.float16)` + `GradScaler`, geometric augmentations + mild brightness/contrast jitter (**no hue/saturation jitter**, preserving green/orange/red ripeness signal), and inverse-quartic-root class weights (`(N / n_c)^0.25`).
- `mobilenetv3_large_100` (batch 64): `1.55 GB` peak VRAM, `787.9s` total, best epoch `8`.
- `efficientnet_b0` (batch 64): `2.85 GB` peak VRAM, `1187.8s` total, best epoch `8`.
- `convnext_nano` (batch 32): `1.43 GB` peak VRAM, `1573.6s` total, best epoch `7`.

## 3. Exported Artifacts (`C:/shelfzero_ml/artifacts/vision/tomato-r3-v1/`)
- `model.safetensors` (`sha256: 415f7f1b688d8399ec3cc76a855fd5b991f16b0f034e74b38f98062a7a2d84e0`)
- `model.onnx` (`15.28 MB`, `sha256: b015e0539ccf32470f417cf09b3bd0e9ed9e81a32627a84b0b2d836a551ff54a`)
- ONNX CPU latency (`onnxruntime 1.32.0`, batch 1, 100 runs): **p50 `6.93 ms`**, **p95 `10.74 ms`** (well under the `50 ms` bar).
- PyTorch vs ONNX parity (10 random inputs): `argmax` match `True`, max softmax probability diff `0.0192` (legacy TorchScript ONNX exporter `dynamo=False` used because `onnxscript` is not installed).
- No pickle/joblib files used. No Ultralytics AGPL weights used.

## 4. Honest Limitations & Negative Findings
- **Out-of-source domain shift (`srt`):** All fine-tuned models drop from `0.86–0.89` macro-F1 in-domain to **`0.525–0.561`** on `srt` (post-harvest tabletop photos) — no meaningful improvement over the frozen MobileNetV3 linear probe (`0.5411`). `efficientnet_b0` scored highest in-domain (`0.8866`) while `mobilenetv3_large_100` generalized slightly better on `srt` (`0.5610`).
- **Farmer smartphone validity remains unproven:** `V01` contains no Indian farmer smartphone images (`V02` is still blocked by Mendeley HTTP 403; local consented pilot photos are not yet collected).
- **Thin `rotten` test count:** Only 54 `rotten` crops exist in `test_in_domain` (67 in `val`), reflected in the wider CI `[0.8108, 0.9248]`.
- **Crop-level only:** `V01` crops are pre-cropped single-tomato patches; full-scene tomato detection was not trained in R3 (deferred unless a permissive-licence detector is needed in R8).

## 5. Next Phase Readiness
- **Verification addendum (2026-12-12, DL-028):** an independent ONNX re-score reproduced test-in-domain macro-F1 **0.8868**. The `srt` 3-class confusion (rows = true raw/ripe/rotten) is `[[181,7,11],[0,165,0],[0,210,2]]`.
  - **210 of 212 rotten tomatoes are predicted `ripe`; out-of-source rotten F1 is 0.018.**
  - The model must **not** be used for rotten/spoilage triage on real photos. A `ripe` prediction is not evidence that a tomato is sound.
  - The API now returns `rotten_detection_usable: false`.
- R3 is **complete** with `efficientnet_b0` (`tomato-r3-v1`) promoted for **in-domain tomato ripeness classification** with an explicit **out-of-domain caveat** for farmer phone photos.
- **Next:** Await owner instruction for **R4 (Biology & shelf-life validation)** or **R5 (Thermal cold-room)** or **V03/V02** follow-ups.

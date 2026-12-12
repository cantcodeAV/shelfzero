# ShelfZero ML — Parallel Google Colab Notebooks (R4–R7)

These four notebooks let you run **R4, R5, R6, and R7 simultaneously** on Google Colab without touching app code or breaking frozen splits.

## Recommended Colab Runtimes
| Notebook | Phase | Runtime | Data Source |
|---|---|---|---|
| `R4_biology.ipynb` | R4 Biology & shelf-life validation | **CPU** (seconds/minutes) | Downloads `B01s` & `B02` from Zenodo via `acquire.py` |
| `R5_thermal.ipynb` | R5 Cold-room thermal forecasting | **CPU** (or T4) | Downloads `T01` from Zenodo via `acquire.py` |
| `R6_chronos2.ipynb` | R6 Chronos-2 market benchmark | **GPU (T4 / L4 / A100)** | Uses `shelfzero_ml_market_bundle.zip` from Google Drive |
| `R7_speech.ipynb` | R7 Marathi/Hindi speech & parser | **GPU (T4)** | Deterministic parser eval + optional gated `S01` (Colab Secret `HF_TOKEN`) |

## One-Time Google Drive Setup
1. Create a folder `MyDrive/shelfzero_ml/` in Google Drive.
2. Upload **`shelfzero_ml_market_bundle.zip`** (needed for `R6_chronos2.ipynb`) into `MyDrive/shelfzero_ml/`.
3. Upload **`shelfzero.bundle`** (or the `shelfzero/` repo folder) into `MyDrive/shelfzero_ml/`.
   - Never put API keys, `.env`, or GitHub tokens inside notebooks.
4. Open all 4 notebooks in separate Colab tabs and run them concurrently (R4 + R5 on CPU, R6 + R7 on GPU).
5. Each notebook writes its metrics & safe artifacts (`safetensors` / `json` / `csv`) to `/content/drive/MyDrive/shelfzero_ml/r{4,5,6,7}/`.
6. Once done, bring those output folders back to your local machine so we can verify results, write `R4–R7` completion reports, and update `ml_research/experiments/ledger.csv` before starting **R8**.

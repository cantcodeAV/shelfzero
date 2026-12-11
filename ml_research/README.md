# ml_research

Reproducible data acquisition, audit and experiment code for the ShelfZero ML enhancement (see `docs/ml/`).

- Raw data, extracted data, environments and model weights are **not** stored in Git. Set `SHELFZERO_ML_ROOT` (default `L:/shelfzero_ml`).
- Always run Python with `-I` against downloaded data (isolated mode).

| Path | Content |
|---|---|
| `scripts/acquire.py <IDs>` | Resumable, checksum-verified downloads from official Zenodo / Mendeley / HF (pinned revision) / Dryad endpoints |
| `scripts/audit_market.py <dir>` | CEDA CSV coverage, duplicate, gap and outlier audit |
| `scripts/audit_v01.py <extracted> <out>` | V01 integrity, MD5/dHash duplicates, group leakage |
| `scripts/make_splits_v01.py <records> <out>` | Deterministic grouped split (`V01_NEAR=2`) |
| `scripts/make_split_market.py <ceda_dir> <out>` | Frozen chronological market split spec |
| `scripts/build_manifest.py <spec> <out>` | Hash every dataset file into `datasets/manifest.json` |
| `scripts/gpu_smoke.py` | CUDA/AMP/LightGBM environment smoke test |
| `env/` | Resolved package locks and the smoke-test result |
| `splits/` | Split specs and summaries (full V01 split file lives under `$SHELFZERO_ML_ROOT/data/splits`) |
| `experiments/ledger.csv` | Experiment ledger |

Recreate the training environment:
```powershell
uv venv --python 3.12 L:\shelfzero_ml\envs\train
uv pip install --python L:\shelfzero_ml\envs\train\Scripts\python.exe -r ml_research\env\train.lock.txt --index-url https://download.pytorch.org/whl/cu128 --extra-index-url https://pypi.org/simple
```

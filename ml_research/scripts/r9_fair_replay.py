"""R9: Separate fair replay & end-to-end verification across R2-R8 artifacts (never D06 KPIs)."""
from __future__ import annotations

import json
import os
from pathlib import Path

import pandas as pd


def main() -> None:
    root = Path(os.environ.get("SHELFZERO_ML_ROOT", "C:/shelfzero_ml"))
    out_dir = root / "r9"
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Read verified R2 hypothetical standardized-cost replay (non-D06)
    r2_replay_csv = root / "r2" / "price" / "r2_replay_summary.csv"
    replay_rows = pd.read_csv(r2_replay_csv).to_dict(orient="records") if r2_replay_csv.exists() else []

    # 2. Verify all R4-R7 output summaries exist
    summaries = {}
    for phase, rel in [
        ("r4", "r4/r4_biology_summary.json"),
        ("r5", "r5/r5_thermal_metrics.json"),
        ("r6", "r6/r6_chronos_metrics.json"),
        ("r7", "r7/r7_parser_eval.json"),
    ]:
        p = root / rel
        summaries[phase] = json.loads(p.read_text(encoding="utf-8")) if p.exists() else None

    # 3. Verify R3 ONNX artifact end-to-end on a real test_in_domain crop
    r3_onnx = root / "artifacts" / "vision" / "tomato-r3-v1" / "model.onnx"
    r3_meta_p = root / "artifacts" / "vision" / "tomato-r3-v1" / "metadata.json"
    vision_smoke = {"ok": False}
    if r3_onnx.exists() and r3_meta_p.exists():
        import numpy as np
        import onnxruntime as ort
        from PIL import Image

        meta = json.loads(r3_meta_p.read_text(encoding="utf-8"))
        split_file = root / "data" / "splits" / "V01_grouped_v2.jsonl"
        sample_row = None
        for line in split_file.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            if row["kind"] == "crop" and row["split"] == "test_in_domain":
                sample_row = row
                break
        if sample_row:
            img_path = root / "data" / "extracted" / "V01" / sample_row["path"]
            with Image.open(img_path) as im:
                arr = np.asarray(im.convert("RGB").resize((224, 224)), dtype=np.float32) / 255.0
            mean = np.array(meta["normalization"]["mean"], dtype=np.float32)
            std = np.array(meta["normalization"]["std"], dtype=np.float32)
            arr = ((arr - mean) / std).transpose(2, 0, 1)[None, :, :, :]
            sess = ort.InferenceSession(str(r3_onnx), providers=["CPUExecutionProvider"])
            logits = sess.run(["logits"], {"image": arr})[0][0]
            pred_cls = meta["classes"][int(np.argmax(logits))]
            vision_smoke = {
                "ok": True,
                "true_label": sample_row["label"],
                "pred_label": pred_cls,
                "match": pred_cls == sample_row["label"],
            }

    out = {
        "r9_fair_replay": {
            "d06_fake_kpis_used": False,
            "r2_standardized_cost_replay": replay_rows,
        },
        "vision_onnx_smoke": vision_smoke,
        "phase_outputs_present": {k: v is not None for k, v in summaries.items()},
    }
    (out_dir / "r9_verification_report.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()

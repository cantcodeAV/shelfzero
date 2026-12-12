"""Export the VAL-selected R3 tomato maturity model to safetensors + ONNX with parity & latency checks."""
from __future__ import annotations

import hashlib
import json
import shutil
import sys
import time
from pathlib import Path

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np
import onnxruntime as ort
import timm
import torch
from safetensors.torch import load_file

from data import CLASSES, EXPECTED_SPLIT_SHA256, get_ml_root


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def main() -> None:
    tag = sys.argv[1] if len(sys.argv) > 1 else "tomato-r3-v1"
    root = get_ml_root()
    r3_dir = root / "r3"
    eval_report = json.loads((r3_dir / "r3_eval_report.json").read_text(encoding="utf-8"))
    best_name = eval_report["promotion_check"]["selected_by_val_macro_f1"]

    ckpt_src = r3_dir / "checkpoints" / f"{best_name}.safetensors"
    art_dir = root / "artifacts" / "vision" / tag
    art_dir.mkdir(parents=True, exist_ok=True)
    safetensors_dst = art_dir / "model.safetensors"
    shutil.copy2(ckpt_src, safetensors_dst)

    model = timm.create_model(best_name, pretrained=False, num_classes=len(CLASSES))
    model.load_state_dict(load_file(str(safetensors_dst), device="cpu"))
    model.eval()

    dummy = torch.randn(1, 3, 224, 224, dtype=torch.float32)
    onnx_dst = art_dir / "model.onnx"
    torch.onnx.export(
        model,
        dummy,
        str(onnx_dst),
        input_names=["image"],
        output_names=["logits"],
        dynamic_axes={"image": {0: "batch"}, "logits": {0: "batch"}},
        opset_version=17,
        dynamo=False,
    )

    with torch.no_grad():
        pt_out = model(dummy).numpy()

    sess = ort.InferenceSession(str(onnx_dst), providers=["CPUExecutionProvider"])
    ort_out = sess.run(["logits"], {"image": dummy.numpy()})[0]
    max_abs_diff = float(np.max(np.abs(pt_out - ort_out)))

    # CPU ONNX latency benchmark (batch=1, 100 runs after warmup)
    x_np = dummy.numpy()
    for _ in range(10):
        sess.run(["logits"], {"image": x_np})
    lat_ms = []
    for _ in range(100):
        t0 = time.perf_counter()
        sess.run(["logits"], {"image": x_np})
        lat_ms.append((time.perf_counter() - t0) * 1000.0)

    metadata = {
        "artifact_tag": tag,
        "backbone": best_name,
        "classes": CLASSES,
        "input_size": [3, 224, 224],
        "normalization": {"mean": [0.485, 0.456, 0.406], "std": [0.229, 0.224, 0.225]},
        "split_file": "V01_grouped_v2.jsonl",
        "split_sha256": EXPECTED_SPLIT_SHA256,
        "safetensors_sha256": sha256_file(safetensors_dst),
        "onnx_sha256": sha256_file(onnx_dst),
        "onnx_size_mb": round(onnx_dst.stat().st_size / (1024**2), 2),
        "onnx_pytorch_max_abs_diff": max_abs_diff,
        "onnx_cpu_latency_ms": {
            "p50": round(float(np.percentile(lat_ms, 50)), 2),
            "p95": round(float(np.percentile(lat_ms, 95)), 2),
            "mean": round(float(np.mean(lat_ms)), 2),
        },
        "promotion_check": eval_report["promotion_check"],
        "versions": {
            "torch": torch.__version__,
            "timm": timm.__version__,
            "onnxruntime": ort.__version__,
        },
        "dataset_attribution": "HF AGK619/tomato-ripeness-detection (rev 95fdcbfbef973de386c5dfd1684a6e7d73ea9706), CC BY 4.0 / source licences as declared on card; no Ultralytics AGPL weights used.",
    }
    (art_dir / "metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    main()

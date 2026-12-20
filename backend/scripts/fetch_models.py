"""Safe, idempotent downloader for ShelfZero speech ASR model weights (asr-r7-v2 / asr-r7-v1).

Reads expected SHA-256 checksums from the tracked metadata.json files, downloads to a
temporary .part file, verifies integrity, and atomically moves into place.

Environment variables:
  SHELFZERO_SKIP_MODEL_DOWNLOAD=1   Skip downloading entirely (useful in CI or constrained hosts)
  SHELFZERO_ASR_URL                 Direct HTTPS URL to asr-r7-v2/model.safetensors
  SHELFZERO_ASR_V1_URL              Optional direct HTTPS URL to asr-r7-v1/model.safetensors
  SHELFZERO_ASR_DIR                 Override target directory for asr-r7-v2 weights
  GITHUB_TOKEN                      Optional bearer token for private GitHub Release assets
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import urllib.request
from pathlib import Path
from typing import Optional

REPO_ROOT = Path(__file__).resolve().parents[2]
SPEECH_ARTIFACTS_DIR = REPO_ROOT / "ml_research" / "artifacts" / "speech"


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(8 * 1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def _expected_sha256(meta_path: Path) -> Optional[str]:
    if not meta_path.exists():
        return None
    data = json.loads(meta_path.read_text(encoding="utf-8"))
    val = data.get("model_safetensors_sha256")
    return str(val).strip().lower() if val else None


def _download_with_verify(url: str, dest: Path, expected_hash: Optional[str]) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")

    headers = {"User-Agent": "shelfzero-model-fetcher/1.0"}
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if token and "github.com" in url:
        headers["Authorization"] = f"Bearer {token}"
        headers["Accept"] = "application/octet-stream"

    req = urllib.request.Request(url, headers=headers)
    h = hashlib.sha256()
    total = 0
    print(f"Downloading {dest.parent.name}/{dest.name} from {url} ...")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp, tmp.open("wb") as out:
            while True:
                chunk = resp.read(8 * 1024 * 1024)
                if not chunk:
                    break
                h.update(chunk)
                out.write(chunk)
                total += len(chunk)
    except Exception:
        if tmp.exists():
            tmp.unlink()
        raise

    actual = h.hexdigest().lower()
    if expected_hash and actual != expected_hash:
        tmp.unlink(missing_ok=True)
        raise ValueError(
            f"SHA-256 mismatch for {dest}: expected {expected_hash}, got {actual}"
        )

    tmp.replace(dest)
    print(f"Saved {dest} ({total:,} bytes, sha256={actual})")


def ensure_model(tag: str, url_env: str, override_dir: Optional[Path] = None) -> bool:
    target_dir = override_dir or (SPEECH_ARTIFACTS_DIR / tag)
    weights = target_dir / "model.safetensors"
    meta_path = target_dir / "metadata.json"
    if not meta_path.exists():
        meta_path = SPEECH_ARTIFACTS_DIR / tag / "metadata.json"
    expected = _expected_sha256(meta_path)

    if weights.exists():
        actual = _sha256_file(weights).lower()
        if not expected or actual == expected:
            print(f"[OK] {tag}: {weights} already present and verified.")
            return True
        print(f"[WARN] {tag}: existing file hash mismatch ({actual}); re-downloading.")

    url = os.environ.get(url_env, "").strip()
    if not url:
        print(
            f"[SKIP] {tag}: {weights} missing and {url_env} is not set. "
            "Marathi/Hindi voice transcription will fall back to openai-whisper."
        )
        return False

    _download_with_verify(url, weights, expected)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch ShelfZero ASR model weights.")
    parser.add_argument(
        "--include-v1",
        action="store_true",
        help="Also fetch fallback asr-r7-v1 weights if SHELFZERO_ASR_V1_URL is set.",
    )
    args = parser.parse_args()

    if os.environ.get("SHELFZERO_SKIP_MODEL_DOWNLOAD", "0").strip().lower() in (
        "1",
        "true",
        "yes",
    ):
        print("[SKIP] SHELFZERO_SKIP_MODEL_DOWNLOAD is enabled.")
        return 0

    override_v2 = os.environ.get("SHELFZERO_ASR_DIR", "").strip()
    ok = ensure_model(
        "asr-r7-v2",
        "SHELFZERO_ASR_URL",
        override_dir=Path(override_v2) if override_v2 else None,
    )
    if args.include_v1:
        ensure_model("asr-r7-v1", "SHELFZERO_ASR_V1_URL")

    return 0 if ok or not os.environ.get("SHELFZERO_ASR_URL", "").strip() else 1


if __name__ == "__main__":
    sys.exit(main())

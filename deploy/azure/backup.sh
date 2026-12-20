#!/usr/bin/env bash
# Copies the databases to /var/lib/shelfzero/backups and keeps one copy for each weekday.
set -euo pipefail
cd "$(dirname "$0")"
sudo docker compose exec -T api python - <<'PY'
import os, sqlite3, time
from pathlib import Path

out = Path("/data/backups")
out.mkdir(exist_ok=True)
for src in Path("/data").glob("*.db"):
    tmp = out / f"{src.stem}.new"
    tmp.unlink(missing_ok=True)
    a, b = sqlite3.connect(src, timeout=30), sqlite3.connect(tmp)
    a.backup(b)  # a whole copy, even while the app is writing
    ok = b.execute("PRAGMA quick_check").fetchone()[0] == "ok"
    a.close(); b.close()
    if not ok:
        raise SystemExit(f"{src} is damaged; kept the older copies")
    dest = out / f"{src.stem}-{time.strftime('%a')}.db"
    os.replace(tmp, dest)
    print("Saved", dest)
PY

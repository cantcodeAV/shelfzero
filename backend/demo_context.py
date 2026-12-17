"""Context isolation helpers for routing Demo Mode requests to a dedicated SQLite database."""
from __future__ import annotations

import os
from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path
from typing import Iterator

_USE_DEMO_DB: ContextVar[bool] = ContextVar("shelfzero_use_demo_db", default=False)


def is_demo_db_active() -> bool:
    return bool(_USE_DEMO_DB.get())


@contextmanager
def use_demo_db(active: bool = True) -> Iterator[None]:
    token = _USE_DEMO_DB.set(bool(active))
    try:
        yield
    finally:
        _USE_DEMO_DB.reset(token)


def resolve_demo_db_path(base_db_path: Path) -> Path:
    explicit = os.environ.get("SHELFZERO_DEMO_DB_PATH", "").strip()
    if explicit:
        return Path(explicit)
    return base_db_path.with_name("shelfzero_demo.db")

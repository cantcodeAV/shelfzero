from __future__ import annotations

import os
import shutil
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

PROD_DB_PATH = (BACKEND_DIR / "data" / "shelfzero.db").resolve()
_TEST_TMP_DIR = Path(tempfile.mkdtemp(prefix="shelfzero_pytest_db_"))
_TEST_DB_PATH = (_TEST_TMP_DIR / "shelfzero_test.db").resolve()
_TEST_DEMO_DB_PATH = (_TEST_TMP_DIR / "shelfzero_demo_test.db").resolve()
_TEST_SECRET_PATH = (_TEST_TMP_DIR / ".test_auth_secret.json").resolve()

# Set BEFORE any test module imports db_store, workflow_store, auth_service, state, or main
os.environ["SHELFZERO_DB_PATH"] = str(_TEST_DB_PATH)
os.environ["SHELFZERO_DEMO_DB_PATH"] = str(_TEST_DEMO_DB_PATH)
os.environ["SHELFZERO_AUTH_SECRET_PATH"] = str(_TEST_SECRET_PATH)

import auth_service  # noqa: E402
import db_store  # noqa: E402
import workflow_store  # noqa: E402

db_store.DB_PATH = _TEST_DB_PATH
workflow_store.DB_PATH = _TEST_DB_PATH
auth_service.AUTH_SECRET_PATH = _TEST_SECRET_PATH


@pytest.fixture(scope="session", autouse=True)
def _verify_isolated_test_database():
    """Guarantee all tests run against an ephemeral SQLite DB and never touch real shelfzero.db."""
    assert db_store.DB_PATH.resolve() == _TEST_DB_PATH
    assert workflow_store.DB_PATH.resolve() == _TEST_DB_PATH
    assert db_store.DB_PATH.resolve() != PROD_DB_PATH
    assert workflow_store.DB_PATH.resolve() != PROD_DB_PATH
    yield
    shutil.rmtree(_TEST_TMP_DIR, ignore_errors=True)

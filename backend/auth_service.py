"""Encrypted farmer authentication supporting Supabase Auth (+ PostgREST) with scrypt+HMAC local SQLite fallback."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

_DEFAULT_AUTH_SECRET_PATH = Path(__file__).resolve().parent / "data" / ".auth_secret.json"
AUTH_SECRET_PATH = (
    Path(os.environ["SHELFZERO_AUTH_SECRET_PATH"])
    if os.environ.get("SHELFZERO_AUTH_SECRET_PATH")
    else _DEFAULT_AUTH_SECRET_PATH
)
TOKEN_TTL_SECONDS = 7 * 24 * 3600
_SCRYPT_N = 16384
_SCRYPT_R = 8
_SCRYPT_P = 1

# Short-lived in-memory cache of verified Supabase tokens: sha256(token) -> (expires_monotonic, user_dict)
_SUPABASE_TOKEN_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}


def _supabase_url() -> str:
    return os.environ.get("SUPABASE_URL", "").strip().rstrip("/")


def _supabase_anon_key() -> str:
    return os.environ.get("SUPABASE_ANON_KEY", "").strip()


def _supabase_service_key() -> str:
    return os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()


def is_supabase_configured() -> bool:
    if "PYTEST_CURRENT_TEST" in os.environ:
        return False
    url = _supabase_url()
    key = _supabase_anon_key()
    return bool(url and key and "YOUR_PROJECT_REF" not in url and "YOUR_SUPABASE" not in key)


def auth_provider_name() -> str:
    return "supabase" if is_supabase_configured() else "local_sqlite"


def is_demo_mode_enabled() -> bool:
    """Explicit opt-in flag required for passwordless demo / guest session endpoints."""
    return os.environ.get("SHELFZERO_DEMO_MODE", "0").strip().lower() in ("1", "true", "yes")


def _get_signing_secret() -> bytes:
    env_secret = os.environ.get("SHELFZERO_AUTH_SECRET", "").strip()
    if env_secret:
        return env_secret.encode("utf-8")
    if AUTH_SECRET_PATH.exists():
        try:
            data = json.loads(AUTH_SECRET_PATH.read_text(encoding="utf-8"))
            if isinstance(data.get("secret"), str) and len(data["secret"]) >= 32:
                return data["secret"].encode("utf-8")
        except Exception:
            pass
    AUTH_SECRET_PATH.parent.mkdir(parents=True, exist_ok=True)
    generated = secrets.token_hex(32)
    AUTH_SECRET_PATH.write_text(json.dumps({"secret": generated}), encoding="utf-8")
    return generated.encode("utf-8")


def hash_password(password: str) -> str:
    """Hash a password using salted scrypt (memory-hard KDF)."""
    salt = os.urandom(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=32,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    hash_b64 = base64.b64encode(derived).decode("ascii")
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt_b64}${hash_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Constant-time verification against a salted scrypt hash."""
    try:
        parts = stored_hash.split("$")
        if len(parts) != 6 or parts[0] != "scrypt":
            return False
        n, r, p = int(parts[1]), int(parts[2]), int(parts[3])
        salt = base64.b64decode(parts[4].encode("ascii"))
        expected = base64.b64decode(parts[5].encode("ascii"))
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=n,
            r=r,
            p=p,
            dklen=len(expected),
        )
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    pad = "=" * ((4 - len(encoded) % 4) % 4)
    return base64.urlsafe_b64decode((encoded + pad).encode("ascii"))


_ALLOWED_ROLES = {"farmer", "aggregator", "buyer", "storage", "transport", "operator"}

DEMO_ROLE_PROFILES: Dict[str, Dict[str, str]] = {
    "farmer": {
        "farmer_id": "FRM-DEMO-01",
        "farmer_name": "Ramesh Patil (Demo)",
        "village": "Pimpalgaon Baswant",
        "email": "farmer.demo1@shelfzero.local",
        "role": "farmer",
        "org_id": "FRM-DEMO-01",
    },
    "aggregator": {
        "farmer_id": "AGG-DEMO-01",
        "farmer_name": "Sahyadri FPO Collective",
        "village": "Pimpalgaon Baswant",
        "email": "aggregator.demo1@shelfzero.local",
        "role": "aggregator",
        "org_id": "AGG-DEMO-01",
    },
    "buyer": {
        "farmer_id": "BUY-DEMO-01",
        "farmer_name": "Pune FreshMart & Hospitality",
        "village": "Pune",
        "email": "buyer.demo1@shelfzero.local",
        "role": "buyer",
        "org_id": "BUY-DEMO-01",
    },
    "storage": {
        "farmer_id": "HUB-DEMO-01",
        "farmer_name": "Pimpalgaon Cool & Evaporative Hub",
        "village": "Niphad",
        "email": "storage.demo1@shelfzero.local",
        "role": "storage",
        "org_id": "HUB-DEMO-01",
    },
    "transport": {
        "farmer_id": "TRN-DEMO-01",
        "farmer_name": "Sahyadri Reefer Freight",
        "village": "Nashik",
        "email": "transporter.demo1@shelfzero.local",
        "role": "transport",
        "org_id": "TRN-DEMO-01",
    },
    "operator": {
        "farmer_id": "OPR-DEMO-01",
        "farmer_name": "Ananya Kulkarni (Corridor Lead)",
        "village": "Nashik",
        "email": "operator.demo1@shelfzero.local",
        "role": "operator",
        "org_id": "OPR-DEMO-01",
    },
}


def is_demo_password_configured() -> bool:
    return bool(os.environ.get("SHELFZERO_DEMO_ACCOUNT_PASSWORD", "").strip())


def issue_local_token(farmer: Dict[str, Any], ttl_seconds: int = TOKEN_TTL_SECONDS) -> str:
    """Create a signed HS256 JWT token carrying verified role and org claims."""
    now = int(time.time())
    role = str(farmer.get("role") or "farmer").strip().lower()
    if role not in _ALLOWED_ROLES:
        role = "farmer"
    sub_id = str(farmer["farmer_id"])
    org_id = str(farmer.get("org_id") or sub_id)
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": sub_id,
        "email": farmer.get("email", ""),
        "farmer_name": farmer.get("farmer_name", ""),
        "village": farmer.get("village", ""),
        "role": role,
        "org_id": org_id,
        "is_demo": bool(farmer.get("is_demo", False)),
        "provider": str(farmer.get("provider") or "local_sqlite"),
        "iat": now,
        "exp": now + ttl_seconds,
    }
    signing_input = (
        f"{_b64url_encode(json.dumps(header, separators=(',', ':')).encode('utf-8'))}."
        f"{_b64url_encode(json.dumps(payload, separators=(',', ':')).encode('utf-8'))}"
    )
    sig = hmac.new(_get_signing_secret(), signing_input.encode("ascii"), hashlib.sha256).digest()
    return f"{signing_input}.{_b64url_encode(sig)}"


def issue_demo_token(role: str, org_id: str = "") -> Dict[str, Any]:
    """Mint a server-signed demo JWT ONLY when SHELFZERO_DEMO_MODE is explicitly enabled."""
    if not is_demo_mode_enabled():
        raise PermissionError("Demo access is disabled (set SHELFZERO_DEMO_MODE=1 to enable demo mode).")
    clean_role = role.strip().lower()
    if clean_role not in _ALLOWED_ROLES:
        raise ValueError(f"Unsupported demo role '{role}'.")
    base = dict(DEMO_ROLE_PROFILES[clean_role])
    clean_org = org_id.strip()
    if clean_org:
        from db_store import get_farmer

        existing = get_farmer(clean_org)
        if existing:
            existing_role = str(existing.get("role") or "farmer").strip().lower()
            if clean_role == existing_role or clean_role == "farmer":
                base["farmer_id"] = str(existing["farmer_id"])
                base["farmer_name"] = str(existing.get("farmer_name") or base["farmer_name"])
                base["village"] = str(existing.get("village") or base.get("village") or "")
                base["email"] = str(existing.get("email") or base.get("email") or "")
                base["org_id"] = str(existing.get("org_id") or existing["farmer_id"])
                clean_role = existing_role if existing_role in _ALLOWED_ROLES else clean_role
                base["role"] = clean_role
            else:
                base["org_id"] = clean_org
                base["farmer_id"] = clean_org
        else:
            base["org_id"] = clean_org
            base["farmer_id"] = clean_org
    base["is_demo"] = True
    base["provider"] = "demo_session"
    token = issue_local_token(base)
    return {**base, "access_token": token, "requires_email_confirmation": False}


def issue_demo_continue_token() -> Dict[str, Any]:
    """Issue a signed demo JWT strictly for the primary farmer demo identity (farmer.demo1@shelfzero.local)."""
    return issue_demo_token("farmer", "FRM-DEMO-01")


def verify_local_token(token: str) -> Optional[Dict[str, Any]]:
    """Validate an HS256 JWT token signature & expiry without trusting client headers."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        signing_input = f"{parts[0]}.{parts[1]}"
        expected_sig = hmac.new(
            _get_signing_secret(), signing_input.encode("ascii"), hashlib.sha256
        ).digest()
        actual_sig = _b64url_decode(parts[2])
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        farmer_id = str(payload.get("sub", "")).strip()
        if not farmer_id:
            return None
        raw_role = str(payload.get("role") or "farmer").strip().lower()
        role = raw_role if raw_role in _ALLOWED_ROLES else "farmer"
        is_demo = bool(payload.get("is_demo", False))
        if is_demo and not is_demo_mode_enabled():
            return None
        return {
            "farmer_id": farmer_id,
            "email": str(payload.get("email", "")),
            "farmer_name": str(payload.get("farmer_name", "")),
            "village": str(payload.get("village", "")),
            "role": role,
            "org_id": str(payload.get("org_id") or farmer_id),
            "is_demo": is_demo,
            "provider": str(payload.get("provider") or "local_sqlite"),
        }
    except Exception:
        return None


def _supabase_headers(bearer: Optional[str] = None, use_service: bool = False) -> Dict[str, str]:
    api_key = _supabase_service_key() if (use_service and _supabase_service_key()) else _supabase_anon_key()
    headers = {
        "apikey": api_key,
        "Content-Type": "application/json",
    }
    if bearer:
        headers["Authorization"] = f"Bearer {bearer}"
    elif use_service and _supabase_service_key():
        headers["Authorization"] = f"Bearer {_supabase_service_key()}"
    return headers


def supabase_register(
    email: str, password: str, farmer_name: str, village: str = ""
) -> Dict[str, Any]:
    """Register farmer via Supabase Auth (/auth/v1/signup) & create farmer_profiles row."""
    url = _supabase_url()
    with httpx.Client(timeout=12.0) as client:
        resp = client.post(
            f"{url}/auth/v1/signup",
            headers=_supabase_headers(),
            json={
                "email": email,
                "password": password,
                "data": {"farmer_name": farmer_name, "village": village},
            },
        )
        body = resp.json() if resp.content else {}
        if resp.status_code >= 400:
            msg = body.get("msg") or body.get("error_description") or body.get("message") or "Supabase signup failed"
            raise ValueError(str(msg))

        user = body.get("user") or (body if body.get("id") else {})
        access_token = body.get("access_token")
        uid = user.get("id")
        if not uid:
            raise ValueError("Supabase signup did not return a user ID")
        if isinstance(user.get("identities"), list) and len(user["identities"]) == 0:
            raise ValueError("An account with this email already exists.")
        if not access_token:
            return {
                "requires_email_confirmation": True,
                "email": email,
                "farmer_name": farmer_name,
                "village": village,
                "provider": "supabase",
            }

        profile = _supabase_upsert_profile(
            client=client,
            uid=uid,
            email=email,
            farmer_name=farmer_name,
            village=village,
            access_token=access_token,
        )
        enriched = _cache_supabase_user(access_token, profile)
        return {
            **enriched,
            "access_token": access_token,
            "requires_email_confirmation": False,
        }


def supabase_login(email: str, password: str) -> Dict[str, Any]:
    """Authenticate farmer via Supabase Auth (/auth/v1/token?grant_type=password)."""
    url = _supabase_url()
    with httpx.Client(timeout=12.0) as client:
        resp = client.post(
            f"{url}/auth/v1/token?grant_type=password",
            headers=_supabase_headers(),
            json={"email": email, "password": password},
        )
        body = resp.json() if resp.content else {}
        if resp.status_code >= 400:
            msg = body.get("error_description") or body.get("msg") or "Invalid email or password"
            raise PermissionError(str(msg))

        access_token = body.get("access_token")
        user = body.get("user") or {}
        uid = user.get("id")
        if not access_token or not uid:
            raise PermissionError("Supabase did not issue an access token")

        meta = user.get("user_metadata") or {}
        profile = _supabase_get_or_create_profile(
            client=client,
            uid=uid,
            email=str(user.get("email") or email),
            farmer_name=str(meta.get("farmer_name") or email.split("@")[0]),
            village=str(meta.get("village") or ""),
            access_token=access_token,
        )
        enriched = _cache_supabase_user(access_token, profile)
        return {
            **enriched,
            "access_token": access_token,
            "requires_email_confirmation": False,
        }


def _supabase_upsert_profile(
    client: httpx.Client,
    uid: str,
    email: str,
    farmer_name: str,
    village: str,
    access_token: str,
) -> Dict[str, Any]:
    url = _supabase_url()
    headers = {
        **_supabase_headers(bearer=access_token),
        "Prefer": "resolution=merge-duplicates,return=representation",
    }
    resp = client.post(
        f"{url}/rest/v1/farmer_profiles",
        headers=headers,
        json={
            "id": uid,
            "farmer_name": farmer_name,
            "email": email,
            "village": village,
        },
    )
    if resp.status_code >= 400:
        raise RuntimeError(
            f"Supabase farmer_profiles insert failed ({resp.status_code}). "
            "Ensure database/supabase_farmer_auth.sql has been executed in Supabase SQL Editor."
        )
    rows = resp.json()
    row = rows[0] if isinstance(rows, list) and rows else rows
    return {
        "uid": row.get("id", uid),
        "farmer_id": row["farmer_id"],
        "farmer_name": row["farmer_name"],
        "email": row["email"],
        "village": row.get("village", ""),
    }


def _supabase_get_or_create_profile(
    client: httpx.Client,
    uid: str,
    email: str,
    farmer_name: str,
    village: str,
    access_token: str,
) -> Dict[str, Any]:
    url = _supabase_url()
    resp = client.get(
        f"{url}/rest/v1/farmer_profiles?id=eq.{uid}&select=id,farmer_id,farmer_name,email,village",
        headers=_supabase_headers(bearer=access_token),
    )
    if resp.status_code < 400:
        rows = resp.json()
        if isinstance(rows, list) and rows:
            row = rows[0]
            return {
                "uid": row.get("id", uid),
                "farmer_id": row["farmer_id"],
                "farmer_name": row["farmer_name"],
                "email": row["email"],
                "village": row.get("village", ""),
            }
    return _supabase_upsert_profile(client, uid, email, farmer_name, village, access_token)


def _enrich_supabase_profile(profile: Dict[str, Any]) -> Dict[str, Any]:
    fid = str(profile.get("farmer_id") or "")
    return {
        **profile,
        "role": str(profile.get("role") or "farmer"),
        "org_id": str(profile.get("org_id") or fid),
        "is_demo": False,
        "provider": "supabase",
    }


def _cache_supabase_user(token: str, profile: Dict[str, Any]) -> Dict[str, Any]:
    key = hashlib.sha256(token.encode("utf-8")).hexdigest()
    enriched = _enrich_supabase_profile(profile)
    _SUPABASE_TOKEN_CACHE[key] = (time.monotonic() + 60.0, enriched)
    return enriched


def verify_supabase_token(token: str) -> Optional[Dict[str, Any]]:
    key = hashlib.sha256(token.encode("utf-8")).hexdigest()
    cached = _SUPABASE_TOKEN_CACHE.get(key)
    if cached and cached[0] > time.monotonic():
        return _enrich_supabase_profile(cached[1])

    url = _supabase_url()
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.get(
                f"{url}/auth/v1/user",
                headers=_supabase_headers(bearer=token),
            )
            if resp.status_code >= 400:
                return None
            user = resp.json()
            uid = user.get("id")
            if not uid:
                return None
            meta = user.get("user_metadata") or {}
            profile = _supabase_get_or_create_profile(
                client=client,
                uid=uid,
                email=str(user.get("email") or ""),
                farmer_name=str(meta.get("farmer_name") or "Farmer"),
                village=str(meta.get("village") or ""),
                access_token=token,
            )
            return _cache_supabase_user(token, profile)
    except Exception:
        return None

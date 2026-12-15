import hashlib
import hmac
import secrets
import threading
import time

from app.db.app_store import SessionLocal
from app.models import AppSetting

UNLOCK_MINUTES = 30
MAX_FAILS = 5
FAIL_WINDOW = 60

_tokens: dict[str, float] = {}
_fails: list[float] = []
_lock = threading.Lock()


class AuthError(Exception):
    def __init__(self, message: str, kind: str = "auth"):
        super().__init__(message)
        self.message = message
        self.kind = kind


def _hash(password: str, salt: bytes) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 200_000).hex()


def _stored() -> tuple[bytes, str] | None:
    with SessionLocal() as s:
        row = s.get(AppSetting, "write_password")
        if not row or ":" not in row.value:
            return None
        salt, digest = row.value.split(":", 1)
        return bytes.fromhex(salt), digest


def password_set() -> bool:
    return _stored() is not None


def _check(password: str) -> bool:
    stored = _stored()
    if not stored:
        return False
    salt, digest = stored
    return hmac.compare_digest(_hash(password, salt), digest)


def _throttle() -> None:
    now = time.time()
    with _lock:
        _fails[:] = [t for t in _fails if now - t < FAIL_WINDOW]
        if len(_fails) >= MAX_FAILS:
            raise AuthError("Too many wrong passwords. Wait a minute and try again", kind="throttled")


def _fail() -> None:
    with _lock:
        _fails.append(time.time())


def set_password(new: str, current: str | None = None) -> None:
    if len(new) < 4:
        raise AuthError("The password must be at least 4 characters", kind="weak")
    if password_set():
        _throttle()
        if not current or not _check(current):
            _fail()
            raise AuthError("The current password is wrong", kind="wrong")
    salt = secrets.token_bytes(16)
    with SessionLocal() as s:
        row = s.get(AppSetting, "write_password")
        value = f"{salt.hex()}:{_hash(new, salt)}"
        if row:
            row.value = value
        else:
            s.add(AppSetting(key="write_password", value=value))
        s.commit()
    with _lock:
        _tokens.clear()


def unlock(password: str) -> tuple[str, float]:
    if not password_set():
        raise AuthError("Create a Write mode password first", kind="no_password")
    _throttle()
    if not _check(password):
        _fail()
        raise AuthError("Wrong password", kind="wrong")
    token = secrets.token_urlsafe(32)
    expires = time.time() + UNLOCK_MINUTES * 60
    with _lock:
        _tokens[token] = expires
    return token, expires


def valid(token: str | None) -> bool:
    if not token:
        return False
    with _lock:
        expires = _tokens.get(token)
        if expires is None:
            return False
        if expires < time.time():
            _tokens.pop(token, None)
            return False
        return True


def expires_at(token: str | None) -> float | None:
    with _lock:
        return _tokens.get(token or "")


def lock(token: str | None) -> None:
    with _lock:
        _tokens.pop(token or "", None)

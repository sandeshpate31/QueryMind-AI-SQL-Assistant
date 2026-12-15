from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.db.app_store import SessionLocal
from app.models import AppSetting

def _bool(v) -> bool:
    if isinstance(v, bool):
        return v
    return str(v).strip().lower() in ("1", "true", "yes", "on")


EDITABLE = {
    "ollama_model": str,
    "max_rows": int,
    "query_timeout_seconds": int,
    "write_mode": _bool,
    "active_database": str,
}

DEFAULTS = {
    "write_mode": False,
    "active_database": "",
}

LIMITS = {
    "max_rows": (10, 10000),
    "query_timeout_seconds": (1, 120),
}


def get(key: str):
    try:
        with SessionLocal() as s:
            row = s.get(AppSetting, key)
            if row is not None:
                return EDITABLE[key](row.value)
    except (KeyError, ValueError, SQLAlchemyError):
        pass
    if key in DEFAULTS:
        return DEFAULTS[key]
    return getattr(settings, key)


def set_many(values: dict) -> dict:
    with SessionLocal() as s:
        for key, value in values.items():
            if key not in EDITABLE or value is None:
                continue
            value = EDITABLE[key](value)
            if key in LIMITS:
                lo, hi = LIMITS[key]
                value = max(lo, min(hi, value))
            row = s.get(AppSetting, key)
            if row:
                row.value = str(value)
            else:
                s.add(AppSetting(key=key, value=str(value)))
        s.commit()
    return current()


def current() -> dict:
    return {key: get(key) for key in EDITABLE}


def model() -> str:
    return get("ollama_model")

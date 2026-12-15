from fastapi import APIRouter, Header

from app.config import settings
from app.db.target import ping
from app.services import ollama_service, write_auth

router = APIRouter(tags=["health"])


@router.get("/health")
def health(x_write_token: str | None = Header(default=None)):
    db = ping()
    ai = ollama_service.status()
    return {
        "status": "ok" if db["connected"] and ai["online"] and ai["model_available"] else "degraded",
        "workspace": settings.workspace_name,
        "write_mode": write_auth.valid(x_write_token),
        "database": db,
        "ollama": ai,
    }


@router.get("/health/database")
def database_health():
    return ping()


@router.get("/health/ollama")
def ollama_health():
    return ollama_service.status()

from fastapi import APIRouter, HTTPException

from app.config import settings
from app.db.target import database_info, write_configured
from app.schemas.requests import SettingsUpdate
from app.services import ollama_service, settings_service

router = APIRouter(prefix="/settings", tags=["settings"])


def _view() -> dict:
    return {
        **settings_service.current(),
        "ollama_host": settings.ollama_host,
        "default_model": settings.ollama_model,
        "read_only": True,
        "writer_configured": write_configured(),
        "workspace_name": settings.workspace_name,
        "database": database_info(),
    }


@router.get("")
def get_settings():
    return _view()


@router.put("")
def update_settings(body: SettingsUpdate):
    values = body.model_dump(exclude_none=True)
    if "ollama_model" in values:
        status = ollama_service.status()
        names = {m["name"] for m in status["models"]}
        model = values["ollama_model"].strip()
        if status["online"] and model not in names and f"{model}:latest" not in names:
            raise HTTPException(400, f"Model '{model}' is not installed in Ollama. Run: ollama pull {model}")
        values["ollama_model"] = model
    values.pop("write_mode", None)
    settings_service.set_many(values)
    return _view()

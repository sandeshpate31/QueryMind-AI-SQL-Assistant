import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app.schemas.requests import ExplainRequest, FixRequest, GenerateRequest
from app.services import ai_service, ollama_service

router = APIRouter(prefix="/ai", tags=["ai"])


def _schema_guard():
    try:
        ai_service.schema_service.get_schema()
    except Exception:
        raise HTTPException(503, "Could not read the database schema. Check the database connection")


@router.post("/generate")
def generate(body: GenerateRequest):
    _schema_guard()
    result = ai_service.generate(body.question)
    if result.get("type") == "error":
        raise HTTPException(503 if result.get("kind") in ("offline", "model_missing") else 502, result["message"])
    return result


@router.post("/generate/stream")
def generate_stream(body: GenerateRequest):
    _schema_guard()

    def events():
        try:
            for event in ai_service.generate_stream(body.question):
                yield json.dumps(event) + "\n"
        except Exception:
            yield json.dumps({"type": "error", "kind": "server", "message": "Something went wrong while generating SQL"}) + "\n"

    return StreamingResponse(events(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.post("/explain")
def explain(body: ExplainRequest):
    return ai_service.explain(body.question or "", body.sql)


@router.post("/fix")
def fix(body: FixRequest):
    _schema_guard()
    result = ai_service.fix(body.question or "", body.sql, body.error)
    if not result["ok"]:
        raise HTTPException(503 if result.get("kind") in ("offline", "model_missing") else 502, result["error"])
    return result


@router.get("/models")
def models():
    status = ollama_service.status()
    if not status["online"]:
        raise HTTPException(503, status["error"])
    return {"active": status["model"], "models": status["models"]}

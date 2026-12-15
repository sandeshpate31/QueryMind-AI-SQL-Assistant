import json
import logging
from typing import Literal

from fastapi import APIRouter, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.services import chat_service, schema_service

router = APIRouter(prefix="/chat", tags=["chat"])
log = logging.getLogger("querymind")


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(default="", max_length=20000)
    sql: str | None = Field(default=None, max_length=20000)
    note: str | None = Field(default=None, max_length=2000)
    kind: str | None = Field(default=None, max_length=20)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    history: list[Turn] = Field(default_factory=list, max_length=40)
    language: Literal["auto", "en", "hi", "hinglish"] = "auto"


@router.post("/stream")
def chat(body: ChatRequest, x_write_token: str | None = Header(default=None)):
    try:
        schema_service.get_schema()
    except Exception:
        raise HTTPException(503, "Could not read the database schema. Check the database connection")

    def events():
        try:
            for event in chat_service.chat_stream(body.message, [t.model_dump() for t in body.history],
                                                  None if body.language == "auto" else body.language, x_write_token):
                yield json.dumps(event, ensure_ascii=False) + "\n"
        except Exception:
            log.exception("chat failed")
            yield json.dumps({"type": "error", "kind": "server", "message": "Something went wrong. Please try again"}) + "\n"

    return StreamingResponse(events(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

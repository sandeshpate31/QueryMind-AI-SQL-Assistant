from typing import Literal

from pydantic import BaseModel, Field


class GenerateRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


class ExplainRequest(BaseModel):
    sql: str = Field(min_length=1, max_length=20000)
    question: str | None = Field(default=None, max_length=1000)


class FixRequest(BaseModel):
    sql: str = Field(min_length=1, max_length=20000)
    error: str = Field(min_length=1, max_length=2000)
    question: str | None = Field(default=None, max_length=1000)


class SqlRequest(BaseModel):
    sql: str = Field(min_length=1, max_length=20000)


class ExecuteRequest(BaseModel):
    sql: str = Field(min_length=1, max_length=20000)
    question: str | None = Field(default=None, max_length=1000)
    source: Literal["ai", "manual", "history"] = "manual"


class SettingsUpdate(BaseModel):
    ollama_model: str | None = Field(default=None, max_length=80)
    max_rows: int | None = None
    query_timeout_seconds: int | None = None
    write_mode: bool | None = None

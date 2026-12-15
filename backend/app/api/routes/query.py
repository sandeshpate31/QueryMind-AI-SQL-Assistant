from fastapi import APIRouter

from app.db.app_store import SessionLocal
from app.models import QueryHistory
from app.schemas.requests import ExecuteRequest, SqlRequest
from app.services import query_executor, schema_service, settings_service, sql_validator

router = APIRouter(prefix="/query", tags=["query"])


def _known_tables():
    try:
        return schema_service.table_names()
    except Exception:
        return None


def _save(body: ExecuteRequest, status: str, tables: list[str], row_count=None, ms=None, error=None) -> int | None:
    try:
        with SessionLocal() as s:
            entry = QueryHistory(
                question=body.question,
                sql=body.sql.strip(),
                status=status,
                source=body.source,
                model=settings_service.model() if body.source == "ai" else None,
                row_count=row_count,
                execution_ms=ms,
                error=error,
                tables=",".join(tables)[:400] if tables else None,
            )
            s.add(entry)
            s.commit()
            return entry.id
    except Exception:
        return None


@router.post("/validate")
def validate(body: SqlRequest):
    return sql_validator.validate(body.sql, _known_tables()).to_dict()


@router.post("/execute")
def execute(body: ExecuteRequest):
    check = sql_validator.validate(body.sql, _known_tables())
    if not check.valid:
        history_id = _save(body, "blocked", check.tables, error="; ".join(check.errors))
        return {"status": "blocked", "error": {"message": check.errors[0], "kind": "validation",
                                                "all": check.errors}, "validation": check.to_dict(),
                "history_id": history_id}

    try:
        result = query_executor.execute(body.sql)
    except query_executor.QueryError as e:
        history_id = _save(body, "error", check.tables, ms=e.execution_ms, error=e.message)
        return {"status": "error",
                "error": {"message": e.message, "kind": e.kind, "detail": e.detail, "position": e.position},
                "validation": check.to_dict(), "history_id": history_id}

    history_id = _save(body, "success", check.tables, row_count=result["row_count"], ms=result["execution_ms"])
    return {"status": "success", **result, "validation": check.to_dict(), "history_id": history_id}

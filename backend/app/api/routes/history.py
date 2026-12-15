from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import delete, func, or_, select

from app.db.app_store import SessionLocal
from app.models import QueryHistory

router = APIRouter(prefix="/history", tags=["history"])


def to_dict(h: QueryHistory) -> dict:
    return {
        "id": h.id,
        "question": h.question,
        "sql": h.sql,
        "status": h.status,
        "source": h.source,
        "model": h.model,
        "row_count": h.row_count,
        "execution_ms": h.execution_ms,
        "error": h.error,
        "tables": h.tables.split(",") if h.tables else [],
        "created_at": h.created_at.isoformat() + "Z" if h.created_at else None,
    }


@router.get("")
def list_history(
    search: str | None = None,
    status: str | None = Query(None, pattern="^(success|error|blocked)$"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    stmt = select(QueryHistory)
    if search:
        like = f"%{search.strip()}%"
        stmt = stmt.where(or_(QueryHistory.question.ilike(like), QueryHistory.sql.ilike(like)))
    if status:
        stmt = stmt.where(QueryHistory.status == status)
    with SessionLocal() as s:
        total = s.scalar(select(func.count()).select_from(stmt.subquery()))
        rows = s.scalars(stmt.order_by(QueryHistory.id.desc()).offset(offset).limit(limit)).all()
    return {"total": total, "items": [to_dict(r) for r in rows]}


@router.get("/{item_id}")
def get_item(item_id: int):
    with SessionLocal() as s:
        h = s.get(QueryHistory, item_id)
        if not h:
            raise HTTPException(404, "History entry not found")
        return to_dict(h)


@router.delete("/{item_id}")
def delete_item(item_id: int):
    with SessionLocal() as s:
        h = s.get(QueryHistory, item_id)
        if not h:
            raise HTTPException(404, "History entry not found")
        s.delete(h)
        s.commit()
    return {"deleted": item_id}


@router.delete("")
def clear_history():
    with SessionLocal() as s:
        count = s.execute(delete(QueryHistory)).rowcount
        s.commit()
    return {"deleted": count}

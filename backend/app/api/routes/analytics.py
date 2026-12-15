from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.db.app_store import SessionLocal
from app.models import AIEvent, QueryHistory

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary")
def summary(days: int = Query(14, ge=1, le=90)):
    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days - 1)
    with SessionLocal() as s:
        total = s.scalar(select(func.count(QueryHistory.id))) or 0
        by_status = dict(s.execute(select(QueryHistory.status, func.count()).group_by(QueryHistory.status)).all())
        by_source = dict(s.execute(select(QueryHistory.source, func.count()).group_by(QueryHistory.source)).all())
        avg_ms = s.scalar(select(func.avg(QueryHistory.execution_ms)).where(QueryHistory.status == "success"))
        recent = s.execute(
            select(QueryHistory.created_at, QueryHistory.status).where(QueryHistory.created_at >= since.date())
        ).all()
        table_rows = s.scalars(select(QueryHistory.tables).where(QueryHistory.tables.is_not(None))).all()
        ai_rows = s.execute(select(AIEvent.kind, AIEvent.ok, AIEvent.duration_ms)).all()
        slowest = s.execute(
            select(QueryHistory.sql, QueryHistory.execution_ms)
            .where(QueryHistory.status == "success")
            .order_by(QueryHistory.execution_ms.desc()).limit(5)
        ).all()

    days_map = {(since + timedelta(days=i)).date().isoformat(): {"success": 0, "error": 0, "blocked": 0}
                for i in range(days)}
    for created, status in recent:
        key = created.date().isoformat()
        if key in days_map and status in days_map[key]:
            days_map[key][status] += 1

    tables = Counter()
    for t in table_rows:
        for name in t.split(","):
            if name:
                tables[name] += 1

    ai = {}
    for kind, ok, ms in ai_rows:
        a = ai.setdefault(kind, {"count": 0, "failed": 0, "total_ms": 0.0})
        a["count"] += 1
        a["failed"] += 0 if ok else 1
        a["total_ms"] += ms or 0
    ai_stats = {k: {"count": v["count"], "failed": v["failed"],
                    "avg_ms": round(v["total_ms"] / v["count"], 1) if v["count"] else None} for k, v in ai.items()}

    success = by_status.get("success", 0)
    return {
        "total_queries": total,
        "successful_queries": success,
        "failed_queries": by_status.get("error", 0),
        "blocked_queries": by_status.get("blocked", 0),
        "success_rate": round(success * 100 / total, 1) if total else None,
        "avg_execution_ms": round(avg_ms, 2) if avg_ms is not None else None,
        "by_source": by_source,
        "daily": [{"date": d, **v} for d, v in days_map.items()],
        "top_tables": [{"table": t, "count": c} for t, c in tables.most_common(8)],
        "ai": ai_stats,
        "slowest_queries": [{"sql": q, "execution_ms": ms} for q, ms in slowest],
    }

from fastapi import APIRouter, HTTPException, Query

from app.services import query_executor, schema_service

router = APIRouter(prefix="/schema", tags=["schema"])


def _load(refresh: bool = False):
    try:
        return schema_service.get_schema(refresh=refresh)
    except Exception:
        raise HTTPException(503, "Could not read the database schema. Check the database connection")


@router.get("")
def get_schema(refresh: bool = False):
    return _load(refresh)


@router.post("/refresh")
def refresh_schema():
    return _load(refresh=True)


@router.get("/tables/{table}")
def get_table(table: str):
    for t in _load()["tables"]:
        if t["name"] == table:
            return t
    raise HTTPException(404, f"Table '{table}' was not found")


@router.get("/tables/{table}/preview")
def preview_table(table: str, limit: int = Query(20, ge=1, le=100)):
    try:
        return schema_service.preview(table, limit)
    except KeyError:
        raise HTTPException(404, f"Table '{table}' was not found")
    except query_executor.QueryError as e:
        raise HTTPException(400, e.message)

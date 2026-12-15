from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from app.db.target import active_database, admin_configured, base_database, list_databases, write_configured
from app.services import schema_service, write_auth, write_service

router = APIRouter(tags=["write"])


class WriteRequest(BaseModel):
    sql: str = Field(min_length=1, max_length=50000)
    confirm_text: str | None = Field(default=None, max_length=120)
    question: str | None = Field(default=None, max_length=1000)


class DatabaseName(BaseModel):
    name: str = Field(min_length=1, max_length=63)


class PasswordBody(BaseModel):
    password: str = Field(min_length=1, max_length=200)
    current: str | None = Field(default=None, max_length=200)


def _status(token: str | None) -> dict:
    return {
        "configured": write_configured(),
        "executor": "admin" if admin_configured() else ("writer" if write_configured() else None),
        "password_set": write_auth.password_set(),
        "unlocked": write_auth.valid(token),
        "expires_at": write_auth.expires_at(token) if write_auth.valid(token) else None,
        "unlock_minutes": write_auth.UNLOCK_MINUTES,
    }


def _raise(e: write_service.WriteError):
    code = {"locked": 403, "permission": 403, "missing": 404}.get(e.kind, 400)
    raise HTTPException(code, e.message)


@router.get("/write/status")
def status(x_write_token: str | None = Header(default=None)):
    return _status(x_write_token)


@router.post("/write/password")
def set_password(body: PasswordBody):
    try:
        write_auth.set_password(body.password, body.current)
    except write_auth.AuthError as e:
        raise HTTPException(429 if e.kind == "throttled" else 400, e.message)
    return {"password_set": True}


@router.post("/write/unlock")
def unlock(body: PasswordBody):
    if not write_configured():
        raise HTTPException(400, "Write mode needs ADMIN_DATABASE_URL (or WRITER_DATABASE_URL) in backend/.env")
    try:
        token, expires = write_auth.unlock(body.password)
    except write_auth.AuthError as e:
        raise HTTPException(429 if e.kind == "throttled" else 401, e.message)
    return {"token": token, **_status(token)}


@router.post("/write/lock")
def lock(x_write_token: str | None = Header(default=None)):
    write_auth.lock(x_write_token)
    return _status(None)


@router.post("/write/preview")
def preview(body: WriteRequest):
    return write_service.preview(body.sql)


@router.post("/write/execute")
def execute(body: WriteRequest, x_write_token: str | None = Header(default=None)):
    try:
        return write_service.execute(body.sql, body.confirm_text, body.question, x_write_token)
    except write_service.WriteError as e:
        _raise(e)


@router.get("/databases")
def databases(x_write_token: str | None = Header(default=None)):
    try:
        items = list_databases()
    except Exception:
        raise HTTPException(503, "Could not list databases. Check the database connection")
    return {
        "active": active_database(),
        "default": base_database(),
        "databases": [d["name"] for d in items],
        "details": items,
        "write_mode": write_auth.valid(x_write_token),
        "writer_configured": write_configured(),
    }


@router.put("/databases/active")
def switch(body: DatabaseName):
    try:
        name = write_service.switch_database(body.name.strip())
    except write_service.WriteError as e:
        _raise(e)
    tables = schema_service.get_schema()["tables"]
    return {"active": name, "tables": len(tables)}


@router.post("/databases")
def create(body: DatabaseName, x_write_token: str | None = Header(default=None)):
    name = body.name.strip()
    from app.services.sql_validator import DB_NAME
    if not DB_NAME.match(name):
        raise HTTPException(400, "Database names can use letters, numbers and underscores only")
    try:
        return write_service.execute(f'CREATE DATABASE "{name}"', question=f"Create database {name}", token=x_write_token)
    except write_service.WriteError as e:
        _raise(e)

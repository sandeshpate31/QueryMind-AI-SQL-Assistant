import threading
import time

import psycopg
from psycopg import sql as pgsql
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine, make_url

from app.config import settings

_engines: dict[tuple[str, str], Engine] = {}
_lock = threading.Lock()
_granted: set[str] = set()


def base_database() -> str:
    return make_url(settings.database_url).database


def active_database() -> str:
    from app.services import settings_service
    return settings_service.get("active_database") or base_database()


def reader_name() -> str:
    return make_url(settings.database_url).username


def writer_configured() -> bool:
    return bool(settings.writer_database_url.strip())


def admin_configured() -> bool:
    return bool(settings.admin_database_url.strip())


def write_configured() -> bool:
    return admin_configured() or writer_configured()


def _make(url: str, read_only: bool) -> Engine:
    options = f"-c statement_timeout={settings.query_timeout_seconds * 1000}"
    if read_only:
        options = "-c default_transaction_read_only=on " + options
    return create_engine(
        url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        connect_args={"connect_timeout": 5, "options": options, "application_name": "querymind_ai"},
    )


def _get(kind: str, base_url: str, database: str, read_only: bool) -> Engine:
    key = (kind, database)
    with _lock:
        engine = _engines.get(key)
        if engine is None:
            url = make_url(base_url).set(database=database).render_as_string(hide_password=False)
            engine = _make(url, read_only)
            _engines[key] = engine
        return engine


def get_engine(database: str | None = None) -> Engine:
    return _get("read", settings.database_url, database or active_database(), True)


def get_write_engine(database: str | None = None) -> Engine:
    if admin_configured():
        return _get("admin", settings.admin_database_url, database or active_database(), False)
    if writer_configured():
        return _get("write", settings.writer_database_url, database or active_database(), False)
    raise RuntimeError("Set ADMIN_DATABASE_URL or WRITER_DATABASE_URL in backend/.env to use Write mode")


def dispose(database: str) -> None:
    with _lock:
        for key in [k for k in _engines if k[1] == database]:
            _engines.pop(key).dispose()
    _granted.discard(database)


def server_dsn(database: str) -> str:
    source = settings.admin_database_url if admin_configured() else settings.writer_database_url
    u = make_url(source)
    return psycopg.conninfo.make_conninfo(host=u.host or "localhost", port=u.port or 5432, user=u.username,
                                          password=u.password or "", dbname=database, connect_timeout=5)


def ensure_reader_access(database: str, force: bool = False) -> bool:
    if not admin_configured() or (database in _granted and not force):
        return False
    reader = pgsql.Identifier(reader_name())
    try:
        with psycopg.connect(server_dsn("postgres"), autocommit=True) as con:
            con.execute(pgsql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(pgsql.Identifier(database), reader))
        with psycopg.connect(server_dsn(database), autocommit=True) as con:
            schemas = [r[0] for r in con.execute(
                "SELECT nspname FROM pg_namespace WHERE nspname NOT LIKE 'pg\\_%' AND nspname <> 'information_schema'").fetchall()]
            for schema in schemas:
                s = pgsql.Identifier(schema)
                con.execute(pgsql.SQL("GRANT USAGE ON SCHEMA {} TO {}").format(s, reader))
                con.execute(pgsql.SQL("GRANT SELECT ON ALL TABLES IN SCHEMA {} TO {}").format(s, reader))
                con.execute(pgsql.SQL("ALTER DEFAULT PRIVILEGES IN SCHEMA {} GRANT SELECT ON TABLES TO {}").format(s, reader))
        _granted.add(database)
        return True
    except psycopg.Error:
        return False


def database_info() -> dict:
    url = make_url(settings.database_url)
    return {
        "name": active_database(),
        "host": url.host or "localhost",
        "port": url.port or 5432,
        "user": url.username,
        "dialect": "PostgreSQL",
    }


def list_databases() -> list[dict]:
    query = (
        "SELECT d.datname, pg_database_size(d.datname), has_database_privilege(%s, d.datname, 'CONNECT') "
        "FROM pg_database d WHERE d.datallowconn AND NOT d.datistemplate AND d.datname <> 'postgres' ORDER BY d.datname"
    )
    if admin_configured():
        with psycopg.connect(server_dsn("postgres"), autocommit=True) as con:
            rows = con.execute(query, (reader_name(),)).fetchall()
    else:
        raw = get_engine(base_database()).raw_connection()
        try:
            cur = raw.cursor()
            cur.execute(query.replace("pg_database_size(d.datname)", "NULL"), (reader_name(),))
            rows = cur.fetchall()
            raw.rollback()
        finally:
            raw.close()
    return [{"name": n, "size": s, "accessible": bool(a) or admin_configured()} for n, s, a in rows]


def database_names() -> list[str]:
    return [d["name"] for d in list_databases()]


def ping() -> dict:
    info = database_info()
    started = time.perf_counter()
    try:
        raw = get_engine().raw_connection()
        try:
            cur = raw.cursor()
            cur.execute("SELECT current_setting('server_version'), current_database(), current_setting('transaction_read_only')")
            version, name, read_only = cur.fetchone()
            raw.rollback()
        finally:
            raw.close()
        return {
            **info,
            "connected": True,
            "server_version": version,
            "name": name,
            "read_only": read_only == "on",
            "latency_ms": round((time.perf_counter() - started) * 1000, 1),
            "error": None,
        }
    except Exception as e:
        return {**info, "connected": False, "server_version": None, "read_only": None,
                "latency_ms": None, "error": friendly_connection_error(e)}


def friendly_connection_error(e: Exception) -> str:
    text = str(e).lower()
    if "password authentication failed" in text:
        return "PostgreSQL rejected the username or password in backend/.env"
    if "does not exist" in text and "database" in text:
        return "This database does not exist anymore. Pick another one in the database menu at the top"
    if "permission denied" in text:
        return "The read-only user is not allowed into this database. Add ADMIN_DATABASE_URL to backend/.env so QueryMind can give it access"
    if "connection refused" in text or "could not connect" in text or "timeout" in text:
        return "PostgreSQL is not reachable. Make sure the PostgreSQL service is running"
    return "Could not connect to PostgreSQL. Check the connection settings in backend/.env"

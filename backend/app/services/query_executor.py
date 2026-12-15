import datetime as dt
import decimal
import ipaddress
import time
import uuid

import psycopg
from psycopg import errors as pg_errors

from app.db.target import friendly_connection_error, get_engine
from app.services import settings_service


class QueryError(Exception):
    def __init__(self, message: str, kind: str = "database", detail: str | None = None,
                 position: int | None = None, execution_ms: float | None = None):
        super().__init__(message)
        self.message = message
        self.kind = kind
        self.detail = detail
        self.position = position
        self.execution_ms = execution_ms


def _value(v):
    if v is None or isinstance(v, (bool, int, str)):
        return v
    if isinstance(v, float):
        return v if v == v and v not in (float("inf"), float("-inf")) else str(v)
    if isinstance(v, decimal.Decimal):
        return float(v) if v == v.to_integral_value() or abs(v) < 1e15 else str(v)
    if isinstance(v, (dt.datetime, dt.date, dt.time)):
        return v.isoformat()
    if isinstance(v, dt.timedelta):
        return str(v)
    if isinstance(v, (uuid.UUID, ipaddress.IPv4Address, ipaddress.IPv6Address)):
        return str(v)
    if isinstance(v, (bytes, bytearray, memoryview)):
        return f"<{len(bytes(v))} bytes>"
    if isinstance(v, (list, tuple)):
        return [_value(x) for x in v]
    if isinstance(v, dict):
        return {str(k): _value(x) for k, x in v.items()}
    return str(v)


def _kind(type_code, values) -> str:
    names = {16: "boolean", 20: "number", 21: "number", 23: "number", 700: "number", 701: "number",
             1700: "number", 1082: "date", 1114: "datetime", 1184: "datetime", 1083: "time"}
    if type_code in names:
        return names[type_code]
    sample = next((v for v in values if v is not None), None)
    if isinstance(sample, bool):
        return "boolean"
    if isinstance(sample, (int, float)):
        return "number"
    return "text"


def execute(sql: str, max_rows: int | None = None, timeout_seconds: int | None = None) -> dict:
    max_rows = max_rows or settings_service.get("max_rows")
    timeout_seconds = timeout_seconds or settings_service.get("query_timeout_seconds")
    sql = sql.strip().rstrip(";").strip()

    try:
        raw = get_engine().raw_connection()
    except Exception as e:
        raise QueryError(friendly_connection_error(e), kind="connection")

    started = time.perf_counter()
    try:
        cur = raw.cursor()
        cur.execute("SET TRANSACTION READ ONLY")
        cur.execute(f"SET LOCAL statement_timeout = {int(timeout_seconds) * 1000}")
        cur.execute(sql)
        if cur.description is None:
            raise QueryError("The statement did not return any rows", kind="validation")
        fetched = cur.fetchmany(max_rows + 1)
        elapsed = (time.perf_counter() - started) * 1000
        truncated = len(fetched) > max_rows
        rows = [[_value(v) for v in r] for r in fetched[:max_rows]]
        columns = []
        for i, d in enumerate(cur.description):
            columns.append({"name": d.name, "type": _kind(d.type_code, [r[i] for r in rows[:50]])})
        return {
            "columns": columns,
            "rows": rows,
            "row_count": len(rows),
            "truncated": truncated,
            "max_rows": max_rows,
            "execution_ms": round(elapsed, 2),
        }
    except QueryError:
        raise
    except pg_errors.QueryCanceled:
        raise QueryError(f"The query took longer than {timeout_seconds} seconds and was stopped",
                         kind="timeout", execution_ms=round((time.perf_counter() - started) * 1000, 2))
    except pg_errors.ReadOnlySqlTransaction:
        raise QueryError("The database refused this query because the connection is read-only", kind="readonly")
    except pg_errors.InsufficientPrivilege:
        raise QueryError("The read-only database user does not have permission for this query", kind="permission")
    except psycopg.Error as e:
        diag = getattr(e, "diag", None)
        primary = (diag.message_primary if diag and diag.message_primary else str(e).split("\n")[0]).strip()
        hint = diag.message_hint if diag else None
        position = None
        if diag and diag.statement_position:
            try:
                position = int(diag.statement_position)
            except ValueError:
                position = None
        if isinstance(e, psycopg.OperationalError) and not (diag and diag.sqlstate):
            raise QueryError(friendly_connection_error(e), kind="connection")
        raise QueryError(primary[:1].upper() + primary[1:], kind="database", detail=hint, position=position,
                         execution_ms=round((time.perf_counter() - started) * 1000, 2))
    finally:
        try:
            raw.rollback()
        except Exception:
            pass
        raw.close()

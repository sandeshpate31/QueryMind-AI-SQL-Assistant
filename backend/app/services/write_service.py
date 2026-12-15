import re
import time

import psycopg
import sqlglot
from psycopg import errors as pg_errors

from app.db.app_store import SessionLocal
from app.db.target import (active_database, admin_configured, base_database, database_names, dispose,
                           ensure_reader_access, get_engine, get_write_engine, server_dsn, write_configured)
from app.models import QueryHistory
from app.services import fuzzy, query_executor, schema_service, settings_service, sql_validator, write_auth


class WriteError(Exception):
    def __init__(self, message: str, kind: str = "write", statement: int | None = None):
        super().__init__(message)
        self.message = message
        self.kind = kind
        self.statement = statement


def available(token: str | None = None) -> tuple[bool, str | None]:
    if not write_configured():
        return False, "Write mode needs ADMIN_DATABASE_URL (or WRITER_DATABASE_URL) in backend/.env"
    if not write_auth.valid(token):
        return False, "Write mode is locked. Unlock it with your Write mode password"
    return True, None


def _count_affected(statement_sql: str) -> int | None:
    try:
        tree = sqlglot.parse_one(statement_sql, read="postgres")
        table = tree.this if isinstance(tree.this, sqlglot.exp.Table) else tree.find(sqlglot.exp.Table)
        if table is None or tree.args.get("using") or tree.args.get("from") or tree.args.get("from_"):
            return None
        query = sqlglot.exp.select("COUNT(*)").from_(table.copy())
        where = tree.args.get("where")
        if where is not None:
            query = query.where(where.this.copy())
        raw = get_engine().raw_connection()
        try:
            cur = raw.cursor()
            cur.execute("SET TRANSACTION READ ONLY")
            cur.execute(query.sql(dialect="postgres"))
            n = cur.fetchone()[0]
            raw.rollback()
            return int(n)
        finally:
            raw.close()
    except Exception:
        return None


def column_values(table: str, column: str, limit: int = 500) -> list[str]:
    exp = sqlglot.exp
    query = (exp.select(exp.cast(exp.column(column, quoted=True), "text").as_("v")).distinct()
             .from_(exp.to_table(table)).where(exp.column(column, quoted=True).is_(exp.null()).not_()).limit(limit))
    try:
        res = query_executor.execute(query.sql(dialect="postgres"), max_rows=limit)
    except query_executor.QueryError:
        return []
    return [r[0] for r in res["rows"] if isinstance(r[0], str)]


def _string_filters(statement_sql: str) -> list[tuple[str, str]]:
    try:
        tree = sqlglot.parse_one(statement_sql, read="postgres")
    except Exception:
        return []
    where = tree.args.get("where")
    if where is None:
        return []
    out = []
    for node in where.find_all(sqlglot.exp.EQ, sqlglot.exp.ILike, sqlglot.exp.Like):
        a, b = node.this, node.expression
        if isinstance(a, sqlglot.exp.Literal):
            a, b = b, a
        if isinstance(node, sqlglot.exp.EQ) and isinstance(a, sqlglot.exp.Column) and isinstance(b, sqlglot.exp.Literal) and b.is_string:
            out.append((a.name, b.this))
    return out


def _set_literals(statement_sql: str) -> list[tuple[str, str]]:
    try:
        tree = sqlglot.parse_one(statement_sql, read="postgres")
    except Exception:
        return []
    if not isinstance(tree, sqlglot.exp.Update):
        return []
    out = []
    for e in tree.expressions:
        if isinstance(e, sqlglot.exp.EQ) and isinstance(e.this, sqlglot.exp.Column) and isinstance(e.expression, sqlglot.exp.Literal) and e.expression.is_string:
            out.append((e.this.name, e.expression.this))
    return out


def _quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def _swap_literal(statement_sql: str, old: str, new: str, after: str | None = None) -> str:
    start = statement_sql.upper().find(after) if after else 0
    start = max(start, 0)
    i = statement_sql.find(_quote(old), start)
    if i < 0:
        return statement_sql
    return statement_sql[:i] + _quote(new) + statement_sql[i + len(_quote(old)):]


def repair(plan: dict) -> tuple[str, list[str], str | None]:
    notes: list[str] = []
    ask = None
    parts = []
    for st in plan["statements"]:
        text = st["sql"]
        if st["kind"] in ("UPDATE", "DELETE") and st["target"]:
            for col, value in _set_literals(text):
                values = column_values(st["target"], col, 200)
                letters = re.sub(r"[^A-Za-z]", "", value)
                titled = [v for v in values if v[:1].isupper()]
                if letters and value == value.lower() and values and len(titled) >= 0.7 * len(values):
                    new = value.title() if " " in value.strip() else value[:1].upper() + value[1:]
                    text = _swap_literal(text, value, new)
                    notes.append(f"wrote the new {col} as '{new}' to match the other values")
            if st["affected_rows"] == 0:
                for col, wanted in _string_filters(text):
                    values = column_values(st["target"], col)
                    found, options = fuzzy.best_value(wanted, values)
                    if found and found != wanted:
                        text = _swap_literal(text, wanted, found, after="WHERE")
                        notes.append(f"'{wanted}' means '{found}' in {col}")
                    elif not found and values and ask is None:
                        shown = ", ".join(f"'{v}'" for v in (options or values)[:10])
                        ask = f"I couldn't find a row where {col} is '{wanted}'. {col} has: {shown}. Which one did you mean?"
        parts.append(text)
    return ";\n".join(parts), notes, ask


def _view_rows(table: str) -> dict | None:
    exp = sqlglot.exp
    keys = schema_service.primary_keys().get(table) or []
    query = exp.select("*").from_(exp.to_table(table))
    if keys:
        query = query.order_by(*[exp.column(k, quoted=True) for k in keys])
    sql = query.limit(50).sql(dialect="postgres")
    try:
        res = query_executor.execute(sql, max_rows=50)
        total = query_executor.execute(exp.select("COUNT(*)").from_(exp.to_table(table)).sql(dialect="postgres"))["rows"][0][0]
    except query_executor.QueryError:
        return None
    return {"title": table, "kind": "table", "sql": sql, "fixed": False, "tables": [table], "columns": res["columns"],
            "rows": res["rows"], "row_count": res["row_count"], "truncated": total > res["row_count"],
            "execution_ms": res["execution_ms"], "total_rows": total}


def _list_view(title: str, columns: list[tuple[str, str]], rows: list[list]) -> dict:
    return {"title": title, "kind": "list", "sql": "", "fixed": False, "tables": [],
            "columns": [{"name": n, "type": t} for n, t in columns], "rows": rows, "row_count": len(rows),
            "truncated": False, "execution_ms": 0, "total_rows": len(rows)}


def after_view(kinds: list[str], targets: list[str | None]) -> dict | None:
    try:
        schema_service.clear_cache()
        tables = schema_service.get_schema(refresh=True)["tables"]
        names = {t["name"] for t in tables}
        for kind, target in reversed(list(zip(kinds, targets))):
            name = (target or "").split(".")[-1].strip('"')
            if kind in ("DROP TABLE", "DROP DATABASE", "CREATE DATABASE"):
                break
            if name in names:
                return _view_rows(name)
        last = kinds[-1] if kinds else ""
        if last == "DROP DATABASE":
            return _list_view("databases", [("database", "text")], [[d] for d in database_names()])
        if last in ("DROP TABLE", "DROP VIEW"):
            return _list_view(f"tables in {active_database()}", [("table_name", "text"), ("rows", "number")],
                              [[t["name"], t["row_count"]] for t in tables])
    except Exception:
        return None
    return None


def _table_rows(name: str | None) -> int | None:
    if not name:
        return None
    for t in schema_service.get_schema()["tables"]:
        if t["name"] == name:
            return t["row_count"]
    return None


PROTECTED = ("postgres", "template0", "template1")


def protected_databases() -> list[str]:
    return list(dict.fromkeys([base_database(), *PROTECTED]))


def _guard(check: sql_validator.WriteCheck) -> None:
    blocked = [d for d in check.drop_databases if d.lower() in (p.lower() for p in protected_databases())]
    if blocked:
        check.valid = False
        check.errors.insert(0, f"{', '.join(blocked)} is protected and cannot be dropped from QueryMind")


def preview(sql: str) -> dict:
    check = sql_validator.validate_write(sql)
    _guard(check)
    statements = []
    for s in check.statements:
        item = {"sql": s.sql, "kind": s.kind, "target": s.target, "danger": s.danger, "label": s.label, "affected_rows": None}
        if check.valid and s.kind in ("UPDATE", "DELETE"):
            item["affected_rows"] = _count_affected(s.sql)
        elif check.valid and s.kind in ("TRUNCATE", "DROP TABLE"):
            item["affected_rows"] = _table_rows(s.target)
        statements.append(item)
    return {
        "valid": check.valid,
        "errors": check.errors,
        "statements": statements,
        "confirm_text": check.confirm_text,
        "create_database": check.create_database,
        "drop_database": check.drop_database,
        "drop_databases": check.drop_databases,
        "read_only": check.read_only,
        "database": active_database(),
        "double_check": any(s.danger in ("medium", "high") for s in check.statements),
    }


def _save(question: str | None, sql: str, status: str, tables: list, ms: float | None, error: str | None, rows: int | None) -> None:
    try:
        with SessionLocal() as s:
            s.add(QueryHistory(question=question, sql=sql, status=status, source="write", row_count=rows,
                               execution_ms=ms, error=error, tables=",".join(t for t in tables if t)[:400] or None))
            s.commit()
    except Exception:
        pass


def _message(e: psycopg.Error) -> str:
    diag = getattr(e, "diag", None)
    text = (diag.message_primary if diag and diag.message_primary else str(e).split("\n")[0]).strip()
    return text[:1].upper() + text[1:]


def _own_transaction(check: sql_validator.WriteCheck) -> dict:
    drops = check.drop_databases
    if any(d == active_database() for d in drops):
        settings_service.set_many({"active_database": base_database()})
    for d in drops:
        dispose(d)
    target_db = "postgres" if (check.create_database or drops) else active_database()
    done = []
    try:
        with psycopg.connect(server_dsn(target_db), autocommit=True) as con:
            for st in check.statements:
                con.execute(st.sql)
                done.append(st.target)
    except pg_errors.InsufficientPrivilege:
        raise WriteError("The PostgreSQL user in backend/.env is not allowed to do this", kind="permission")
    except psycopg.Error as e:
        prefix = f"Dropped {', '.join(done)}, then stopped: " if done else ""
        raise WriteError(prefix + _message(e))
    finally:
        if done:
            schema_service.clear_cache()

    switched = None
    if check.create_database:
        ensure_reader_access(check.create_database, force=True)
        settings_service.set_many({"active_database": check.create_database})
        switched = check.create_database
    elif drops:
        switched = active_database()
    schema_service.clear_cache()
    st = check.statements[0]
    return {"kind": st.kind, "target": ", ".join(t for t in done if t) or st.target, "rowcount": None, "switched": switched}


def execute(sql: str, confirm_text: str | None = None, question: str | None = None, token: str | None = None) -> dict:
    ok, reason = available(token)
    if not ok:
        raise WriteError(reason, kind="locked")

    check = sql_validator.validate_write(sql)
    _guard(check)
    tables = [s.target for s in check.statements]
    if not check.valid:
        _save(question, sql, "blocked", tables, None, "; ".join(check.errors), None)
        raise WriteError(check.errors[0], kind="validation")
    if check.confirm_text and (confirm_text or "").strip().lower() != check.confirm_text.lower():
        raise WriteError(f"Type {check.confirm_text} to confirm this change", kind="confirm")

    started = time.perf_counter()
    if check.own_transaction:
        try:
            res = _own_transaction(check)
        except WriteError as e:
            _save(question, sql, "error", tables, round((time.perf_counter() - started) * 1000, 2), e.message, None)
            raise
        ms = round((time.perf_counter() - started) * 1000, 2)
        _save(question, sql, "success", tables, ms, None, None)
        return {"status": "success", "database": active_database(), "switched_to": res.pop("switched"),
                "results": [res], "execution_ms": ms, "view": after_view([s.kind for s in check.statements], tables)}

    timeout = settings_service.get("query_timeout_seconds")
    raw = get_write_engine().raw_connection()
    results = []
    try:
        cur = raw.cursor()
        cur.execute(f"SET LOCAL statement_timeout = {int(timeout) * 1000}")
        for i, st in enumerate(check.statements):
            try:
                cur.execute(st.sql)
            except pg_errors.QueryCanceled:
                raise WriteError(f"Statement {i + 1} took longer than {timeout} seconds and was stopped", kind="timeout", statement=i)
            except pg_errors.InsufficientPrivilege:
                raise WriteError(f"Statement {i + 1}: the PostgreSQL user in backend/.env is not allowed to do this", kind="permission", statement=i)
            except psycopg.Error as e:
                raise WriteError(f"Statement {i + 1}: {_message(e)}", kind="database", statement=i)
            results.append({"kind": st.kind, "target": st.target,
                            "rowcount": cur.rowcount if st.kind in ("INSERT", "UPDATE", "DELETE", "MERGE") and cur.rowcount >= 0 else None})
        raw.commit()
    except WriteError as e:
        raw.rollback()
        _save(question, sql, "error", tables, round((time.perf_counter() - started) * 1000, 2), e.message, None)
        raise
    finally:
        raw.close()

    ms = round((time.perf_counter() - started) * 1000, 2)
    _save(question, sql, "success", tables, ms, None, sum(r["rowcount"] or 0 for r in results))
    if any(re.match(r"(CREATE|ALTER|DROP|GRANT|REVOKE)", r["kind"]) for r in results):
        ensure_reader_access(active_database(), force=True)
    schema_service.clear_cache()
    return {"status": "success", "database": active_database(), "switched_to": None, "results": results, "execution_ms": ms,
            "view": after_view([r["kind"] for r in results], [r["target"] for r in results])}


def switch_database(name: str) -> str:
    names = database_names()
    match = next((n for n in names if n == name), None) or next((n for n in names if n.lower() == name.lower()), None)
    if not match:
        raise WriteError(f"There is no database called {name}. Available: {', '.join(names)}", kind="missing")
    ensure_reader_access(match, force=True)
    try:
        raw = get_engine(match).raw_connection()
        raw.close()
    except Exception:
        dispose(match)
        if not admin_configured():
            raise WriteError(f"The read-only user cannot open {match}. Add ADMIN_DATABASE_URL to backend/.env so QueryMind can give it access", kind="permission")
        raise WriteError(f"Could not open {match}", kind="permission")
    settings_service.set_many({"active_database": match})
    schema_service.clear_cache()
    return match

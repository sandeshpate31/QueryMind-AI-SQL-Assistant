import re
from dataclasses import asdict, dataclass, field

import sqlglot
from sqlglot import exp
from sqlglot.errors import ParseError

WRITE_NODES = {
    exp.Insert: "INSERT",
    exp.Update: "UPDATE",
    exp.Delete: "DELETE",
    exp.Drop: "DROP",
    exp.Create: "CREATE",
    exp.Alter: "ALTER",
    exp.Merge: "MERGE",
    exp.TruncateTable: "TRUNCATE",
    exp.Grant: "GRANT",
    exp.Revoke: "REVOKE",
    exp.Copy: "COPY",
    exp.Set: "SET",
    exp.Transaction: "BEGIN",
    exp.Commit: "COMMIT",
    exp.Rollback: "ROLLBACK",
    exp.Command: "COMMAND",
    exp.Into: "SELECT INTO",
    exp.Lock: "FOR UPDATE",
}

BLOCKED_FUNCTIONS = {
    "pg_sleep", "pg_sleep_for", "pg_sleep_until", "pg_read_file", "pg_read_binary_file", "pg_ls_dir",
    "pg_stat_file", "lo_import", "lo_export", "lo_get", "lo_put", "lo_unlink", "pg_terminate_backend",
    "pg_cancel_backend", "pg_reload_conf", "pg_rotate_logfile", "set_config", "nextval", "setval",
    "dblink", "dblink_exec", "dblink_connect", "pg_advisory_lock", "pg_advisory_xact_lock",
    "pg_promote", "pg_logical_emit_message", "query_to_xml", "query_to_xml_and_xmlschema",
    "table_to_xml", "database_to_xml", "pg_switch_wal",
}

BLOCKED_SCHEMAS = {"pg_catalog", "pg_toast"}

STATEMENT_KEYWORDS = r"(drop|delete|truncate|alter|insert|update|create|grant|revoke|copy|vacuum|reindex|cluster|call|do|execute|prepare|listen|notify|lock|refresh|comment|security|reset|discard|load|import)"


@dataclass
class ValidationResult:
    valid: bool
    statement_type: str | None = None
    tables: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    has_limit: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


def clean_sql(text: str) -> str:
    text = (text or "").strip()
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S | re.I).strip()
    fence = re.search(r"```(?:sql|postgresql|postgres|pgsql)?\s*(.*?)```", text, re.S | re.I)
    if fence:
        text = fence.group(1).strip()
    elif text.startswith("```"):
        text = re.sub(r"^```\w*", "", text).strip()
    text = re.sub(r"^\s*(sql|query|postgresql)\s*:\s*", "", text, flags=re.I)
    start = re.search(r"\b(with|select)\b", text, re.I)
    if start and start.start() > 0 and not re.match(r"\s*\(", text):
        prefix = text[:start.start()]
        if not re.search(r"\b" + STATEMENT_KEYWORDS + r"\b", prefix, re.I):
            text = text[start.start():]
    text = text.strip()
    while text.endswith(";"):
        text = text[:-1].rstrip()
    return text


def _strip_literals(sql: str) -> str:
    sql = re.sub(r"'(?:[^']|'')*'", "''", sql)
    sql = re.sub(r"--[^\n]*", " ", sql)
    sql = re.sub(r"/\*.*?\*/", " ", sql, flags=re.S)
    return sql


def validate(sql: str, known_tables: set[str] | None = None) -> ValidationResult:
    sql = (sql or "").strip().rstrip(";").strip()
    if not sql:
        return ValidationResult(False, errors=["The query is empty"])

    bare = _strip_literals(sql)
    if ";" in bare:
        return ValidationResult(False, errors=["Only one statement can be run at a time"])

    lead = re.match(r"\s*\(*\s*(\w+)", bare)
    first = lead.group(1).lower() if lead else ""
    if first not in ("select", "with", "values", "table"):
        if re.fullmatch(STATEMENT_KEYWORDS + r"|merge|set|begin|commit|rollback|show|explain|analyze|vacuum", first):
            keyword = first.upper()
            return ValidationResult(
                False,
                statement_type=keyword,
                errors=[f"{keyword} is not allowed. QueryMind runs in read-only mode and only accepts SELECT queries"],
            )
        return ValidationResult(False, errors=["A query must start with SELECT or WITH"])

    try:
        statements = [s for s in sqlglot.parse(sql, read="postgres") if s is not None]
    except ParseError as e:
        info = e.errors[0] if e.errors else {}
        near = (info.get("highlight") or "").strip()
        where = f" near '{near}'" if near else ""
        pos = f" (line {info['line']}, column {info['col']})" if info.get("line") else ""
        return ValidationResult(False, errors=[f"SQL syntax error{where}{pos}. Check for a missing name, comma or bracket"])
    except Exception:
        return ValidationResult(False, errors=["The SQL could not be understood"])

    if len(statements) != 1:
        return ValidationResult(False, errors=["Only one statement can be run at a time"])

    tree = statements[0]
    result = ValidationResult(True, statement_type=tree.key.upper())

    if not isinstance(tree, (exp.Query, exp.Values)):
        result.valid = False
        result.errors.append(f"{tree.key.upper()} is not allowed. Only SELECT queries can be run")
        return result

    ctes = {cte.alias_or_name.lower() for cte in tree.find_all(exp.CTE)}
    tables = []
    for node in tree.walk():
        for cls, label in WRITE_NODES.items():
            if isinstance(node, cls):
                result.valid = False
                result.errors.append(f"{label} is not allowed in read-only mode")
                break
        if isinstance(node, exp.Func):
            name = (node.name if isinstance(node, exp.Anonymous) else node.sql_name()).lower()
            if name in BLOCKED_FUNCTIONS:
                result.valid = False
                result.errors.append(f"The function {name}() is blocked for security reasons")
        if isinstance(node, exp.Table):
            name = node.name
            schema = (node.db or "").lower()
            if schema in BLOCKED_SCHEMAS or (not schema and name.lower().startswith("pg_")):
                result.valid = False
                result.errors.append("System catalog tables cannot be queried")
            elif name and name.lower() not in ctes and name not in tables:
                tables.append(name)

    result.tables = tables
    result.errors = list(dict.fromkeys(result.errors))

    if known_tables is not None:
        lowered = {t.lower() for t in known_tables}
        missing = [t for t in tables if t.lower() not in lowered and not t.lower().startswith("information_schema")]
        for t in missing:
            result.warnings.append(f"Table '{t}' was not found in the connected database")

    select = tree if isinstance(tree, exp.Select) else tree.find(exp.Select)
    result.has_limit = bool(tree.args.get("limit"))
    if select is not None and any(isinstance(e, exp.Star) for e in select.expressions):
        result.warnings.append("SELECT * returns every column. Listing only the columns you need is faster")
    if not result.has_limit and isinstance(tree, exp.Select) and not tree.args.get("group") \
            and not any(isinstance(e, exp.AggFunc) or e.find(exp.AggFunc) for e in tree.expressions):
        result.warnings.append("No LIMIT clause. Large results are cut off at the configured row limit")
    if tree.find(exp.Join) and any(j.args.get("kind", "").upper() == "CROSS" for j in tree.find_all(exp.Join)):
        result.warnings.append("CROSS JOIN can produce a very large number of rows")

    return result


DB_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,62}$")
KNOWN_WRITE = {"SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "MERGE", "CREATE", "DROP", "ALTER", "GRANT", "REVOKE", "COMMENT", "SET", "COPY"}
OWN_TRANSACTION = ("CREATE DATABASE", "DROP DATABASE", "ALTER DATABASE", "VACUUM", "CREATE INDEX CONCURRENTLY")


@dataclass
class WriteStatement:
    sql: str
    kind: str
    target: str | None
    danger: str
    label: str


@dataclass
class WriteCheck:
    valid: bool
    statements: list[WriteStatement] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    confirm_text: str | None = None
    create_database: str | None = None
    drop_database: str | None = None
    drop_databases: list[str] = field(default_factory=list)
    own_transaction: bool = False
    read_only: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


def split_statements(sql: str) -> list[str]:
    from sqlglot.dialects.dialect import Dialect
    from sqlglot.tokens import TokenType
    try:
        tokens = Dialect.get_or_raise("postgres").tokenize(sql)
    except Exception:
        return [p.strip() for p in sql.split(";") if p.strip()]
    parts, start = [], 0
    for tok in tokens:
        if tok.token_type == TokenType.SEMICOLON:
            parts.append(sql[start:tok.start].strip())
            start = tok.end + 1
    parts.append(sql[start:].strip())
    return [p for p in parts if p]


def _target(node) -> str | None:
    if node is None:
        return None
    table = node.this if isinstance(node.this, exp.Table) else node.find(exp.Table)
    if table is not None and table.name:
        return table.name
    if isinstance(node.this, exp.Expression) and node.this.name:
        return node.this.name
    return None


def _describe(text: str, tree) -> tuple[str, str | None, str, str]:
    first = re.match(r"\s*(\w+)(?:\s+(\w+))?", text)
    words = [w.upper() for w in (first.groups() if first else ()) if w]
    if tree is None or isinstance(tree, exp.Command):
        kind = " ".join(words[:2]) if words and words[0] in ("CREATE", "DROP", "ALTER") else (words[0] if words else "COMMAND")
        name = re.match(r"\s*\w+\s+(?:\w+\s+)?(?:IF\s+(?:NOT\s+)?EXISTS\s+)?\"?([\w.]+)", text, re.I)
        target = name.group(1) if name else None
        danger = "high" if kind.startswith(("DROP", "TRUNCATE")) else "medium"
        return kind, target, danger, f"Run {kind.lower()}" + (f" on {target}" if target else "")

    target = _target(tree)
    if isinstance(tree, (exp.Query, exp.Values)):
        return "SELECT", target, "none", "Read data"
    if isinstance(tree, exp.Insert):
        return "INSERT", target, "low", f"Add rows to {target}"
    if isinstance(tree, exp.Update):
        if not tree.args.get("where"):
            return "UPDATE", target, "high", f"Change EVERY row in {target}"
        return "UPDATE", target, "medium", f"Change rows in {target}"
    if isinstance(tree, exp.Delete):
        if not tree.args.get("where"):
            return "DELETE", target, "high", f"Delete EVERY row in {target}"
        return "DELETE", target, "medium", f"Delete rows in {target}"
    if isinstance(tree, exp.TruncateTable):
        return "TRUNCATE", target, "high", f"Empty the whole table {target}"
    if isinstance(tree, exp.Merge):
        return "MERGE", target, "medium", f"Merge rows into {target}"
    if isinstance(tree, exp.Create):
        what = (tree.args.get("kind") or "").upper()
        if what == "INDEX":
            target = tree.find(exp.Table).name if tree.find(exp.Table) is not None else target
        label = {"DATABASE": f"Create a new database {target}", "TABLE": f"Create table {target}"}.get(what, f"Create {what.lower()} {target or ''}".strip())
        return f"CREATE {what}", target, "low", label
    if isinstance(tree, exp.Drop):
        what = (tree.args.get("kind") or "").upper()
        return f"DROP {what}", target, "high", f"Permanently delete {what.lower()} {target}"
    if isinstance(tree, exp.Alter):
        what = (tree.args.get("kind") or "").upper()
        actions = tree.args.get("actions") or []
        if any(isinstance(a, exp.Drop) for a in actions):
            return f"ALTER {what}", target, "high", f"Remove a column from {target}"
        if what == "TABLE" and all(isinstance(a, (exp.ColumnDef, exp.AlterRename, exp.RenameColumn)) for a in actions):
            return "ALTER TABLE", target, "low", f"Change the structure of {target}"
        return f"ALTER {what}", target, "medium", f"Change {what.lower()} {target}"
    if isinstance(tree, (exp.Grant, exp.Revoke)):
        return tree.key.upper(), target, "medium", f"Change permissions on {target}"
    kind = tree.key.upper()
    return kind, target, "medium", f"Run {kind.lower()}"


def validate_write(sql: str) -> WriteCheck:
    sql = (sql or "").strip()
    if not sql:
        return WriteCheck(False, errors=["The query is empty"])
    parts = split_statements(sql)
    if not parts:
        return WriteCheck(False, errors=["The query is empty"])
    if len(parts) > 50:
        return WriteCheck(False, errors=["Too many statements at once (50 is the limit)"])

    check = WriteCheck(True)
    needs = []
    for text in parts:
        try:
            tree = sqlglot.parse_one(text, read="postgres")
        except ParseError:
            tree = None
            if not re.match(r"\s*(create|drop|alter|grant|revoke|vacuum|analyze|reindex|cluster|comment|refresh|truncate|do|call)\b", text, re.I):
                check.valid = False
                check.errors.append(f"SQL syntax error in: {text[:80]}")
        except Exception:
            tree = None
        kind, target, danger, label = _describe(text, tree)
        if tree is not None and not isinstance(tree, exp.Command) and kind.split()[0] not in KNOWN_WRITE:
            check.valid = False
            check.errors.append(f"SQL syntax error in: {text[:80]}")
        upper = re.sub(r"\s+", " ", text.upper())
        if kind == "CREATE DATABASE" or upper.startswith("CREATE DATABASE"):
            kind = "CREATE DATABASE"
            name = re.match(r"\s*CREATE\s+DATABASE\s+\"?([\w]+)", text, re.I)
            target = name.group(1) if name else target
            if not target or not DB_NAME.match(target):
                check.valid = False
                check.errors.append("Database names can use letters, numbers and underscores only")
            check.create_database = target
        if kind == "DROP DATABASE" or upper.startswith("DROP DATABASE"):
            kind, danger = "DROP DATABASE", "high"
            name = re.match(r"\s*DROP\s+DATABASE\s+(?:IF\s+EXISTS\s+)?\"?([\w]+)", text, re.I)
            target = name.group(1) if name else target
            label = f"Permanently delete the whole database {target}"
            check.drop_database = check.drop_database or target
            if target:
                check.drop_databases.append(target)
        if any(upper.startswith(k) for k in OWN_TRANSACTION):
            check.own_transaction = True
        if danger in ("medium", "high"):
            needs.append(target or "CONFIRM")
        check.statements.append(WriteStatement(text, kind, target, danger, label))

    only_drops = all(s.kind == "DROP DATABASE" for s in check.statements)
    if check.own_transaction and len(check.statements) > 1 and not only_drops:
        check.valid = False
        check.errors.append(f"{check.statements[0].kind if check.statements[0].kind in OWN_TRANSACTION else 'CREATE DATABASE or DROP DATABASE'} has to be sent on its own")
    check.errors = list(dict.fromkeys(check.errors))
    check.read_only = all(s.kind == "SELECT" for s in check.statements)
    if needs:
        check.confirm_text = needs[0] if len(set(needs)) == 1 else "CONFIRM"
    return check


def plain_listing(sql: str) -> str | None:
    try:
        tree = sqlglot.parse_one(sql, read="postgres")
    except Exception:
        return None
    if not isinstance(tree, exp.Select):
        return None
    if tree.args.get("group") or tree.args.get("distinct") or tree.args.get("having") or tree.args.get("joins"):
        return None
    if tree.find(exp.AggFunc) or tree.find(exp.Window) or tree.args.get("with"):
        return None
    source = tree.args.get("from") or tree.args.get("from_")
    if source is None or not isinstance(source.this, exp.Table):
        return None
    return source.this.name


def add_default_order(sql: str, keys: dict[str, list[str]]) -> str:
    table = plain_listing(sql)
    if not table:
        return sql
    tree = sqlglot.parse_one(sql, read="postgres")
    if tree.args.get("order"):
        return sql
    cols = keys.get(table) or []
    if not cols:
        return sql
    order = ", ".join(f'"{c}"' if not re.fullmatch(r"[a-z_][a-z0-9_]*", c) else c for c in cols)
    body = sql.strip().rstrip(";")
    limit = re.search(r"\b(LIMIT|OFFSET|FETCH)\b(?![^()]*\))", body, re.I)
    if limit:
        return f"{body[:limit.start()].rstrip()} ORDER BY {order} {body[limit.start():]}"
    return f"{body} ORDER BY {order}"

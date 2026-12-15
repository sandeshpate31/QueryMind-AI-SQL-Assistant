import re
import threading
import time

from app.db.target import active_database, get_engine

CACHE_SECONDS = 300
LOW_CARDINALITY = 12
CONTEXT_TABLE_LIMIT = 12

_cache: dict[str, dict] = {}
_lock = threading.Lock()

COLUMNS_SQL = """
SELECT c.table_name, c.column_name, c.data_type, c.udt_name, c.character_maximum_length,
       c.numeric_precision, c.numeric_scale, c.is_nullable, c.column_default, c.ordinal_position
FROM information_schema.columns c
JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
WHERE c.table_schema = 'public' AND t.table_type IN ('BASE TABLE', 'VIEW')
ORDER BY c.table_name, c.ordinal_position
"""

TABLES_SQL = """
SELECT cls.relname, cls.relkind, GREATEST(cls.reltuples, 0)::bigint, obj_description(cls.oid, 'pg_class')
FROM pg_class cls
JOIN pg_namespace n ON n.oid = cls.relnamespace
WHERE n.nspname = 'public' AND cls.relkind IN ('r', 'v', 'p') AND has_table_privilege(cls.oid, 'SELECT')
ORDER BY cls.relname
"""

KEYS_SQL = """
SELECT con.contype, src.relname, sa.attname, tgt.relname, ta.attname
FROM pg_constraint con
JOIN pg_class src ON src.oid = con.conrelid
JOIN pg_namespace n ON n.oid = src.relnamespace
CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS sk(attnum, ord)
JOIN pg_attribute sa ON sa.attrelid = con.conrelid AND sa.attnum = sk.attnum
LEFT JOIN pg_class tgt ON tgt.oid = con.confrelid
LEFT JOIN LATERAL unnest(con.confkey) WITH ORDINALITY AS tk(attnum, ord) ON tk.ord = sk.ord
LEFT JOIN pg_attribute ta ON ta.attrelid = con.confrelid AND ta.attnum = tk.attnum
WHERE n.nspname = 'public' AND con.contype IN ('p', 'f')
ORDER BY src.relname, sk.ord
"""


def _type_label(data_type, udt, length, precision, scale):
    if data_type == "character varying":
        return f"varchar({length})" if length else "varchar"
    if data_type == "character":
        return f"char({length})" if length else "char"
    if data_type == "numeric" and precision:
        return f"numeric({precision},{scale or 0})"
    if data_type == "USER-DEFINED":
        return udt
    if data_type == "ARRAY":
        return udt.lstrip("_") + "[]"
    return {
        "timestamp without time zone": "timestamp",
        "timestamp with time zone": "timestamptz",
        "double precision": "double",
    }.get(data_type, data_type)


def _quote(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _load(database: str) -> dict:
    raw = get_engine(database).raw_connection()
    try:
        cur = raw.cursor()
        cur.execute(TABLES_SQL)
        tables = {}
        for name, kind, estimate, comment in cur.fetchall():
            tables[name] = {
                "name": name,
                "kind": "view" if kind == "v" else "table",
                "comment": comment,
                "row_count": int(estimate),
                "columns": [],
                "primary_key": [],
                "foreign_keys": [],
                "referenced_by": [],
            }

        cur.execute(COLUMNS_SQL)
        for table, col, dtype, udt, length, prec, scale, nullable, default, _ in cur.fetchall():
            if table not in tables:
                continue
            tables[table]["columns"].append({
                "name": col,
                "type": _type_label(dtype, udt, length, prec, scale),
                "nullable": nullable == "YES",
                "default": default,
                "is_primary_key": False,
                "references": None,
                "sample_values": None,
            })

        cur.execute(KEYS_SQL)
        relationships = []
        for kind, src, src_col, tgt, tgt_col in cur.fetchall():
            if src not in tables:
                continue
            t = tables[src]
            col = next((c for c in t["columns"] if c["name"] == src_col), None)
            if kind == "p":
                t["primary_key"].append(src_col)
                if col:
                    col["is_primary_key"] = True
            elif tgt:
                ref = {"table": tgt, "column": tgt_col}
                t["foreign_keys"].append({"column": src_col, "table": tgt, "ref_column": tgt_col})
                if col:
                    col["references"] = ref
                if tgt in tables:
                    tables[tgt]["referenced_by"].append({"table": src, "column": src_col})
                relationships.append({"from_table": src, "from_column": src_col, "to_table": tgt, "to_column": tgt_col})

        for t in tables.values():
            if t["row_count"] == 0 and t["kind"] == "table":
                cur.execute(f"SELECT COUNT(*) FROM (SELECT 1 FROM {_quote(t['name'])} LIMIT 100000) s")
                t["row_count"] = cur.fetchone()[0]
            for c in t["columns"]:
                if not re.match(r"^(varchar|char|text|bpchar)", c["type"]) or c["is_primary_key"]:
                    continue
                if re.search(r"(name|email|phone|sku|description|address|title|comment)", c["name"]):
                    continue
                cur.execute(
                    f"SELECT {_quote(c['name'])}::text FROM (SELECT {_quote(c['name'])} FROM {_quote(t['name'])} "
                    f"LIMIT 5000) s WHERE {_quote(c['name'])} IS NOT NULL GROUP BY 1 ORDER BY COUNT(*) DESC "
                    f"LIMIT {LOW_CARDINALITY + 1}"
                )
                values = [r[0] for r in cur.fetchall()]
                if 0 < len(values) <= LOW_CARDINALITY:
                    c["sample_values"] = values
        raw.rollback()
    finally:
        raw.close()

    return {
        "database": database,
        "tables": list(tables.values()),
        "relationships": relationships,
        "loaded_at": time.time(),
    }


def get_schema(refresh: bool = False) -> dict:
    database = active_database()
    with _lock:
        entry = _cache.get(database)
        fresh = entry is not None and time.time() - entry["at"] < CACHE_SECONDS
        if refresh or not fresh:
            entry = {"data": _load(database), "at": time.time()}
            _cache[database] = entry
        return entry["data"]


def clear_cache() -> None:
    with _lock:
        _cache.clear()


def table_names() -> set[str]:
    return {t["name"] for t in get_schema()["tables"]}


def primary_keys() -> dict[str, list[str]]:
    return {t["name"]: list(t.get("primary_key") or []) for t in get_schema()["tables"]}


def _words(text: str) -> set[str]:
    words = set()
    for w in re.findall(r"[a-z0-9]+", text.lower()):
        words.add(w)
        if w.endswith("ies"):
            words.add(w[:-3] + "y")
        elif w.endswith("s"):
            words.add(w[:-1])
        else:
            words.add(w + "s")
    return words


def relevant_tables(question: str) -> list[dict]:
    schema = get_schema()
    tables = schema["tables"]
    if len(tables) <= CONTEXT_TABLE_LIMIT:
        return tables

    q = _words(question)
    scored = []
    for t in tables:
        score = 0
        name_words = _words(t["name"].replace("_", " "))
        score += 5 * len(q & name_words)
        for c in t["columns"]:
            score += len(q & _words(c["name"].replace("_", " ")))
        scored.append((score, t))
    scored.sort(key=lambda x: -x[0])
    chosen = {t["name"] for s, t in scored[:CONTEXT_TABLE_LIMIT // 2] if s > 0}
    if not chosen:
        chosen = {t["name"] for _, t in scored[:CONTEXT_TABLE_LIMIT]}
    by_name = {t["name"]: t for t in tables}
    for name in list(chosen):
        t = by_name[name]
        for fk in t["foreign_keys"]:
            chosen.add(fk["table"])
        for ref in t["referenced_by"]:
            if len(chosen) < CONTEXT_TABLE_LIMIT:
                chosen.add(ref["table"])
    return [by_name[n] for n in sorted(chosen) if n in by_name][:CONTEXT_TABLE_LIMIT]


def schema_prompt(tables: list[dict]) -> str:
    if not tables:
        return "(This database has no tables yet.)"
    lines = []
    for t in tables:
        header = f"TABLE {t['name']} (~{t['row_count']} rows)"
        if t["comment"]:
            header += f" -- {t['comment']}"
        lines.append(header)
        for c in t["columns"]:
            parts = [f"  {c['name']} {c['type']}"]
            if c["is_primary_key"]:
                parts.append("PRIMARY KEY")
            if c["references"]:
                parts.append(f"REFERENCES {c['references']['table']}({c['references']['column']})")
            if not c["nullable"] and not c["is_primary_key"]:
                parts.append("NOT NULL")
            if c["sample_values"]:
                parts.append("values: " + ", ".join(f"'{v}'" for v in c["sample_values"]))
            lines.append(" ".join(parts))
        lines.append("")
    return "\n".join(lines).strip()


def preview(table: str, limit: int = 20) -> dict:
    if table not in table_names():
        raise KeyError(table)
    from app.services.query_executor import execute
    return execute(f"SELECT * FROM {_quote(table)} LIMIT {max(1, min(limit, 100))}", max_rows=100)

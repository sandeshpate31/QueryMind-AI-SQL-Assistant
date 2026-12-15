import json
import re
import time
from collections.abc import Iterator

import sqlglot
from sqlglot import exp

from app.db.app_store import SessionLocal
from app.models import AIEvent
from app.services import ollama_service, prompts, schema_service, settings_service, sql_validator

GREETINGS = {"hi", "hello", "hey", "hii", "yo", "sup", "thanks", "thank", "thankyou", "ok", "okay", "bye",
             "bruh", "lol", "hmm", "test", "good", "morning", "evening", "night", "nice", "cool", "wow"}

HELP_MESSAGE = ("I answer questions about your database. Try something like \"Top 10 customers by total spend\" "
                "or \"Monthly revenue in 2025\".")


def _record(kind: str, model: str, ok: bool, started: float) -> float:
    ms = round((time.perf_counter() - started) * 1000, 1)
    try:
        with SessionLocal() as s:
            s.add(AIEvent(kind=kind, model=model, ok=ok, duration_ms=ms))
            s.commit()
    except Exception:
        pass
    return ms


def quick_reply(question: str) -> str | None:
    words = re.findall(r"[a-z0-9]+", question.lower())
    if not words:
        return HELP_MESSAGE
    vocab = set()
    for t in schema_service.get_schema()["tables"]:
        vocab.update(re.findall(r"[a-z0-9]+", t["name"]))
        for c in t["columns"]:
            vocab.update(re.findall(r"[a-z0-9]+", c["name"]))
    touches_data = any(w in vocab or w.rstrip("s") in vocab for w in words)
    if len(words) <= 3 and not touches_data and (set(words) & GREETINGS or len(words) <= 2):
        return HELP_MESSAGE
    return None


def _messages(question: str, schema_text: str) -> list[dict]:
    msgs = [{"role": "system", "content": prompts.GENERATE_SYSTEM.format(schema=schema_text)}]
    for q, a in prompts.GENERATE_EXAMPLES:
        msgs.append({"role": "user", "content": q})
        msgs.append({"role": "assistant", "content": a})
    msgs.append({"role": "user", "content": question})
    return msgs


def _interpret(raw: str) -> dict:
    text = re.sub(r"<think>.*?</think>", "", raw, flags=re.S | re.I).strip()
    m = re.search(r"NOT_SQL\s*:\s*(.+)", text, re.S)
    if m and not re.match(r"\s*(select|with)\b", text, re.I):
        return {"kind": "message", "message": m.group(1).strip().split("\n")[0], "sql": None}
    sql = sql_validator.clean_sql(text)
    if not re.match(r"\s*\(*\s*(select|with)\b", sql, re.I) and not re.match(
            r"\s*(insert|update|delete|drop|alter|create|truncate)\b", sql, re.I):
        return {"kind": "message", "message": HELP_MESSAGE, "sql": None}
    return {"kind": "sql", "sql": sql, "message": None}


def generate_stream(question: str) -> Iterator[dict]:
    question = question.strip()
    model = settings_service.model()
    started = time.perf_counter()

    tables = schema_service.relevant_tables(question)
    yield {"type": "meta", "model": model, "context_tables": [t["name"] for t in tables]}

    reply = quick_reply(question)
    if reply:
        yield {"type": "result", "kind": "message", "message": reply, "sql": None, "validation": None,
               "duration_ms": round((time.perf_counter() - started) * 1000, 1)}
        return

    raw = ""
    try:
        for piece in ollama_service.chat_stream(_messages(question, schema_service.schema_prompt(tables)),
                                                max_tokens=700):
            raw += piece
            yield {"type": "token", "content": piece}
    except ollama_service.OllamaError as e:
        _record("generate", model, False, started)
        yield {"type": "error", "kind": e.kind, "message": e.message}
        return

    result = _interpret(raw)
    validation = None
    if result["kind"] == "sql":
        validation = sql_validator.validate(result["sql"], schema_service.table_names()).to_dict()
    ms = _record("generate", model, True, started)
    yield {"type": "result", **result, "validation": validation, "duration_ms": ms}


def generate(question: str) -> dict:
    final = {}
    for event in generate_stream(question):
        if event["type"] in ("result", "error"):
            final = event
        if event["type"] == "meta":
            final["context_tables"] = event["context_tables"]
    return final


def _structure_steps(sql: str) -> list[dict]:
    try:
        tree = sqlglot.parse_one(sql, read="postgres")
    except Exception:
        return []
    steps = []
    if tree.find(exp.With):
        names = ", ".join(c.alias_or_name for c in tree.find_all(exp.CTE))
        steps.append({"clause": "WITH", "explanation": f"Builds a temporary named result ({names}) that the main query can use like a table."})
    if isinstance(tree, exp.Union):
        steps.append({"clause": "UNION", "explanation": "Runs two queries and stacks their results on top of each other into one table."})
    select = tree if isinstance(tree, exp.Select) else tree.find(exp.Select)
    if select is None:
        return steps
    cols = [e.alias_or_name or e.sql() for e in select.expressions][:6]
    aggs = sorted({type(a).__name__.upper() for e in select.expressions for a in e.find_all(exp.AggFunc)})
    text = f"Chooses the columns to show: {', '.join(cols)}."
    if aggs:
        text += f" Uses {', '.join(aggs)} to calculate totals or counts."
    steps.append({"clause": "SELECT", "explanation": text})
    src = select.args.get("from_") or select.args.get("from")
    if src:
        steps.append({"clause": "FROM", "explanation": f"Reads the data from the {src.this.sql()} table."})
    for j in select.args.get("joins") or []:
        on = j.args.get("on")
        steps.append({"clause": "JOIN", "explanation": f"Connects {j.this.sql()} to the other rows"
                      + (f" where {on.sql()}." if on is not None else ".")})
    if select.args.get("where"):
        steps.append({"clause": "WHERE", "explanation": f"Keeps only rows where {select.args['where'].this.sql()}."})
    if select.args.get("group"):
        steps.append({"clause": "GROUP BY", "explanation": f"Puts rows with the same {', '.join(g.sql() for g in select.args['group'].expressions)} into one group so totals are calculated per group."})
    if select.args.get("having"):
        steps.append({"clause": "HAVING", "explanation": f"Keeps only groups where {select.args['having'].this.sql()}."})
    order = tree.args.get("order") or select.args.get("order")
    if order:
        parts = [f"{o.this.sql()} {'descending' if o.args.get('desc') else 'ascending'}" for o in order.expressions]
        steps.append({"clause": "ORDER BY", "explanation": f"Sorts the result by {', '.join(parts)}."})
    limit = tree.args.get("limit") or select.args.get("limit")
    if limit:
        steps.append({"clause": "LIMIT", "explanation": f"Returns at most {limit.expression.sql()} rows."})
    if any(isinstance(s, exp.Subquery) for s in select.find_all(exp.Subquery)):
        steps.append({"clause": "SUBQUERY", "explanation": "Contains a query inside another query, whose result is used by the outer query."})
    return steps


def explain(question: str, sql: str) -> dict:
    model = settings_service.model()
    started = time.perf_counter()
    fallback = {"summary": "This query reads data from the database to answer your question.",
                "steps": _structure_steps(sql), "tips": [], "source": "rules"}
    try:
        raw = ollama_service.chat(
            [{"role": "system", "content": prompts.EXPLAIN_SYSTEM.format()},
             {"role": "user", "content": f"Question: {question or 'Not given'}\n\nSQL:\n{sql}"}],
            temperature=0.1, max_tokens=700, json_mode=True,
        )
    except ollama_service.OllamaError as e:
        _record("explain", model, False, started)
        return {**fallback, "error": e.message, "duration_ms": None}

    try:
        data = json.loads(re.sub(r"<think>.*?</think>", "", raw, flags=re.S))
        steps = [s for s in data.get("steps", []) if isinstance(s, dict) and s.get("clause") and s.get("explanation")]
        result = {
            "summary": str(data.get("summary") or fallback["summary"]).strip(),
            "steps": [{"clause": str(s["clause"]).upper(), "explanation": str(s["explanation"]).strip()} for s in steps]
            or fallback["steps"],
            "tips": [str(t) for t in data.get("tips", []) if t][:2],
            "source": "ai",
        }
    except (json.JSONDecodeError, AttributeError, TypeError):
        result = {**fallback, "summary": raw.strip()[:400] or fallback["summary"]}
    result["duration_ms"] = _record("explain", model, True, started)
    result["error"] = None
    return result


def fix(question: str, sql: str, error: str) -> dict:
    model = settings_service.model()
    started = time.perf_counter()
    tables = schema_service.relevant_tables(f"{question} {sql}")
    try:
        raw = ollama_service.chat(
            [{"role": "system", "content": prompts.FIX_SYSTEM.format(schema=schema_service.schema_prompt(tables))},
             {"role": "user", "content": prompts.FIX_USER.format(question=question or "Not given", sql=sql, error=error)}],
            max_tokens=700,
        )
    except ollama_service.OllamaError as e:
        _record("fix", model, False, started)
        return {"ok": False, "error": e.message, "kind": e.kind}

    fixed = sql_validator.clean_sql(raw)
    validation = sql_validator.validate(fixed, schema_service.table_names()).to_dict()
    ms = _record("fix", model, True, started)
    return {"ok": True, "sql": fixed, "validation": validation, "changed": fixed.strip() != sql.strip(),
            "duration_ms": ms, "error": None}

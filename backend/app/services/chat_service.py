import json
import re
import time
from collections.abc import Iterator
from datetime import date

from app.db.app_store import SessionLocal
from app.db.target import active_database, database_names, list_databases
from app.models import QueryHistory
from app.services import (ai_service, chat_prompts, fuzzy, ollama_service, query_executor, schema_service,
                          settings_service, sql_validator, write_service)

CHAT_ROWS = 200
HISTORY_TURNS = 8
INTENTS = {"data", "change", "chat", "list_databases", "switch_database", "describe_database"}

HINGLISH_WORDS = {
    "kya", "kitne", "kitna", "kitni", "kaun", "kaunsa", "kaunse", "kis", "kise", "sabse", "dikhao", "dikha", "batao",
    "bata", "hai", "hain", "mein", "mai", "me", "ka", "ki", "ke", "se", "aur", "nahi", "kar", "karo", "wale", "wali",
    "kab", "kahan", "pichle", "pichhle", "saal", "mahine", "zyada", "jyada", "kam", "sab", "bhai", "yaar", "acha",
    "accha", "theek", "thik", "namaste", "kaise", "ho", "mujhe", "meko", "muje", "chahiye", "konsa", "konse", "banao",
    "bana", "banaye", "uska", "iska", "toh", "tu", "tum", "aap", "abe", "galat", "sahi", "rha", "raha", "rahi",
    "puch", "pooch", "dekh", "dekho", "kuch", "matlab", "haan", "nhi", "kr", "krdo", "kardo", "hata", "daalo",
}


WEAK_HINGLISH = {"me", "mai", "ho", "se", "ka", "ki", "ke", "kam", "kar", "tu", "bata", "sab", "kis", "dekh"}


def detect_language(text: str) -> str:
    if re.search(r"[ऀ-ॿ]", text):
        return "hi"
    words = re.findall(r"[a-z]+", text.lower())
    strong = sum(w in HINGLISH_WORDS and w not in WEAK_HINGLISH for w in words)
    weak = sum(w in WEAK_HINGLISH for w in words)
    if words and strong and strong + weak / 2 >= max(1, len(words) / 4):
        return "hinglish"
    return "en"


def _t(key: str, lang: str, **kw) -> str:
    return chat_prompts.TEXT[key][lang].format(**kw)


def _ms(started: float) -> float:
    return round((time.perf_counter() - started) * 1000, 1)


def _plain(question: str) -> str:
    return question.split("\n(Possible typos:")[0]


def _save(question: str, sql: str, status: str, tables: list[str], row_count=None, ms=None, error=None) -> None:
    question = _plain(question)
    try:
        with SessionLocal() as s:
            s.add(QueryHistory(question=question, sql=sql, status=status, source="ai", model=settings_service.model(),
                               row_count=row_count, execution_ms=ms, error=error,
                               tables=",".join(tables)[:400] if tables else None))
            s.commit()
    except Exception:
        pass


RETRY = re.compile(r"\s*(ok(ay)?\s+)?(please\s+)?(try( it)?( now| again)?|retry|again|do it( now)?|now do it|run it( now)?|go( ahead)?|"
                   r"ab karo|ab kar|phir se( karo| try karo)?|dobara( karo)?|kar do|karo|ab try karo)\W*\s*", re.I)
LANGUAGE_ASK = re.compile(r"hindi|english|hinglish|angrezi|angreji|हिंदी|हिन्दी|अंग्रेज", re.I)
LIST_DBS = re.compile(r"\s*(show|list|display|which|what|kaunse|konse|kon se|sab)?\s*(all\s+|my\s+|the\s+)*(databases?|dbs?)"
                      r"(\s+(do i have|are there|hai|hain|dikhao|batao|list))?\W*\s*", re.I)
DESCRIBE = re.compile(r"\s*(show|list)\s+(all\s+)?tables\W*\s*|\s*what('?s| is) in (this|the) (database|db)\W*\s*", re.I)


def _line(text: str | None, size: int = 300) -> str:
    return (text or "").strip().replace("\n", " ")[:size]


def _transcript(history: list[dict], limit: int = 6) -> str:
    lines = []
    for turn in history[-limit:]:
        if turn.get("role") == "user":
            lines.append(f"User: {_line(turn.get('content'))}")
        else:
            note = _line(turn.get("note"), 400)
            lines.append(f"Assistant: {_line(turn.get('content'), 200)}" + (f" [{note}]" if note else ""))
    return "\n".join(lines) or "(no earlier messages)"


def _activity(history: list[dict], limit: int = 8) -> str:
    lines = []
    asked = None
    for turn in history[-limit:]:
        if turn.get("role") == "user":
            asked = _line(turn.get("content"), 120)
        elif turn.get("note"):
            lines.append(f'- "{asked}": {_line(turn.get("note"), 400)}')
    return "\n".join(lines) or "- Nothing has run yet in this chat."


def _fallback_route(question: str) -> dict:
    q = question.lower()
    if re.search(r"\b(create|insert|add|update|delete|remove|drop|rename|alter|banao|bana|banaye|hata|daalo|edit)\b", q):
        return {"intent": "change"}
    if re.search(r"\b(databases|dbs)\b", q):
        return {"intent": "list_databases"}
    if re.fullmatch(r"\s*(hi+|hello|hey|thanks?|thank you|ok|okay|namaste|bye|bruh|lol)\W*\s*", q):
        return {"intent": "chat"}
    if re.match(r"\s*(why|how|what is|teach|explain|kyu|kyun|kaise)\b", q):
        return {"intent": "chat"}
    return {"intent": "data"}


def _quick_route(question: str) -> dict | None:
    if LIST_DBS.fullmatch(question):
        return {"intent": "list_databases", "database": None, "language": None}
    if DESCRIBE.fullmatch(question):
        return {"intent": "describe_database", "database": None, "language": None}
    return None


def route(question: str, history: list[dict], tables: list[str], databases: list[str]) -> dict:
    quick = _quick_route(question)
    if quick:
        return quick
    system = chat_prompts.ROUTER_SYSTEM.format(
        database=active_database(),
        databases=", ".join(databases) or "none",
        tables=", ".join(tables) or "no tables yet",
    )
    user = f"Conversation so far:\n{_transcript(history)}\n\nLast message: {question}"
    try:
        raw = ollama_service.chat([{"role": "system", "content": system}, {"role": "user", "content": user}],
                                  temperature=0, max_tokens=80, json_mode=True)
        data = json.loads(re.sub(r"<think>.*?</think>", "", raw, flags=re.S).strip())
        if not isinstance(data, dict) or data.get("intent") not in INTENTS:
            raise ValueError
    except (json.JSONDecodeError, ValueError, TypeError):
        data = _fallback_route(question)
    lang = data.get("language") if LANGUAGE_ASK.search(question) else None
    return {
        "intent": data.get("intent"),
        "database": data.get("database") if isinstance(data.get("database"), str) else None,
        "language": lang if lang in ("en", "hi", "hinglish") else None,
    }


def _sql_messages(system: str, question: str, history: list[dict]) -> list[dict]:
    msgs = [{"role": "system", "content": system}]
    recent = history[-HISTORY_TURNS:]
    for i, turn in enumerate(recent[:-1]):
        nxt = recent[i + 1]
        content = (turn.get("content") or "").strip()
        sql = (nxt.get("sql") or "").strip()
        if turn.get("role") == "user" and content and nxt.get("role") == "assistant" and sql and nxt.get("kind") != "change":
            msgs.append({"role": "user", "content": content[:1000]})
            msgs.append({"role": "assistant", "content": sql[:3000]})
    msgs.append({"role": "user", "content": question})
    return msgs


def _schema_for(question: str, history: list[dict]) -> tuple[str, list[str]]:
    context = " ".join([t.get("content") or "" for t in history[-4:] if t.get("role") == "user"] + [question])
    tables = schema_service.relevant_tables(context)
    return schema_service.schema_prompt(tables), [t["name"] for t in tables]


def _stream_text(messages: list[dict], temperature: float, max_tokens: int) -> Iterator[dict]:
    for piece in ollama_service.chat_stream(messages, temperature=temperature, max_tokens=max_tokens):
        yield {"type": "text", "content": piece}


def _table_result(columns: list[tuple[str, str]], rows: list[list]) -> dict:
    return {
        "type": "result", "sql": "", "fixed": False, "tables": [],
        "columns": [{"name": n, "type": t} for n, t in columns],
        "rows": rows, "row_count": len(rows), "truncated": False, "execution_ms": 0,
    }


def _describe(lang: str) -> Iterator[dict]:
    schema = schema_service.get_schema(refresh=True)
    db = schema["database"]
    tables = schema["tables"]
    if not tables:
        yield {"type": "text", "content": _t("empty_db", lang, db=db)}
        return
    names = ", ".join(t["name"] for t in tables)
    yield {"type": "text", "content": _t("describe", lang, db=db, n=len(tables), names=names, first=tables[0]["name"])}
    yield _table_result(
        [("table_name", "text"), ("rows", "number"), ("columns", "number"), ("column_names", "text")],
        [[t["name"], t["row_count"], len(t["columns"]), ", ".join(c["name"] for c in t["columns"])] for t in tables],
    )


def _chat_reply(question: str, history: list[dict], lang: str, write_on: bool, extra: str | None = None) -> Iterator[dict]:
    schema = schema_service.get_schema()
    activity = _activity(history)
    if extra:
        activity += f"\n- Just now: {extra}"
    system = chat_prompts.CHAT_SYSTEM.format(
        database=schema["database"],
        tables=", ".join(t["name"] for t in schema["tables"]) or "none yet",
        databases=", ".join(database_names()),
        write_state="unlocked" if write_on else "locked",
        activity=activity,
        language_rule=chat_prompts.LANGUAGE_RULES[lang],
    )
    msgs = [{"role": "system", "content": system}]
    for turn in history[-6:]:
        content = (turn.get("content") or "").strip()
        if content and turn.get("role") == "user":
            msgs.append({"role": "user", "content": content[:800]})
        elif content:
            msgs.append({"role": "assistant", "content": content[:400]})
    msgs.append({"role": "user", "content": question})
    yield from _stream_text(msgs, 0.5, 1200)


def _generate_sql(system: str, question: str, history: list[dict]) -> Iterator[dict | str]:
    raw = ""
    for piece in ollama_service.chat_stream(_sql_messages(system, question, history), temperature=0.05, max_tokens=900):
        raw += piece
        yield {"type": "sql_token", "content": piece}
    yield raw


def _answer(question: str, result: dict, lang: str, listing: str | None = None) -> Iterator[dict]:
    n = result["row_count"]
    if listing and (n == 0 or n > 5):
        if n == 0:
            key = "no_rows"
        else:
            key = "listing_more" if result["truncated"] or n >= 100 else "listing"
        yield {"type": "text", "content": _t(key, lang, n=n, table=listing, s="" if n == 1 else "s", verb="is" if n == 1 else "are")}
        return
    cols = [c["name"] for c in result["columns"]]
    shown = result["rows"][:20]
    lines = "\n".join(" | ".join("NULL" if v is None else str(v) for v in r) for r in shown) or "(no rows)"
    msgs = [
        {"role": "system", "content": chat_prompts.ANSWER_SYSTEM.format(language_rule=chat_prompts.ANSWER_LANGUAGE[lang])},
        {"role": "user", "content": f"Question: {question}\n\nColumns: {', '.join(cols)}\n"
                                    f"Rows (first {len(shown)} of {result['row_count']}"
                                    f"{', more were cut off' if result['truncated'] else ''}):\n{lines}"},
    ]
    got = False
    try:
        for e in _stream_text(msgs, 0.2, 260):
            got = True
            yield e
    except ollama_service.OllamaError:
        pass
    if not got:
        n = result["row_count"]
        text = {"en": f"Found {n} matching row{'s' if n != 1 else ''}. The full table is below.",
                "hi": f"{n} नतीजे मिले। पूरी जानकारी नीचे टेबल में है।",
                "hinglish": f"{n} results mile. Poori list neeche table mein hai."}[lang]
        yield {"type": "text", "content": text}


def _data(question: str, history: list[dict], lang: str, started: float, token: str | None = None) -> Iterator[dict]:
    schema_text, _ = _schema_for(question, history)
    if not schema_service.get_schema()["tables"]:
        yield {"type": "text", "content": _t("empty_db", lang, db=active_database())}
        yield {"type": "done", "kind": "reply", "duration_ms": _ms(started)}
        return
    system = chat_prompts.SQL_SYSTEM.format(today=date.today().isoformat(), database=active_database(), schema=schema_text)
    yield {"type": "status", "stage": "writing_sql"}
    raw = ""
    for item in _generate_sql(system, question, history):
        if isinstance(item, str):
            raw = item
        else:
            yield item

    cannot = re.search(r"CANNOT\s*:?\s*(.*)", raw, re.S | re.I)
    sql = sql_validator.clean_sql(re.sub(r"^[\s*#>]*SQL[\s*]*:?[\s*]*", "", raw.strip(), flags=re.I))
    if cannot and not re.match(r"\s*\(*\s*(select|with)\b", sql, re.I):
        reason = cannot.group(1).strip().split("\n")[0]
        yield {"type": "status", "stage": "thinking"}
        yield from _chat_reply(question, history, lang, write_service.available(token)[0],
                               extra=f"no SQL query could answer this ({reason}). Explain or help in words instead.")
        yield {"type": "done", "kind": "reply", "duration_ms": _ms(started)}
        return

    known = schema_service.table_names()
    check = sql_validator.validate(sql, known)
    if not check.valid:
        _save(question, sql, "blocked", check.tables, error="; ".join(check.errors))
        yield {"type": "text", "content": _t("failed", lang)}
        yield {"type": "done", "kind": "reply", "blocked": True, "sql": sql, "duration_ms": _ms(started)}
        return
    sql = sql_validator.add_default_order(sql, schema_service.primary_keys())

    yield {"type": "status", "stage": "running"}
    fixed = False
    limit = min(CHAT_ROWS * 5, settings_service.get("max_rows"))
    try:
        result = query_executor.execute(sql, max_rows=limit)
    except query_executor.QueryError as first:
        _save(question, sql, "error", check.tables, ms=first.execution_ms, error=first.message)
        if first.kind in ("connection", "timeout"):
            yield {"type": "error", "kind": first.kind, "message": first.message, "sql": sql}
            return
        yield {"type": "status", "stage": "fixing"}
        repair = ai_service.fix(question, sql, first.message)
        if not repair.get("ok") or not repair["validation"]["valid"]:
            yield {"type": "text", "content": _t("failed", lang)}
            yield {"type": "done", "kind": "reply", "sql": sql, "error": first.message, "duration_ms": _ms(started)}
            return
        sql = repair["sql"]
        check = sql_validator.validate(sql, known)
        try:
            result = query_executor.execute(sql, max_rows=limit)
            fixed = True
        except query_executor.QueryError as second:
            _save(question, sql, "error", check.tables, ms=second.execution_ms, error=second.message)
            yield {"type": "text", "content": _t("failed", lang)}
            yield {"type": "done", "kind": "reply", "sql": sql, "error": second.message, "duration_ms": _ms(started)}
            return

    _save(question, sql, "success", check.tables, row_count=result["row_count"], ms=result["execution_ms"])
    yield {
        "type": "result", "sql": sql, "fixed": fixed, "tables": check.tables,
        "columns": result["columns"], "rows": result["rows"][:CHAT_ROWS], "row_count": result["row_count"],
        "truncated": result["truncated"] or result["row_count"] > CHAT_ROWS, "execution_ms": result["execution_ms"],
    }
    yield {"type": "status", "stage": "answering"}
    yield from _answer(question, result, lang, sql_validator.plain_listing(sql) if not fixed else None)
    yield {"type": "done", "kind": "data", "duration_ms": _ms(started)}


DESTROY = re.compile(r"\b(delete|remove|drop|hata\w*|mita\w*|clear|truncate|erase|wipe|empty)\b", re.I)
BUILD = re.compile(r"\b(create|make|new|add|insert|banao|bana|banaye|bana do)\b", re.I)


def _mismatch(request: str, plan: dict) -> str | None:
    kinds = {st["kind"].split()[0] for st in plan["statements"]}
    if not kinds:
        return None
    if DESTROY.search(request) and not BUILD.search(request) and kinds <= {"CREATE", "INSERT"}:
        return "the request asks to delete or drop, but the SQL creates"
    if BUILD.search(request) and not DESTROY.search(request) and kinds <= {"DROP", "DELETE", "TRUNCATE"}:
        return "the request asks to create or add, but the SQL deletes"
    return None


def _change_request(question: str, history: list[dict]) -> str:
    if len(history) >= 2 and history[-1].get("kind") == "ask" and history[-2].get("role") == "user":
        return (f"{history[-2].get('content', '').strip()}\n"
                f"(You asked: {_line(history[-1].get('content'), 200)} The user answered: {question})")
    return question


def _parse_change(raw: str) -> tuple[str | None, str, list[str]]:
    text = re.sub(r"<think>.*?</think>", "", raw, flags=re.S | re.I).strip()
    ask = re.match(r"[\s*]*ASK\s*:\s*(.+)", text, re.S | re.I)
    if ask:
        return ask.group(1).strip().split("\n")[0], "", []
    notes = [m.strip().rstrip(".") for m in re.findall(r"^\s*(?:--\s*)?NOTE\s*:\s*(.+)$", text, re.M | re.I)]
    text = re.sub(r"^\s*(?:--\s*)?NOTE\s*:.*$", "", text, flags=re.M | re.I).strip()
    fence = re.search(r"```(?:sql|postgresql|postgres)?\s*(.*?)```", text, re.S | re.I)
    sql = (fence.group(1) if fence else re.sub(r"^[\s*#>]*SQL[\s*]*:?[\s*]*", "", text, flags=re.I)).strip().rstrip(";").strip()
    return None, sql, notes


def _change(question: str, history: list[dict], lang: str, token: str | None, started: float) -> Iterator[dict]:
    ok, reason = write_service.available(token)
    if not ok:
        key = "not_configured" if "backend/.env" in (reason or "") else "locked"
        yield {"type": "text", "content": _t(key, lang)}
        if key == "locked":
            yield {"type": "need_unlock"}
        yield {"type": "done", "kind": "need_unlock" if key == "locked" else "reply", "duration_ms": _ms(started)}
        return

    request = _change_request(question, history)
    schema_text, _ = _schema_for(request, history)
    try:
        dbs = database_names()
    except Exception:
        dbs = [active_database()]
    system = chat_prompts.CHANGE_SYSTEM.format(
        today=date.today().isoformat(), database=active_database(), schema=schema_text,
        databases=", ".join(dbs), protected=", ".join(write_service.protected_databases()))
    context = _transcript(history, 4)
    user = f"Earlier conversation, only for context:\n{context}\n\nREQUEST: {request}"
    yield {"type": "status", "stage": "writing_sql"}

    plan, sql = None, ""
    for attempt in range(2):
        msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        if attempt:
            msgs += [{"role": "assistant", "content": sql},
                     {"role": "user", "content": f"That SQL is wrong because {problem}. Write SQL that does exactly what the REQUEST says."}]
        raw = ""
        for piece in ollama_service.chat_stream(msgs, temperature=0.05, max_tokens=900):
            raw += piece
            yield {"type": "sql_token", "content": piece}
        ask, sql, notes = _parse_change(raw)
        if ask:
            yield {"type": "text", "content": ask}
            yield {"type": "done", "kind": "ask", "duration_ms": _ms(started)}
            return
        plan = write_service.preview(sql)
        problem = _mismatch(request, plan) if plan["valid"] else None
        if not problem:
            break
        yield {"type": "status", "stage": "fixing"}
    else:
        yield {"type": "text", "content": _t("bad_change", lang) + " " + problem + "."}
        yield {"type": "done", "kind": "reply", "blocked": True, "sql": sql, "duration_ms": _ms(started)}
        return

    if not plan["valid"]:
        yield {"type": "text", "content": _t("bad_change", lang) + " " + plan["errors"][0]}
        yield {"type": "done", "kind": "reply", "blocked": True, "sql": sql, "duration_ms": _ms(started)}
        return
    if plan["read_only"]:
        yield from _data(question, history, lang, started, token)
        return
    fixed_sql, more, ask = write_service.repair(plan)
    if fixed_sql != ";\n".join(st["sql"] for st in plan["statements"]):
        again = write_service.preview(fixed_sql)
        if again["valid"]:
            sql, plan = fixed_sql, again
            notes += more
    if ask and any(st["affected_rows"] == 0 for st in plan["statements"]):
        yield {"type": "text", "content": ask}
        yield {"type": "done", "kind": "ask", "duration_ms": _ms(started)}
        return
    text = _t("ready_danger" if plan["double_check"] else "ready", lang)
    if notes:
        text = _t("assumed", lang, items="; ".join(dict.fromkeys(notes))) + "\n\n" + text
    yield {"type": "text", "content": text}
    yield {"type": "confirm", **plan, "sql": sql}
    yield {"type": "done", "kind": "confirm", "duration_ms": _ms(started)}


def _resolve_retry(question: str, history: list[dict]) -> tuple[str, list[dict]]:
    if not RETRY.fullmatch(question):
        return question, history
    for i in range(len(history) - 1, -1, -1):
        turn = history[i]
        if turn.get("role") == "user" and not RETRY.fullmatch(turn.get("content") or ""):
            return turn["content"].strip(), history[:i]
    return question, history


def chat_stream(question: str, history: list[dict], language: str | None = None, token: str | None = None) -> Iterator[dict]:
    question, history = _resolve_retry(question.strip(), history)
    started = time.perf_counter()
    original = question
    model = settings_service.model()
    write_on, _ = write_service.available(token)

    try:
        dbs = database_names()
    except Exception:
        dbs = [active_database()]
    schema = schema_service.get_schema()
    yield {"type": "status", "stage": "thinking"}
    fixes = fuzzy.corrections(question, fuzzy.vocabulary(schema, dbs))
    question = original + fuzzy.hint(fixes)

    last_kind = history[-1].get("kind") if history else None
    try:
        if last_kind == "ask" and len(question.split()) <= 6 and not RETRY.fullmatch(question):
            decision = {"intent": "change", "database": None, "language": None}
        else:
            decision = _quick_route(fuzzy.apply(original, fixes)) or route(question, history, [t["name"] for t in schema["tables"]], dbs)
    except ollama_service.OllamaError as e:
        ai_service._record("chat", model, False, started)
        yield {"type": "error", "kind": e.kind, "message": e.message}
        return

    lang = language if language in ("en", "hi", "hinglish") else detect_language(original)
    if decision["language"]:
        lang = decision["language"]
        yield {"type": "set_language", "language": lang}
    yield {"type": "meta", "model": model, "language": lang, "intent": decision["intent"],
           "context_tables": [t["name"] for t in schema["tables"]], "database": schema["database"]}

    intent = decision["intent"]
    try:
        if intent == "chat":
            if decision["language"] and len(question.split()) <= 4:
                yield {"type": "text", "content": _t("language_set", lang)}
            else:
                yield from _chat_reply(question, history, lang, write_on)
            yield {"type": "done", "kind": "reply", "duration_ms": _ms(started)}
        elif intent == "list_databases":
            items = list_databases()
            yield {"type": "text", "content": _t("databases", lang, n=len(items), s="" if len(items) == 1 else "s", db=active_database())}
            yield _table_result(
                [("database", "text"), ("size_mb", "number"), ("active", "boolean")],
                [[d["name"], round((d["size"] or 0) / 1048576, 1), d["name"] == active_database()] for d in items],
            )
            yield {"type": "done", "kind": "data", "duration_ms": _ms(started)}
        elif intent == "switch_database":
            name = (decision["database"] or "").strip()
            name = fuzzy.closest(name, dbs) or name
            try:
                switched = write_service.switch_database(name)
            except write_service.WriteError:
                yield {"type": "text", "content": _t("no_such_db", lang, name=name or "?", names=", ".join(dbs))}
                yield {"type": "done", "kind": "reply", "duration_ms": _ms(started)}
                return
            yield {"type": "database", "database": switched}
            yield {"type": "text", "content": _t("switched", lang, db=switched) + " "}
            yield from _describe(lang)
            yield {"type": "done", "kind": "data", "duration_ms": _ms(started)}
        elif intent == "describe_database":
            yield from _describe(lang)
            yield {"type": "done", "kind": "data", "duration_ms": _ms(started)}
        elif intent == "change":
            yield from _change(question, history, lang, token, started)
        else:
            yield from _data(question, history, lang, started, token)
        ai_service._record("chat", model, True, started)
    except ollama_service.OllamaError as e:
        ai_service._record("chat", model, False, started)
        yield {"type": "error", "kind": e.kind, "message": e.message}

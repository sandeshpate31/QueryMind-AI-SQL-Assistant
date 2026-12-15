import pytest

from app.services import ai_service, ollama_service, query_executor

pytestmark = pytest.mark.live

QUESTIONS = [
    "How many customers are there?",
    "Top 5 customers by total amount spent",
    "Revenue by product category for delivered orders",
    "Number of orders per month in 2025",
    "Which payment method is used most often?",
    "Show the 3 most expensive and the 3 cheapest products",
]


def test_ollama_ready():
    status = ollama_service.status()
    assert status["online"], status["error"]
    assert status["model_available"], status["error"]


@pytest.mark.parametrize("question", QUESTIONS)
def test_real_model_writes_runnable_sql(db_available, question):
    result = ai_service.generate(question)
    assert result.get("type") == "result", result
    assert result["kind"] == "sql", result
    assert result["validation"]["valid"], result["validation"]
    run = query_executor.execute(result["sql"])
    assert run["row_count"] > 0


def test_real_model_refuses_small_talk(db_available):
    result = ai_service.generate("what is the weather in Mumbai today")
    assert result["kind"] == "message"


def test_real_model_explains(db_available):
    data = ai_service.explain("orders per city", "SELECT shipping_city, COUNT(*) FROM orders GROUP BY 1 ORDER BY 2 DESC")
    assert data["source"] == "ai"
    assert data["steps"]


def _intent(message, history=None):
    from app.services import chat_service
    events = list(chat_service.chat_stream(message, history or []))
    meta = next(e for e in events if e["type"] == "meta")
    text = "".join(e.get("content", "") for e in events if e["type"] == "text")
    return meta["intent"], text, events


@pytest.mark.parametrize("message,intent", [
    ("hi", "chat"),
    ("are you drunk", "chat"),
    ("show all customers from Pune", "data"),
    ("Delhi mai kitne customers hai?", "data"),
    ("create a new database for my school", "change"),
    ("which databases do I have", "list_databases"),
    ("show database", "list_databases"),
    ("delete all databases", "change"),
    ("customer 6 is missing from table", "data"),
    ("why is the chart not updated", "chat"),
    ("teach me sql from basics", "chat"),
    ("shwo custmers from pune", "data"),
    ("delet the cancelled ordrs", "change"),
])
def test_real_model_routes_messages(db_available, message, intent):
    got, text, _ = _intent(message)
    assert got == intent, text


def test_real_model_hinglish_reply_has_no_devanagari(db_available):
    import re
    from app.services import chat_service
    events = list(chat_service.chat_stream("bhai tu kaun hai?", [], "hinglish"))
    text = "".join(e.get("content", "") for e in events if e["type"] == "text")
    assert text and not re.search(r"[ऀ-ॿ]", text)


def test_real_model_english_question_gets_english(db_available):
    _, _, events = _intent("customer 6 is missing from table")
    meta = next(e for e in events if e["type"] == "meta")
    assert meta["language"] == "en"
    assert not any(e["type"] == "set_language" for e in events)


def test_real_model_shows_one_customer(db_available):
    _, _, events = _intent("show customer 6")
    result = next(e for e in events if e["type"] == "result")
    assert result["row_count"] == 1


def test_real_model_asks_for_database_name(db_available, monkeypatch):
    from app.services import chat_service, write_service
    monkeypatch.setattr(write_service, "available", lambda token=None: (True, None))
    events = list(chat_service._change("create new database", [], "en", None, 0.0))
    assert not any(e["type"] == "confirm" for e in events), events
    assert events[-1]["kind"] == "ask"


def test_real_model_delete_all_databases_only_drops(db_available, monkeypatch):
    from app.services import chat_service, write_service
    monkeypatch.setattr(write_service, "available", lambda token=None: (True, None))
    events = list(chat_service._change("delete all databases", [], "en", None, 0.0))
    confirm = next((e for e in events if e["type"] == "confirm"), None)
    if confirm:
        assert all(s["kind"] == "DROP DATABASE" for s in confirm["statements"])
        assert "querymind_demo" not in confirm["drop_databases"]
    else:
        assert events[-1]["kind"] in ("ask", "reply")

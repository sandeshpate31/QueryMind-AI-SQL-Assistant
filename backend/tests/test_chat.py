import json

import pytest

from app.services.chat_service import detect_language

pytestmark = pytest.mark.needs_fake


def chat(client, message, history=None, language="auto", token=None):
    headers = {"X-Write-Token": token} if token else {}
    with client.stream("POST", "/api/chat/stream", json={"message": message, "history": history or [], "language": language}, headers=headers) as r:
        assert r.status_code == 200
        events = [json.loads(line) for line in r.iter_lines() if line]
    text = "".join(e["content"] for e in events if e["type"] == "text")
    result = next((e for e in events if e["type"] == "result"), None)
    return events, text, result


@pytest.mark.parametrize("text,lang", [
    ("Top 5 customers by spend", "en"),
    ("दिल्ली में कितने ग्राहक हैं?", "hi"),
    ("sabse zyada orders kis city se aaye?", "hinglish"),
    ("Delhi mai kitne customers hai?", "hinglish"),
    ("abe bhai meko abhi jo databse banaye uska content toh dikha", "hinglish"),
    ("are you drunk", "en"),
    ("teach me sql from basics", "en"),
    ("customer 6 is missing from table", "en"),
    ("give me the top 5 products", "en"),
    ("mujhe top 5 products dikhao", "hinglish"),
    ("sab customers dikha do", "hinglish"),
])
def test_detect_language(text, lang):
    assert detect_language(text) == lang


def test_small_talk_is_a_real_reply(client):
    events, text, result = chat(client, "hi, who are you?")
    assert result is None
    assert "store data" in text
    meta = next(e for e in events if e["type"] == "meta")
    assert meta["intent"] == "chat"


def test_hinglish_chat_never_uses_devanagari(client, fake):
    _, text, _ = chat(client, "galat hai bhai", language="hinglish")
    assert text.startswith("Arre sorry")
    system = fake.app.state.requests[-1]["messages"][0]["content"]
    assert "Never use Devanagari" in system
    assert "Recent activity in this chat" in system


def test_chat_prompt_has_no_canned_examples(client, fake):
    chat(client, "hello")
    sent = fake.app.state.requests[-1]["messages"]
    assert sent[0]["role"] == "system" and sent[-1]["content"] == "hello"
    assert not any("नमस्ते! मैं आपके" in m["content"] for m in sent)


def test_language_request_switches_language(client):
    events, text, _ = chat(client, "hindi")
    assert {"type": "set_language", "language": "hi"} in events
    assert "हिंदी" in text


def test_data_question_runs_and_answers(client):
    events, text, result = chat(client, "top 5 customers by number of orders")
    stages = [e["stage"] for e in events if e["type"] == "status"]
    assert stages[:3] == ["thinking", "writing_sql", "running"]
    assert result["row_count"] == 5
    assert "comes out on top" in text


def test_hindi_and_hinglish_answers(client):
    _, text, result = chat(client, "दिल्ली में कितने ग्राहक हैं?")
    assert result["rows"][0][0] > 0 and "सबसे ऊपर" in text
    _, text, result = chat(client, "sabse zyada orders kis city se aaye?")
    assert result["columns"][0]["name"] == "city" and text.startswith("Sabse upar")


def test_follow_up_uses_previous_sql(client, fake):
    _, _, first = chat(client, "top 5 customers by number of orders")
    history = [
        {"role": "user", "content": "top 5 customers by number of orders"},
        {"role": "assistant", "content": "Here are the top customers", "sql": first["sql"]},
    ]
    _, _, second = chat(client, "now only for Pune", history)
    assert all(r[1] == "Pune" for r in second["rows"])


def test_refusals_in_history_are_not_sent_to_sql_prompt(client, fake):
    history = [
        {"role": "user", "content": "create a database"},
        {"role": "assistant", "content": "I'm sorry, but I can only read data."},
    ]
    chat(client, "top 5 customers", history)
    sql_call = next(r for r in reversed(fake.app.state.requests) if r["messages"][0]["content"].startswith("You write PostgreSQL SELECT"))
    assert not any("I'm sorry" in m["content"] for m in sql_call["messages"])


def test_cannot_answer_falls_back_to_a_real_reply(client, fake):
    _, text, result = chat(client, "what is the weather in pune")
    assert result is None and text
    system = fake.app.state.requests[-1]["messages"][0]["content"]
    assert system.startswith("You are QueryMind") and "no weather data" in system


def test_broken_sql_is_fixed_automatically(client):
    events, _, result = chat(client, "show the broken customer list")
    assert any(e["type"] == "status" and e["stage"] == "fixing" for e in events)
    assert result["fixed"] is True and result["row_count"] == 10


def test_router_bad_json_falls_back(client):
    events, _, result = chat(client, "this is not json, show orders")
    assert next(e for e in events if e["type"] == "meta")["intent"] == "data"
    assert result is not None


def test_list_and_describe_databases(client):
    events, text, result = chat(client, "which databases do I have")
    assert "querymind_demo" in [r[0] for r in result["rows"]]
    events, text, result = chat(client, "what is in this database")
    assert {r[0] for r in result["rows"]} >= {"orders", "customers"}


def test_switch_to_missing_database(client):
    _, text, _ = chat(client, "open nosuchdb")
    assert "nosuchdb" in text and "querymind_demo" in text


def test_change_needs_unlock(client):
    events, text, _ = chat(client, "create a suppliers table with sample data")
    assert {"type": "need_unlock"} in events
    assert "locked" in text


def test_offline_ollama(client, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "ollama_host", "http://127.0.0.1:1")
    events, _, _ = chat(client, "top 5 customers")
    assert events[-1]["type"] == "error" and events[-1]["kind"] == "offline"


def test_history_records_chat_queries(client):
    chat(client, "monthly revenue 2025")
    items = client.get("/api/history?search=date_trunc").json()["items"]
    assert items and items[0]["source"] == "ai" and items[0]["question"] == "monthly revenue 2025"


def test_plain_lists_are_sorted_by_id_and_not_retold(client, fake):
    events, text, result = chat(client, "show customers")
    assert result["sql"].endswith("ORDER BY customer_id LIMIT 10")
    assert [r[0] for r in result["rows"]] == list(range(1, 11))
    assert "sorted by id" in text
    assert not any(r["messages"][0]["content"].startswith("You turn database query results") for r in fake.app.state.requests[-2:])


def test_specific_row_is_looked_up(client):
    _, text, result = chat(client, "customer 6 is missing from table")
    assert result["row_count"] == 1 and result["rows"][0][0] == 6


def test_english_question_gets_english_even_after_hinglish(client):
    history = [{"role": "user", "content": "kitne customers hai bhai"}, {"role": "assistant", "content": "450 customers hain."}]
    events, _, _ = chat(client, "customer 6 is missing from table", history)
    assert next(e for e in events if e["type"] == "meta")["language"] == "en"


def test_router_language_needs_a_language_word(client, fake, monkeypatch):
    from app.services import chat_service
    monkeypatch.setattr(chat_service.ollama_service, "chat", lambda *a, **k: '{"intent": "chat", "database": null, "language": "hinglish"}')
    events, _, _ = chat(client, "why is the chart not updated")
    assert not any(e["type"] == "set_language" for e in events)


@pytest.mark.parametrize("message", ["show database", "show databases", "list dbs", "kaunse databases hai"])
def test_show_database_lists_databases(client, message):
    events, _, result = chat(client, message)
    assert next(e for e in events if e["type"] == "meta")["intent"] == "list_databases"
    assert "querymind_demo" in [r[0] for r in result["rows"]]


def test_chat_sees_recent_activity_and_not_old_noise(client, fake):
    history = [
        {"role": "user", "content": "kill yourself"},
        {"role": "assistant", "content": "I'm sorry if something is bothering you."},
        {"role": "user", "content": "change customer 6 city to Lucknow"},
        {"role": "assistant", "content": "This change has a final check.", "kind": "change",
         "note": "ran change: Change rows in customers (1 row changed)"},
        {"role": "user", "content": "show customers"},
        {"role": "assistant", "content": "Here are 10 rows", "sql": "SELECT * FROM customers LIMIT 10", "kind": "data",
         "note": "showed 10 rows"},
    ]
    chat(client, "why is the chart not updated", history)
    sent = fake.app.state.requests[-1]["messages"]
    assert "1 row changed" in sent[0]["content"] and "showed 10 rows" in sent[0]["content"]
    chat(client, "show customers", history)
    sql_call = next(r for r in reversed(fake.app.state.requests) if r["messages"][0]["content"].startswith("You write PostgreSQL SELECT"))
    assert not any("kill" in m["content"] or "Lucknow" in m["content"] for m in sql_call["messages"])


def test_long_replies_are_allowed(client, fake):
    chat(client, "teach me sql from basics")
    assert fake.app.state.requests[-1]["options"]["num_predict"] >= 1000


def test_retry_phrase_reruns_the_last_request(client):
    history = [{"role": "user", "content": "show customers"},
               {"role": "assistant", "content": "Write mode is locked", "kind": "need_unlock"}]
    _, _, result = chat(client, "try now", history)
    assert result is not None and result["row_count"] == 10


def test_typos_are_understood(client, fake):
    events, _, result = chat(client, "shwo databses")
    assert next(e for e in events if e["type"] == "meta")["intent"] == "list_databases"
    chat(client, "how many custmers in pune")
    sql_call = next(r for r in reversed(fake.app.state.requests) if r["messages"][0]["content"].startswith("You write PostgreSQL SELECT"))
    assert '"custmers" probably means "customers"' in sql_call["messages"][-1]["content"]


def test_history_keeps_the_question_without_typo_hints(client):
    chat(client, "monthly revenue for custmers")
    items = client.get("/api/history?search=custmers").json()["items"]
    assert items and "Possible typos" not in items[0]["question"]


def test_switch_database_with_a_typo(client):
    events, text, _ = chat(client, "open querymind_dmo")
    assert {"type": "database", "database": "querymind_demo"} in events

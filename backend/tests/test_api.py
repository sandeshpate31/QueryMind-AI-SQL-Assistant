import json

import pytest

pytestmark = pytest.mark.needs_fake


def stream(client, question):
    with client.stream("POST", "/api/ai/generate/stream", json={"question": question}) as r:
        assert r.status_code == 200
        return [json.loads(line) for line in r.iter_lines() if line]


def test_health(client):
    data = client.get("/api/health").json()
    assert data["database"]["connected"]
    assert data["ollama"]["online"]
    assert data["status"] == "ok"
    assert "password" not in json.dumps(data).lower()


def test_schema_endpoints(client):
    schema = client.get("/api/schema").json()
    assert len(schema["tables"]) == 6
    assert client.get("/api/schema/tables/orders").json()["primary_key"] == ["order_id"]
    assert client.get("/api/schema/tables/nope").status_code == 404
    preview = client.get("/api/schema/tables/products/preview?limit=5").json()
    assert preview["row_count"] == 5


def test_generate_stream_end_to_end(client):
    events = stream(client, "Show the top 5 customers by number of orders")
    assert events[0]["type"] == "meta"
    assert "customers" in events[0]["context_tables"]
    assert any(e["type"] == "token" for e in events)
    final = events[-1]
    assert final["type"] == "result" and final["kind"] == "sql"
    assert final["validation"]["valid"]
    assert final["sql"].startswith("SELECT")

    run = client.post("/api/query/execute", json={"sql": final["sql"], "question": "top 5", "source": "ai"}).json()
    assert run["status"] == "success"
    assert run["row_count"] == 5
    assert [c["name"] for c in run["columns"]] == ["customer_name", "order_count"]


def test_generate_uses_real_schema(client, fake):
    stream(client, "Revenue by category for delivered orders")
    system = fake.app.state.requests[-1]["messages"][0]["content"]
    assert "TABLE order_items" in system
    assert "REFERENCES categories(category_id)" in system


def test_small_talk_does_not_call_model(client, fake):
    before = len(fake.app.state.requests)
    final = stream(client, "bruh")[-1]
    assert final["kind"] == "message"
    assert len(fake.app.state.requests) == before


def test_not_sql_reply_is_a_message(client):
    final = stream(client, "Please delete all cancelled orders from the database")[-1]
    assert final["kind"] == "message"
    assert "read-only" in final["message"]


def test_generate_non_stream(client):
    data = client.post("/api/ai/generate", json={"question": "monthly revenue in 2025"}).json()
    assert data["kind"] == "sql"
    assert "date_trunc('month', order_date)::date" in data["sql"]


def test_explain(client):
    data = client.post("/api/ai/explain", json={"sql": "SELECT 1", "question": "top 5 customers"}).json()
    assert data["source"] == "ai"
    assert data["steps"][0]["clause"] == "SELECT"


def test_explain_falls_back_when_ollama_down(client, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "ollama_host", "http://127.0.0.1:1")
    data = client.post("/api/ai/explain", json={
        "sql": "SELECT city, COUNT(*) AS n FROM customers WHERE is_premium GROUP BY city ORDER BY n DESC LIMIT 5"}).json()
    assert data["source"] == "rules"
    clauses = [s["clause"] for s in data["steps"]]
    assert clauses == ["SELECT", "FROM", "WHERE", "GROUP BY", "ORDER BY", "LIMIT"]
    assert data["error"]


def test_error_then_ai_fix(client):
    final = stream(client, "show the broken customer list")[-1]
    run = client.post("/api/query/execute", json={"sql": final["sql"], "source": "ai"}).json()
    assert run["status"] == "error"
    assert "does not exist" in run["error"]["message"]

    fix = client.post("/api/ai/fix", json={"sql": final["sql"], "error": run["error"]["message"],
                                          "question": "customer list"}).json()
    assert fix["changed"] and fix["validation"]["valid"]
    rerun = client.post("/api/query/execute", json={"sql": fix["sql"], "source": "ai"}).json()
    assert rerun["status"] == "success" and rerun["row_count"] == 10


def test_execute_blocks_destructive_sql(client):
    run = client.post("/api/query/execute", json={"sql": "DROP TABLE customers"}).json()
    assert run["status"] == "blocked"
    still_there = client.post("/api/query/execute", json={"sql": "SELECT COUNT(*) FROM customers"}).json()
    assert still_there["rows"][0][0] == 450


def test_validate(client):
    v = client.post("/api/query/validate", json={"sql": "select * from orders"}).json()
    assert v["valid"] and v["tables"] == ["orders"]
    bad = client.post("/api/query/validate", json={"sql": "truncate orders"}).json()
    assert not bad["valid"]


def test_history_and_analytics(client):
    hist = client.get("/api/history?limit=100").json()
    assert hist["total"] >= 3
    statuses = {h["status"] for h in hist["items"]}
    assert {"success", "error", "blocked"} <= statuses

    found = client.get("/api/history?search=DROP").json()
    assert found["total"] >= 1
    entry = found["items"][0]
    assert client.delete(f"/api/history/{entry['id']}").status_code == 200
    assert client.get(f"/api/history/{entry['id']}").status_code == 404

    stats = client.get("/api/analytics/summary").json()
    assert stats["total_queries"] == hist["total"] - 1
    assert stats["successful_queries"] >= 2
    assert stats["ai"]["generate"]["count"] >= 3
    assert stats["top_tables"]


def test_settings(client):
    s = client.get("/api/settings").json()
    assert s["read_only"] is True
    assert "password" not in json.dumps(s).lower()
    updated = client.put("/api/settings", json={"ollama_model": "llama3.1:8b", "max_rows": 999999}).json()
    assert updated["ollama_model"] == "llama3.1:8b"
    assert updated["max_rows"] == 10000
    assert client.put("/api/settings", json={"ollama_model": "missing:70b"}).status_code == 400
    client.put("/api/settings", json={"ollama_model": "qwen2.5-coder:7b", "max_rows": 1000})


def test_missing_model_surfaces_in_stream(client):
    client.put("/api/settings", json={"max_rows": 1000})
    from app.services import settings_service
    settings_service.set_many({"ollama_model": "ghost:1b"})
    try:
        final = stream(client, "top 5 customers by orders")[-1]
        assert final["type"] == "error" and final["kind"] == "model_missing"
    finally:
        settings_service.set_many({"ollama_model": "qwen2.5-coder:7b"})


def test_bad_request_message(client):
    r = client.post("/api/ai/generate/stream", json={"question": ""})
    assert r.status_code == 422
    assert "question" in r.json()["detail"]

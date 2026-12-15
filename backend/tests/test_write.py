import json

import psycopg
import pytest
from sqlalchemy.engine import make_url

from app.config import settings
from app.services.sql_validator import validate_write

pytestmark = pytest.mark.needs_fake

PASSWORD = "test-pass-58"


def admin(sql, db="postgres"):
    u = make_url(settings.admin_database_url)
    with psycopg.connect(host=u.host, port=u.port or 5432, user=u.username, password=u.password, dbname=db, autocommit=True) as con:
        con.execute(sql)


@pytest.fixture(scope="module")
def token(client):
    if not settings.admin_database_url:
        pytest.skip("ADMIN_DATABASE_URL not configured")
    status = client.get("/api/write/status").json()
    if not status["password_set"]:
        assert client.post("/api/write/password", json={"password": PASSWORD}).status_code == 200
    r = client.post("/api/write/unlock", json={"password": PASSWORD})
    assert r.status_code == 200
    yield r.json()["token"]
    client.put("/api/databases/active", json={"name": "querymind_demo"})
    admin("DROP TABLE IF EXISTS suppliers", "querymind_demo")
    admin("DROP TABLE IF EXISTS accounts", "querymind_demo")
    for db in ("qm_test_school", "qm_old_db", "qm_api_db", "qm_extra_one", "qm_extra_two", "shop_db"):
        admin(f"DROP DATABASE IF EXISTS {db} WITH (FORCE)")


def hdr(token):
    return {"X-Write-Token": token}


def chat(client, message, token=None, history=None):
    with client.stream("POST", "/api/chat/stream", json={"message": message, "history": history or []},
                       headers=hdr(token) if token else {}) as r:
        return [json.loads(line) for line in r.iter_lines() if line]


@pytest.mark.parametrize("sql,danger", [
    ("CREATE DATABASE school_db", "low"),
    ("CREATE TABLE t (id SERIAL PRIMARY KEY); INSERT INTO t DEFAULT VALUES", "low"),
    ("UPDATE products SET price = 1 WHERE product_id = 1", "medium"),
    ("DELETE FROM orders WHERE order_id = 1", "medium"),
    ("UPDATE products SET price = 1", "high"),
    ("DELETE FROM orders", "high"),
    ("TRUNCATE orders", "high"),
    ("DROP TABLE orders", "high"),
    ("DROP DATABASE old_stuff", "high"),
    ("ALTER TABLE orders DROP COLUMN status", "high"),
    ("GRANT SELECT ON orders TO public", "medium"),
])
def test_everything_allowed_with_danger_levels(sql, danger):
    check = validate_write(sql)
    assert check.valid, check.errors
    assert max(s.danger for s in check.statements if s.danger != "none") == danger or danger in [s.danger for s in check.statements]
    if danger in ("medium", "high"):
        assert check.confirm_text


def test_invalid_write_sql():
    assert not validate_write("selct nonsense").valid
    assert not validate_write("CREATE DATABASE a1; CREATE TABLE x (id int)").valid


def test_password_flow(client, token):
    assert client.post("/api/write/unlock", json={"password": "wrong"}).status_code == 401
    assert client.get("/api/write/status", headers=hdr(token)).json()["unlocked"] is True
    assert client.get("/api/write/status").json()["unlocked"] is False
    r = client.post("/api/write/execute", json={"sql": "CREATE TABLE x (id int)"})
    assert r.status_code == 403
    assert client.post("/api/write/password", json={"password": "newpass", "current": "nope"}).status_code == 400


def test_lock_and_unlock(client, token):
    other = client.post("/api/write/unlock", json={"password": PASSWORD}).json()["token"]
    client.post("/api/write/lock", headers=hdr(other))
    assert client.get("/api/write/status", headers=hdr(other)).json()["unlocked"] is False
    assert client.get("/api/write/status", headers=hdr(token)).json()["unlocked"] is True


def test_create_table_from_chat(client, token):
    events = chat(client, "create a suppliers table with sample data", token)
    confirm = next(e for e in events if e["type"] == "confirm")
    assert [s["kind"] for s in confirm["statements"]] == ["CREATE TABLE", "INSERT"]
    assert confirm["double_check"] is False
    r = client.post("/api/write/execute", json={"sql": confirm["sql"]}, headers=hdr(token)).json()
    assert [x["rowcount"] for x in r["results"]] == [None, 3]
    rows = client.post("/api/query/execute", json={"sql": "SELECT name FROM suppliers ORDER BY 1"}).json()
    assert rows["status"] == "success" and len(rows["rows"]) == 3


def test_delete_needs_double_check(client, token):
    events = chat(client, "delete cancelled orders", token)
    confirm = next(e for e in events if e["type"] == "confirm")
    assert confirm["double_check"] is True
    assert confirm["confirm_text"] == "orders"
    assert confirm["statements"][0]["affected_rows"] == 240
    r = client.post("/api/write/execute", json={"sql": confirm["sql"]}, headers=hdr(token))
    assert r.status_code == 400 and "Type orders" in r.json()["detail"]


def test_delete_everything_is_high_danger_but_allowed(client, token):
    events = chat(client, "wipe all payments", token)
    confirm = next(e for e in events if e["type"] == "confirm")
    assert confirm["statements"][0]["danger"] == "high"
    assert confirm["statements"][0]["affected_rows"] == 2653


def test_failed_batch_rolls_back(client, token):
    r = client.post("/api/write/execute", json={"sql": "INSERT INTO categories (name) VALUES ('Toys'); INSERT INTO nope VALUES (1)"},
                    headers=hdr(token))
    assert r.status_code == 400 and "Statement 2" in r.json()["detail"]
    count = client.post("/api/query/execute", json={"sql": "SELECT COUNT(*) FROM categories WHERE name = 'Toys'"}).json()
    assert count["rows"][0][0] == 0


def test_drop_table_with_typed_name(client, token):
    r = client.post("/api/write/execute", json={"sql": "DROP TABLE suppliers", "confirm_text": "suppliers"}, headers=hdr(token))
    assert r.status_code == 200


def test_create_database_switch_and_drop(client, token):
    events = chat(client, "make a new database for my school", token)
    confirm = next(e for e in events if e["type"] == "confirm")
    r = client.post("/api/write/execute", json={"sql": confirm["sql"]}, headers=hdr(token)).json()
    assert r["switched_to"] == "qm_test_school"
    assert client.get("/api/schema").json()["tables"] == []

    events = chat(client, "create a students table with 2 students", token)
    confirm = next(e for e in events if e["type"] == "confirm")
    client.post("/api/write/execute", json={"sql": confirm["sql"]}, headers=hdr(token))
    events = chat(client, "show students")
    result = next(e for e in events if e["type"] == "result")
    assert [r[1] for r in result["rows"]] == ["Asha", "Kabir"]

    r = client.post("/api/write/execute", json={"sql": "DROP DATABASE qm_test_school", "confirm_text": "qm_test_school"}, headers=hdr(token)).json()
    assert r["switched_to"] == "querymind_demo"
    assert "qm_test_school" not in client.get("/api/databases").json()["databases"]


def test_older_database_made_outside_the_app(client, token):
    admin("DROP DATABASE IF EXISTS qm_old_db WITH (FORCE)")
    admin("CREATE DATABASE qm_old_db")
    admin("CREATE TABLE courses (id SERIAL PRIMARY KEY, course_name VARCHAR(100)); INSERT INTO courses (course_name) VALUES ('DBMS'), ('Python')", "qm_old_db")
    admin("REVOKE ALL ON DATABASE qm_old_db FROM PUBLIC")

    events = chat(client, "view db qm_old_db")
    assert {"type": "database", "database": "qm_old_db"} in events
    result = next(e for e in events if e["type"] == "result")
    assert result["rows"][0][0] == "courses" and result["rows"][0][1] == 2
    rows = client.post("/api/query/execute", json={"sql": "SELECT course_name FROM courses ORDER BY id"}).json()
    assert rows["rows"] == [["DBMS"], ["Python"]]
    assert client.get("/api/health").json()["database"]["name"] == "qm_old_db"
    client.put("/api/databases/active", json={"name": "querymind_demo"})


def test_create_database_api(client, token):
    assert client.post("/api/databases", json={"name": "bad name;drop"}, headers=hdr(token)).status_code == 400
    r = client.post("/api/databases", json={"name": "qm_api_db"}, headers=hdr(token))
    assert r.status_code == 200 and r.json()["switched_to"] == "qm_api_db"
    client.put("/api/databases/active", json={"name": "querymind_demo"})


def test_reader_stays_read_only(client, token):
    run = client.post("/api/query/execute", json={"sql": "DELETE FROM orders WHERE order_id = 1"}).json()
    assert run["status"] == "blocked"


def test_missing_database_name_is_asked_for(client, token):
    events = chat(client, "create new database", token)
    assert not any(e["type"] == "confirm" for e in events)
    done = events[-1]
    assert done["type"] == "done" and done["kind"] == "ask"
    text = "".join(e["content"] for e in events if e["type"] == "text")
    assert "called" in text
    history = [{"role": "user", "content": "create new database"}, {"role": "assistant", "content": text, "kind": "ask"}]
    events = chat(client, "shop_db", token, history)
    confirm = next(e for e in events if e["type"] == "confirm")
    assert confirm["sql"] == "CREATE DATABASE shop_db"


def test_delete_all_databases_never_creates_and_skips_protected(client, token):
    admin("DROP DATABASE IF EXISTS qm_extra_one WITH (FORCE)")
    admin("DROP DATABASE IF EXISTS qm_extra_two WITH (FORCE)")
    admin("CREATE DATABASE qm_extra_one")
    admin("CREATE DATABASE qm_extra_two")
    events = chat(client, "delete all databases", token)
    confirm = next(e for e in events if e["type"] == "confirm")
    assert all(s["kind"] == "DROP DATABASE" for s in confirm["statements"])
    assert confirm["drop_databases"] == ["qm_extra_one", "qm_extra_two"] and confirm["confirm_text"] == "CONFIRM"
    r = client.post("/api/write/execute", json={"sql": confirm["sql"], "confirm_text": "confirm"}, headers=hdr(token))
    assert r.status_code == 200
    names = client.get("/api/databases").json()["databases"]
    assert "qm_extra_one" not in names and "qm_extra_two" not in names and "querymind_demo" in names


def test_protected_databases_cannot_be_dropped(client, token):
    for name in ("querymind_demo", "postgres", "template1"):
        plan = client.post("/api/write/preview", json={"sql": f"DROP DATABASE {name}"}, headers=hdr(token)).json()
        assert plan["valid"] is False and "protected" in plan["errors"][0]
    r = client.post("/api/write/execute", json={"sql": "DROP DATABASE postgres", "confirm_text": "postgres"}, headers=hdr(token))
    assert r.status_code == 400


def test_opposite_change_is_rejected(client, token):
    events = chat(client, "make a table for notes", token)
    assert not any(e["type"] == "confirm" for e in events)
    assert any(e["type"] == "status" and e["stage"] == "fixing" for e in events)


@pytest.fixture
def accounts(client, token):
    admin("DROP TABLE IF EXISTS accounts", "querymind_demo")
    admin("CREATE TABLE accounts (acc_id SERIAL PRIMARY KEY, acc_name VARCHAR(40), balance NUMERIC(10,2));"
          "INSERT INTO accounts (acc_name, balance) VALUES ('A', 1500), ('B', 1000), ('Lakshmi', 2000), ('Ravi', 500);"
          "GRANT SELECT ON accounts TO querymind_reader", "querymind_demo")
    client.get("/api/schema?refresh=true")
    yield
    admin("DROP TABLE IF EXISTS accounts", "querymind_demo")


def test_zero_row_filter_is_matched_to_a_real_value(client, token, accounts):
    events = chat(client, "increase A balance by 2000", token)
    confirm = next(e for e in events if e["type"] == "confirm")
    assert "acc_name = 'A'" in confirm["sql"] and confirm["statements"][0]["affected_rows"] == 1
    text = "".join(e["content"] for e in events if e["type"] == "text")
    assert "'Account A' means 'A'" in text
    r = client.post("/api/write/execute", json={"sql": confirm["sql"], "confirm_text": confirm["confirm_text"]}, headers=hdr(token)).json()
    view = r["view"]
    assert view["title"] == "accounts" and view["total_rows"] == 4
    assert [row[2] for row in view["rows"]][0] == 3500


def test_case_and_style_are_fixed_and_explained(client, token, accounts):
    events = chat(client, "rename lakshmi to lucky", token)
    confirm = next(e for e in events if e["type"] == "confirm")
    assert "acc_name = 'Lucky'" in confirm["sql"] and "acc_name = 'Lakshmi'" in confirm["sql"]
    text = "".join(e["content"] for e in events if e["type"] == "text")
    assert "renaming the account holder" in text and "'Lucky'" in text


def test_unknown_value_is_asked_about(client, token, accounts):
    events = chat(client, "set zed balance to zero", token)
    assert not any(e["type"] == "confirm" for e in events)
    assert events[-1]["kind"] == "ask"
    text = "".join(e["content"] for e in events if e["type"] == "text")
    assert "'A'" in text and "'Ravi'" in text


def test_drop_table_shows_remaining_tables(client, token, accounts):
    r = client.post("/api/write/execute", json={"sql": "DROP TABLE accounts", "confirm_text": "accounts"}, headers=hdr(token)).json()
    names = [row[0] for row in r["view"]["rows"]]
    assert "accounts" not in names and "orders" in names

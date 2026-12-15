import pytest

from app.services import query_executor, schema_service


def test_connection_is_read_only(db_available):
    assert db_available["connected"]
    assert db_available["read_only"] is True


def test_schema_has_sample_tables(db_available):
    schema = schema_service.get_schema(refresh=True)
    names = {t["name"] for t in schema["tables"]}
    assert {"customers", "products", "orders", "order_items", "categories", "payments"} <= names


def test_schema_has_keys_and_relationships(db_available):
    schema = schema_service.get_schema()
    orders = next(t for t in schema["tables"] if t["name"] == "orders")
    assert orders["primary_key"] == ["order_id"]
    fk = next(f for f in orders["foreign_keys"] if f["column"] == "customer_id")
    assert fk["table"] == "customers" and fk["ref_column"] == "customer_id"
    items = next(t for t in schema["tables"] if t["name"] == "order_items")
    assert {(f["column"], f["table"], f["ref_column"]) for f in items["foreign_keys"]} == {
        ("order_id", "orders", "order_id"), ("product_id", "products", "product_id")}
    assert any(r["from_table"] == "order_items" and r["to_table"] == "products" for r in schema["relationships"])


def test_schema_prompt_lists_status_values(db_available):
    text = schema_service.schema_prompt(schema_service.get_schema()["tables"])
    assert "REFERENCES customers(customer_id)" in text
    assert "'delivered'" in text


def test_execute_returns_typed_rows(db_available):
    result = query_executor.execute(
        "SELECT status, COUNT(*) AS n, ROUND(AVG(total_amount)::numeric, 2) AS avg_total, MAX(order_date) AS last_order "
        "FROM orders GROUP BY status ORDER BY n DESC")
    assert result["row_count"] >= 3
    types = {c["name"]: c["type"] for c in result["columns"]}
    assert types == {"status": "text", "n": "number", "avg_total": "number", "last_order": "datetime"}
    assert isinstance(result["rows"][0][2], float)


def test_execute_truncates_to_max_rows(db_available):
    result = query_executor.execute("SELECT order_id FROM orders", max_rows=50)
    assert result["row_count"] == 50
    assert result["truncated"] is True


def test_database_refuses_writes_even_without_validator(db_available):
    with pytest.raises(query_executor.QueryError) as e:
        query_executor.execute("DELETE FROM payments WHERE payment_id = 1")
    assert e.value.kind in ("readonly", "permission")
    count = query_executor.execute("SELECT COUNT(*) FROM payments WHERE payment_id = 1")
    assert count["rows"][0][0] == 1


def test_timeout_is_enforced(db_available):
    with pytest.raises(query_executor.QueryError) as e:
        query_executor.execute("SELECT pg_sleep(3)", timeout_seconds=1)
    assert e.value.kind == "timeout"


def test_errors_are_clean(db_available):
    with pytest.raises(query_executor.QueryError) as e:
        query_executor.execute("SELECT nme FROM customers")
    assert "does not exist" in e.value.message
    assert "password" not in e.value.message.lower()
    assert e.value.position == 8


def test_like_with_percent_signs(db_available):
    result = query_executor.execute("SELECT COUNT(*) FROM customers WHERE email LIKE '%gmail%'")
    assert result["rows"][0][0] > 0


def test_preview_rejects_unknown_table(db_available):
    with pytest.raises(KeyError):
        schema_service.preview("customers; drop table x")
    assert schema_service.preview("categories", 3)["row_count"] == 3

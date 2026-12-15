import pytest

from app.services.sql_validator import clean_sql, validate

TABLES = {"customers", "orders", "order_items", "products", "categories", "payments"}


@pytest.mark.parametrize("sql", [
    "SELECT * FROM customers",
    "select first_name, last_name from customers where city = 'Pune' limit 5",
    "WITH t AS (SELECT customer_id, COUNT(*) AS n FROM orders GROUP BY 1) SELECT * FROM t ORDER BY n DESC",
    "(SELECT name FROM products ORDER BY price DESC LIMIT 3) UNION ALL (SELECT name FROM products ORDER BY price LIMIT 3)",
    "SELECT order_date::date AS day, SUM(total_amount) FROM orders GROUP BY 1",
    "SELECT * FROM customers WHERE email LIKE '%drop table%'",
    "SELECT * FROM customers WHERE first_name = 'a;b'",
    "SELECT COUNT(*) FROM orders WHERE order_date >= NOW() - INTERVAL '30 days'",
])
def test_allows_read_queries(sql):
    result = validate(sql, TABLES)
    assert result.valid, result.errors


@pytest.mark.parametrize("sql,word", [
    ("DROP TABLE customers", "DROP"),
    ("DELETE FROM orders", "DELETE"),
    ("UPDATE products SET price = 0", "UPDATE"),
    ("INSERT INTO categories (name) VALUES ('x')", "INSERT"),
    ("TRUNCATE payments", "TRUNCATE"),
    ("ALTER TABLE customers ADD COLUMN x int", "ALTER"),
    ("CREATE TABLE x (id int)", "CREATE"),
    ("GRANT ALL ON customers TO public", "GRANT"),
    ("COPY customers TO '/tmp/out.csv'", "COPY"),
    ("SELECT * INTO backup FROM customers", "SELECT INTO"),
    ("SELECT * FROM orders FOR UPDATE", "FOR UPDATE"),
    ("WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d", "DELETE"),
])
def test_blocks_writes(sql, word):
    result = validate(sql, TABLES)
    assert not result.valid
    assert any(word in e for e in result.errors)


@pytest.mark.parametrize("sql", [
    "SELECT 1; DROP TABLE customers",
    "SELECT pg_sleep(30)",
    "SELECT pg_read_file('/etc/passwd')",
    "SELECT * FROM pg_catalog.pg_authid",
    "SELECT * FROM pg_shadow",
    "SELECT nextval('orders_order_id_seq')",
    "SELECT set_config('statement_timeout', '0', false)",
    "",
    "selct * from customers",
])
def test_blocks_dangerous_or_broken(sql):
    assert not validate(sql, TABLES).valid


def test_reports_tables_and_warnings():
    result = validate("SELECT * FROM customers c JOIN ghost g ON g.id = c.customer_id", TABLES)
    assert result.valid
    assert result.tables == ["customers", "ghost"]
    assert any("ghost" in w for w in result.warnings)
    assert any("SELECT *" in w for w in result.warnings)


def test_cte_names_are_not_tables():
    result = validate("WITH big AS (SELECT * FROM orders) SELECT COUNT(*) FROM big", TABLES)
    assert result.tables == ["orders"]
    assert not result.warnings


def test_clean_sql_strips_markdown_and_chatter():
    raw = "Sure! Here is the query:\n```sql\nSELECT COUNT(*) FROM orders;\n```\nThis counts orders."
    assert clean_sql(raw) == "SELECT COUNT(*) FROM orders"
    assert clean_sql("<think>plan</think>SQL: select 1;") == "select 1"


def test_clean_sql_keeps_dangerous_prefix_visible():
    assert clean_sql("DELETE FROM orders; SELECT 1").lower().startswith("delete")

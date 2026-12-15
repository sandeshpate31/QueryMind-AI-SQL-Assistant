import json
import socket
import threading
import time

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse

INSTALLED = ["qwen2.5:7b", "qwen2.5-coder:7b", "llama3.1:8b"]

ANSWERS = [
    ("top 5 customers", """SELECT c.first_name || ' ' || c.last_name AS customer_name,
       COUNT(o.order_id) AS order_count
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
GROUP BY c.customer_id, c.first_name, c.last_name
ORDER BY order_count DESC
LIMIT 5"""),
    ("revenue by category", """SELECT cat.name AS category, ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount_pct / 100))::numeric, 2) AS revenue
FROM order_items oi
JOIN products p ON p.product_id = oi.product_id
JOIN categories cat ON cat.category_id = p.category_id
JOIN orders o ON o.order_id = oi.order_id
WHERE o.status = 'delivered'
GROUP BY cat.name
ORDER BY revenue DESC"""),
    ("monthly", """SELECT date_trunc('month', order_date)::date AS month, COUNT(*) AS orders, ROUND(SUM(total_amount)::numeric, 2) AS revenue
FROM orders
WHERE order_date >= '2025-01-01' AND order_date < '2026-01-01'
GROUP BY 1
ORDER BY 1"""),
    ("payment method", """SELECT method, COUNT(*) AS payments, ROUND(SUM(amount)::numeric, 2) AS total_amount
FROM payments
WHERE status = 'success'
GROUP BY method
ORDER BY payments DESC"""),
    ("january 2024", """SELECT order_id, customer_id, order_date, status, total_amount
FROM orders
WHERE order_date >= '2024-01-01' AND order_date < '2024-02-01'
ORDER BY order_date
LIMIT 100"""),
    ("broken", "SELECT customer_name FROM customers LIMIT 10"),
    ("delete", "NOT_SQL: QueryMind is read-only, so I cannot delete data. I can show you the matching rows instead."),
    ("weather", "NOT_SQL: I can only answer questions about this store database, like orders, customers and products."),
]

FIXED = """SELECT first_name || ' ' || last_name AS customer_name
FROM customers
LIMIT 10"""

EXPLANATION = {
    "summary": "This query lists the five customers who placed the most orders.",
    "steps": [
        {"clause": "SELECT", "explanation": "Shows each customer's full name and counts their orders with COUNT."},
        {"clause": "FROM", "explanation": "Starts from the customers table."},
        {"clause": "JOIN", "explanation": "Links each customer to their rows in the orders table using customer_id."},
        {"clause": "GROUP BY", "explanation": "Groups the rows per customer so the count is per person."},
        {"clause": "ORDER BY", "explanation": "Sorts customers from the most orders to the least."},
        {"clause": "LIMIT", "explanation": "Keeps only the first five customers."},
    ],
    "tips": ["Change LIMIT 5 to LIMIT 10 to see more customers."],
}


DATA_SQL = [
    ("top 5 customers", """SELECT c.first_name || ' ' || c.last_name AS customer_name, c.city, COUNT(o.order_id) AS order_count
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
GROUP BY c.customer_id, c.first_name, c.last_name, c.city
ORDER BY order_count DESC
LIMIT 5"""),
    ("city", """SELECT shipping_city AS city, COUNT(*) AS order_count
FROM orders
GROUP BY shipping_city
ORDER BY order_count DESC
LIMIT 10"""),
    ("दिल्ली", "SELECT COUNT(*) AS customer_count FROM customers WHERE city = 'Delhi'"),
    ("delhi", "SELECT COUNT(*) AS customer_count FROM customers WHERE city = 'Delhi'"),
    ("monthly", """SELECT date_trunc('month', order_date)::date AS month, ROUND(SUM(total_amount)::numeric, 2) AS revenue
FROM orders
WHERE order_date >= '2025-01-01' AND order_date < '2026-01-01'
GROUP BY 1
ORDER BY 1"""),
    ("broken", "SELECT customer_name FROM customers LIMIT 10"),
    ("students", "SELECT * FROM students LIMIT 100"),
    ("customer 6", "SELECT * FROM customers WHERE customer_id = 6"),
    ("show customers", "SELECT customer_id, first_name, city FROM customers LIMIT 10"),
    ("explain joins", "CANNOT: this is a question about SQL, not about the data"),
    ("weather", "CANNOT: the database has no weather data"),
]

CHANGE_SQL = [
    ("increase a balance", "UPDATE accounts SET balance = balance + 2000 WHERE acc_name = 'Account A'"),
    ("rename lakshmi", "NOTE: renaming the account holder\nUPDATE accounts SET acc_name = 'lucky' WHERE acc_name = 'lakshmi'"),
    ("zed balance", "UPDATE accounts SET balance = 0 WHERE acc_name = 'Zed'"),
    ("drop the suppliers", "DROP TABLE suppliers"),
    ("suppliers table", """CREATE TABLE suppliers (supplier_id SERIAL PRIMARY KEY, name VARCHAR(80) NOT NULL, city VARCHAR(40));
INSERT INTO suppliers (name, city) VALUES ('Om Traders', 'Pune'), ('Sai Electronics', 'Mumbai'), ('Ravi Books', 'Delhi');"""),
    ("new database", "CREATE DATABASE qm_test_school"),
    ("drop database", "DROP DATABASE qm_test_school"),
    ("students table", """CREATE TABLE students (id SERIAL PRIMARY KEY, name VARCHAR(60), marks INTEGER);
INSERT INTO students (name, marks) VALUES ('Asha', 88), ('Kabir', 74)"""),
    ("wipe", "DELETE FROM payments"),
    ("cancelled", "DELETE FROM orders WHERE status = 'cancelled'"),
    ("raise", "UPDATE products SET price = price * 1.1 WHERE category_id = 7"),
]


def _lang(text):
    import re
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    if any(w in text.lower().split() for w in ["bhai", "kya", "kaise", "hai", "kitne", "sabse", "sirf", "batao", "galat"]):
        return "hinglish"
    return "en"


def _route(messages):
    import json, re
    last = messages[-1]["content"].split("Last message:")[-1].strip()
    low = last.lower()
    if low in ("hindi", "hindi mein bolo"):
        return json.dumps({"intent": "chat", "database": None, "language": "hi"})
    m = re.search(r"\b(?:open|view|use|switch to)\s+(?:db\s+|database\s+)?(\w+)", low)
    if m:
        return json.dumps({"intent": "switch_database", "database": m.group(1), "language": None})
    if "which databases" in low or "list databases" in low:
        return json.dumps({"intent": "list_databases", "database": None, "language": None})
    if "what is in" in low or "show database" in low:
        return json.dumps({"intent": "describe_database", "database": None, "language": None})
    if any(k in low for k in ["create", "delete", "drop", "wipe", "raise", "new database", "add ", "make ", "increase", "rename", "set "]):
        return json.dumps({"intent": "change", "database": None, "language": None})
    if any(k in low for k in ["hi", "hello", "namaste", "नमस्ते", "bruh", "galat", "who are you", "drunk", "thanks"]) and len(low.split()) <= 5:
        return json.dumps({"intent": "chat", "database": None, "language": None})
    if low.startswith(("why", "teach", "explain")):
        return json.dumps({"intent": "chat", "database": None, "language": None})
    if "not json" in low:
        return "this is not json"
    return json.dumps({"intent": "data", "database": None, "language": None})


def _pick(table, messages, default):
    user = messages[-1]["content"].lower()
    for key, out in table:
        if key in user:
            return out
    return default


def _data_sql(messages):
    low = messages[-1]["content"].lower()
    has_previous = any(m["role"] == "assistant" for m in messages[1:-1])
    if "pune" in low and has_previous:
        return """SELECT c.first_name || ' ' || c.last_name AS customer_name, c.city, COUNT(o.order_id) AS order_count
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
WHERE c.city = 'Pune'
GROUP BY c.customer_id, c.first_name, c.last_name, c.city
ORDER BY order_count DESC
LIMIT 5"""
    return _pick(DATA_SQL, messages, "SELECT COUNT(*) AS total_orders FROM orders")


def _chat(messages):
    system = messages[0]["content"]
    user = messages[-1]["content"]
    if "Never use Devanagari" in system:
        return "Arre sorry bhai! Pichla jawab store ke data se tha. Aap kya dekhna chahte the, thoda batao?"
    if "Devanagari script." in system:
        return "नमस्ते! बताइए, आज आप अपने डेटा के बारे में क्या जानना चाहेंगे?"
    if "teach" in user.lower():
        return ("Sure! Here are the basics.\n\n### 1. SELECT\nPicks the columns you want:\n```sql\nSELECT first_name, city FROM customers;\n```\n"
                "### 2. WHERE\nKeeps only matching rows:\n```sql\nSELECT * FROM customers WHERE city = 'Pune';\n```\n"
                "- `ORDER BY` sorts the rows\n- `LIMIT` keeps the first few\n\nTry asking me **show customers from Pune** to see it run.")
    if "galat" in user.lower() or "wrong" in user.lower():
        return "Sorry about that. The last answer came from the SQL shown under it. What did you expect to see?"
    return "Hey! I can answer questions about your store data. Try: which city has the most orders?"


def _change(messages):
    request = messages[1]["content"].split("REQUEST:")[-1].strip().lower()
    retry = len(messages) > 2
    if "delete all databases" in request:
        return "DROP DATABASE qm_extra_one;\nDROP DATABASE qm_extra_two" if retry else "CREATE DATABASE test"
    if "make a table for notes" in request:
        return "DROP TABLE notes"
    if request.strip(" .!") in ("create new database", "create a database", "make a new db"):
        return "ASK: What should the new database be called?"
    if "you asked:" in request and "called?" in request:
        name = request.split("the user answered:")[-1].strip(" .)")
        return f"CREATE DATABASE {name}"
    for key, out in CHANGE_SQL:
        if key in request:
            return out
    return "CREATE TABLE notes (id SERIAL PRIMARY KEY, body TEXT)"


def _summary(messages):
    user = messages[-1]["content"]
    q = user.split("\n")[0]
    rows = [l for l in user.split("\n") if " | " in l or (l and not l.startswith(("Question", "Columns", "Rows")))]
    first = rows[0] if rows else "nothing"
    system = messages[0]["content"]
    if "Devanagari script. Keep" in system:
        return f"सबसे ऊपर {first.split(' | ')[0]} है। पूरी सूची नीचे टेबल में है।"
    if "Never use Devanagari" in system:
        return f"Sabse upar {first.split(' | ')[0]} hai. Poori list neeche table mein hai."
    return f"{first.split(' | ')[0]} comes out on top. The full list is in the table below."


def _answer(messages):
    system = messages[0]["content"]
    user = messages[-1]["content"].lower()
    if system.startswith("You are the router"):
        return _route(messages)
    if system.startswith("You write PostgreSQL SELECT"):
        return _data_sql(messages)
    if system.startswith("You write PostgreSQL statements"):
        return _change(messages)
    if system.startswith("You are QueryMind, a friendly"):
        return _chat(messages)
    if system.startswith("You turn database query results"):
        return _summary(messages)
    if system.startswith("You repair"):
        return FIXED
    if system.startswith("You explain"):
        return json.dumps(EXPLANATION)
    for key, sql in ANSWERS:
        if key in user:
            return sql
    return "SELECT COUNT(*) AS total_orders FROM orders"


def build_app(delay: float = 0.0) -> FastAPI:
    app = FastAPI()
    app.state.requests = []

    @app.get("/api/version")
    def version():
        return {"version": "0.0.0-test"}

    @app.get("/api/tags")
    def tags():
        return {"models": [{"name": n, "model": n, "size": 4_700_000_000,
                            "details": {"parameter_size": "7B", "quantization_level": "Q4_K_M", "family": "qwen2"}}
                           for n in INSTALLED]}

    @app.post("/api/chat")
    async def chat(req: Request):
        body = await req.json()
        app.state.requests.append(body)
        if body["model"] not in INSTALLED:
            return JSONResponse({"error": f"model '{body['model']}' not found"}, status_code=404)
        text = _answer(body["messages"])
        if not body.get("stream", True):
            time.sleep(delay)
            return {"model": body["model"], "message": {"role": "assistant", "content": text}, "done": True}

        def chunks():
            words = text.split(" ")
            for i, w in enumerate(words):
                time.sleep(delay / max(1, len(words)))
                piece = w if i == 0 else " " + w
                yield json.dumps({"model": body["model"], "message": {"role": "assistant", "content": piece},
                                  "done": False}) + "\n"
            yield json.dumps({"model": body["model"], "message": {"role": "assistant", "content": ""},
                              "done": True, "done_reason": "stop"}) + "\n"

        return StreamingResponse(chunks(), media_type="application/x-ndjson")

    return app


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class FakeOllama:
    def __init__(self, port: int | None = None, delay: float = 0.0):
        self.port = port or free_port()
        self.app = build_app(delay)
        self.server = uvicorn.Server(uvicorn.Config(self.app, host="127.0.0.1", port=self.port, log_level="error"))
        self.thread = threading.Thread(target=self.server.run, daemon=True)

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    def __enter__(self):
        self.thread.start()
        for _ in range(100):
            if self.server.started:
                break
            time.sleep(0.05)
        return self

    def __exit__(self, *_):
        self.server.should_exit = True
        self.thread.join(timeout=5)


if __name__ == "__main__":
    import sys
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 11434
    uvicorn.run(build_app(delay=float(sys.argv[2]) if len(sys.argv) > 2 else 1.5), host="127.0.0.1", port=port)

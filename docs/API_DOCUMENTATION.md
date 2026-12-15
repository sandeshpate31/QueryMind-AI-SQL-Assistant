# API Documentation

Base URL: `http://127.0.0.1:8000/api`

All requests and responses use JSON. Errors return an HTTP status code with a body like `{"detail": "message"}`. Interactive Swagger documentation is available at `http://127.0.0.1:8000/docs` while the backend runs.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/chat/stream` | Chat message in, streamed reply or data answer out |
| GET | `/write/status` | Whether Write mode is configured, has a password and is unlocked |
| POST | `/write/password` | Create or change the Write mode password |
| POST | `/write/unlock` | Unlock Write mode with the password, returns a token valid for 30 minutes |
| POST | `/write/lock` | Lock Write mode again |
| POST | `/write/preview` | Check a change and count affected rows, without running it |
| POST | `/write/execute` | Run a confirmed change (Write mode only) |
| GET | `/databases` | List databases and the active one |
| PUT | `/databases/active` | Switch the active database |
| POST | `/databases` | Create a new database (Write mode only) |
| GET | `/health` | Database and Ollama status together |
| GET | `/health/database` | PostgreSQL status only |
| GET | `/health/ollama` | Ollama status and installed models |
| GET | `/schema` | Full schema: tables, columns, keys, relationships |
| POST | `/schema/refresh` | Reload the schema from PostgreSQL |
| GET | `/schema/tables/{table}` | One table |
| GET | `/schema/tables/{table}/preview?limit=20` | First rows of a table |
| POST | `/ai/generate/stream` | Natural language to SQL, streamed |
| POST | `/ai/generate` | Natural language to SQL, single response |
| POST | `/ai/explain` | Plain English explanation of SQL |
| POST | `/ai/fix` | Suggest a fix for SQL that failed |
| GET | `/ai/models` | Installed Ollama models |
| POST | `/query/validate` | Check SQL without running it |
| POST | `/query/execute` | Validate and run SQL read-only |
| GET | `/history` | List query history |
| GET | `/history/{id}` | One history entry |
| DELETE | `/history/{id}` | Delete one entry |
| DELETE | `/history` | Delete all history |
| GET | `/analytics/summary?days=14` | Usage statistics |
| GET | `/settings` | Current settings |
| PUT | `/settings` | Change model, row limit or timeout |

## Chat

### POST /chat/stream

The main endpoint used by the chat screen.

Request:

```json
{
  "message": "now only for Pune",
  "history": [
    {"role": "user", "content": "top 5 customers by number of orders"},
    {"role": "assistant", "content": "Aadhya Saxena placed the most orders (40).", "sql": "SELECT c.first_name || ' ' || c.last_name AS customer_name, ...",
     "kind": "data", "note": "ran SQL: SELECT ... -> showed 5 rows"}
  ],
  "language": "auto"
}
```

| Field | Meaning |
|---|---|
| `message` | The user's message, 1 to 1000 characters, in English, Hindi or Hinglish |
| `history` | Earlier turns of the chat, at most 40. Assistant turns can carry `sql` (the query they ran, so follow-ups can build on it), `kind` (`reply`, `data`, `change`, `ask` or `need_unlock`) and `note` (one line about what happened, such as "ran change: Change rows in customers (1 row changed)"). Notes let the model answer "why" questions from what really happened |
| `language` | `auto` (detect from the message), `en`, `hi` or `hinglish`. Controls the language of the answer |

Response: `application/x-ndjson`, one event per line.

Small talk:

```
{"type": "meta", "model": "qwen2.5:7b", "language": "hi", "context_tables": ["categories", "customers", "..."]}
{"type": "status", "stage": "thinking"}
{"type": "text", "content": "नमस्ते! मैं आपके "}
{"type": "text", "content": "स्टोर के डेटा के बारे में..."}
{"type": "done", "kind": "reply", "duration_ms": 1420.5}
```

Data question:

```
{"type": "meta", "model": "qwen2.5:7b", "language": "en", "context_tables": ["..."]}
{"type": "status", "stage": "thinking"}
{"type": "status", "stage": "writing_sql"}
{"type": "sql_token", "content": "SELECT"}
...
{"type": "status", "stage": "running"}
{"type": "result", "sql": "SELECT ...", "fixed": false, "tables": ["customers", "orders"],
 "columns": [{"name": "customer_name", "type": "text"}, {"name": "city", "type": "text"}, {"name": "order_count", "type": "number"}],
 "rows": [["Aadhya Ahuja", "Pune", 19], ["Mahira Saxena", "Pune", 16]], "row_count": 5, "truncated": false, "execution_ms": 4.1}
{"type": "status", "stage": "answering"}
{"type": "text", "content": "Aadhya Ahuja placed the most orders in Pune (19)..."}
{"type": "done", "kind": "data", "duration_ms": 3120.8}
```

| Event | Meaning |
|---|---|
| `meta` | Model, detected language and tables given to the model |
| `status` | Progress: `thinking`, `writing_sql`, `running`, `fixing`, `answering` |
| `text` | Part of the written answer, shown as it arrives |
| `sql_token` | Part of the SQL while the model writes it |
| `result` | The rows (at most 200 sent to the browser), columns with types, the SQL that ran and whether it was auto-fixed |
| `done` | Finished. `kind` is `reply`, `data`, `confirm`, `ask` (QueryMind asked for a missing detail, such as a database name) or `need_unlock`. `blocked: true` when the prepared SQL was refused |
| `error` | `kind` is `offline`, `model_missing`, `timeout`, `connection` or `server`, with a message to show |
| `set_language` | The user asked for another reply language. The chat switches its language selector |
| `database` | The chat switched to another database |
| `need_unlock` | A change was asked for while Write mode is locked |
| `confirm` | A change is ready for review (Write mode unlocked) |

`meta.intent` says how the message was understood: `chat`, `data`, `change`, `list_databases`, `switch_database` or `describe_database`.

A router step decides the intent first, then a prompt made for that intent runs. Data questions get SQL that is validated with the same rules as `/query/execute` and run read-only. Plain lists from one table are sorted by the primary key. If PostgreSQL returns an error, the model is asked once to fix it. If no table can answer, the conversation prompt replies instead. Every query run from chat is saved in the history with `source: "ai"`.

A short message such as "try now", "try again" or "phir se karo" repeats the last real request. After an `ask`, a short reply (for example a database name) is joined with the earlier request.

## Write mode

Write mode needs `ADMIN_DATABASE_URL` (or `WRITER_DATABASE_URL`) in `backend/.env` and a password.

### POST /write/password

`{"password": "new-password", "current": "old-password"}`. `current` is only needed when a password already exists. At least 4 characters. Five wrong passwords in a minute return 429.

### POST /write/unlock

`{"password": "..."}` returns `{"token": "...", "unlocked": true, "expires_at": 1795540000.0, ...}`. Send the token in the `X-Write-Token` header with `/chat/stream`, `/write/execute` and `POST /databases`. Without a valid token those return 403 (chat replies that Write mode is locked and sends a `need_unlock` event).

### GET /write/status

`{"configured": true, "executor": "admin", "password_set": true, "unlocked": false, "expires_at": null, "unlock_minutes": 30}`

### Chat event `confirm`

When Write mode is on and the user asks for a change, `/chat/stream` does not run anything. It sends a `confirm` event and finishes with `done` and `kind: "confirm"`:

```json
{
  "type": "confirm",
  "valid": true,
  "errors": [],
  "sql": "DELETE FROM orders WHERE status = 'cancelled'",
  "statements": [
    {"sql": "DELETE FROM orders WHERE status = 'cancelled'", "kind": "DELETE", "target": "orders",
     "danger": "medium", "label": "Delete rows in orders", "affected_rows": 240}
  ],
  "confirm_text": "orders",
  "create_database": null,
  "drop_database": null,
  "drop_databases": [],
  "read_only": false,
  "database": "querymind_demo",
  "double_check": true
}
```

`danger` is `low` (create, insert, add column), `medium` (update or delete with WHERE, grant, other commands) or `high` (drop, truncate, update or delete without WHERE, drop column). `double_check` is true when any statement is medium or high: the user then gets a second confirmation and must type `confirm_text` (the table or database name, or CONFIRM when several are involved). The server checks `confirm_text` again.

After a successful `/write/execute` the response has a `view`: the changed table read back (at most 50 rows, ordered by primary key, with `total_rows`), or the remaining tables or databases after a drop. It has the same shape as a chat `result` event plus `title` and `total_rows`, and is `null` when there is nothing to show.

When an UPDATE or DELETE would match 0 rows, chat compares its text filters with the stored values and fixes them before sending `confirm`, adding an "I assumed" line to the text. If no stored value is close, chat asks instead and finishes with `done` and `kind: "ask"`.

Several `DROP DATABASE` statements may be sent together. The main database from `DATABASE_URL`, `postgres`, `template0` and `template1` are protected: a plan that drops one of them comes back with `valid: false` and `/write/execute` returns 400.

### POST /write/execute

```json
{"sql": "CREATE TABLE suppliers (supplier_id SERIAL PRIMARY KEY, name VARCHAR(80) NOT NULL); INSERT INTO suppliers (name) VALUES ('Om Traders')", "confirm_text": null, "question": "create a suppliers table"}
```

```json
{
  "status": "success",
  "database": "querymind_demo",
  "switched_to": null,
  "results": [
    {"kind": "CREATE TABLE", "target": "suppliers", "rowcount": null},
    {"kind": "INSERT", "target": "suppliers", "rowcount": 1}
  ],
  "execution_ms": 12.4
}
```

The SQL is validated again on the server. All statements run in one transaction, so if one fails everything is rolled back and the error says which statement failed (400). A missing or wrong `confirm_text` for a dangerous statement returns 400. `CREATE DATABASE` must be sent alone. The new database becomes the active one and `switched_to` holds its name.

### POST /write/preview

Same request. Returns the same body as the `confirm` event without running anything.

### GET /databases

```json
{"active": "querymind_demo", "default": "querymind_demo", "databases": ["querymind_demo", "school_db"], "write_mode": true, "writer_configured": true}
```

### PUT /databases/active

`{"name": "school_db"}` returns `{"active": "school_db"}`, or 404 if it does not exist.

### POST /databases

`{"name": "school_db"}` creates the database (lowercase letters, numbers and underscores) and switches to it. Returns the same body as `/write/execute`.

## Health

### GET /health

```json
{
  "status": "ok",
  "workspace": "MCA Mini Project",
  "database": {
    "connected": true,
    "name": "querymind_demo",
    "host": "localhost",
    "port": 5432,
    "user": "querymind_reader",
    "dialect": "PostgreSQL",
    "server_version": "16.15",
    "read_only": true,
    "latency_ms": 3.2,
    "error": null
  },
  "ollama": {
    "online": true,
    "host": "http://localhost:11434",
    "version": "0.12.3",
    "model": "qwen2.5-coder:7b",
    "model_available": true,
    "models": [
      {"name": "qwen2.5-coder:7b", "size": 4683087332, "parameter_size": "7.6B", "quantization": "Q4_K_M", "family": "qwen2", "modified_at": "2026-11-20T18:01:44Z"}
    ],
    "error": null
  }
}
```

`status` is `degraded` when the database is down, Ollama is offline or the model is not installed. The password is never included.

## Schema

### GET /schema

```json
{
  "database": "querymind_demo",
  "tables": [
    {
      "name": "orders",
      "kind": "table",
      "comment": "One row per customer order, total_amount in INR",
      "row_count": 2505,
      "columns": [
        {"name": "order_id", "type": "integer", "nullable": false, "default": "nextval('orders_order_id_seq'::regclass)",
         "is_primary_key": true, "references": null, "sample_values": null},
        {"name": "customer_id", "type": "integer", "nullable": false, "default": null,
         "is_primary_key": false, "references": {"table": "customers", "column": "customer_id"}, "sample_values": null},
        {"name": "status", "type": "varchar(20)", "nullable": false, "default": null,
         "is_primary_key": false, "references": null,
         "sample_values": ["delivered", "cancelled", "returned", "processing", "shipped", "pending"]}
      ],
      "primary_key": ["order_id"],
      "foreign_keys": [{"column": "customer_id", "table": "customers", "ref_column": "customer_id"}],
      "referenced_by": [{"table": "order_items", "column": "order_id"}, {"table": "payments", "column": "order_id"}]
    }
  ],
  "relationships": [
    {"from_table": "orders", "from_column": "customer_id", "to_table": "customers", "to_column": "customer_id"}
  ],
  "loaded_at": 1795519200.12
}
```

`sample_values` lists the values of short text columns such as status or payment method. They are added to the AI prompt so the model uses the exact spelling. The schema is cached for 5 minutes. Use `POST /schema/refresh` after changing the database.

### GET /schema/tables/{table}/preview

Query: `limit` from 1 to 100, default 20. Returns the same shape as a successful execute (`columns`, `rows`, `row_count`, `truncated`, `max_rows`, `execution_ms`). Returns 404 if the table does not exist. The table name is checked against the schema, so it cannot be used for injection.

## AI

### POST /ai/generate/stream

Request:

```json
{"question": "Show the top 5 customers by number of orders"}
```

Response: `application/x-ndjson`, one JSON object per line.

```
{"type": "meta", "model": "qwen2.5-coder:7b", "context_tables": ["categories", "customers", "order_items", "orders", "payments", "products"]}
{"type": "token", "content": "SELECT"}
{"type": "token", "content": " c.first_name"}
...
{"type": "result", "kind": "sql", "sql": "SELECT c.first_name || ' ' || c.last_name AS customer_name, ...", "message": null,
 "validation": {"valid": true, "statement_type": "SELECT", "tables": ["customers", "orders"], "errors": [], "warnings": [], "has_limit": true},
 "duration_ms": 2051.1}
```

| Event | Meaning |
|---|---|
| `meta` | Model in use and the tables sent to it as context |
| `token` | A piece of the SQL as the model writes it |
| `result` with `kind: "sql"` | Final cleaned SQL and its validation. The SQL is not executed |
| `result` with `kind: "message"` | The question is not a data question (greeting, general knowledge, or a request to change data). `message` holds a friendly reply |
| `error` | `kind` is `offline`, `model_missing`, `timeout` or `ollama`. `message` explains what to do |

Short messages like "hi" or "bruh" that do not mention anything in the schema get a help message without calling the model.

### POST /ai/generate

Same request. Returns only the final `result` (or `error`) object plus `context_tables`. Returns 503 when Ollama is offline or the model is missing.

### POST /ai/explain

```json
{"sql": "SELECT shipping_city, COUNT(*) FROM orders GROUP BY 1 ORDER BY 2 DESC", "question": "orders per city"}
```

```json
{
  "summary": "This query counts how many orders were shipped to each city and lists the busiest cities first.",
  "steps": [
    {"clause": "SELECT", "explanation": "Shows the shipping city and uses COUNT to count orders."},
    {"clause": "FROM", "explanation": "Reads from the orders table."},
    {"clause": "GROUP BY", "explanation": "Puts orders with the same city together so each city gets one count."},
    {"clause": "ORDER BY", "explanation": "Sorts cities from the most orders to the least."}
  ],
  "tips": ["Add LIMIT 5 to see only the top five cities."],
  "source": "ai",
  "duration_ms": 1830.4,
  "error": null
}
```

If Ollama is not available, `source` is `rules`: the steps are built from the SQL structure with `sqlglot` and `error` says why the model was not used. The endpoint still returns 200 so the page keeps working.

### POST /ai/fix

```json
{"sql": "SELECT customer_name FROM customers LIMIT 10", "error": "Column \"customer_name\" does not exist", "question": "customer list"}
```

```json
{
  "ok": true,
  "sql": "SELECT first_name || ' ' || last_name AS customer_name\nFROM customers\nLIMIT 10",
  "validation": {"valid": true, "statement_type": "SELECT", "tables": ["customers"], "errors": [], "warnings": [], "has_limit": true},
  "changed": true,
  "duration_ms": 2650.0,
  "error": null
}
```

The corrected SQL is only returned. The user decides whether to apply and run it.

## Query

### POST /query/validate

```json
{"sql": "SELECT * FROM orders"}
```

```json
{
  "valid": true,
  "statement_type": "SELECT",
  "tables": ["orders"],
  "errors": [],
  "warnings": [
    "SELECT * returns every column. Listing only the columns you need is faster",
    "No LIMIT clause. Large results are cut off at the configured row limit"
  ],
  "has_limit": false
}
```

### POST /query/execute

```json
{"sql": "SELECT status, COUNT(*) AS orders FROM orders GROUP BY status ORDER BY orders DESC LIMIT 3", "question": null, "source": "manual"}
```

`source` is `ai`, `manual` or `history` and is stored in the history.

Success:

```json
{
  "status": "success",
  "columns": [{"name": "status", "type": "text"}, {"name": "orders", "type": "number"}],
  "rows": [["delivered", 2129], ["cancelled", 240], ["returned", 118]],
  "row_count": 3,
  "truncated": false,
  "max_rows": 1000,
  "execution_ms": 1.52,
  "validation": {"valid": true, "statement_type": "SELECT", "tables": ["orders"], "errors": [], "warnings": [], "has_limit": true},
  "history_id": 8
}
```

Column `type` is one of `number`, `text`, `date`, `datetime`, `time`, `boolean`. Dates are ISO strings and numeric values are JSON numbers.

Blocked by the validator (nothing is sent to PostgreSQL):

```json
{
  "status": "blocked",
  "error": {"message": "DELETE is not allowed. QueryMind runs in read-only mode and only accepts SELECT queries", "kind": "validation", "all": ["..."]},
  "validation": {"valid": false, "statement_type": "DELETE", "...": "..."},
  "history_id": 9
}
```

PostgreSQL error:

```json
{
  "status": "error",
  "error": {"message": "Column \"nme\" does not exist", "kind": "database", "detail": null, "position": 8},
  "validation": {"valid": true, "...": "..."},
  "history_id": 10
}
```

Error `kind` values: `database`, `timeout`, `readonly`, `permission`, `connection`. `position` is the character position of the error in the SQL, used to underline it in the editor.

These three outcomes all return HTTP 200 because they are normal results of running a query.

## History

### GET /history

Query parameters: `search` (matches question or SQL), `status` (`success`, `error`, `blocked`), `limit` (1 to 200, default 50), `offset`.

```json
{
  "total": 10,
  "items": [
    {
      "id": 10,
      "question": null,
      "sql": "SELECT nme FROM customers",
      "status": "error",
      "source": "manual",
      "model": null,
      "row_count": null,
      "execution_ms": 0.74,
      "error": "Column \"nme\" does not exist",
      "tables": ["customers"],
      "created_at": "2026-11-24T10:50:23Z"
    }
  ]
}
```

### DELETE /history/{id}

`{"deleted": 10}`, or 404 if not found.

### DELETE /history

`{"deleted": 25}`

## Analytics

### GET /analytics/summary?days=14

```json
{
  "total_queries": 25,
  "successful_queries": 21,
  "failed_queries": 2,
  "blocked_queries": 2,
  "success_rate": 84.0,
  "avg_execution_ms": 6.4,
  "by_source": {"ai": 14, "manual": 9, "history": 2},
  "daily": [{"date": "2026-11-24", "success": 21, "error": 2, "blocked": 2}],
  "top_tables": [{"table": "orders", "count": 15}, {"table": "customers", "count": 9}],
  "ai": {
    "generate": {"count": 16, "failed": 0, "avg_ms": 2310.5},
    "explain": {"count": 12, "failed": 0, "avg_ms": 1980.2},
    "fix": {"count": 2, "failed": 0, "avg_ms": 2650.0}
  },
  "slowest_queries": [{"sql": "SELECT ...", "execution_ms": 18.2}]
}
```

## Settings

### GET /settings

```json
{
  "ollama_model": "qwen2.5-coder:7b",
  "max_rows": 1000,
  "query_timeout_seconds": 15,
  "ollama_host": "http://localhost:11434",
  "default_model": "qwen2.5-coder:7b",
  "read_only": true,
  "workspace_name": "MCA Mini Project",
  "database": {"name": "querymind_demo", "host": "localhost", "port": 5432, "user": "querymind_reader", "dialect": "PostgreSQL"}
}
```

### PUT /settings

```json
{"ollama_model": "llama3.1:8b", "max_rows": 500, "query_timeout_seconds": 20}
```

All fields are optional. `max_rows` is kept between 10 and 10000 and `query_timeout_seconds` between 1 and 120. Choosing a model that is not installed returns 400 with the `ollama pull` command to run. Settings are stored in the SQLite app database and override the `.env` defaults.

## Status codes

| Code | When |
|---|---|
| 200 | Success, including query results that are blocked or have a database error |
| 400 | Invalid setting, such as a model that is not installed |
| 404 | Table or history entry not found |
| 422 | Request body is missing a field or a value is out of range |
| 502 | Ollama returned an unexpected error |
| 503 | Ollama offline, model missing, or the database schema cannot be read |
| 500 | Unexpected server error. Details are written to the backend terminal, not sent to the browser |

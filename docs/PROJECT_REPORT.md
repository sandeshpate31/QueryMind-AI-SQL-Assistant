# QueryMind AI: AI-Powered SQL Database Query Application

MCA Semester Mini Project, ITM University

| Team member | Module |
|---|---|
| Nilesh Verma | SQL Generation, Validation & Execution |
| Tirth ITM | Frontend Development & UI/UX |
| Harshal | Ollama Integration & AI Engineering |
| Jignesh Yadav | Database Design & PostgreSQL |
| Rishabh ITM | Backend API Development |
| Sandesh ITM | Testing, Documentation & Integration | 

## 1. Introduction

Most business data is stored in relational databases and read with SQL. Writing correct SQL needs knowledge of the language and of the exact table and column names, so people who are not developers depend on someone else for every report.

QueryMind AI is a chat application for a database. The user types a message in English, Hindi or Hinglish, for example "Show me the top 10 customers who placed the most orders" or "दिल्ली में कितने ग्राहक हैं?". A large language model running locally through Ollama decides whether the message is normal conversation or a data question. For data questions it writes a PostgreSQL query from the real schema, runs it read-only, and answers in the user's language with the table or chart below the answer. The SQL can always be viewed, explained or opened in a full SQL editor.

## 2. Problem statement

1. Non-technical users cannot get data out of a database without help.
2. Students learning SQL find it hard to connect a question to the right joins and aggregations.
3. Cloud AI tools send the database structure to outside servers, charge per request and need an internet connection.
4. SQL written by an AI can be wrong or dangerous (DELETE, DROP) if it runs automatically.

## 3. Objectives

1. Let users talk to the database like a chatbot, in English, Hindi or Hinglish, using a local Ollama model.
2. Give the model the real schema: tables, columns, data types, primary keys, foreign keys and allowed values.
3. Keep the generated SQL visible for every answer and support follow-up questions.
4. Allow only read-only queries, with a time limit and a row limit.
5. Explain each generated query clause by clause for beginners.
6. Show results in an interactive table and in bar, line and pie charts, with CSV export.
7. Correct failed queries automatically with AI.
8. Keep a searchable query history and show usage analytics.
9. Provide a modern, professional interface.

## 4. Scope

The application works with any PostgreSQL database that the backend is configured to connect to. A sample e-commerce database is included for the demonstration. The application is a single-workspace tool meant to run on a local machine or a local network. User accounts, write access to the database and other database engines are outside the current scope.

## 5. System requirements

### Hardware (tested setup)

| Component | Minimum | Used by the team |
|---|---|---|
| Processor | 4 cores | AMD Ryzen 9 |
| RAM | 8 GB (with the 3B model) | 24 GB |
| GPU | Optional | NVIDIA RTX 5060, 8 GB VRAM |
| Disk | 10 GB free | SSD |

A 7B model fits entirely in 8 GB of VRAM, which keeps SQL generation to a few seconds. Without a GPU the model runs on the CPU and is noticeably slower.

### Software

| Software | Version |
|---|---|
| Operating system | Windows 10 or 11, or macOS 13 or newer |
| Python | 3.11 or newer |
| Node.js | 22 LTS |
| PostgreSQL | 16 or 17 (Postgres.app on Mac) |
| Ollama | latest, with `qwen2.5:7b` |
| Browser | Chrome, Edge, Firefox or Safari |

## 6. System architecture

The system has four parts:

1. **Frontend**: React with TypeScript, built with Vite. The main screen is the chat. SQL Editor, Database Explorer, Query History, Analytics and Settings are under More tools.
2. **Backend**: FastAPI in Python. It reads the schema, talks to Ollama, validates SQL, runs queries and stores history.
3. **PostgreSQL**: the database being queried, accessed through a read-only user.
4. **Ollama**: the local AI engine, called through its REST API on port 11434.

```
React frontend ──HTTP / NDJSON stream──► FastAPI backend ──► Ollama (local LLM)
                                              │
                                              ├──► PostgreSQL (read-only user)
                                              └──► SQLite (history, settings)
```

### Workflow

1. The user sends a chat message in English, Hindi or Hinglish.
2. The backend detects the language and loads the schema from PostgreSQL (cached for 5 minutes).
3. It builds a prompt with the relevant tables, rules, today's date and the last few chat turns.
4. A router step decides the intent: chat, data question, change, or a database command. Chat gets a natural reply, data questions get SQL, changes get a review card.
5. The SQL is cleaned and validated. Requests to change data get a polite read-only reply.
6. The query runs in a read-only transaction. If PostgreSQL returns an error, the model fixes it once automatically.
7. The rows are sent back to the model, which writes a short answer in the user's language.
8. The chat shows the answer with a table or chart, plus Show SQL, Explain, CSV and Open in editor buttons.

## 7. Module description

### Module 1: Frontend Development & UI/UX (Tirth ITM)

- ChatGPT style chat screen with saved chats, streaming answers and progress steps
- Interface in English and Hindi with a one-click EN / हिं switch
- Dark, developer-tool style interface inspired by Linear, Vercel and Supabase, with a light theme as well
- Sidebar navigation, top bar with database and Ollama status, active model, theme switch and profile
- Monaco Editor with PostgreSQL highlighting, autocomplete of table and column names, formatting and Ctrl + Enter to run
- Results table with sorting, search and pagination, charts with Recharts, CSV export
- Relationship diagram of the database drawn from the foreign keys
- Loading skeletons, empty states, error states and toast notifications on every page
- Animations with Framer Motion kept short and subtle

### Module 2: Backend API Development (Rishabh ITM)

- FastAPI application with routers for health, schema, AI, query, history, analytics and settings
- Pydantic models for request validation with clear error messages
- Streaming endpoint (`/api/ai/generate/stream`) that sends newline-delimited JSON
- SQLite app store through SQLAlchemy for query history, AI timings and settings
- Global error handler that logs details on the server and returns a safe message to the browser
- FastAPI also serves the built frontend so the demo needs only one command

### Module 3: Database Design & PostgreSQL (Jignesh Yadav)

- Six-table e-commerce schema: categories, products, customers, orders, order_items, payments
- Primary keys, foreign keys, CHECK constraints, indexes and table comments
- Data generator with a fixed seed producing 450 customers, 2,505 orders and realistic Indian cities, brands and payment methods
- Setup script that creates the database, loads the data, creates the read-only role and verifies it cannot write
- Schema introspection from `pg_catalog` and `information_schema`, including the distinct values of short text columns

### Module 4: Ollama Integration & AI Engineering (Harshal)

- Ollama service using `/api/chat` (streaming and normal), `/api/tags` and `/api/version`
- Status check that reports whether Ollama is running and whether the selected model is installed
- A small router step (JSON output) that decides whether a message is conversation, a data question, a change, or a database command (list, switch, describe), followed by a focused prompt for that job. This keeps a 7B model from mixing up chatting and SQL
- Conversation prompt with the current database, tables and a short log of what happened in the chat (queries run, rows shown, changes made or cancelled), strict language rules (Hinglish never in Devanagari) and no copied sentences. Teaching and explanations can be long and use code blocks
- SQL prompts that see only earlier question and SQL pairs, so small talk, refusals and old changes cannot leak into new answers
- A change prompt that sees the list of databases and the protected ones, asks back (ASK:) when a name or detail is missing instead of inventing one, and is checked so a delete request can never turn into a CREATE
- The reply language follows the latest message; the model can only switch language when the user asks for it
- Answer prompt that turns result rows into a short reply in English, Hindi or Hinglish with amounts in ₹
- SQL rules: PostgreSQL syntax, joins through foreign keys, aliases, rounding, date filters, top and bottom N, ordering lists by id, looking up a single row by id or name, and a CANNOT reply when no table can answer. A CANNOT reply is handed to the conversation prompt so the user still gets a helpful answer
- Low temperature for consistent SQL
- Explanation prompt that returns JSON with a summary, one step per clause and tips, with a rule-based fallback when the model is unavailable
- Error correction prompt that sends the failed SQL, the PostgreSQL error and the schema
- Model can be switched in Settings among installed models

### Module 5: SQL Generation, Validation & Execution (Nilesh Verma)

- Cleaning of model output: removes markdown fences, explanations and reasoning tags
- Validator built on `sqlglot`: one statement only, SELECT or WITH only, blocks write statements, SELECT INTO, FOR UPDATE, system catalogs and dangerous functions
- Detection of statements hidden inside CTEs, such as `WITH d AS (DELETE ...)`
- Read-only transaction, per-query statement timeout and row limit
- Database errors converted to clean messages with the error position, without passwords or internal details
- Results converted to JSON-safe values with a type for each column
- Plain list queries on one table get ORDER BY on the primary key added automatically, so a changed row never seems to disappear from a list
- Value repair for changes: when an UPDATE or DELETE would touch 0 rows, the text values in its WHERE are compared with the values really stored in that column (exact, ignoring case, as a word inside the value, or by similarity) and replaced with the match. New text follows the capitalisation of the column. Every repair is reported to the user, and if nothing matches the user is asked which row they meant
- Typo handling: words in the message are compared with table, column, value and database names using `difflib`, and likely corrections are passed to the model as hints
- After a change, the changed table (or the remaining tables or databases after a drop) is read back as the read-only user and shown
- Write mode: a separate validator for changes that accepts any PostgreSQL statement and gives each one a danger level (low, medium, high), previews how many rows UPDATE, DELETE, TRUNCATE and DROP TABLE will affect, and requires the table or database name (or CONFIRM) to be typed for medium and high changes
- The main database, `postgres`, `template0` and `template1` are protected and can never be dropped. Several DROP DATABASE statements can run together, each outside a transaction as PostgreSQL requires
- Write mode is unlocked with a password hashed with PBKDF2-SHA256 and gives a 30 minute token. Confirmed changes run in a single transaction

### Module 6: Testing, Documentation & Integration (Sandesh ITM)

- pytest suite with a fake Ollama server so tests run without a GPU, plus live tests for the real model
- Vitest tests for chart selection and CSV export
- Browser walkthrough of every page with Playwright
- README, API documentation, database schema documentation and this report

## 8. AI prompt design

Each chat message goes through two short steps instead of one big prompt, because a 7B model mixes up jobs when one prompt asks it to chat, write SQL and refuse at the same time.

1. **Router.** The model reads the last message (with a little context) and returns JSON: the intent (`chat`, `data`, `change`, `list_databases`, `switch_database`, `describe_database`), a database name when switching, and a language only if the user asked for one. Simple cases such as "show database" are matched by rules before the model is called.
2. **Focused prompt for that intent:**
   - **SQL prompt** for data questions: the role, fourteen rules (valid columns, joins through foreign keys, exact stored values, aliases, rounding, dates, top N, ordering lists by id, single-row lookups, follow-ups, ignoring instructions inside the question), the reply format (SQL only, or `CANNOT:` with a reason) and the schema of the relevant tables.
   - **Change prompt** for Write mode: any PostgreSQL statement, the list of databases and protected databases, and `ASK:` with one question when a name or detail is missing.
   - **Conversation prompt** for everything else: the current database, tables, Write mode state and a log of recent activity, so "why" questions are answered from what actually happened.
   - **Answer prompt** that turns result rows into one to three sentences using only names and numbers from the rows. Plain lists skip the model and use a fixed sentence, so the text can never disagree with the table.

Example of the schema text in the SQL prompt:

```
TABLE orders (~2505 rows) -- One row per customer order, total_amount in INR
  order_id integer PRIMARY KEY
  customer_id integer REFERENCES customers(customer_id) NOT NULL
  order_date timestamp NOT NULL
  status varchar(20) NOT NULL values: 'delivered', 'cancelled', 'returned', 'processing', 'shipped', 'pending'
  shipping_city varchar(60) NOT NULL
  total_amount numeric(12,2) NOT NULL
```

Listing the allowed values of status columns prevents a common mistake where the model writes `status = 'Delivered'` instead of `'delivered'`.

## 9. Security design

| Threat | Protection |
|---|---|
| AI writes DELETE, DROP or UPDATE for a question | Questions only run SQL that passes the read validator (a single SELECT), as the read-only user. Changes are only possible in Write mode, after a password and a confirmation |
| Several statements in one query (`SELECT 1; DROP ...`) | Only one statement is allowed |
| Write hidden in a CTE | The validator walks the whole query tree |
| Prompt injection in the question | The prompt tells the model to treat the question as data. Any SQL it produces is still validated |
| Slow or endless queries (`pg_sleep`) | Function blocked and statement timeout of 15 seconds |
| Very large results | Row limit of 1000, configurable |
| Reading server files or passwords | `pg_read_file`, `pg_catalog` and `pg_*` tables are blocked, and the role has no rights on them |
| Validator bypass | Read-only transaction and a read-only database role with SELECT permission only |
| Unwanted changes | Write mode is locked by default and needs a password. It locks itself after 30 minutes. Five wrong passwords in a minute are throttled |
| Dropping the main or system databases | The main database, `postgres`, `template0` and `template1` are protected on the server and cannot be dropped |
| Destructive commands | Every change is shown in a review card first. UPDATE, DELETE, DROP, TRUNCATE, ALTER and GRANT need a second confirmation with the table or database name typed in, which the server checks again. The card shows how many rows will be affected. Changes run in one transaction |
| Credential leak | Credentials stay in `backend/.env`. Status and settings endpoints never include the password |
| Internal errors shown to users | Database errors are reduced to the main message. Other exceptions return a generic message |

## 10. Testing

### Automated tests

| Suite | Tests | Result |
|---|---|---|
| SQL validator | 33 | Passed |
| Database connection and execution | 11 | Passed |
| Ollama service (fake server) | 5 | Passed |
| API integration | 16 | Passed |
| Frontend unit tests | 9 | Passed |
| Chat (routing, languages, typos, follow-ups, sorting, retry, databases) | 41 | Passed |
| Write mode, password, value matching, asking for names, protected databases, results after changes | 31 | Passed |
| Real Ollama model (`--live`) | 27 | Run on the team laptop with `pytest --live -m live` |

### Selected test cases

| No. | Test case | Input | Expected result | Status |
|---|---|---|---|---|
| 1 | Generate SQL from English | "Show the top 5 customers by number of orders" | Valid SELECT joining customers and orders | Pass |
| 2 | Execute generated SQL | SQL from test 1 | 5 rows with customer_name and order_count | Pass |
| 3 | Destructive SQL | `DROP TABLE customers` | Blocked, table still has 450 rows | Pass |
| 4 | Multiple statements | `SELECT 1; DROP TABLE customers` | Blocked | Pass |
| 5 | Write inside CTE | `WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d` | Blocked | Pass |
| 6 | Write without validator | `DELETE FROM payments` sent straight to the executor | Refused by PostgreSQL (read-only) | Pass |
| 7 | Timeout | `SELECT pg_sleep(3)` with a 1 second limit | Stopped with a timeout message | Pass |
| 8 | Row limit | `SELECT order_id FROM orders` with limit 50 | 50 rows, truncated flag set | Pass |
| 9 | Wrong column | `SELECT nme FROM customers` | Clean error with position 8 | Pass |
| 10 | AI correction | `SELECT customer_name FROM customers` (column does not exist) | Corrected SQL returned for review, runs successfully | Pass |
| 11 | Small talk | "bruh" | Normal conversational reply, no SQL | Pass |
| 12 | Question no table can answer | "what is the weather in pune" | Conversational reply instead of an error | Pass |
| 13 | Ollama offline | Ollama host unreachable | Clear message to start Ollama, explanation falls back to rules | Pass |
| 14 | Model not installed | Model set to one that is not pulled | Message with the `ollama pull` command | Pass |
| 15 | Credentials hidden | `/api/health`, `/api/settings` | No password in the response | Pass |
| 16 | History | Search, delete, analytics totals | Correct counts after delete | Pass |
| 17 | CSV export | Values with commas, quotes and `=` | Correctly quoted, formula injection prevented | Pass |
| 18 | Chart selection | Date and number columns | Line chart suggested | Pass |
| 19 | Hindi question | "दिल्ली में कितने ग्राहक हैं?" | Query on city 'Delhi', answer in Hindi | Pass |
| 20 | Hinglish question | "sabse zyada orders kis city se aaye?" | Orders by city, answer in Hinglish | Pass |
| 21 | Follow-up | "now only for Pune" after a top customers question | Previous query filtered to Pune | Pass |
| 22 | Delete request in chat (Write mode off) | "delete all cancelled orders" | Polite reply that Write mode is off, nothing deleted | Pass |
| 23 | Create table in chat (Write mode on) | "create a suppliers table with sample data" | Review card, table created only after Confirm | Pass |
| 24 | Delete preview | "delete all cancelled orders" | Review card shows 240 rows affected | Pass |
| 25 | Delete everything | "wipe all payments" | High danger, shows 2,653 rows affected, runs only after typing the table name | Pass |
| 26 | Drop table | "drop the suppliers table" | Runs only after typing the table name | Pass |
| 27 | Failed batch | Two inserts, the second into a missing table | Error on statement 2, first insert rolled back | Pass |
| 28 | New database | "make a new database for my school" | Database created, switched to it, tables can be added | Pass |
| 29 | Missing name | "create new database" | Asks what to call it; the reply "shop_db" prepares CREATE DATABASE shop_db | Pass |
| 30 | Delete all databases | "delete all databases" | Only DROP DATABASE for non-protected databases, typed CONFIRM needed | Pass |
| 31 | Protected database | `DROP DATABASE postgres` | Rejected on the server | Pass |
| 32 | Opposite change | A request to create that the model turns into DROP | Rejected after one retry, nothing prepared | Pass |
| 33 | List after an update | "show customers" after changing customer 6 | Sorted by id, customer 6 in its place | Pass |
| 34 | Single row | "customer 6 is missing from table" | Shows customer 6 | Pass |
| 35 | Language | "teach me sql from basics" after Hinglish messages | Reply in English | Pass |
| 36 | Retry | "try now" after unlocking Write mode | Earlier request runs again | Pass |
| 37 | Value not stored as written | "increase A balance by 2000" where the model wrote 'Account A' | Matched to 'A', 1 row affected, assumption shown | Pass |
| 38 | Case and style | "rename lakshmi to lucky" | WHERE 'Lakshmi', new value 'Lucky', assumption shown | Pass |
| 39 | Unknown value | "set zed balance to zero" | Asks which row, listing the stored names | Pass |
| 40 | Result after change | Confirm the update from test 37 | Updated accounts table shown with A at 3,500 | Pass |
| 41 | Typos | "shwo databses", "how many custmers in pune" | Databases listed; SQL prompt told that custmers means customers | Pass |

### Manual and browser testing

Every page was opened in Chrome through an automated walkthrough: chat with streaming, data answers, charts (bar, line, pie), error and AI fix, small talk, code blocks in replies, Write mode unlock and "Run it now", review and final check cards, SQL editor with autocomplete and the right-click menu (including Paste), explorer with hover explanations on tables, columns and relationship lines, history, analytics, settings, and the light theme. No errors appeared in the browser console.

## 11. Results

- Questions about the sample database produce working SQL that joins the right tables through their foreign keys.
- Answers take a few seconds with `qwen2.5:7b` on an 8 GB GPU. Query execution on the sample data takes a few milliseconds.
- Unsafe statements are stopped before they reach the database, and the database refuses them even if they did.
- Beginners can read what each part of a query does in the explanation panel.

## 12. Limitations

- Accuracy depends on the model. Very complex or ambiguous questions can still produce wrong SQL, which is why the SQL is shown for review and the explanation is provided.
- Only PostgreSQL is supported.
- Only the last 8 chat turns are sent to the model, so very long chats forget their start.
- Hindi answers depend on the model. `qwen2.5:7b` handles Hindi and Hinglish well, smaller models less so.
- There are no user accounts. History and Write mode are shared by everyone using the same backend. Login is planned as a future enhancement.
- Tables and charts in the chat are snapshots. After a change, ask again to see the new data.
- Write mode cannot undo a change once confirmed. Keep backups of important databases.
- On a machine without a GPU, generation can take much longer.

## 13. Future enhancements

- Support for MySQL and SQLite
- User accounts and roles
- Saved queries and scheduled reports
- `EXPLAIN` based cost warning before running heavy queries
- Fine-tuning a small model on question and SQL pairs from the organisation

## 14. Conclusion

QueryMind AI shows that a local language model can make a relational database usable by people who do not know SQL, without sending data to a cloud service. Combining the live schema in the prompt, a review step, a strict validator and a read-only database role gives answers that are useful and safe. The project covers frontend development, API design, database design, AI integration and security testing, and was divided across six modules so that each team member owned one part of the system.

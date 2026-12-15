# QueryMind AI

AI-Powered SQL Database Query Application

QueryMind AI is a chat assistant for a PostgreSQL database. You ask questions in English, Hindi or Hinglish, like you would in ChatGPT. A language model running locally through Ollama decides whether you are just chatting or asking about data. For data questions it writes the SQL, runs it read-only, and answers in your language with the table or chart underneath. Follow-up questions such as "now only for Pune" build on the previous answer.

No OpenAI, Anthropic or other paid cloud AI service is used. The AI runs on your own machine.

![Chat](docs/screenshots/chat.png)

## Problem statement

Data in relational databases can only be read by people who know SQL. Managers, analysts and students who are new to databases have to wait for a developer to write every query. Cloud AI tools can write SQL, but they send the database structure to a third party, cost money per request and can run unsafe statements.

QueryMind AI solves this with a local model that knows the real schema, a validation layer that only allows read-only queries, and a review step so that nothing the AI writes runs without approval.

## Objectives

- Convert natural language questions into correct PostgreSQL queries using a local Ollama model
- Use the live database schema (tables, columns, types, keys, relationships) so the AI does not guess
- Let the user review and edit the SQL before it runs
- Run queries safely: read-only connection, validation, time limit and row limit
- Explain the generated SQL in simple English for beginners
- Show results as a sortable, searchable table and as charts, with CSV export
- Keep a searchable history of queries and show usage analytics

## Features

| Feature | What it does |
|---|---|
| Chat (main screen) | Talk to the database like a chatbot. Small talk gets a normal reply, data questions get an answer plus a table or chart |
| Hindi and English | Ask in English, हिंदी or Hinglish. The answer comes back in the same language, or the one picked in the composer. The interface itself switches between EN and हिं |
| Follow-up questions | "Now only for Pune", "sort by price", "make it a chart" reuse the previous query |
| Natural language to SQL | Built from the real schema, validated, then run read-only automatically |
| Automatic error fixing | If PostgreSQL rejects the SQL, the model gets the error and fixes it once on its own |
| AI SQL explanation | The Explain button breaks the query into SELECT, FROM, JOIN, WHERE, GROUP BY, ORDER BY, LIMIT and subqueries in plain English |
| Show SQL | Every data answer can show the exact SQL that was run, copy it, or open it in the SQL editor |
| Saved chats | Chats are kept in the browser and listed in the sidebar |
| Write mode | Password-protected. The chat can then create databases and tables and add, change or delete rows. Every change is shown first, and destructive commands need a second, typed confirmation |
| Multiple databases | Switch databases from the top bar or the chat, including older ones made outside QueryMind |
| Smarter chat | A quick routing step decides whether a message is conversation, a data question, a change or a database command, so normal messages get normal replies |
| Help page | How to use everything, in English and Hindi, with example questions you can click |
| Hover help | Point at any button, table, column, key icon or relationship line to see what it means |
| Typo friendly | "shwo custmers", "databse" or "ordrs" are understood. Close names of tables, columns, values and databases are matched automatically |
| Smart changes | Values are matched to what is really stored ("Account A" becomes 'A', "lakshmi" becomes 'Lakshmi'), new text follows the style of the column, and every guess is written in the reply so you can correct it |
| Results after changes | After a change runs, the updated table (or what is left after a drop) appears straight away |
| Readable replies | Explanations and SQL lessons show proper code blocks, lists and bold text |
| SQL editor | Monaco editor with PostgreSQL highlighting, table and column autocomplete, line numbers, formatting, a right-click menu (cut, copy, paste, select all, run) and Ctrl + Enter to run |
| Database explorer | Tables, columns, data types, primary keys, foreign keys, a relationship diagram and a data preview |
| Query execution | Runs on PostgreSQL and shows rows, execution time and status |
| Query history | Search, filter, re-run, open in editor and delete past queries |
| Data visualization | Bar, line and pie charts with Recharts, picked automatically from the result columns |
| Export | Download any result as CSV |
| Analytics | Queries per day, success rate, average execution time, most used tables and AI response times |
| Settings | Choose the installed Ollama model, row limit, timeout, theme and display name |

## Write mode

Write mode lets QueryMind create databases and tables and add, change or delete data from the chat. It is locked by default and protected by a password.

1. Click the padlock **Write mode** button in the top bar (or in More tools → Settings)
2. The first time, create a Write mode password. After that, enter it to unlock
3. Ask things like:
   - "Create a new database called school_db"
   - "Create a students table with name, roll number and marks, and add 10 sample students"
   - "Add a supplier named Om Traders from Pune"
   - "Increase the price of all books by 10%"
   - "Delete the cancelled orders from 2023"
   - "Drop the suppliers table"
4. Every change appears in a review card with each statement and, for UPDATE, DELETE, TRUNCATE and DROP, how many rows it touches. Nothing runs until you press **Confirm and run**
5. UPDATE, DELETE, DROP, TRUNCATE, ALTER, GRANT and similar commands get a **second check**: a red Final check panel where you type the table or database name and press **Yes, run it**
6. Write mode locks itself after 30 minutes, or press **Lock** in the top bar
7. If you asked for a change while Write mode was locked, unlock it and press **Run it now** (or type "try now")

If something needed is missing, such as the name of a new database, QueryMind asks for it instead of making one up. When it can make a sensible guess, for example that "lakshmi" means the stored value 'Lakshmi', it does so and says what it assumed. A change that would touch 0 rows shows a red warning and the button changes to **Run anyway**. In the final check you can press Enter instead of clicking **Yes, run it**. After the change runs, the updated table is shown below it. "Delete all databases" only drops databases you created: the main database, `postgres`, `template0` and `template1` are protected and can never be dropped.

There are no blocked commands in Write mode, so changes run as the PostgreSQL admin user from `ADMIN_DATABASE_URL`. All statements in one change run in a single transaction, so if one fails nothing is changed. Questions keep running as the read-only user even while Write mode is unlocked.

## Databases

Click the **Database** menu in the top bar to switch to any database on the server, including older ones created outside QueryMind. When `ADMIN_DATABASE_URL` is set, QueryMind gives the read-only user access to the database you open. You can also type in the chat: "which databases do I have", "open school_db" or "what is in this database".

## Security

In chat, read-only questions run automatically so the conversation feels natural, and the SQL is always one click away under "Show SQL". Changes only happen in Write mode, after the password and your confirmation. Every read query passes four layers of protection before and while it runs:

1. **SQL validator** (`sqlglot`): only one statement, only SELECT or WITH. It blocks INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE, CREATE, GRANT, COPY, SELECT INTO, FOR UPDATE, system catalogs and dangerous functions such as `pg_sleep`, `pg_read_file` and `set_config`
2. **Read-only transaction**: every query runs inside `SET TRANSACTION READ ONLY` with a statement timeout
3. **Read-only database role**: the app connects as `querymind_reader`, which only has SELECT permission
4. **Limits**: queries are stopped after the timeout (15 s by default) and results are cut at the row limit (1000 by default)

Database credentials stay in `backend/.env` on the server and are never sent to the browser. Error messages shown to the user are cleaned so that internal details and passwords are not exposed.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS 4, Lucide React, Monaco Editor, Recharts, Framer Motion, React Router |
| Backend | Python, FastAPI, SQLAlchemy 2, Pydantic, psycopg 3, sqlglot, httpx |
| Database | PostgreSQL (sample e-commerce database) |
| Local AI | Ollama REST API (`/api/chat`, `/api/tags`, `/api/version`), default model `qwen2.5:7b` |
| App storage | SQLite file for query history, AI timings and settings |
| Testing | pytest, Vitest, Playwright for browser checks |

## Architecture

```
 Browser (React + Vite)
   Chat (main) · SQL Editor · Explorer · History · Analytics · Settings
        │  REST + streaming (NDJSON)
        ▼
 FastAPI backend (/api)
   ├─ schema_service    reads tables, columns, keys from PostgreSQL
   ├─ chat_service      decides chat or SQL, runs it, answers in the user's language
   ├─ ai_service        explains SQL, fixes failed SQL
   │    └─ ollama_service ──────────────► Ollama (localhost:11434, local model)
   ├─ sql_validator     read-only SELECT check and Write mode rules
   ├─ write_service     confirmed changes, new databases ──► PostgreSQL (querymind_writer)
   ├─ query_executor    read-only transaction, timeout, row limit ──► PostgreSQL (querymind_reader)
   └─ history, analytics, settings ───► SQLite (querymind_app.db)
```

Request flow for one chat message:

1. The user sends a message in English, Hindi or Hinglish
2. The backend detects the language and reads the schema
3. It builds a prompt with the tables, columns, foreign keys, known values of status columns, today's date and the last few turns of the chat
4. The model replies either `REPLY:` with a normal answer, which streams straight into the chat, or `SQL:` with a query
5. The SQL is validated. Requests to change data get a polite read-only reply
6. The query runs read-only on PostgreSQL. If it fails, the model gets the error and fixes it once
7. The rows go back to the model, which writes a short answer in the user's language
8. The browser shows the answer with the table or chart and a Show SQL button

## Folder structure

```
QueryMind_AI/
├── backend/
│   ├── app/
│   │   ├── main.py              FastAPI app, routers, error handlers, serves the built frontend
│   │   ├── config.py            settings from .env
│   │   ├── api/routes/          health, schema, ai, query, history, analytics, settings
│   │   ├── services/            ai_service, ollama_service, prompts, schema_service,
│   │   │                        sql_validator, query_executor, settings_service
│   │   ├── db/                  target.py (PostgreSQL), app_store.py (SQLite)
│   │   ├── models/              SQLAlchemy models for history, AI events, settings
│   │   └── schemas/             Pydantic request models
│   ├── scripts/setup_database.py
│   ├── tests/                   pytest suite and a fake Ollama server for tests
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── pages/               Chat, SqlEditorPage, Explorer, HistoryPage, Analytics, SettingsPage
│   │   ├── components/          chat, layout, results (table, chart, panel), explorer, ui
│   │   ├── context/             app state (health, schema, theme, language), chats, toasts
│   │   ├── hooks/useRunner.ts   execute and AI fix state
│   │   └── lib/                 api client, types, i18n (English and Hindi), chart and CSV helpers, Monaco setup
│   ├── package.json
│   └── vite.config.ts
├── database/
│   ├── 01_schema.sql            tables, keys, indexes
│   ├── 02_seed.sql              sample data
│   ├── 03_readonly_role.sql     read-only user (manual setup)
│   └── generate_seed.py         regenerates 02_seed.sql
├── docs/
│   ├── PROJECT_REPORT.md
│   ├── API_DOCUMENTATION.md
│   ├── DATABASE_SCHEMA.md
│   └── screenshots/
└── scripts/                     setup and start helpers: .bat for Windows, .sh for Mac
```

## Installation (Windows)

### What to install first

| Software | Version | Link |
|---|---|---|
| Python | 3.11 or newer (tick "Add python.exe to PATH" in the installer) | https://www.python.org/downloads/ |
| Node.js | 22 LTS | https://nodejs.org/ |
| PostgreSQL | 16 or 17 (remember the password you set for the `postgres` user) | https://www.postgresql.org/download/windows/ |
| Ollama | latest | https://ollama.com/download |

Check them in a new PowerShell window:

```powershell
python --version
node --version
ollama --version
```

### Step 1: Ollama and the model

Open PowerShell and run:

```powershell
ollama pull qwen2.5:7b
ollama run qwen2.5:7b "namaste, tum kaun ho?"
```

The download is about 4.7 GB. The second command checks that the model answers. Type `/bye` if it stays open.

Model choices:

| Model | Size | When to use |
|---|---|---|
| `qwen2.5:7b` | 4.7 GB | Default. Good SQL and good Hindi and Hinglish chat on 8 GB GPUs |
| `qwen2.5-coder:7b` | 4.7 GB | Slightly better SQL, weaker at Hindi conversation |
| `llama3.1:8b` | 4.9 GB | Alternative with good English understanding |
| `qwen2.5:3b` | 1.9 GB | Laptops without a GPU or with 8 GB RAM |

To check that the model is using the GPU, run `ollama ps` while a question is being answered. The PROCESSOR column should say `100% GPU`.

### Step 2: Configure the backend

Open PowerShell in the project folder (change the path to where you extracted it, and keep the quotes if it has spaces):

```powershell
cd "$HOME\Desktop\QueryMind_AI\backend"
copy .env.example .env
notepad .env
```

In `.env` change two things:

- In `ADMIN_DATABASE_URL`, replace `your_postgres_password` with the password of the `postgres` user you set while installing PostgreSQL
- In `DATABASE_URL`, replace `choose_a_reader_password` with any new password. The setup script creates the read-only user with it
- In `WRITER_DATABASE_URL`, replace `choose_a_writer_password` with another new password. This user is only used in Write mode

If a password contains `@`, `#`, `:` or `/`, write it encoded in the URL: `@` as `%40`, `#` as `%23`, `:` as `%3A`, `/` as `%2F`.

Save and close Notepad.

### Step 3: Backend setup and sample database

In the same PowerShell window:

```powershell
cd "$HOME\Desktop\QueryMind_AI\backend"
python -m venv venv
.\venv\Scripts\python -m pip install -r requirements.txt
.\venv\Scripts\python scripts\setup_database.py
```

The setup script creates the `querymind_demo` database, loads the tables and sample data, creates the read-only user and the write user, and checks that the read-only user cannot write. It ends with `Database is ready`.

If you set up an older version before, add the `WRITER_DATABASE_URL` line to your `.env` and run the setup script again. It recreates the sample tables.

### Step 4: Frontend setup

```powershell
cd "$HOME\Desktop\QueryMind_AI\frontend"
npm install
```

### Shortcut

Steps 3 and 4 plus a production build can be done in one go by double clicking `scripts\setup.bat` after Step 2.

## Installation (Mac)

### What to install first

| Software | Version | Link |
|---|---|---|
| Python | 3.11 or newer (macOS installer from python.org) | https://www.python.org/downloads/macos/ |
| Node.js | 22 LTS | https://nodejs.org/ |
| PostgreSQL | Postgres.app (easiest), click Initialize after opening it | https://postgresapp.com/ |
| Ollama | latest | https://ollama.com/download |

Check them in Terminal:

```bash
python3 --version
node --version
ollama --version
```

### Step 1: Ollama and the model

```bash
ollama pull qwen2.5:7b
```

On a Mac with 8 GB of memory use `qwen2.5:3b` instead, and set `OLLAMA_MODEL=qwen2.5:3b` in `.env`.

### Step 2: Configure the backend

Postgres.app has no password. Its admin user is your Mac user name, which `whoami` prints.

```bash
cd ~/Desktop/QueryMind_AI/backend
cp .env.example .env
open -e .env
```

In `.env` set `ADMIN_DATABASE_URL=postgresql+psycopg://YOUR_MAC_USERNAME@localhost:5432/postgres`, and choose new passwords for the reader and writer users as on Windows. Save and close TextEdit.

### Step 3: Setup and start

```bash
cd ~/Desktop/QueryMind_AI
chmod +x scripts/*.sh
./scripts/setup.sh
./scripts/start.sh
```

The browser opens at http://127.0.0.1:8000. If Postgres.app asks whether Python may connect, click **OK**. Stop the app with Ctrl + C in Terminal.

## Running the application

### Demo mode (one window)

FastAPI serves the built frontend from `frontend/dist` on port 8000. The zip already contains a build. Run `npm run build` again only after changing frontend code:

```powershell
cd "$HOME\Desktop\QueryMind_AI\frontend"
npm run build
cd "$HOME\Desktop\QueryMind_AI\backend"
.\venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000. Or double click `scripts\start.bat`.

### Development mode (two windows)

Backend, first PowerShell window:

```powershell
cd "$HOME\Desktop\QueryMind_AI\backend"
.\venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Frontend, second PowerShell window:

```powershell
cd "$HOME\Desktop\QueryMind_AI\frontend"
npm run dev
```

Open http://localhost:5173. Vite forwards `/api` calls to the backend on port 8000.

The interactive API documentation is at http://127.0.0.1:8000/docs.

## Environment configuration

`backend/.env`

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | `postgresql+psycopg://querymind_reader:...@localhost:5432/querymind_demo` | Read-only connection used by the app. Point it to any PostgreSQL database to query it |
| `ADMIN_DATABASE_URL` | | Superuser connection. Used by `scripts/setup_database.py`, for confirmed Write mode changes, for listing databases and for giving the read-only user access to databases you open |
| `WRITER_DATABASE_URL` | | Optional. Used for Write mode only if `ADMIN_DATABASE_URL` is empty, with that user's own permissions |
| `OLLAMA_HOST` | `http://localhost:11434` | Where Ollama runs |
| `OLLAMA_MODEL` | `qwen2.5:7b` | Default model. Can be changed later in Settings |
| `OLLAMA_TIMEOUT_SECONDS` | `180` | Maximum wait for the model |
| `OLLAMA_NUM_CTX` | `8192` | Context window sent to Ollama |
| `QUERY_TIMEOUT_SECONDS` | `15` | Queries running longer are cancelled |
| `MAX_ROWS` | `1000` | Results are cut at this many rows |
| `APP_DB_PATH` | `querymind_app.db` | SQLite file for history and settings |
| `CORS_ORIGINS` | `http://localhost:5173,...` | Allowed frontend origins in development |
| `WORKSPACE_NAME` | `MCA Mini Project` | Shown in the top bar |

`frontend/.env` (optional)

| Variable | Default | Meaning |
|---|---|---|
| `VITE_API_TARGET` | `http://127.0.0.1:8000` | Backend address used by the Vite dev server |

### Using another PostgreSQL database

1. Create a read-only user on that database (see `database/03_readonly_role.sql` for the commands)
2. Put its connection string in `DATABASE_URL`
3. Restart the backend and press Refresh schema in the Database Explorer

## Testing

Backend tests use the real PostgreSQL database and a built-in fake Ollama server, so they run without a GPU:

```powershell
cd "$HOME\Desktop\QueryMind_AI\backend"
.\venv\Scripts\python -m pytest
```

Tests against the real Ollama model in `.env` (model must be pulled and Ollama running):

```powershell
cd "$HOME\Desktop\QueryMind_AI\backend"
.\venv\Scripts\python -m pytest --live -m live
```

Frontend unit tests and type check:

```powershell
cd "$HOME\Desktop\QueryMind_AI\frontend"
npm test
npx tsc -b
```

| Area | Covered by |
|---|---|
| Write mode | `tests/test_write.py`: password, unlock and lock, danger levels, confirm and double check from chat, row count preview, typed confirmation, rollback of failed batches, creating, switching and dropping databases, asking for a missing name, deleting several databases, protected databases, opening a database made outside the app |
| Chat | `tests/test_chat.py`: language detection, English, Hindi and Hinglish answers, small talk, follow-ups, sorted lists, single-row lookups, recent activity for "why" questions, retry phrases, database commands, automatic fix, offline Ollama |
| Backend API | `tests/test_api.py`: health, schema, streaming generation, explain, fix, execute, history, analytics, settings, bad input |
| Database connection | `tests/test_database.py`: read-only session, schema keys, typed results, row limit, timeout, write refusal |
| Ollama connection | `tests/test_ollama.py`: online, offline, missing model, streaming |
| SQL validation | `tests/test_sql_validator.py`: allowed reads, blocked writes, injection attempts, cleaning model output |
| Query execution | `tests/test_api.py` and `tests/test_database.py` |
| Real model | `tests/test_live_ollama.py` (with `--live`) |
| Frontend | `src/lib/*.test.ts` for chart selection and CSV export. Loading, empty and error states are built into every page |

## Screenshots

| | |
|---|---|
| ![Chat](docs/screenshots/chat.png) Chat with a table answer | ![Hinglish](docs/screenshots/chat_hinglish.png) Hinglish question |
| ![Chart](docs/screenshots/chat_chart.png) Chart answer | ![Hindi interface](docs/screenshots/hindi_interface.png) Hindi interface |
| ![SQL editor](docs/screenshots/sql_editor.png) SQL editor with autocomplete | ![Explorer](docs/screenshots/database_explorer.png) Database explorer |
| ![History](docs/screenshots/query_history.png) Query history | ![Analytics](docs/screenshots/analytics.png) Analytics |

## Team contributions

| Module | Member | Responsibilities |
|---|---|---|
| 1. Frontend Development & UI/UX | Tirth ITM | Chat interface, Hindi and English interface, React pages, Monaco editor, results table, charts, theme |
| 2. Backend API Development | Rishabh ITM | FastAPI app, routes, request validation, error handling, history and analytics APIs |
| 3. Database Design & PostgreSQL | Jignesh Yadav | E-commerce schema, sample data, read-only role, setup script, schema introspection |
| 4. Ollama Integration & AI Engineering | Harshal | Ollama service, chat and SQL prompt design, Hindi and English support, streaming, explanations, error correction |
| 5. SQL Generation, Validation & Execution | Nilesh Verma | SQL validator, read-only execution, Write mode safety rules and confirmation, timeouts, row limits, security testing |
| 6. Testing, Documentation & Integration | Sandesh ITM | pytest and Vitest suites, browser testing, README and reports, final integration |

More detail is in [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md).

## Future enhancements

- Support for MySQL and SQLite databases
- Saved queries and dashboards that refresh on a schedule
- User accounts with roles and per-user history
- Fine-tuning a small model on the organisation's own question and SQL pairs
- Query cost estimate with `EXPLAIN` before running large queries
- Voice input for questions

## Troubleshooting

| Problem | Fix |
|---|---|
| Top bar shows Ollama Offline | Open the Ollama app from the Start menu, or run `ollama serve` |
| A table in the chat does not show a change you just made | Tables in the chat are snapshots. Ask again, for example "show customers" |
| Paste from the editor's right-click menu is blocked | Allow clipboard access when the browser asks, or click in the editor and press Ctrl + V |
| "Model is not installed" | Run `ollama pull qwen2.5:7b`, or pick an installed model in Settings |
| Answers take more than 30 seconds | Run `ollama ps` while it is working. If it does not say GPU, update the NVIDIA driver, or switch to `qwen2.5:3b` in Settings |
| "PostgreSQL rejected the username or password" | Check the passwords in `backend/.env`, then run `scripts\setup_database.py` again |
| "PostgreSQL is not reachable" | Start the PostgreSQL service: Win + R, `services.msc`, find postgresql, Start |
| `npm` is not recognised | Install Node.js 22 LTS and open a new PowerShell window |
| Page shows "Cannot reach the QueryMind backend" | The FastAPI server is not running on port 8000. Start it (see Running the application) |

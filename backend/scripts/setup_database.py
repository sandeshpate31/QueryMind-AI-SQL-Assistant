import sys
from pathlib import Path

import psycopg
from psycopg import sql
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.config import settings

DB_DIR = ROOT.parent / "database"


def plain_dsn(url, database=None):
    u = make_url(url)
    return psycopg.conninfo.make_conninfo(
        host=u.host or "localhost",
        port=u.port or 5432,
        user=u.username,
        password=u.password or "",
        dbname=database or u.database,
    )


def main():
    if not settings.admin_database_url:
        print("ADMIN_DATABASE_URL is missing in backend/.env")
        sys.exit(1)

    target = make_url(settings.database_url)
    db_name = target.database
    reader = target.username
    reader_password = target.password or ""
    writer_url = make_url(settings.writer_database_url) if settings.writer_database_url.strip() else None

    print(f"Connecting to PostgreSQL at {target.host}:{target.port or 5432} as admin")
    with psycopg.connect(plain_dsn(settings.admin_database_url, "postgres"), autocommit=True) as con:
        exists = con.execute("SELECT 1 FROM pg_database WHERE datname = %s", (db_name,)).fetchone()
        if exists:
            print(f"Database {db_name} already exists, tables will be recreated")
        else:
            con.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(db_name)))
            print(f"Created database {db_name}")

        role = con.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (reader,)).fetchone()
        stmt = "ALTER ROLE {} LOGIN PASSWORD {}" if role else "CREATE ROLE {} LOGIN PASSWORD {}"
        con.execute(sql.SQL(stmt).format(sql.Identifier(reader), sql.Literal(reader_password)))
        print(f"{'Updated' if role else 'Created'} read-only role {reader}")

        if writer_url:
            writer = writer_url.username
            exists = con.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (writer,)).fetchone()
            stmt = "ALTER ROLE {} LOGIN CREATEDB PASSWORD {}" if exists else "CREATE ROLE {} LOGIN CREATEDB PASSWORD {}"
            con.execute(sql.SQL(stmt).format(sql.Identifier(writer), sql.Literal(writer_url.password or "")))
            print(f"{'Updated' if exists else 'Created'} write role {writer}")

    with psycopg.connect(plain_dsn(settings.admin_database_url, db_name), autocommit=True) as con:
        for name in ["01_schema.sql", "02_seed.sql"]:
            print(f"Running {name}")
            con.execute((DB_DIR / name).read_text(encoding="utf-8"))

        ident = sql.Identifier(reader)
        statements = [
            sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(sql.Identifier(db_name), ident),
            sql.SQL("GRANT USAGE ON SCHEMA public TO {}").format(ident),
            sql.SQL("GRANT SELECT ON ALL TABLES IN SCHEMA public TO {}").format(ident),
            sql.SQL("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO {}").format(ident),
            sql.SQL("REVOKE CREATE ON SCHEMA public FROM {}").format(ident),
            sql.SQL("ALTER ROLE {} SET default_transaction_read_only = on").format(ident),
            sql.SQL("ALTER ROLE {} SET statement_timeout = {}").format(
                ident, sql.Literal(f"{settings.query_timeout_seconds}s")),
        ]
        if writer_url:
            w = sql.Identifier(writer_url.username)
            statements += [
                sql.SQL("GRANT CONNECT, TEMPORARY ON DATABASE {} TO {}").format(sql.Identifier(db_name), w),
                sql.SQL("GRANT USAGE, CREATE ON SCHEMA public TO {}").format(w),
                sql.SQL("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {}").format(w),
                sql.SQL("GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO {}").format(w),
                sql.SQL("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {}").format(w),
                sql.SQL("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO {}").format(w),
                sql.SQL("ALTER DEFAULT PRIVILEGES FOR ROLE {} IN SCHEMA public GRANT SELECT ON TABLES TO {}").format(w, ident),
                sql.SQL("ALTER ROLE {} SET statement_timeout = {}").format(w, sql.Literal(f"{settings.query_timeout_seconds}s")),
            ]
        for s in statements:
            con.execute(s)
        print("Granted SELECT to the read-only role" + (" and write permissions to the write role" if writer_url else ""))

        counts = con.execute("""
            SELECT 'customers', COUNT(*) FROM customers UNION ALL
            SELECT 'products', COUNT(*) FROM products UNION ALL
            SELECT 'orders', COUNT(*) FROM orders UNION ALL
            SELECT 'payments', COUNT(*) FROM payments
        """).fetchall()
        print(", ".join(f"{t}: {c}" for t, c in counts))

    with psycopg.connect(plain_dsn(settings.database_url)) as con:
        try:
            con.execute("CREATE TABLE should_fail (id int)")
            print("WARNING: reader role can create tables")
        except psycopg.Error:
            print("Checked: reader role cannot write")

    if writer_url:
        with psycopg.connect(plain_dsn(settings.writer_database_url, db_name)) as con:
            con.execute("CREATE TEMP TABLE qm_write_check (id int)")
            con.rollback()
        print("Checked: write role can create tables")

    print("Database is ready")


if __name__ == "__main__":
    main()

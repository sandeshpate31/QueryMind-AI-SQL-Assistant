DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'querymind_reader') THEN
        CREATE ROLE querymind_reader LOGIN PASSWORD 'change_this_password';
    END IF;
END
$$;

GRANT CONNECT ON DATABASE querymind_demo TO querymind_reader;
GRANT USAGE ON SCHEMA public TO querymind_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO querymind_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO querymind_reader;
REVOKE CREATE ON SCHEMA public FROM querymind_reader;

ALTER ROLE querymind_reader SET default_transaction_read_only = on;
ALTER ROLE querymind_reader SET statement_timeout = '15s';
ALTER ROLE querymind_reader CONNECTION LIMIT 20;

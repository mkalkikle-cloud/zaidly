#!/bin/sh
# Runs once, on the very first start of an empty database volume.
# forza_owner owns the schema (migrations, backup, restore); forza_app is what the web app uses at runtime.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE forza_owner LOGIN PASSWORD '${OWNER_DB_PASSWORD}';
CREATE ROLE forza_app LOGIN PASSWORD '${APP_DB_PASSWORD}';
ALTER DATABASE ${POSTGRES_DB} OWNER TO forza_owner;
ALTER SCHEMA public OWNER TO forza_owner;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
ALTER DATABASE ${POSTGRES_DB} SET timezone TO 'UTC';
ALTER DEFAULT PRIVILEGES FOR ROLE forza_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO forza_app;
ALTER DEFAULT PRIVILEGES FOR ROLE forza_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO forza_app;
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO forza_app;
GRANT USAGE ON SCHEMA public TO forza_app;
SQL

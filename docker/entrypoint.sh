#!/bin/sh
# Starts the web app ("web") or the background worker ("worker").
# The web container applies migrations + the idempotent base seed with the OWNER role, then
# re-grants table rights to the restricted APP role (the app can never drop/alter tables or triggers).
set -e
OWNER_URL="${DATABASE_OWNER_URL:?DATABASE_OWNER_URL is required}"
PSQL_URL=$(echo "$OWNER_URL" | sed 's/?.*$//')

echo "Waiting for the database…"
i=0
until pg_isready -d "$PSQL_URL" >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && echo "Database not reachable" && exit 1; sleep 2; done

if [ "$1" = "web" ]; then
  echo "Applying migrations…"
  DATABASE_URL="$OWNER_URL" npx prisma migrate deploy
  echo "Base seed (idempotent)…"
  DATABASE_URL="$OWNER_URL" npx tsx prisma/seed.ts
  psql "$PSQL_URL" -v ON_ERROR_STOP=1 -q <<SQL
GRANT USAGE ON SCHEMA public TO forza_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO forza_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO forza_app;
SQL
  if [ "$DEMO_MODE" = "true" ]; then echo "DEMO_MODE: loading demo data"; DATABASE_URL="$OWNER_URL" npx tsx prisma/demo-seed.ts || true; fi
  exec npx next start -p "${PORT:-3000}"
elif [ "$1" = "worker" ]; then
  exec npx tsx src/worker/index.ts
else
  exec "$@"
fi

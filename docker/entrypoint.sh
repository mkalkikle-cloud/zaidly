#!/bin/sh
# Container entrypoint.
#   web    — web app (applies migrations + idempotent base seed first)
#   worker — scheduled jobs only (backups, alerts, housekeeping)
#   all    — web app + scheduled jobs in one container (hosted platforms such as Render)
# Migrations run with the OWNER role. If a restricted APP role (forza_app) exists — as in docker-compose —
# it is re-granted table rights, so the running app cannot alter or disable the audit/ledger triggers.
set -e

# Start as root only to own the mounted volumes/disks, then re-exec as the unprivileged "node" user.
if [ "$(id -u)" = "0" ]; then
  for d in "${STORAGE_LOCAL_PATH:-/app/storage}" "${BACKUP_PATH:-/app/backups}"; do mkdir -p "$d" && chown -R node:node "$d"; done
  exec setpriv --reuid=node --regid=node --init-groups "$0" "$@"
fi

OWNER_URL="${DATABASE_OWNER_URL:-$DATABASE_URL}"
[ -n "$OWNER_URL" ] || { echo "DATABASE_URL is required"; exit 1; }
export DATABASE_OWNER_URL="$OWNER_URL"
PSQL_URL=$(echo "$OWNER_URL" | sed 's/?.*$//')
# Public address: explicit APP_URL, else the URL the hosting platform assigns.
[ -n "$APP_URL" ] || export APP_URL="${RENDER_EXTERNAL_URL:-}"

echo "Waiting for the database…"
i=0
until pg_isready -d "$PSQL_URL" >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 90 ] && echo "Database not reachable" && exit 1; sleep 2; done

prepare_db() {
  echo "Applying migrations…"
  DATABASE_URL="$OWNER_URL" node_modules/.bin/prisma migrate deploy
  echo "Base seed (idempotent)…"
  DATABASE_URL="$OWNER_URL" node_modules/.bin/tsx prisma/seed.ts
  if [ "$(psql "$PSQL_URL" -tAc "SELECT 1 FROM pg_roles WHERE rolname = 'forza_app'")" = "1" ]; then
    psql "$PSQL_URL" -v ON_ERROR_STOP=1 -q <<SQL
GRANT USAGE ON SCHEMA public TO forza_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO forza_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO forza_app;
SQL
  fi
  if [ "$DEMO_MODE" = "true" ]; then echo "DEMO_MODE: loading demo data"; DATABASE_URL="$OWNER_URL" node_modules/.bin/tsx prisma/demo-seed.ts || true; fi
}

case "$1" in
  web)
    prepare_db
    exec node_modules/.bin/next start -p "${PORT:-3000}" ;;
  all)
    prepare_db
    # Scheduled jobs in the background, restarted if they ever exit.
    (while true; do node_modules/.bin/tsx src/worker/index.ts || true; echo "worker exited, restarting in 10s"; sleep 10; done) &
    exec node_modules/.bin/next start -p "${PORT:-3000}" ;;
  worker)
    exec node_modules/.bin/tsx src/worker/index.ts ;;
  *)
    exec "$@" ;;
esac

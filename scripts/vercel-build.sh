#!/usr/bin/env bash
# Vercel build (D-47): apply migrations and the idempotent base seed, then build Next.js.
# Migrations need a direct (non-pooled) connection; the Neon integration provides DATABASE_URL_UNPOOLED.
set -euo pipefail
MIGRATE_URL="${DATABASE_URL_UNPOOLED:-${DATABASE_OWNER_URL:-$DATABASE_URL}}"
npx prisma generate
DATABASE_URL="$MIGRATE_URL" npx prisma migrate deploy
DATABASE_URL="$MIGRATE_URL" npx tsx prisma/seed.ts
npx next build

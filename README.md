# +LY (زايدلي) — Car Import Management System

A web ERP for a Tripoli car importer: US auction purchases → containers → Libyan port → customs → delivery, with full double-entry accounting in USD and LYD. It also serves the company's public website (cost calculator, cars for sale, «دورلي على سيارة», tracking) and a customer portal. The interface, PDFs, the website and the tracking page are in Arabic (RTL). Code and technical docs are in English.

## Stack

| Layer | Choice |
|---|---|
| App | Next.js 15 (App Router) + TypeScript strict |
| Database | PostgreSQL 16 + Prisma; money `NUMERIC(18,4)` + decimal.js (never floats) |
| UI | Tailwind + Radix primitives (shadcn-style), RTL, Cairo font, recharts |
| PDFs | HTML → PDF in Chromium (playwright-core), Arabic shaping, embedded font |
| Files | Local disk or any S3-compatible bucket |
| Jobs | `node-cron` worker (backups, alerts, housekeeping) |
| Deploy | Docker Compose: `db` + `app` + `worker` + Caddy (automatic HTTPS) |

## Repository map

```
prisma/            schema, migrations (incl. integrity triggers), base seed, demo seed
src/domain/        pure logic: money, dates, Excel formulas (N…AD), permissions, seed data, amounts in Arabic words
src/services/      business services; accounting/ (engine, chart, periods); ledger/projections.ts (posting rules)
src/app/           pages (Arabic UI) and API routes (/api/*); (site)/ = public website + customer portal (T31)
src/ui/            components, app shell, forms, order sections
src/worker/        scheduled jobs
tests/             unit, integration (real PostgreSQL), e2e (Playwright)
scripts/           perf check, bulk-load fixture, ERD generator
docker/            entrypoint, DB init (owner/app roles)
```

## Public website and customer portal (T31)

| Path | What |
|---|---|
| `/` | Home page (on a single-host install the website is the root; staff use `/login`) |
| `/calculator` | Cost to Tripoli: Copart/IAAI fees (live bid), towing from 215 Copart yards, ocean share to Khoms (3 or 4 cars per container), transfer commission, service fee |
| `/market` | Cars offered for sale (order page → «العرض في سوق الموقع») |
| `/find-car` | bid.cars search link + «دورلي على سيارة» request form |
| `/portal` | Customer login (phone + password issued from the customer page): own cars, balances, statement |
| `/track` | Existing public tracking page |
| Staff | الموقع ← طلبات الموقع · سوق السيارات · أسعار الحاسبة (permission module `WEBSITE`) |

Optional `SITE_DOMAIN`: when the website gets its own domain, the staff domain's root opens the staff app and `robots.txt` closes every other host.

## Local development

Prerequisites: Node 22, PostgreSQL 16, Chrome or Chromium.

```bash
npm ci
cp .env.example .env        # set DATABASE_URL to your local DB, SESSION_SECRET, ENCRYPTION_KEY, CHROMIUM_PATH
npx prisma migrate deploy
npm run db:seed             # reference data only (accounts, statuses, lists, roles)
npm run dev                 # http://localhost:3000 → the setup wizard creates the Super Admin
```

Demo data (never in production): `DEMO_MODE=true npm run db:demo` loads 45 cars, 8 containers and 15 customers. Log in as `admin` / `Forza2026Secure` (also `accountant`, `sales`, `ops`).

## Tests

```bash
npm run typecheck && npm run lint
npm test                                  # 112 unit + integration tests; each file gets a fresh cloned DB
npm run build && npm run test:e2e         # 11 Playwright end-to-end tests on a clean database (§20.8)
```

Integration tests need a local PostgreSQL superuser at `postgresql://postgres@localhost:5432/postgres` (override with `TEST_ADMIN_URL`). PDF tests need `CHROMIUM_PATH`.

Performance (§19):

```bash
psql "$DATABASE_URL" -c "SET fc.copies='230'" -f scripts/bulk-load.sql   # throw-away DB only
npx tsx scripts/perf-check.ts                                            # asserts every list < 1 s
```

## One-click cloud deployment (Render)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/mkalkikle-cloud/zaidly)

`render.yaml` provisions PostgreSQL 16, one Docker web service running the app and the scheduled jobs (`/entrypoint.sh all`), a 10 GB persistent disk (`/app/data`) and generated secrets. Region: Frankfurt (closest to Libya). The app URL is taken from `RENDER_EXTERNAL_URL`. The `standard` plan (2 GB) is required: measured peak was 491 MB of 512 MB while rendering PDFs.

## Production on your own server

See **DEPLOYMENT_AR.md** (Arabic, step by step). In short:

```bash
cp .env.example .env    # fill every CHANGE_ME, the two domains and ACME_EMAIL
docker compose up -d --build
```

## Documentation

| File | Contents |
|---|---|
| `docs/T01_ANALYSIS_REPORT.md` | Excel audit, field and formula mapping, design |
| `DECISIONS.md` | Every design decision (D-01 … D-46) and why |
| `ACCOUNTING_RULES.md` | Chart of accounts, posting rules P-01 … P-33, FX policy, invariants |
| `DATA_MODEL.md` | Mermaid ERD + table catalogue (generated by `scripts/gen-data-model.py`) |
| `DEPLOYMENT_AR.md` | One-click Render deploy, own-server installation, HTTPS, backups, restore, updates (Arabic) |
| `USER_GUIDE_AR.md` | User guide for staff (Arabic) |
| `TASKS.md` | Task log T01 … T31 |

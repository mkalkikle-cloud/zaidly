# TASKS.md

Legend: ⬜ not started · 🟨 in progress · ✅ done

| # | Task | Status | Summary (what was built · which tests cover it) |
|---|---|---|---|
| T01 | Analysis and design report | ✅ | `docs/T01_ANALYSIS_REPORT.md` (Excel audit, field/formula mapping, ERD, chart of accounts, posting rules P-01…P-33, permission matrix, statuses, cascade) + `DECISIONS.md`. Approved by the owner with USD as base currency (13/11/2026). |
| T02 | Project setup | ✅ | Next.js 15 + TS strict, Tailwind RTL + Cairo font, Prisma/PostgreSQL 16, ESLint/Prettier, Vitest + Playwright, decimal.js money helpers. · `tests/unit/money.test.ts`, `dates.test.ts`. |
| T03 | Database schema and base seed | ✅ | 51 tables with version / soft delete / business date / audit columns; integrity migration (balanced-entry trigger, immutable ledger and audit log, partial unique VIN and lot, CHECKs); idempotent seed of reference data only. · `tests/integration/seed.test.ts`. |
| T04 | Authentication | ✅ | Setup wizard, argon2id, DB sessions (hashed token, idle and absolute timeout), lockout after 5 failures, password policy, forced reset, TOTP 2FA, log out everywhere. · `tests/integration/auth.test.ts`. |
| T05 | Users, roles and permissions | ✅ | Deactivate-only users, custom roles, permission matrix UI, field permissions (cost/profit/balance/supplier prices), central server guard and field redaction. · `tests/integration/permissions.test.ts`. |
| T06 | Audit log | ✅ | Append-only audit with before/after diff, IP and device; admin screen with filters, entity timeline and export; DB triggers block UPDATE/DELETE/TRUNCATE. · `tests/integration/audit.test.ts`. |
| T07 | App shell and shared components | ✅ | RTL shell with permission-aware nav, data tables, money/rate/date inputs, dialogs, toasts, offline banner, drafts, idempotency keys, global conflict dialog. · `tests/unit/ui-helpers.test.ts`, e2e concurrency test. |
| T08 | Settings module | ✅ | All lists, rate history, customs rate, deadline days, statuses and cascade map, US holidays, company profile and logo, date windows per role. · `tests/integration/settings.test.ts` (rate snapshot never changes past data). |
| T09 | Accounting engine core | ✅ | Projection posting with fingerprints, reversal dated on the original date, balance validation in code and DB, multi-currency lines, period locks, gapless entry numbers. · `tests/integration/accounting-engine.test.ts`. |
| T10 | Cash boxes, banks and currency exchange | ✅ | Boxes and banks per currency, transfers, buy/sell USD at average carrying cost with realized FX, box books in native currency. · `tests/integration/treasury.test.ts`. |
| T11 | Containers | ✅ | ISO 6346 check, ETD/ETA, car count, share per car, days to arrival, allocation equal / by value / manual summing exactly to the total, shipping payable. · `order-calc.test.ts`, `orders.test.ts`. |
| T12 | Orders / Cars and all formulas | ✅ | Order numbers `ZL-YYYY-NNNN` (prefix renamed from FC, D-33), VIN rules, formulas N…AD with US business days, customs estimate vs actual, deal currency, inventory postings. · Golden test + edge cases in `order-calc.test.ts`, `orders.test.ts`. |
| T13 | Status workflow and history | ✅ | Unified statuses, history with location and customer visibility, backward warning, delivery blocked when a balance is due (admin override with reason), container cascade. · `orders.test.ts`, e2e delivery flow. |
| T14 | Automatic order categorization | ✅ | Tabs with live counts, all filters, search (VIN last 6, lot, order no., customer, phone, container), bulk status, Excel/PDF export of selection. · `orders.test.ts`, perf check with 10,395 cars. |
| T15 | Car photos and media | ✅ | Stage-tagged photos, container photos shared to cars, customer visibility, main photo, camera upload, WebP compression and thumbnails, byte sniffing. · `backup-tracking-pdf.test.ts` (hidden photos never reach the tracking API). |
| T16 | Customers | ✅ | Codes, two phones, duplicate-phone warning, statement, adjustments with reason, merge, block, refunds and credit. · `money-flow.test.ts` (statement = ledger). |
| T17 | Payments (LYD and USD) | ✅ | Rate snapshot per payment, deposit vs receivable by sale date, customer-level credit and allocation, receipt numbers, realized FX on zero dinar balance. · `money-flow.test.ts`. |
| T18 | Discounts | ✅ | Fixed/percent with reason, per-role limits, approval workflow with notifications, contra-revenue posting. · `money-flow.test.ts` (pending discounts affect nothing). |
| T19 | Fines | ✅ | Company fines raise V and COGS; customer fines raise AC; container fines split per car; admin waive; attachment; late-fee risk. · `money-flow.test.ts`. |
| T20 | Suppliers and domestic shipping | ✅ | Suppliers by type with payables, payments and statements; domestic shipments with carrier, driver, cost and payer. · `money-flow.test.ts` (supplier balance = ledger). |
| T21 | General expenses | ✅ | Expenses by category with currency, rate, box and receipt; automatic posting; receipts readable only with EXPENSES:view. · `tests/integration/expenses.test.ts`. |
| T22 | Employees and payroll | ✅ | Profiles linked to users, salary in LYD/USD, advances, bonuses, deductions, commission per car sold, monthly payroll run, statements. · `money-flow.test.ts`. |
| T23 | Accounting completion | ✅ | Every transaction type posted; manual entries; opening balances wizard; month close/reopen with reason; year close; `ACCOUNTING_RULES.md`. · Trial balance checked after every operation type in `money-flow.test.ts`. |
| T24 | Financial reports | ✅ | Journal, GL, trial balance, P&L, balance sheet, cash flow, aging, profit by car/container/make/month; date range, currency toggle, PDF/Excel. · `money-flow.test.ts` (reports reconcile). |
| T25 | Dashboard, live balance sheet and alerts | ✅ | KPIs in USD and LYD with role-aware visibility, monthly charts, alerts, notifications; admin-only live balance sheet. · `permissions.test.ts`, e2e live balance sheet. |
| T26 | Admin date control and Recycle Bin | ✅ | Admin date change with reason and automatic re-dating of entries; soft delete with reversal, restore, permanent delete with «حذف نهائي». · `money-flow.test.ts`, e2e delete/restore. |
| T27 | PDF documents and sharing | ✅ | Invoice, proforma, receipt (amount in Arabic words), statement, delivery note, manifest, report PDFs; gapless numbering; «نسخة» on reprints; QR; signed WhatsApp links. · `arabic-words.test.ts`, `backup-tracking-pdf.test.ts`, visual check of rendered PDFs. |
| T28 | Public customer tracking page | ✅ | `/track/{token}` and VIN + last-4 lookup, whitelisted view model, visibility toggles, rate limiting, noindex, view log, WhatsApp send. · `backup-tracking-pdf.test.ts`, e2e tracking link. |
| T29 | Backup and restore | ✅ | Manual and scheduled backups (DB + files), retention, off-site copy, download, restore with «استرجاع» and automatic safety backup, health alerts, full Excel export. · `backup-tracking-pdf.test.ts` (backup → change → restore). |
| T30 | Final hardening, deployment and documentation | ✅ | 113 unit/integration + 11 e2e tests green. Security review: wrapper with Origin/CSRF + Zod on all JSON routes, attachment permission check added. Perf < 1 s with 10,395 cars. Docker image + compose (db/app/worker/caddy) verified from a clean volume; restricted DB role verified. README, DEPLOYMENT_AR, USER_GUIDE_AR, ACCOUNTING_RULES, DATA_MODEL. Brand renamed to «زايدلي» (D-33). |

## After T30 (owner requests)
| Date | Change |
|---|---|
| 23/11/2026 | Final name «زايدلي» / +LY, order prefix `ZL`, company phones as defaults (D-33). One-click Render deployment `render.yaml`, verified in a simulated Render container (D-37). WhatsApp number normalisation (D-38). «+LY» direction fix in PDFs (D-39). 123 unit/integration + 11 e2e tests green. |
| 23/11/2026 | Visual identity applied (D-40): brand colours, login background photo, blue sidebar with logo, symbol watermark, logo on PDFs and tracking page, favicon. 123 + 11 tests green; verified in the production container. |

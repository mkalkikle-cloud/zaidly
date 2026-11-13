# T01 — Analysis & Design Report
**Project:** Forza Cars Management System (فورزا كارز) — Car Import ERP
**Status:** Awaiting owner approval
**Sources:** `forza_cars_system_prompt.md` (master prompt), `car_import_system.xlsx` (7 sheets: لوحة التحكم، السيارات، الشحنات، العملاء، المدفوعات، المصاريف، الإعدادات)

Contents
1. Excel template audit (what the workbook really does, and its weaknesses)
2. Field & formula mapping (every sheet → new system)
3. Calculation specification (exact, decimal, with rounding)
4. Data model (all tables, columns, relations) + ERD (Mermaid)
5. Chart of accounts + automatic posting rules
6. Roles, permission matrix, field-level and admin-only permissions
7. Status list, category tabs, container cascade mapping
8. Golden test (pre-verified)
9. Open questions for the owner

---

## 1. Excel template audit

The workbook was read cell by cell (formulas, not cached values). Findings:

| # | Finding | Impact | Resolution in new system |
|---|---|---|---|
| A1 | The workbook is **not fully empty**: row 5 of every sheet holds an example (lot 12345678, Honda Accord, customer "مثال - أحمد محمد", payment 5000, rent 400). Note in Dashboard!A27 says these rows are counted in totals. | None (no migration) | Not imported. The example row is exactly the §20.2 golden test, which is created inside the test only. |
| A2 | `AB` (paid) = `SUMIFS(payments.amount, payments.lot = car.lot)` — matches payments by **lot number text only**. | Two cars with the same lot number (Copart vs IAA) would share payments. | Payment → `order_id` FK. |
| A3 | Customer totals match by **customer name text** (`COUNTIF(Z, name)`). | Two customers with the same name merge; a typo splits one customer. | Customer → `customer_id` FK + unique customer code. |
| A4 | `P` (ocean share) looks up the container by **free-text number**; a typo silently gives share = 0 (`IFERROR(...,0)`). | Car cost understated silently. | Container FK; allocation is a stored, reconciled record. |
| A5 | Container `J` = `H / I` (equal split) with no rounding control. | Shares like 1800/7 never sum back exactly. | Cent-rounded split; remainder on the last car (§3.4). |
| A6 | Dashboard LYD column = USD total × **today's** rate (`Settings!B4`). | Changing the rate rewrites history. | Every transaction stores its own rate snapshot; LYD reports sum frozen LYD amounts. |
| A7 | `AC` = `W − AB`; ignores discounts and fines. | — | `AC = W_net + customer fines − AB` (prompt §3.1). |
| A8 | `R` = `Q × rate` always; no actual customs. | — | Estimate until actual is entered; difference posted (§3.2 of prompt). |
| A9 | `AD` = `WORKDAY(B, 3)` — Excel WORKDAY = Mon–Fri, no holidays. | — | Same rule (Mon–Fri). Optional admin holiday list, seeded **empty** so results equal Excel. |
| A10 | Expenses are USD only; payments are USD only. | — | LYD + USD everywhere (prompt §8). |
| A11 | Status list has 10 entries; car status "في البحر" and container status "في البحر" share the same text; "مباعة ومسلّمة" exists. | — | Mapped to the 13 unified statuses (§7). |
| A12 | Row limits: 200 cars, 50 containers, 100 customers, 500 payments, 300 expenses, 15 items per list. | — | No limits. |
| A13 | Container `L` (days to arrival) = `ETA − TODAY()`, can be negative; dashboard alert counts 0…14 regardless of container status. | — | Same formula on the Tripoli calendar date; alert excludes containers already in status وصلت / تم التفريغ (decision D-17). |
| A14 | Dashboard per-auction summary has only 2 rows (Copart, IAA). | — | One row per auction in the (extendable) list. |

---

## 2. Field & formula mapping

### 2.1 Sheet «السيارات» → table `orders` (+ `order_cost_entries`, `container_allocations`)

| Col | Header | New field / source | Type | Rule |
|---|---|---|---|---|
| A | م | `orders.order_no` | text, unique | `FC-YYYY-NNNN`, gapless per year (D-10) |
| B | تاريخ الشراء | `orders.purchase_date` | date (business date) | required |
| C | المزاد | `orders.auction_id` → `lookup_items(type=AUCTION)` | FK | Copart, IAA seeded |
| D | رقم اللوت | `orders.lot_no` | text | required; unique per (auction, lot) among active orders |
| E | VIN | `orders.vin` | char(17) | uppercase; regex `^[A-HJ-NPR-Z0-9]{17}$`; check-digit **warning** when WMI starts 1–5; unique among active orders (D-11) |
| F | السنة | `orders.model_year` | int | 1950 … current+1 |
| G | الماركة | `orders.make_id` → lookup MAKE | FK | extendable |
| H | الموديل | `orders.model_id` → lookup MODEL (parent = make) or free text `model_text` | FK/text | list per make, free text allowed |
| I | نوع الضرر | `orders.damage_type_id` → lookup DAMAGE_TYPE | FK | 10 seeded values |
| J | الساحة / الولاية | `orders.yard_location` | text | |
| K | سعر المزايدة $ | Σ `order_cost_entries` type `BID` | computed (stored cache `k_bid`) | input via cost entry form on the order |
| L | رسوم المزاد $ | Σ type `AUCTION_FEE` | cache `l_auction_fees` | |
| M | سحب داخلي أمريكا $ | Σ type `US_TOWING` | cache `m_us_towing` | |
| N | إجمالي تكلفة أمريكا $ | `K + L + M` | cache `n_us_total` | |
| O | رقم الحاوية | `orders.container_id` → `containers` | FK nullable | |
| P | حصة الشحن البحري $ | `container_allocations.amount_usd` (+ container-level company fines allocated, see §3.6) | cache `p_ocean_share` | 0 when no container |
| Q | قيمة CIF $ | `N + P` | cache `q_cif` | |
| R | الجمارك والرسوم $ | estimate `round2(Q × customs_rate_snapshot)` or actual (USD equivalent) | cache `r_customs` + `customs_mode` (ESTIMATE/ACTUAL) | §3.2 |
| S | ميناء وتخليص $ | Σ type `PORT_CLEARANCE` | cache `s_port` | |
| T | نقل محلي $ | Σ type `LOCAL_TRANSPORT` (incl. company-paid domestic shipping) | cache `t_local` | |
| U | إصلاح / صيانة $ | Σ type `REPAIR` | cache `u_repair` | |
| — | (new) غرامات على الشركة | Σ fines (charged_to=COMPANY, status ≠ WAIVED) for the car, USD | cache `company_fines_usd` | prompt §9 |
| V | إجمالي التكلفة $ | `Q + R + S + T + U + company fines` | cache `v_total_cost` | |
| W | سعر البيع $ | `orders.sale_price` in `deal_currency` | money | |
| — | (new) صافي سعر البيع | `W − Σ approved discounts` | cache `w_net` | |
| X | الربح $ | `W_net(USD) − V` if `W > 0` else NULL | cache `x_profit_usd` | |
| Y | هامش الربح % | `X ÷ W_net(USD)` if `W_net > 0` else NULL | cache `y_margin` | 4-dp ratio, displayed 2-dp % |
| Z | العميل | `orders.customer_id` | FK nullable (stock car) | |
| AA | حالة السيارة | `orders.status_id` → `car_statuses` | FK | + `status_history` |
| AB | المدفوع من العميل | Σ payments allocated to order (deal currency) − refunds | cache `ab_paid` | §3.3 |
| AC | المتبقي على العميل | `W_net + customer fines − AB` | cache `ac_remaining` | §3.3 |
| AD | آخر موعد دفع للمزاد | `addUsBusinessDays(purchase_date, auction_deadline_days_snapshot)` | cache `ad_auction_deadline` | §3.5 |
| AE | ملاحظات | `orders.internal_notes` | text | never shown on tracking |

**Additional order fields:** `deal_currency` (USD/LYD), `sale_rate_snapshot`, `sales_employee_id`, `sale_status` (NONE/CONFIRMED/CANCELLED), `sale_confirmed_at/business date`, `tracking_token`, `tracking_enabled`, `tracking_hide_price`, `tracking_hide_balance`, `current_location_text`, `main_photo_id`, `port_of_arrival_id` (defaults from container).

> Cached columns are always recomputed by `OrderCalculator` in the service layer inside the same DB transaction as the change that affects them; the client never sends them.

### 2.2 Sheet «الشحنات» → table `containers`

| Col | Header | New field | Rule |
|---|---|---|---|
| A | رقم الحاوية | `container_no` | unique, ISO 6346 `^[A-Z]{3}[UJZ]\d{7}$`, check-digit warning |
| B | رقم الحجز | `booking_no` | text |
| C | خط الملاحة | `shipping_line_supplier_id` → `suppliers(type=SHIPPING_LINE)` | Maersk, MSC, CMA CGM … |
| D | ميناء التحميل | `port_of_loading_id` → lookup PORT_LOADING | 6 seeded |
| E | ميناء الوصول | `port_of_arrival_id` → lookup PORT_ARRIVAL | 4 seeded |
| F | ETD | `etd` (business date) | |
| G | ETA | `eta` (business date) | |
| H | تكلفة الشحن الكلية $ | `total_shipping_cost`, `currency`, `rate`, `amount_usd` | posted to shipping-line payable |
| I | عدد السيارات | computed: count active orders with this container | cache `car_count` |
| J | حصة السيارة | computed per allocation method | `container_allocations` |
| K | حالة الشحنة | `status_id` → lookup CONTAINER_STATUS | محجوزة، تم التحميل، في البحر، وصلت، تم التفريغ |
| L | أيام حتى الوصول | `eta − today(Africa/Tripoli)` | computed at read time |
| M | ملاحظات | `notes` | |
| — | (new) | `allocation_method` (EQUAL / BY_VALUE / MANUAL), photos | |

### 2.3 Sheet «العملاء» → `customers`

| Excel | New | Rule |
|---|---|---|
| اسم العميل | `name` | required |
| الهاتف | `phone1` (normalized E.164, Libya default +218) | duplicate-phone warning across phone1/phone2 |
| المدينة | `city_id` → lookup CITY (+ free text) | |
| عدد السيارات | count active orders | computed |
| إجمالي المبيعات $ | Σ `w_net` of orders (deal currency, + USD equiv) | computed |
| إجمالي المدفوع $ | Σ payments (incl. unallocated credit) | computed |
| المتبقي $ | Σ order `ac_remaining` − unallocated credit + manual adjustments | computed; equals customer ledger (receivable − deposits) |
| new | `customer_code` (C-00001), `phone2`, `national_id`, `address`, `notes`, `is_blocked`, `merged_into_id` | |

### 2.4 Sheet «المدفوعات» → `payments`

| Excel | New |
|---|---|
| التاريخ | `business_date` |
| العميل | `customer_id` FK |
| رقم اللوت | `order_id` FK (nullable → unallocated customer credit, allocate later; D-14) |
| المبلغ $ | `amount`, `currency`, `exchange_rate_used`, `amount_usd`, `amount_lyd`, `amount_in_deal_currency` |
| طريقة الدفع | `payment_method_id` → lookup PAYMENT_METHOD (نقدي، تحويل بنكي، حوالة / صرافة، شيك) |
| ملاحظات | `notes` |
| new | `receipt_no` (RC-YYYY-NNNNN), `cash_account_id`, `kind` (RECEIPT/REFUND), `idempotency_key` |

### 2.5 Sheet «المصاريف» → `expenses`
التاريخ→`business_date`; البند→`category_id` (lookup EXPENSE_CATEGORY, each linked to a GL expense account); الوصف→`description`; المبلغ→`amount, currency, rate, amount_usd, amount_lyd`; ملاحظات→`notes`; new: `cash_account_id`, `attachment_id`, `journal_entry_id`.

### 2.6 Sheet «الإعدادات» → `settings`, `exchange_rates`, `lookup_items`, `car_statuses`

| Excel | New |
|---|---|
| B4 سعر الصرف 6.5 | `exchange_rates(effective_date, rate)` seed: one row 6.5 dated at install; every transaction snapshots its rate |
| B5 نسبة الجمارك 20% | `settings.customs_rate = 0.20`; snapshotted on the order when the estimate is computed |
| B6 مهلة دفع المزاد 3 | `settings.auction_deadline_business_days = 3`; snapshotted on the order |
| Lists E–L | `lookup_items` (AUCTION, PORT_LOADING, PORT_ARRIVAL, PAYMENT_METHOD, EXPENSE_CATEGORY, CONTAINER_STATUS, DAMAGE_TYPE) + `car_statuses` table |
| new | MAKE, MODEL, CITY, FINE_TYPE, SHIPPING_LINE (as suppliers), US_HOLIDAY, business-date window, company profile, invoice template, backup schedule, overdue-balance days, sale recognition point |

### 2.7 Sheet «لوحة التحكم» → Dashboard KPIs

| Excel KPI | Formula in new system (active, non-deleted orders; optional date range on purchase date / business date) |
|---|---|
| عدد السيارات | count orders |
| إجمالي الشراء (N) | Σ `n_us_total` |
| الشحن البحري (P) | Σ `p_ocean_share` |
| الجمارك (R) | Σ `r_customs` |
| ميناء+نقل+إصلاح | Σ (S+T+U) |
| إجمالي التكلفة (V) | Σ `v_total_cost` |
| إجمالي المبيعات (W) | Σ `w_net` (USD equivalent) |
| ربح السيارات المباعة (X) | Σ `x_profit_usd` where W > 0 (same as Excel) |
| المصاريف العامة | Σ expenses `amount_usd` |
| صافي الربح | X − general expenses |
| المدفوع من العملاء (AB) | Σ payments |
| المتبقي على العملاء (AC) | Σ `ac_remaining` |
| السيارات حسب الحالة | count per `car_statuses` |
| ملخص حسب المزاد | count + Σ N per auction |
| تنبيه (a) | status system key `AWAITING_AUCTION_PAYMENT` AND `ad_auction_deadline < today` |
| تنبيه (b) | containers with `0 ≤ eta − today ≤ 14` and status not arrived/unloaded |

LYD column: Σ of each transaction's frozen `amount_lyd` (not USD × today's rate). Additional KPIs: date filter, charts, overdue balances, pending fines, role-based hiding of cost/profit.

---

## 3. Calculation specification

All money in code uses `decimal.js` (precision 34, `ROUND_HALF_UP`); DB `NUMERIC(18,4)`; rates `NUMERIC(18,6)`; percentages `NUMERIC(9,6)`. **Every posted money amount is rounded to 0.01** at the moment it is created (D-06). `round2(x)` = half-up to 2 dp.

### 3.1 Currency conversion (per transaction, frozen)
- `rate` = LYD per 1 USD, pre-filled from `exchange_rates` effective on the business date; editable with permission `rate.edit`.
- USD amount `a`: `amount_usd = a`, `amount_lyd = round2(a × rate)`.
- LYD amount `a`: `amount_lyd = a`, `amount_usd = round2(a ÷ rate)`.
- `amount_in_deal_currency` = the side matching the order's deal currency.

### 3.2 Customs (R)
- `customs_rate_snapshot` set when Q is first > 0; re-snapshot only when an admin presses "إعادة احتساب بالنسبة الحالية".
- Estimate: `R = round2(Q × customs_rate_snapshot)`; recomputed whenever Q changes while in ESTIMATE mode.
- Actual: user enters amount + currency (+ payee). `R = amount_usd` of the actual. Accounting posts the difference vs. the accrued estimate (§5.2 rule P-07).
- Override is per car and audited; reverting to estimate requires admin.

### 3.3 Paid / remaining (AB, AC)
- `AB = Σ amount_in_deal_currency (receipts allocated to the order) − Σ refunds allocated to the order`.
- `customer_fines = Σ fines (charged_to=CUSTOMER, status ∈ {PENDING, PAID}) converted to deal currency at the fine's rate`.
- `AC = W_net + customer_fines − AB`. Computed even when W = 0 (then a negative AC means the customer has an advance on this car); UI shows "رصيد دائن" when AC < 0. On the dashboard, when W = 0 the car is excluded from "المتبقي" exactly like Excel, and its payments appear as customer deposits.
- Displayed also in the other currency at **today's** rate, labelled "تقريبي".

### 3.4 Container allocation (P)
Let T = container `amount_usd`, cars = active orders in the container ordered by `order_no`.
- EQUAL: `share_i = round2(T ÷ n)` for i < n; `share_n = T − Σ others`.
- BY_VALUE: weight = car `N` (US cost); `share_i = round2(T × N_i ÷ ΣN)`; last car gets remainder. If ΣN = 0 → falls back to EQUAL.
- MANUAL: user enters shares; save is rejected unless Σ = T exactly.
- n = 0 → T sits in "شحن غير موزع" (account 1107) until cars are added.
- Any add/remove/edit triggers re-allocation + re-posting inside the same transaction (and MANUAL becomes invalid → forced back to EQUAL with a warning, D-16).

### 3.5 Auction payment deadline (AD)
`addUsBusinessDays(d, k)`: step forward one calendar day at a time, counting only Mon–Fri not present in `us_holidays` (seeded empty), until k counted. k from the order's snapshot. Golden: Thu 15/10/2026 + 3 → Fri 16, Mon 19, Tue 20 → **20/10/2026** ✅.

### 3.6 Fines in V
- Order-level company fine → adds to the car's V.
- Container-level company fine → allocated equally across the container's cars (same remainder rule), added to each V. Container-level fines cannot be charged to customers (D-19).
- Waived fines (status WAIVED) contribute 0; a waive reverses the posting.

### 3.7 Discounts
- Fixed: `d`; Percent: `round2(W × p)`. Only `APPROVED` discounts count. `W_net = W − Σ approved`. A discount larger than W is rejected.

---

## 4. Data model

### 4.1 Conventions
- PK `id UUID` (v7, generated in app). Standard columns on every business table ("STD"): `version INT` (optimistic lock), `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`, `created_by_id`, `updated_by_id`, `deleted_at`, `deleted_by_id`, `delete_reason`.
- Business dates are `DATE` (no time zone); "today" = current date in `Africa/Tripoli`.
- Money columns: `amount NUMERIC(18,4)`, `currency CHAR(3)` (`USD`/`LYD`), `exchange_rate NUMERIC(18,6)`, `amount_usd`, `amount_lyd`.
- Soft-deleted rows are excluded by a Prisma extension on every query; the Recycle Bin uses an explicit bypass.

### 4.2 Tables

**Identity & security**
| Table | Key columns |
|---|---|
| `users` | id, username (unique), full_name, email, password_hash (argon2id), role_id, is_super_admin, is_active, must_change_password, failed_login_count, locked_until, totp_secret_enc, totp_enabled, last_login_at, password_changed_at, STD |
| `roles` | id, name_ar, code, is_system, discount_limit_usd, date_window_days_back, date_window_days_forward, STD |
| `role_permissions` | role_id, module, action — PK(role_id, module, action) |
| `role_field_permissions` | role_id, field_key (cost.view, profit.view, supplier_price.view, rate.edit, customs.override, balance.view, business_date.edit_window) |
| `admin_grants` | user_id, capability (balance_sheet.view, date.change_any, delete.permanent, backup.restore, audit.view_full, period.edit_closed), granted_by (must be super admin) |
| `sessions` | id, user_id, token_hash, ip, user_agent, created_at, last_seen_at, expires_at, revoked_at |
| `login_attempts` | id, username, user_id, ip, user_agent, success, reason, at |
| `idempotency_keys` | key, user_id, route, request_hash, response_status, response_body, created_at (TTL 48 h) |

**Audit & system**
| `audit_logs` (append-only: DB trigger blocks UPDATE/DELETE; app DB role has INSERT/SELECT only) | id BIGSERIAL, at, user_id, role_code, action, module, entity_type, entity_id, description_ar, before JSONB, after JSONB, diff JSONB, ip, user_agent, request_id |
| `notifications` | id, user_id, type, title_ar, body_ar, entity_type, entity_id, read_at, created_at, dedupe_key |
| `backups` | id, kind (MANUAL/SCHEDULED/SAFETY), status, file_key, size_bytes, checksum_sha256, offsite_status, started_at, finished_at, error, created_by_id |
| `recycle_bin_entries` | id, entity_type, entity_id, snapshot JSONB, reason, deleted_by_id, deleted_at, restored_at, restored_by_id, purged_at, purged_by_id |
| `document_sequences` | doc_type, year, last_number — PK(doc_type, year); row-locked (`SELECT … FOR UPDATE`) |
| `issued_documents` | id, doc_type, year, number, display_no, entity_type, entity_id, status (ACTIVE/CANCELLED), cancelled_reason, issued_at, print_count |

**Settings**
| `settings` | key (PK), value JSONB, updated_by, version |
| `exchange_rates` | id, effective_date (unique), rate, note, STD |
| `lookup_items` | id, list_type, code, label_ar, label_en, parent_id (model→make), sort_order, is_active, is_system, gl_account_id (expense categories / fine types), STD |
| `car_statuses` | id, name_ar, category (PRE_SHIPPING/LOADED/IN_TRANSIT/ARRIVED/DOMESTIC/READY/DELIVERED/CANCELLED), system_key (nullable, unique), sort_order, is_active, STD |
| `container_status_map` | container_status_id → car_status_id (cascade target, nullable) |
| `us_holidays` | date (PK), name |
| `company_profile` | singleton: name_ar, name_en, logo_file_id, address, phones, whatsapp, footer_text, terms_text, version |

**Masters**
| `customers` | id, customer_code, name, phone1, phone2, phone1_last4, phone2_last4, national_id, city_id, address, notes, is_blocked, blocked_reason, merged_into_id, STD |
| `suppliers` | id, supplier_type (AUCTION/SHIPPING_LINE/CLEARANCE_AGENT/TRANSPORTER/OTHER), name, phone, notes, default_currency, auction_lookup_id, STD |
| `cash_accounts` | id, kind (BOX/BANK), name_ar, currency, gl_account_id, bank_name, iban, is_active, STD |
| `employees` | id, user_id (nullable, unique), full_name, phone, job_title, hire_date, salary_amount, salary_currency, commission_per_car (amount, currency, nullable), is_active, STD |

**Operations**
| `containers` | id, container_no, booking_no, shipping_line_supplier_id, port_of_loading_id, port_of_arrival_id, etd, eta, status_id, total_shipping_cost, currency, exchange_rate, amount_usd, amount_lyd, allocation_method, car_count (cache), notes, STD |
| `orders` | see §2.1 — id, order_no, purchase_date, auction_id, lot_no, vin, vin_active (bool for partial unique index), model_year, make_id, model_id, model_text, damage_type_id, yard_location, container_id, customer_id, status_id, deal_currency, sale_price, sale_rate_snapshot, sale_status, sale_business_date, sales_employee_id, customs_mode, customs_rate_snapshot, auction_deadline_days_snapshot, cached k…ac/ad columns, company_fines_usd, current_location_text, main_photo_id, tracking_token (unique), tracking_enabled, tracking_hide_price, tracking_hide_balance, internal_notes, STD |
| `order_cost_entries` | id, order_id, cost_type (BID/AUCTION_FEE/US_TOWING/CUSTOMS_ACTUAL/PORT_CLEARANCE/LOCAL_TRANSPORT/REPAIR), business_date, amount, currency, exchange_rate, amount_usd, amount_lyd, settlement (PAYABLE/CASH), supplier_id, cash_account_id, description, STD |
| `container_allocations` | id, container_id, order_id (unique while active), basis_value, manual_amount, amount_usd, computed_at |
| `status_history` | id, order_id, status_id, location_text, business_datetime, user_id, note, visible_to_customer, source (MANUAL/CASCADE/SYSTEM), override_reason, STD |
| `domestic_shipments` | id, order_id, destination_city_id, carrier_name, driver_name, driver_phone, cost_amount, currency, exchange_rate, amount_usd, amount_lyd, payer (COMPANY/CUSTOMER_DIRECT), cost_entry_id (when COMPANY), business_date, STD |
| `photos` | id, owner_type (ORDER/CONTAINER), owner_id, stage (AUCTION/YARD/LOADING/AT_SEA_ARRIVAL/PORT/DOMESTIC/DELIVERY), file_key, thumb_key, width, height, size_bytes, visible_to_customer, show_on_container_cars, is_main, sort_order, STD |
| `files` | id, storage_key, mime, size_bytes, sha256, original_name, uploaded_by |

**Money in / out**
| `payments` | id, receipt_no, customer_id, order_id (nullable), kind (RECEIPT/REFUND), business_date, amount, currency, exchange_rate, amount_usd, amount_lyd, amount_in_deal_currency, payment_method_id, cash_account_id, notes, idempotency_key, STD |
| `payment_allocations` | id, payment_id, order_id, amount_in_payment_currency, amount_in_deal_currency, business_date (for later allocation of unallocated credit) |
| `discounts` | id, order_id, kind (FIXED/PERCENT), value, amount (deal currency), reason, status (PENDING/APPROVED/REJECTED), requested_by, decided_by, decided_at, decision_note, STD |
| `fines` | id, order_id (nullable), container_id (nullable), fine_type_id, business_date, amount, currency, exchange_rate, amount_usd, amount_lyd, charged_to (COMPANY/CUSTOMER), status (PENDING/PAID/WAIVED), settlement (PAYABLE/CASH), supplier_id, cash_account_id, waived_by, waive_reason, attachment_id, note, STD — CHECK (order_id IS NOT NULL OR container_id IS NOT NULL) |
| `expenses` | id, business_date, category_id, description, amount, currency, exchange_rate, amount_usd, amount_lyd, cash_account_id, attachment_id, notes, STD |
| `supplier_payments` | id, supplier_id, business_date, amount, currency, exchange_rate, amount_usd, amount_lyd, cash_account_id, order_id (optional ref), notes, STD |
| `cash_transfers` | id, kind (TRANSFER/EXCHANGE), from_cash_account_id, to_cash_account_id, business_date, from_amount, to_amount, exchange_rate, fee_amount, notes, STD |
| `customer_adjustments` | id, customer_id, order_id (nullable), kind (DEBIT/CREDIT/CREDIT_NOTE), amount, currency, rate, amount_usd, amount_lyd, reason, STD |
| `customer_merges` | id, source_customer_id, target_customer_id, moved_counts JSONB, merged_by, merged_at |
| `employee_transactions` | id, employee_id, kind (ADVANCE/DEDUCTION/BONUS/COMMISSION/ADVANCE_RECOVERY), business_date, amount, currency, rate, amount_usd, amount_lyd, order_id, payroll_run_id, cash_account_id, note, STD |
| `payroll_runs` | id, period_year, period_month (unique pair while not cancelled), status (DRAFT/POSTED), posted_at, STD |
| `payroll_lines` | id, payroll_run_id, employee_id, base, bonuses, commissions, deductions, advance_recovery, net, currency, rate, paid_cash_account_id |

**Accounting**
| `accounts` | id, code (unique), name_ar, type (ASSET/LIABILITY/EQUITY/REVENUE/COGS/EXPENSE), normal_side, parent_id, is_postable, subledger (NONE/CUSTOMER/SUPPLIER/ORDER/EMPLOYEE/CASH_ACCOUNT), currency (nullable = any), is_system, system_key, is_active, STD |
| `journal_entries` | id, entry_no (JV-YYYY-NNNNNN), business_date, period_id, source_type, source_id, source_version, description_ar, kind (AUTO/MANUAL/OPENING/REVERSAL/CLOSING), reverses_entry_id, reversed_by_entry_id, posted_by, posted_at — immutable after insert |
| `journal_lines` | id, entry_id, line_no, account_id, debit_usd, credit_usd (base, NUMERIC(18,4), CHECK one side zero, ≥ 0), currency, amount_original, exchange_rate, amount_lyd, customer_id, supplier_id, order_id, employee_id, cash_account_id, memo — DB constraint trigger: Σ debit = Σ credit per entry (deferrable, checked at commit) |
| `fiscal_periods` | id, year, month, status (OPEN/CLOSED), closed_by, closed_at, reopen_log JSONB |

**Tracking**
| `tracking_views` | id, order_id, via (TOKEN/VIN_LOOKUP), ip, user_agent, at |
| `tracking_lookup_attempts` | id, ip, vin, success, at (rate-limit + abuse audit) |

### 4.3 Key indexes
`orders(vin) WHERE vin_active`, unique `orders(auction_id, lot_no) WHERE vin_active`, `orders(lot_no)`, `orders(container_id)`, `orders(customer_id)`, `orders(status_id)`, `orders(purchase_date)`, `orders(right(vin,6))`, `orders(order_no)`, `customers(phone1)`, `customers(phone2)`, trigram GIN on `customers.name`, `journal_lines(account_id, entry_id)`, `journal_lines(order_id)`, `journal_lines(customer_id)`, `journal_entries(business_date)`, `journal_entries(source_type, source_id)`, `audit_logs(entity_type, entity_id)`, `audit_logs(at)`, `audit_logs(user_id, at)`, `payments(order_id)`, `payments(customer_id, business_date)`, `status_history(order_id, business_datetime)`.

### 4.4 ERD (core relations)

```mermaid
erDiagram
    USERS }o--|| ROLES : has
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    ROLES ||--o{ ROLE_FIELD_PERMISSIONS : grants
    USERS ||--o{ ADMIN_GRANTS : receives
    USERS ||--o{ SESSIONS : opens
    USERS ||--o{ AUDIT_LOGS : performs
    USERS ||--o| EMPLOYEES : "linked to"

    CUSTOMERS ||--o{ ORDERS : buys
    CUSTOMERS ||--o{ PAYMENTS : pays
    CUSTOMERS ||--o{ CUSTOMER_ADJUSTMENTS : adjusted
    CONTAINERS ||--o{ ORDERS : carries
    CONTAINERS ||--o{ CONTAINER_ALLOCATIONS : splits
    ORDERS ||--o| CONTAINER_ALLOCATIONS : "ocean share"
    SUPPLIERS ||--o{ CONTAINERS : "shipping line"
    SUPPLIERS ||--o{ ORDER_COST_ENTRIES : bills
    SUPPLIERS ||--o{ SUPPLIER_PAYMENTS : "paid by"

    ORDERS ||--o{ ORDER_COST_ENTRIES : "K L M S T U actual R"
    ORDERS ||--o{ STATUS_HISTORY : tracks
    CAR_STATUSES ||--o{ ORDERS : current
    CAR_STATUSES ||--o{ STATUS_HISTORY : records
    ORDERS ||--o{ DOMESTIC_SHIPMENTS : "ships inside Libya"
    ORDERS ||--o{ PHOTOS : has
    CONTAINERS ||--o{ PHOTOS : has
    ORDERS ||--o{ PAYMENT_ALLOCATIONS : receives
    PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : "allocated via"
    ORDERS ||--o{ DISCOUNTS : gets
    ORDERS ||--o{ FINES : incurs
    CONTAINERS ||--o{ FINES : incurs
    ORDERS ||--o{ TRACKING_VIEWS : viewed

    CASH_ACCOUNTS ||--o{ PAYMENTS : "deposited to"
    CASH_ACCOUNTS ||--o{ EXPENSES : "paid from"
    CASH_ACCOUNTS ||--o{ CASH_TRANSFERS : "from / to"
    LOOKUP_ITEMS ||--o{ EXPENSES : category
    EMPLOYEES ||--o{ EMPLOYEE_TRANSACTIONS : has
    PAYROLL_RUNS ||--o{ PAYROLL_LINES : contains
    EMPLOYEES ||--o{ PAYROLL_LINES : "paid in"

    ACCOUNTS ||--o{ ACCOUNTS : parent
    ACCOUNTS ||--o{ JOURNAL_LINES : posted
    JOURNAL_ENTRIES ||--|{ JOURNAL_LINES : contains
    FISCAL_PERIODS ||--o{ JOURNAL_ENTRIES : "falls in"
    JOURNAL_ENTRIES ||--o| JOURNAL_ENTRIES : reverses
    CASH_ACCOUNTS }o--|| ACCOUNTS : "gl account"
    ORDERS ||--o{ JOURNAL_LINES : "car sub-ledger"
    CUSTOMERS ||--o{ JOURNAL_LINES : "customer sub-ledger"
    SUPPLIERS ||--o{ JOURNAL_LINES : "supplier sub-ledger"
    EMPLOYEES ||--o{ JOURNAL_LINES : "employee sub-ledger"
```
(Settings, sequences, backups, notifications, recycle bin and idempotency tables are standalone/system tables and are listed in §4.2.)

---

## 5. Accounting

### 5.1 Chart of accounts (seed, Arabic, hierarchical, editable)
Base (functional) currency of the ledger: **USD** (pending owner confirmation, Q1). Every line also stores original currency amount, rate, and frozen LYD amount.

| Code | الحساب | Type | Sub-ledger |
|---|---|---|---|
| 1 | الأصول | Asset (group) | |
| 1101 | الخزائن النقدية | group | |
| 110101 | خزينة دينار (LYD) | Asset | cash account |
| 110102 | خزينة دولار (USD) | Asset | cash account |
| 1102 | الحسابات المصرفية (one child per bank account) | group | cash account |
| 1103 | ذمم العملاء | Asset | customer + order |
| 1104 | مخزون السيارات (في الطريق / بالمخزن) | Asset | order |
| 1105 | دفعات مقدمة للموردين والمزادات | Asset | supplier |
| 1106 | سلف الموظفين | Asset | employee |
| 1107 | تكاليف شحن وغرامات حاويات غير موزعة | Asset | container ref |
| 2 | الخصوم | group | |
| 2101 | دائنو المزادات | Liability | supplier |
| 2102 | دائنو خطوط الملاحة | Liability | supplier |
| 2103 | دائنو المخلّصين الجمركيين | Liability | supplier |
| 2104 | دائنو النقل والسحب | Liability | supplier |
| 2105 | دائنون آخرون | Liability | supplier |
| 2201 | دفعات مقدمة من العملاء (عربون) | Liability | customer + order |
| 2301 | رواتب ومستحقات موظفين | Liability | employee |
| 2401 | جمارك مستحقة (تقديرية) | Liability | order |
| 3 | حقوق الملكية | group | |
| 3101 | رأس مال المالك | Equity | |
| 3102 | مسحوبات المالك | Equity | |
| 3103 | أرباح مبقاة | Equity | |
| 3104 | أرباح العام الحالي (closing) | Equity | |
| 3105 | أرصدة افتتاحية | Equity | |
| 4101 | مبيعات السيارات | Revenue | order |
| 4102 | خصومات المبيعات (حساب مقابل) | Contra-revenue | order |
| 4103 | إيرادات غرامات العملاء | Revenue | order |
| 4104 | أرباح فروق العملة | Revenue | |
| 4105 | إيرادات أخرى | Revenue | |
| 5101 | تكلفة السيارات المباعة | COGS | order |
| 6101–6107 | إيجار / رواتب / تسويق وإعلان / مواصلات / اتصالات وإنترنت / رسوم حكومية وتراخيص / أخرى | Expense | |
| 6201 | غرامات على الشركة (غير مرتبطة بسيارة) | Expense | |
| 6202 | خسائر فروق العملة | Expense | |
| 6203 | رسوم بنكية وتحويل | Expense | |
| 6204 | عمولات المبيعات | Expense | employee |
| 6205 | مكافآت الموظفين | Expense | employee |

### 5.2 Automatic posting rules
"Cash" below = the GL account of the selected cash box/bank. "Payable(x)" = the supplier-type payable account with supplier dimension. All lines carry the order dimension when the source has an order.

| # | Event | Debit | Credit |
|---|---|---|---|
| P-01 | Cost entry K/L/M/S/T/U (car not yet sold) | 1104 Inventory (order) | Payable(supplier) or Cash |
| P-02 | Same cost entry after sale recognition | 5101 COGS (order) | Payable or Cash |
| P-03 | Supplier/auction payment | Payable(supplier) — or 1105 if paid in advance with no bill | Cash |
| P-04 | Container shipping cost (total) | 1107 Unallocated | 2102 Payable(shipping line) |
| P-05 | Allocation of container cost to cars (re-run on every change: reverse previous allocation entry, post new) | 1104 Inventory (each order) — or 5101 if order already sold | 1107 Unallocated |
| P-06 | Customs estimate (R, ESTIMATE mode; re-posted when Q changes) | 1104 (or 5101) | 2401 Accrued customs (order) |
| P-07 | Customs actual entered | 2401 (reverse full estimate) + 1104/5101 for (actual − estimate) if positive | Payable(clearance agent) or Cash for actual; 1104/5101 for difference if negative |
| P-08 | Company fine on order | 1104 (or 5101) | Payable or Cash |
| P-09 | Company fine on container | 1107 → then allocated per car as P-05 | Payable or Cash |
| P-10 | Customer payment, order not yet sold (or unallocated) | Cash | 2201 Customer deposits (customer, order) |
| P-11 | Customer payment, order sold | Cash | 1103 Receivable (customer, order) |
| P-12 | Sale recognition (confirm sale / invoice) | 1103 Receivable = W_net; 4102 Discounts = Σ approved discounts | 4101 Sales = W gross |
| P-13 | Apply deposits at sale recognition | 2201 Deposits (order) | 1103 Receivable (order) — up to the receivable |
| P-14 | Cost recognition (same moment as P-12) | 5101 COGS = inventory balance of the order | 1104 Inventory (order) |
| P-15 | Discount approved after sale | 4102 | 1103 |
| P-16 | Customer fine | 1103 Receivable (customer, order) | 4103 Fine income |
| P-17 | Fine waived | exact reversal of P-08/P-09/P-16 | |
| P-18 | General expense | 61xx Expense (by category) | Cash |
| P-19 | Cash transfer same currency | Cash (to) | Cash (from) |
| P-20 | Currency exchange (buy/sell USD) | Cash (to) at USD value received | Cash (from) at **carrying** USD value; difference → 4104 gain or 6202 loss |
| P-21 | Settlement of a LYD-denominated receivable/payable at a different rate | as P-11/P-03 in USD at payment rate | difference vs. carrying amount → 4104 / 6202 |
| P-22 | Refund to customer | 2201 or 1103 (customer) | Cash |
| P-23 | Customer manual adjustment (debit) | 1103 | 4105 Other income |
| P-24 | Customer credit note | 4102 (if linked to a sold order) or 6107 | 1103 / 2201 |
| P-25 | Employee advance | 1106 Advances (employee) | Cash |
| P-26 | Payroll run (monthly) | 6102 Salaries (base), 6205 Bonuses | 2301 Payable (net), 1106 (advance recovery), 4105 (penalty deductions) |
| P-27 | Salary payment | 2301 | Cash |
| P-28 | Commission per car sold (at P-12, if employee has a rate) | 6204 | 2301 (employee) |
| P-29 | Domestic shipping, payer = company | as P-01/P-02 (LOCAL_TRANSPORT) | |
| P-30 | Bank fee | 6203 | Cash |
| P-31 | Sale cancellation / car returned after sale | reversal of P-12, P-13, P-14, P-15, P-28 | payments go back to 2201 deposits (refund via P-22) |
| P-32 | Opening balances wizard | listed accounts | 3105 Opening balance equity (balancing) |
| P-33 | Year close | revenue/expense accounts to zero | 3103 Retained earnings |

**Universal rules**
- R-1 Edit of a source document → in one DB transaction: post a REVERSAL entry of every active entry of that source (dated on the original business date), then post fresh entries from the new state. Requires the old and new business dates to be in open periods.
- R-2 Soft delete → reversal only. Restore → fresh posting. Permanent delete → entries stay (reversed pairs) for audit.
- R-3 An entry is rejected unless Σ debit = Σ credit (app check + DB deferred constraint trigger).
- R-4 Invariant tested after every operation: per order, `balance(1104) + balance(5101) = V` (in USD), and the trial balance is balanced.

### 5.3 Reports
Journal, GL per account (with sub-ledger filter), trial balance (red alert when unbalanced), P&L, balance sheet, cash-flow summary (direct method from cash lines), box/bank books (native currency running balance), customer/supplier/employee statements, profit per car/container/period/make, receivables aging (0–30, 31–60, 61–90, 90+ from sale recognition date or fine date), live balance sheet (admin).

---

## 6. Roles & permissions

Modules: ORDERS, CONTAINERS, CUSTOMERS, PAYMENTS, EXPENSES, FINES, DISCOUNTS, SUPPLIERS, TREASURY, EMPLOYEES, ACCOUNTING, REPORTS, SETTINGS, USERS, BACKUPS, AUDIT, TRACKING, RECYCLE_BIN.
Actions: V view, C create, E edit, D delete, X export, P print, A approve.

### 6.1 Default role matrix (editable by Admin)

| Module | Admin | Accountant | Sales | Data Entry | Logistics | Viewer |
|---|---|---|---|---|---|---|
| Orders | VCEDXPA | V X P | V C E P | V C E | V E P | V |
| Containers | VCEDXPA | V X P | V | V C E | V C E X P | V |
| Customers | VCEDXPA | V C E X P | V C E P | V C E | V | V |
| Payments | VCEDXPA | V C E X P | V C P | — | — | — |
| Expenses | VCEDXPA | V C E X P | — | V C | — | — |
| Fines | VCEDXPA | V C E X P | V | V C | V C | V |
| Discounts | VCEDXPA | V | V C | — | — | — |
| Suppliers | VCEDXPA | V C E X P | — | V | V | — |
| Treasury | VCEDXPA | V C E X P | — | — | — | — |
| Employees | VCEDXPA | V C E X P | — | — | — | — |
| Accounting | VCEDXPA | V C E X P | — | — | — | — |
| Reports | VXP | V X P | — | — | V | V |
| Settings | VCE | V | — | — | — | — |
| Users | VCE | — | — | — | — | — |
| Tracking | VCEP | V | V P | V | V P | V |
| Backups, Audit, Recycle bin | admin-only (below) | — | — | — | — | — |

### 6.2 Field-level permissions
| Field key | Admin | Accountant | Sales | Data Entry | Logistics | Viewer |
|---|---|---|---|---|---|---|
| cost.view (K…V, P, R, supplier amounts) | ✓ | ✓ | ✗ | ✓ (entry only) | ✗ | ✗ |
| profit.view (X, Y, profit reports, net profit KPI) | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| supplier_price.view | ✓ | ✓ | ✗ | ✓ | ✗ | ✗ |
| balance.view (W, AB, AC) | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| rate.edit | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| customs.override | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| discount limit (USD) | ∞ | 0 → approval | 200 (default) | 0 | 0 | 0 |

Enforcement: a server-side serializer strips every field the caller is not allowed to see from every API/server-action response (not only the UI), including exports, PDFs and dashboard KPIs.

### 6.3 Admin-only capabilities
Live balance sheet, change any business date, permanent delete, restore backup, full audit log, edit/reopen closed periods, recycle bin, backups page. Grantable to another user only by the **Super Admin** via `admin_grants`. Only the Super Admin creates/disables Admins.

---

## 7. Statuses & categories

### 7.1 Unified car statuses (seed)
| # | Status | Category tab | system_key | Excel origin |
|---|---|---|---|---|
| 1 | تم الشراء - بانتظار الدفع | قبل الشحن | AWAITING_AUCTION_PAYMENT | same |
| 2 | تم الدفع للمزاد | قبل الشحن | AUCTION_PAID | same |
| 3 | بانتظار الاستلام من الساحة | قبل الشحن | AWAITING_PICKUP | same |
| 4 | سحب داخلي في أمريكا | قبل الشحن | US_TOWING | new |
| 5 | في ساحة التجميع (في مكانها) | قبل الشحن | AT_CONSOLIDATION_YARD | «في ساحة التجميع» |
| 6 | تم التحميل في الحاوية | تم التحميل | LOADED | «تم التحميل» |
| 7 | في الطريق إلى ليبيا | في الطريق | IN_TRANSIT | «في البحر» |
| 8 | وصلت الميناء | وصلت | ARRIVED_PORT | same |
| 9 | تخليص جمركي | وصلت | CUSTOMS_CLEARANCE | same |
| 10 | شحن داخلي | شحن داخلي | DOMESTIC_SHIPPING | new |
| 11 | جاهزة للتسليم | جاهزة للتسليم | READY | same |
| 12 | تم الاستلام | تم الاستلام | DELIVERED | «مباعة ومسلّمة» |
| 13 | ملغاة / مرتجعة | ملغاة | CANCELLED | new |

Admin may rename any status and add new ones (choosing a category); system-keyed statuses cannot be deleted. "الكل" tab = all non-deleted orders.

Rules: moving backwards → warning + confirmation (admin override logged); DELIVERED with AC > 0 → blocked unless admin override with reason; CANCELLED on a sold order triggers P-31.

### 7.2 Container status → car status cascade (default, editable)
| Container status | Offered car status | Applies to |
|---|---|---|
| محجوزة | — (no change) | |
| تم التحميل | تم التحميل في الحاوية | cars whose status sort order is lower |
| في البحر | في الطريق إلى ليبيا | same |
| وصلت | وصلت الميناء | same |
| تم التفريغ | وصلت الميناء | same |

The cascade only moves cars forward, is offered in a confirm dialog listing affected cars, writes one status_history row per car (source = CASCADE), and is audited.

---

## 8. Golden test (pre-verified with decimal arithmetic)
Inputs: lot 12345678, Honda Accord 2020, purchase 15/10/2026 (Thursday), K 4200, L 1050, M 350, container MSKU1234567 (1800, 1 car), customs 20%, S 400, T 150, U 800, W 11500, payment 5000 USD.
N 5600 · P 1800 · Q 7400 · R 1480.00 · V 10230.00 · X 1270.00 · Y 11.04% · AB 5000 · AC 6500 · AD 20/10/2026. ✅ (script result matches §20.2 exactly)

---

## 9. Open questions for the owner (answer with approval)
1. **Base currency of the books — USD (recommended) or LYD?** This cannot be changed later without rebuilding the ledger. USD matches the Excel workbook and the bulk of the value (purchases, shipping, most sales). LYD remains a first-class currency for boxes, payments, expenses and every report via the toggle.
2. All other ambiguities were decided in `DECISIONS.md` (safest option for financial accuracy); please skim D-01 … D-25 and object to any you disagree with.

# ACCOUNTING_RULES.md — Cars LY (كارز LY)

How every business event becomes double-entry journal entries. This is the reference for auditors and for anyone changing the code in `src/services/ledger/projections.ts` and `src/services/accounting/engine.ts`.

## 1. Foundations

| Topic | Rule |
|---|---|
| Base (functional) currency | **USD** (owner decision D-02). Every journal line stores `debitUsd`/`creditUsd` plus the original currency, the original amount, the rate used and the frozen LYD amount. |
| Precision | DB `NUMERIC(18,4)` for money, `NUMERIC(18,6)` for rates; all arithmetic in decimal.js, `ROUND_HALF_UP`; posted amounts rounded to 0.01. Floats are never used for money. |
| Rates | Each transaction keeps the rate of its own business date (editable with the `rate.edit` permission) and is never revalued afterwards. |
| Business date vs. posting time | Entries carry the **business date** chosen by the user (within the role's date window) and the server time of posting. Reports use the business date. |
| Balanced entries | Σ debit = Σ credit is checked in code and again by a deferred PostgreSQL constraint trigger at commit. |
| Immutability | `journal_entries` and `journal_lines` cannot be updated or deleted (trigger); corrections are always reversal entries. |
| Periods | Monthly periods, calendar fiscal year (D-23). A closed period rejects any posting, reversal, edit, delete or date change dated inside it until the Admin reopens it with a reason (audited). |

## 2. The projection model (how edits stay correct)

Every source document (an order's costs, a payment, an expense …) has a pure function that builds the entries it *should* have. `syncSource(sourceType, sourceId, docs)` then:

1. Computes a fingerprint of the desired entries and compares it with the active entries of that source.
2. If they are identical, it does nothing (idempotent).
3. Otherwise it posts a **reversal** of every active entry of the source, dated on that entry's original business date (D-22), then posts the new entries on the new business date.

All of this runs in the same database transaction as the business change, so the books can never disagree with the screens.

| Source type | Produced by |
|---|---|
| ORDER_COST | cost lines K, L, M, S, T, U of a car |
| ORDER_CUSTOMS | customs estimate (accrual) or actual |
| CONTAINER_COST / CONTAINER_ALLOC | container shipping cost and its split over the cars |
| FINE | company or customer fines |
| PAYMENT | customer receipts and refunds |
| ORDER_SALE | revenue, COGS, deposits applied, discounts, commission |
| ORDER_FX / SUPPLIER_FX | realized FX when a dinar balance reaches zero |
| CASH_TRANSFER | transfers and currency exchange between boxes and banks |
| SUPPLIER_PAYMENT | payments to auctions, shipping lines, agents |
| EXPENSE | general expenses |
| EMPLOYEE_TX / PAYROLL | advances, bonuses, deductions, payroll runs, salary payments |
| CUSTOMER_ADJ | manual debit/credit adjustments on a customer |
| MANUAL / OPENING / YEAR_CLOSE | manual journals, opening balances wizard, year close |

## 3. Chart of accounts (seed — the Admin can add sub-accounts)

| الرمز | الحساب | النوع | حساب تفصيلي |
|---|---|---|---|
| 1 | **الأصول** | أصول |  |
| 11 | **الأصول المتداولة** | أصول |  |
| 1101 | **الخزائن النقدية** | أصول |  |
| 110101 | خزينة دينار | أصول | CASH_ACCOUNT |
| 110102 | خزينة دولار | أصول | CASH_ACCOUNT |
| 1102 | **الحسابات المصرفية** | أصول |  |
| 1103 | ذمم العملاء | أصول | CUSTOMER |
| 1104 | مخزون السيارات | أصول | ORDER |
| 1105 | دفعات مقدمة للموردين والمزادات | أصول | SUPPLIER |
| 1106 | سلف الموظفين | أصول | EMPLOYEE |
| 1107 | تكاليف شحن وغرامات حاويات غير موزعة | أصول |  |
| 2 | **الخصوم** | خصوم |  |
| 21 | **الموردون** | خصوم |  |
| 2101 | دائنو المزادات | خصوم | SUPPLIER |
| 2102 | دائنو خطوط الملاحة | خصوم | SUPPLIER |
| 2103 | دائنو المخلّصين الجمركيين | خصوم | SUPPLIER |
| 2104 | دائنو النقل والسحب | خصوم | SUPPLIER |
| 2105 | دائنون آخرون | خصوم | SUPPLIER |
| 2201 | دفعات مقدمة من العملاء (عربون) | خصوم | CUSTOMER |
| 2301 | رواتب ومستحقات موظفين | خصوم | EMPLOYEE |
| 2401 | جمارك مستحقة (تقديرية) | خصوم | ORDER |
| 3 | **حقوق الملكية** | حقوق ملكية |  |
| 3101 | رأس مال المالك | حقوق ملكية |  |
| 3102 | مسحوبات المالك | حقوق ملكية |  |
| 3103 | أرباح مبقاة | حقوق ملكية |  |
| 3104 | أرباح العام الحالي | حقوق ملكية |  |
| 3105 | أرصدة افتتاحية | حقوق ملكية |  |
| 4 | **الإيرادات** | إيرادات |  |
| 4101 | مبيعات السيارات | إيرادات | ORDER |
| 4102 | خصومات المبيعات | إيرادات | ORDER |
| 4103 | إيرادات غرامات العملاء | إيرادات | ORDER |
| 4104 | أرباح فروق العملة | إيرادات |  |
| 4105 | إيرادات أخرى | إيرادات |  |
| 5 | **تكلفة المبيعات** | تكلفة مبيعات |  |
| 5101 | تكلفة السيارات المباعة | تكلفة مبيعات | ORDER |
| 6 | **المصاريف** | مصاريف |  |
| 61 | **المصاريف العامة** | مصاريف |  |
| 6101 | إيجار | مصاريف |  |
| 6102 | رواتب | مصاريف | EMPLOYEE |
| 6103 | تسويق وإعلان | مصاريف |  |
| 6104 | مواصلات | مصاريف |  |
| 6105 | اتصالات وإنترنت | مصاريف |  |
| 6106 | رسوم حكومية وتراخيص | مصاريف |  |
| 6107 | مصاريف أخرى | مصاريف |  |
| 62 | **مصاريف أخرى وفروق** | مصاريف |  |
| 6201 | غرامات على الشركة | مصاريف |  |
| 6202 | خسائر فروق العملة | مصاريف |  |
| 6203 | رسوم بنكية وتحويل | مصاريف |  |
| 6204 | عمولات المبيعات | مصاريف | EMPLOYEE |
| 6205 | مكافآت الموظفين | مصاريف | EMPLOYEE |


System accounts (cash, inventory, COGS, accrued customs, unallocated shipping, receivables, deposits) cannot be deleted or posted to manually; 1104, 5101, 2401 and 1107 accept only automatic entries.

## 4. Automatic posting rules

"Cash" = the GL account of the selected box or bank. "Payable(x)" = the payable account of the supplier's type, with the supplier dimension. Every line carries the order dimension when the source belongs to a car.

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

### Implementation notes (as built)
- **Sale timing:** revenue, deposit application (P-13) and commission (P-28) are dated on the sale date. COGS is posted per inventory entry, dated max(cost date, sale date), so that a cost entered later lands in its own period.
- **Costs after the sale** go straight to COGS (P-02); a discount approved after the sale posts on its own date (P-15).
- **Payments:** before the sale date, or with no order, they credit 2201 deposits (customer [+ order]); on or after the sale date they credit 1103 receivable. Unallocated credit stays on the customer and can later be allocated to one or more orders; allocation moves it between dimensions without touching cash.
- **Customs:** the estimate (R = Q × customs rate) is posted as an accrual (Dr 1104 / Cr 2401) and re-posted whenever Q changes. Entering the actual switches the car to ACTUAL mode: the accrual is reversed and the actual is posted against the clearing agent or a box.
- **Container allocation** (equal, by value or manual) always sums exactly to the container total; the rounding remainder goes to the last car. A manual split reverts to equal (with a warning) when the set of cars changes (D-16).

## 5. Foreign-exchange policy

1. Dinar cash moves at the rate of the transaction; the dinar box therefore has a USD **carrying value** (sum of the USD values that went in and out).
2. **Currency exchange between boxes** (P-20): the dinar side leaves at the box's average carrying cost; the difference from the USD actually received is realized FX → 4104 gain or 6202 loss.
3. **Dinar deals:** a car sold in LYD is a LYD receivable carried at the sale rate. Payments arrive at their own rates. When the order's dinar balance reaches exactly zero, the residual USD difference is posted as realized FX (ORDER_FX). The same applies to dinar supplier balances (SUPPLIER_FX).
4. Open dinar balances are not revalued in the books. Reports show positions in LYD as native LYD for dinar accounts plus USD × the rate of the report date, labelled as such (D-03).

## 6. Invariants checked by the test suite

- R-1 Every edit = reversal of the old entries + fresh entries, in one transaction.
- R-2 Soft delete → reversal only; restore → fresh posting; permanent delete keeps the reversed pairs.
- R-3 Unbalanced entries are rejected (code + DB trigger).
- R-4 For every car: balance(1104) + balance(5101) = V (total cost, USD); and the trial balance is balanced after create, edit, delete, restore, purge, date change and customer merge.
- Golden scenario (Excel row 1): N 5,600 · P 1,800 · Q 7,400 · R 1,480 · V 10,230 · X 1,270 · Y 11.04% · AB 5,000 · AC 6,500 · AD 20/10/2026.

## 7. Reports derived from the ledger

Journal, general ledger (with sub-ledger filter), trial balance (red alert when unbalanced), income statement, balance sheet, cash-flow summary (direct method from cash lines), box and bank books in native currency, customer/supplier/employee statements, receivables aging (0–30 / 31–60 / 61–90 / 90+ days from sale), profit per car/container/make/month, and the Admin-only live balance sheet (inventory grouped by stage: before shipping, in transit, arrived, ready).

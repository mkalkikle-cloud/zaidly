# DATA_MODEL.md — +LY (زايدلي)

PostgreSQL 16 via Prisma. Generated from `prisma/schema.prisma` by `scripts/gen-data-model.py`; do not edit by hand.

## Conventions

- Primary keys are UUID v7 (time-ordered) unless noted; `audit_logs` uses a bigint sequence.
- Money is `NUMERIC(18,4)` (shown as `money18_4`), exchange rates `NUMERIC(18,6)` (`rate18_6`). No floats.
- Business dates are PostgreSQL `date`; event times are `timestamptz` stored in UTC and shown in Africa/Tripoli.
- Editable tables carry `version` (optimistic locking), `createdAt/updatedAt/createdById/updatedById` and soft delete (`deletedAt/deletedById/deleteReason`).
- Journal-line dimensions (customerId, orderId, supplierId, employeeId, cashAccountId, containerId) are indexed reference columns used for sub-ledgers and statements.
- Integrity enforced in the database (migration `*_integrity`): balanced-entry constraint trigger, immutable journal and audit log, partial unique indexes on active VIN and on (auction, lot), CHECK constraints on amounts and rates.

## Entity-relationship diagram (all relations)

```mermaid
erDiagram
    ACCOUNTS }o--o| ACCOUNTS : "parent"
    ADMIN_GRANTS }o--|| USERS : "user"
    CASH_ACCOUNTS }o--|| ACCOUNTS : "glAccount"
    CONTAINERS }o--o| SUPPLIERS : "shippingLine"
    CONTAINER_ALLOCATIONS }o--|| CONTAINERS : "container"
    CONTAINER_ALLOCATIONS }o--|| ORDERS : "order"
    CONTAINER_STATUS_MAP }o--o| CAR_STATUSES : "carStatus"
    CUSTOMER_ACCOUNTS }o--|| CUSTOMERS : "customer"
    CUSTOMER_ADJUSTMENTS }o--|| CUSTOMERS : "customer"
    CUSTOMER_SESSIONS }o--|| CUSTOMER_ACCOUNTS : "account"
    DISCOUNTS }o--|| ORDERS : "order"
    DOMESTIC_SHIPMENTS }o--|| ORDERS : "order"
    EMPLOYEES }o--o| USERS : "user"
    EMPLOYEE_TRANSACTIONS }o--|| EMPLOYEES : "employee"
    FINES }o--o| CONTAINERS : "container"
    FINES }o--o| ORDERS : "order"
    JOURNAL_ENTRIES }o--o| JOURNAL_ENTRIES : "reversesEntry"
    JOURNAL_LINES }o--|| ACCOUNTS : "account"
    JOURNAL_LINES }o--|| JOURNAL_ENTRIES : "entry"
    LOOKUP_ITEMS }o--o| LOOKUP_ITEMS : "parent"
    ORDERS }o--o| CONTAINERS : "container"
    ORDERS }o--o| CUSTOMERS : "customer"
    ORDERS }o--o| EMPLOYEES : "salesEmployee"
    ORDERS }o--|| CAR_STATUSES : "status"
    ORDER_COST_ENTRIES }o--o| SUPPLIERS : "supplier"
    ORDER_COST_ENTRIES }o--|| ORDERS : "order"
    PAYMENTS }o--|| CUSTOMERS : "customer"
    PAYMENT_ALLOCATIONS }o--|| ORDERS : "order"
    PAYMENT_ALLOCATIONS }o--|| PAYMENTS : "payment"
    PAYROLL_LINES }o--|| EMPLOYEES : "employee"
    PAYROLL_LINES }o--|| PAYROLL_RUNS : "payrollRun"
    ROLE_FIELD_PERMISSIONS }o--|| ROLES : "role"
    ROLE_PERMISSIONS }o--|| ROLES : "role"
    SESSIONS }o--|| USERS : "user"
    STATUS_HISTORY }o--|| CAR_STATUSES : "status"
    STATUS_HISTORY }o--|| ORDERS : "order"
    SUPPLIER_PAYMENTS }o--|| SUPPLIERS : "supplier"
    TRACKING_VIEWS }o--|| ORDERS : "order"
    USERS }o--|| ROLES : "role"
    ORDERS {
        uuid id PK
        text orderNo UK
        date purchaseDate
        uuid auctionId FK
        text lotNo
        text vin
        bool vinActive
        int modelYear
        uuid makeId FK
        uuid modelId FK
        text modelText
        uuid damageTypeId FK
        text yardLocation
        uuid containerId FK
        uuid customerId FK
        uuid statusId FK
        uuid portOfArrivalId FK
        enum dealCurrency
        money18_4 salePrice
        rate18_6 saleRateSnapshot
        enum saleStatus
        date saleBusinessDate
        uuid salesEmployeeId FK
        enum customsMode
        numeric customsRateSnapshot
        int auctionDeadlineDays
        money18_4 kBid
        money18_4 lAuctionFees
        money18_4 mUsTowing
        money18_4 nUsTotal
        money18_4 pOceanShare
        money18_4 qCif
        money18_4 rCustoms
        money18_4 sPort
        money18_4 tLocal
        money18_4 uRepair
        money18_4 companyFinesUsd
        money18_4 vTotalCost
        money18_4 discountsTotal
        money18_4 wNet
        money18_4 wNetUsd
        money18_4 xProfitUsd
        numeric yMargin
        money18_4 customerFines
        money18_4 abPaid
        money18_4 acRemaining
        date adAuctionDeadline
        text currentLocationText
        uuid mainPhotoId FK
        text trackingToken UK
        bool trackingEnabled
        bool trackingHidePrice
        bool trackingHideBalance
        text internalNotes
        bool listedForSale
        money18_4 listingPriceUsd
        text listingNote
        enum expertVerdict
        text expertNote
        timestamptz listedAt
        int version
        timestamptz createdAt
        timestamptz updatedAt
        uuid createdById FK
        uuid updatedById FK
        timestamptz deletedAt
        uuid deletedById FK
        text deleteReason
    }
    CONTAINERS {
        uuid id PK
        text containerNo
        text bookingNo
        uuid shippingLineSupplierId FK
        uuid portOfLoadingId FK
        uuid portOfArrivalId FK
        date etd
        date eta
        uuid statusId FK
        money18_4 totalShippingCost
        enum currency
        rate18_6 exchangeRate
        money18_4 amountUsd
        money18_4 amountLyd
        date costBusinessDate
        enum allocationMethod
        int carCount
        text notes
        int version
        timestamptz createdAt
        timestamptz updatedAt
        uuid createdById FK
        uuid updatedById FK
        timestamptz deletedAt
        uuid deletedById FK
        text deleteReason
    }
    CUSTOMERS {
        uuid id PK
        text customerCode UK
        text name
        text phone1
        text phone2
        text phone1Last4
        text phone2Last4
        text nationalId FK
        uuid cityId FK
        text cityText
        text address
        text notes
        bool isBlocked
        text blockedReason
        uuid mergedIntoId FK
        int version
        timestamptz createdAt
        timestamptz updatedAt
        uuid createdById FK
        uuid updatedById FK
        timestamptz deletedAt
        uuid deletedById FK
        text deleteReason
    }
    SUPPLIERS {
        uuid id PK
        enum supplierType
        text name
        text phone
        text notes
        enum defaultCurrency
        uuid auctionLookupId FK
        bool isActive
        int version
        timestamptz createdAt
        timestamptz updatedAt
        uuid createdById FK
        uuid updatedById FK
        timestamptz deletedAt
        uuid deletedById FK
        text deleteReason
    }
    PAYMENTS {
        uuid id PK
        text receiptNo UK
        uuid customerId FK
        uuid orderId FK
        enum kind
        date businessDate
        money18_4 amount
        enum currency
        rate18_6 exchangeRate
        money18_4 amountUsd
        money18_4 amountLyd
        money18_4 amountInDealCurrency
        uuid paymentMethodId FK
        uuid cashAccountId FK
        text notes
        int version
        timestamptz createdAt
        timestamptz updatedAt
        uuid createdById FK
        uuid updatedById FK
        timestamptz deletedAt
        uuid deletedById FK
        text deleteReason
    }
    ORDER_COST_ENTRIES {
        uuid id PK
        uuid orderId FK
        enum costType
        date businessDate
        money18_4 amount
        enum currency
        rate18_6 exchangeRate
        money18_4 amountUsd
        money18_4 amountLyd
        enum settlement
        uuid supplierId FK
        uuid cashAccountId FK
        text description
        int version
        timestamptz createdAt
        timestamptz updatedAt
        uuid createdById FK
        uuid updatedById FK
        timestamptz deletedAt
        uuid deletedById FK
        text deleteReason
    }
    CONTAINER_ALLOCATIONS {
        uuid id PK
        uuid containerId FK
        uuid orderId FK
        money18_4 basisValue
        money18_4 manualAmount
        money18_4 amountUsd
        money18_4 finesUsd
        timestamptz computedAt
    }
    JOURNAL_ENTRIES {
        uuid id PK
        text entryNo UK
        date businessDate
        text sourceType
        text sourceId FK
        text descriptionAr
        enum kind
        bool isActive
        uuid reversesEntryId FK
        uuid postedById FK
        timestamptz postedAt
    }
    JOURNAL_LINES {
        uuid id PK
        uuid entryId FK
        int lineNo
        uuid accountId FK
        money18_4 debitUsd
        money18_4 creditUsd
        enum currency
        money18_4 amountOriginal
        rate18_6 exchangeRate
        money18_4 amountLyd
        uuid customerId FK
        uuid supplierId FK
        uuid orderId FK
        uuid employeeId FK
        uuid cashAccountId FK
        uuid containerId FK
        text memo
    }
    ACCOUNTS {
        uuid id PK
        text code UK
        text nameAr
        enum type
        bool isContra
        uuid parentId FK
        bool isPostable
        enum subledger
        enum currency
        bool isSystem
        text systemKey UK
        bool isActive
        int version
        timestamptz createdAt
        timestamptz updatedAt
        uuid createdById FK
        uuid updatedById FK
    }
    CASH_ACCOUNTS {
        uuid id PK
        enum kind
        text nameAr UK
        enum currency
        uuid glAccountId FK
        text bankName
        text iban
        bool isActive
        int version
        timestamptz createdAt
        timestamptz updatedAt
        uuid createdById FK
        uuid updatedById FK
        timestamptz deletedAt
        uuid deletedById FK
        text deleteReason
    }
```

## Table catalogue (56 tables)

| Prisma model | Table | Columns |
|---|---|---|
| User | `users` | `id`, `username`, `fullName`, `email`, `passwordHash`, `roleId`, `isSuperAdmin`, `isActive`, `mustChangePassword`, `failedLoginCount`, `lockedUntil`, `totpSecretEnc`, `totpEnabled`, `lastLoginAt`, `passwordChangedAt`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById` |
| Role | `roles` | `id`, `code`, `nameAr`, `isSystem`, `isAdmin`, `discountLimitUsd`, `dateWindowDaysBack`, `dateWindowDaysForward`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt` |
| RolePermission | `role_permissions` | `roleId`, `module`, `action` |
| RoleFieldPermission | `role_field_permissions` | `roleId`, `fieldKey` |
| AdminGrant | `admin_grants` | `id`, `userId`, `capability`, `grantedById`, `createdAt` |
| Session | `sessions` | `id`, `userId`, `tokenHash`, `ip`, `userAgent`, `twoFactorOk`, `createdAt`, `lastSeenAt`, `expiresAt`, `revokedAt` |
| LoginAttempt | `login_attempts` | `id`, `username`, `userId`, `ip`, `userAgent`, `success`, `reason`, `at` |
| IdempotencyKey | `idempotency_keys` | `key`, `userId`, `route`, `requestHash`, `responseStatus`, `responseBody`, `createdAt` |
| AuditLog | `audit_logs` | `id`, `at`, `userId`, `username`, `roleCode`, `action`, `module`, `entityType`, `entityId`, `descriptionAr`, `before`, `after`, `diff`, `ip`, `userAgent`, `requestId` |
| Notification | `notifications` | `id`, `userId`, `type`, `titleAr`, `bodyAr`, `entityType`, `entityId`, `dedupeKey`, `readAt`, `createdAt` |
| Backup | `backups` | `id`, `kind`, `status`, `fileName`, `sizeBytes`, `checksumSha256`, `offsiteStatus`, `startedAt`, `finishedAt`, `error`, `createdById` |
| RecycleBinEntry | `recycle_bin_entries` | `id`, `entityType`, `entityId`, `titleAr`, `snapshot`, `reason`, `deletedById`, `deletedAt`, `restoredAt`, `restoredById`, `purgedAt`, `purgedById` |
| DocumentSequence | `document_sequences` | `docType`, `year`, `lastNumber` |
| IssuedDocument | `issued_documents` | `id`, `docType`, `year`, `number`, `displayNo`, `entityType`, `entityId`, `status`, `cancelledReason`, `printCount`, `issuedAt`, `issuedById` |
| Setting | `settings` | `key`, `value`, `version`, `updatedAt`, `updatedById` |
| ExchangeRate | `exchange_rates` | `id`, `effectiveDate`, `rate`, `note`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt` |
| LookupItem | `lookup_items` | `id`, `listType`, `code`, `labelAr`, `labelEn`, `parentId`, `sortOrder`, `isActive`, `isSystem`, `glAccountId`, `meta`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt` |
| CarStatus | `car_statuses` | `id`, `nameAr`, `category`, `systemKey`, `sortOrder`, `isActive`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById` |
| ContainerStatusMap | `container_status_map` | `containerStatusId`, `carStatusId` |
| UsHoliday | `us_holidays` | `date`, `name` |
| Customer | `customers` | `id`, `customerCode`, `name`, `phone1`, `phone2`, `phone1Last4`, `phone2Last4`, `nationalId`, `cityId`, `cityText`, `address`, `notes`, `isBlocked`, `blockedReason`, `mergedIntoId`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| Supplier | `suppliers` | `id`, `supplierType`, `name`, `phone`, `notes`, `defaultCurrency`, `auctionLookupId`, `isActive`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| CashAccount | `cash_accounts` | `id`, `kind`, `nameAr`, `currency`, `glAccountId`, `bankName`, `iban`, `isActive`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| Employee | `employees` | `id`, `userId`, `fullName`, `phone`, `jobTitle`, `hireDate`, `salaryAmount`, `salaryCurrency`, `commissionAmount`, `commissionCurrency`, `isActive`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| Container | `containers` | `id`, `containerNo`, `bookingNo`, `shippingLineSupplierId`, `portOfLoadingId`, `portOfArrivalId`, `etd`, `eta`, `statusId`, `totalShippingCost`, `currency`, `exchangeRate`, `amountUsd`, `amountLyd`, `costBusinessDate`, `allocationMethod`, `carCount`, `notes`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| Order | `orders` | `id`, `orderNo`, `purchaseDate`, `auctionId`, `lotNo`, `vin`, `vinActive`, `modelYear`, `makeId`, `modelId`, `modelText`, `damageTypeId`, `yardLocation`, `containerId`, `customerId`, `statusId`, `portOfArrivalId`, `dealCurrency`, `salePrice`, `saleRateSnapshot`, `saleStatus`, `saleBusinessDate`, `salesEmployeeId`, `customsMode`, `customsRateSnapshot`, `auctionDeadlineDays`, `kBid`, `lAuctionFees`, `mUsTowing`, `nUsTotal`, `pOceanShare`, `qCif`, `rCustoms`, `sPort`, `tLocal`, `uRepair`, `companyFinesUsd`, `vTotalCost`, `discountsTotal`, `wNet`, `wNetUsd`, `xProfitUsd`, `yMargin`, `customerFines`, `abPaid`, `acRemaining`, `adAuctionDeadline`, `currentLocationText`, `mainPhotoId`, `trackingToken`, `trackingEnabled`, `trackingHidePrice`, `trackingHideBalance`, `internalNotes`, `listedForSale`, `listingPriceUsd`, `listingNote`, `expertVerdict`, `expertNote`, `listedAt`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| OrderCostEntry | `order_cost_entries` | `id`, `orderId`, `costType`, `businessDate`, `amount`, `currency`, `exchangeRate`, `amountUsd`, `amountLyd`, `settlement`, `supplierId`, `cashAccountId`, `description`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| ContainerAllocation | `container_allocations` | `id`, `containerId`, `orderId`, `basisValue`, `manualAmount`, `amountUsd`, `finesUsd`, `computedAt` |
| StatusHistory | `status_history` | `id`, `orderId`, `statusId`, `locationText`, `businessAt`, `userId`, `note`, `visibleToCustomer`, `source`, `overrideReason`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| DomesticShipment | `domestic_shipments` | `id`, `orderId`, `destinationCityId`, `destinationText`, `carrierName`, `driverName`, `driverPhone`, `costAmount`, `currency`, `exchangeRate`, `amountUsd`, `amountLyd`, `payer`, `settlement`, `supplierId`, `cashAccountId`, `costEntryId`, `businessDate`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| StoredFile | `files` | `id`, `storageKey`, `mime`, `sizeBytes`, `sha256`, `originalName`, `uploadedById`, `createdAt` |
| Photo | `photos` | `id`, `ownerType`, `ownerId`, `stage`, `fileKey`, `thumbKey`, `width`, `height`, `sizeBytes`, `visibleToCustomer`, `showOnContainerCars`, `isMain`, `sortOrder`, `caption`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| Payment | `payments` | `id`, `receiptNo`, `customerId`, `orderId`, `kind`, `businessDate`, `amount`, `currency`, `exchangeRate`, `amountUsd`, `amountLyd`, `amountInDealCurrency`, `paymentMethodId`, `cashAccountId`, `notes`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| PaymentAllocation | `payment_allocations` | `id`, `paymentId`, `orderId`, `amount`, `amountUsd`, `amountLyd`, `amountInDealCurrency`, `businessDate`, `createdAt` |
| Discount | `discounts` | `id`, `orderId`, `kind`, `value`, `amount`, `amountUsd`, `reason`, `status`, `businessDate`, `requestedById`, `decidedById`, `decidedAt`, `decisionNote`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| Fine | `fines` | `id`, `orderId`, `containerId`, `fineTypeId`, `businessDate`, `amount`, `currency`, `exchangeRate`, `amountUsd`, `amountLyd`, `chargedTo`, `status`, `settlement`, `supplierId`, `cashAccountId`, `waivedById`, `waiveReason`, `attachmentId`, `note`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| Expense | `expenses` | `id`, `businessDate`, `categoryId`, `description`, `amount`, `currency`, `exchangeRate`, `amountUsd`, `amountLyd`, `cashAccountId`, `attachmentId`, `notes`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| SupplierPayment | `supplier_payments` | `id`, `supplierId`, `businessDate`, `amount`, `currency`, `exchangeRate`, `amountUsd`, `amountLyd`, `cashAccountId`, `isAdvance`, `orderId`, `notes`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| CashTransfer | `cash_transfers` | `id`, `kind`, `fromCashAccountId`, `toCashAccountId`, `businessDate`, `fromAmount`, `toAmount`, `exchangeRate`, `feeAmount`, `notes`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| CustomerAdjustment | `customer_adjustments` | `id`, `customerId`, `orderId`, `kind`, `businessDate`, `amount`, `currency`, `exchangeRate`, `amountUsd`, `amountLyd`, `reason`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| CustomerMerge | `customer_merges` | `id`, `sourceCustomerId`, `targetCustomerId`, `movedCounts`, `mergedById`, `mergedAt` |
| EmployeeTransaction | `employee_transactions` | `id`, `employeeId`, `kind`, `businessDate`, `amount`, `currency`, `exchangeRate`, `amountUsd`, `amountLyd`, `orderId`, `payrollRunId`, `cashAccountId`, `note`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| PayrollRun | `payroll_runs` | `id`, `periodYear`, `periodMonth`, `status`, `businessDate`, `postedAt`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `deletedAt`, `deletedById`, `deleteReason` |
| PayrollLine | `payroll_lines` | `id`, `payrollRunId`, `employeeId`, `currency`, `exchangeRate`, `base`, `bonuses`, `deductions`, `advanceRecovery`, `net` |
| Account | `accounts` | `id`, `code`, `nameAr`, `type`, `isContra`, `parentId`, `isPostable`, `subledger`, `currency`, `isSystem`, `systemKey`, `isActive`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById` |
| JournalEntry | `journal_entries` | `id`, `entryNo`, `businessDate`, `sourceType`, `sourceId`, `descriptionAr`, `kind`, `isActive`, `reversesEntryId`, `postedById`, `postedAt` |
| JournalLine | `journal_lines` | `id`, `entryId`, `lineNo`, `accountId`, `debitUsd`, `creditUsd`, `currency`, `amountOriginal`, `exchangeRate`, `amountLyd`, `customerId`, `supplierId`, `orderId`, `employeeId`, `cashAccountId`, `containerId`, `memo` |
| FiscalPeriod | `fiscal_periods` | `id`, `year`, `month`, `status`, `closedById`, `closedAt`, `reopenLog`, `version` |
| TrackingView | `tracking_views` | `id`, `orderId`, `via`, `ip`, `userAgent`, `at` |
| TrackingLookupAttempt | `tracking_lookup_attempts` | `id`, `ip`, `vin`, `success`, `at` |
| FileBlob | `file_blobs` | `key`, `mime`, `size`, `data`, `createdAt` |
| SystemValue | `system_values` | `name`, `value`, `updatedAt` |
| RateLimitHit | `rate_limit_hits` | `id`, `bucket`, `at` |
| CustomerAccount | `customer_accounts` | `id`, `customerId`, `loginPhone`, `passwordHash`, `isActive`, `failedLoginCount`, `lockedUntil`, `lastLoginAt`, `passwordSetAt`, `version`, `createdAt`, `updatedAt`, `createdById`, `updatedById` |
| CustomerSession | `customer_sessions` | `id`, `accountId`, `tokenHash`, `ip`, `userAgent`, `createdAt`, `lastSeenAt`, `expiresAt`, `revokedAt` |
| WebRequest | `web_requests` | `id`, `requestNo`, `kind`, `name`, `phone`, `message`, `payload`, `orderId`, `status`, `staffNote`, `handledById`, `handledAt`, `ip`, `version`, `createdAt`, `updatedAt` |

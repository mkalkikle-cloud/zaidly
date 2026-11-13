-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('USD', 'LYD');

-- CreateEnum
CREATE TYPE "StatusCategory" AS ENUM ('PRE_SHIPPING', 'LOADED', 'IN_TRANSIT', 'ARRIVED', 'DOMESTIC', 'READY', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CostType" AS ENUM ('BID', 'AUCTION_FEE', 'US_TOWING', 'CUSTOMS_ACTUAL', 'PORT_CLEARANCE', 'LOCAL_TRANSPORT', 'REPAIR');

-- CreateEnum
CREATE TYPE "Settlement" AS ENUM ('PAYABLE', 'CASH');

-- CreateEnum
CREATE TYPE "CustomsMode" AS ENUM ('ESTIMATE', 'ACTUAL');

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('NONE', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "AllocationMethod" AS ENUM ('EQUAL', 'BY_VALUE', 'MANUAL');

-- CreateEnum
CREATE TYPE "PhotoOwner" AS ENUM ('ORDER', 'CONTAINER');

-- CreateEnum
CREATE TYPE "PhotoStage" AS ENUM ('AUCTION', 'YARD', 'LOADING', 'AT_SEA_ARRIVAL', 'PORT', 'DOMESTIC', 'DELIVERY');

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('RECEIPT', 'REFUND');

-- CreateEnum
CREATE TYPE "DiscountKind" AS ENUM ('FIXED', 'PERCENT');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ChargedTo" AS ENUM ('COMPANY', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "FineStatus" AS ENUM ('PENDING', 'PAID', 'WAIVED');

-- CreateEnum
CREATE TYPE "SupplierType" AS ENUM ('AUCTION', 'SHIPPING_LINE', 'CLEARANCE_AGENT', 'TRANSPORTER', 'OTHER');

-- CreateEnum
CREATE TYPE "CashAccountKind" AS ENUM ('BOX', 'BANK');

-- CreateEnum
CREATE TYPE "TransferKind" AS ENUM ('TRANSFER', 'EXCHANGE');

-- CreateEnum
CREATE TYPE "DomesticPayer" AS ENUM ('COMPANY', 'CUSTOMER_DIRECT');

-- CreateEnum
CREATE TYPE "AdjustmentKind" AS ENUM ('DEBIT', 'CREDIT', 'CREDIT_NOTE');

-- CreateEnum
CREATE TYPE "EmployeeTxKind" AS ENUM ('ADVANCE', 'DEDUCTION', 'BONUS', 'COMMISSION', 'ADVANCE_RECOVERY', 'SALARY_PAYMENT');

-- CreateEnum
CREATE TYPE "PayrollStatus" AS ENUM ('DRAFT', 'POSTED');

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COGS', 'EXPENSE');

-- CreateEnum
CREATE TYPE "Subledger" AS ENUM ('NONE', 'CUSTOMER', 'SUPPLIER', 'ORDER', 'EMPLOYEE', 'CASH_ACCOUNT');

-- CreateEnum
CREATE TYPE "EntryKind" AS ENUM ('AUTO', 'MANUAL', 'OPENING', 'REVERSAL', 'CLOSING');

-- CreateEnum
CREATE TYPE "PeriodStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "BackupKind" AS ENUM ('MANUAL', 'SCHEDULED', 'SAFETY');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('RUNNING', 'SUCCESS', 'FAILED');

-- CreateEnum
CREATE TYPE "DocStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TrackingVia" AS ENUM ('TOKEN', 'VIN_LOOKUP');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "passwordHash" TEXT NOT NULL,
    "roleId" UUID NOT NULL,
    "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "totpSecretEnc" TEXT,
    "totpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMPTZ(3),
    "passwordChangedAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "discountLimitUsd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "dateWindowDaysBack" INTEGER NOT NULL DEFAULT 0,
    "dateWindowDaysForward" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "roleId" UUID NOT NULL,
    "module" TEXT NOT NULL,
    "action" TEXT NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("roleId","module","action")
);

-- CreateTable
CREATE TABLE "role_field_permissions" (
    "roleId" UUID NOT NULL,
    "fieldKey" TEXT NOT NULL,

    CONSTRAINT "role_field_permissions_pkey" PRIMARY KEY ("roleId","fieldKey")
);

-- CreateTable
CREATE TABLE "admin_grants" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "capability" TEXT NOT NULL,
    "grantedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "twoFactorOk" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_attempts" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "userId" UUID,
    "ip" TEXT,
    "userAgent" TEXT,
    "success" BOOLEAN NOT NULL,
    "reason" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "key" TEXT NOT NULL,
    "userId" UUID,
    "route" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "responseStatus" INTEGER NOT NULL,
    "responseBody" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" UUID,
    "username" TEXT,
    "roleCode" TEXT,
    "action" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "descriptionAr" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "diff" JSONB,
    "ip" TEXT,
    "userAgent" TEXT,
    "requestId" TEXT,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "bodyAr" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "dedupeKey" TEXT,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backups" (
    "id" UUID NOT NULL,
    "kind" "BackupKind" NOT NULL,
    "status" "BackupStatus" NOT NULL,
    "fileName" TEXT,
    "sizeBytes" BIGINT,
    "checksumSha256" TEXT,
    "offsiteStatus" TEXT,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),
    "error" TEXT,
    "createdById" UUID,

    CONSTRAINT "backups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recycle_bin_entries" (
    "id" UUID NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "deletedById" UUID NOT NULL,
    "deletedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "restoredAt" TIMESTAMPTZ(3),
    "restoredById" UUID,
    "purgedAt" TIMESTAMPTZ(3),
    "purgedById" UUID,

    CONSTRAINT "recycle_bin_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_sequences" (
    "docType" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("docType","year")
);

-- CreateTable
CREATE TABLE "issued_documents" (
    "id" UUID NOT NULL,
    "docType" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "displayNo" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'ACTIVE',
    "cancelledReason" TEXT,
    "printCount" INTEGER NOT NULL DEFAULT 0,
    "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" UUID,

    CONSTRAINT "issued_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedById" UUID,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "exchange_rates" (
    "id" UUID NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "rate" DECIMAL(18,6) NOT NULL,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lookup_items" (
    "id" UUID NOT NULL,
    "listType" TEXT NOT NULL,
    "code" TEXT,
    "labelAr" TEXT NOT NULL,
    "labelEn" TEXT,
    "parentId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "glAccountId" UUID,
    "meta" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "lookup_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "car_statuses" (
    "id" UUID NOT NULL,
    "nameAr" TEXT NOT NULL,
    "category" "StatusCategory" NOT NULL,
    "systemKey" TEXT,
    "sortOrder" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,

    CONSTRAINT "car_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "container_status_map" (
    "containerStatusId" UUID NOT NULL,
    "carStatusId" UUID,

    CONSTRAINT "container_status_map_pkey" PRIMARY KEY ("containerStatusId")
);

-- CreateTable
CREATE TABLE "us_holidays" (
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "us_holidays_pkey" PRIMARY KEY ("date")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "customerCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone1" TEXT,
    "phone2" TEXT,
    "phone1Last4" TEXT,
    "phone2Last4" TEXT,
    "nationalId" TEXT,
    "cityId" UUID,
    "cityText" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "blockedReason" TEXT,
    "mergedIntoId" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "supplierType" "SupplierType" NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "notes" TEXT,
    "defaultCurrency" "Currency" NOT NULL DEFAULT 'USD',
    "auctionLookupId" UUID,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_accounts" (
    "id" UUID NOT NULL,
    "kind" "CashAccountKind" NOT NULL,
    "nameAr" TEXT NOT NULL,
    "currency" "Currency" NOT NULL,
    "glAccountId" UUID NOT NULL,
    "bankName" TEXT,
    "iban" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "cash_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "jobTitle" TEXT,
    "hireDate" DATE,
    "salaryAmount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "salaryCurrency" "Currency" NOT NULL DEFAULT 'LYD',
    "commissionAmount" DECIMAL(18,4),
    "commissionCurrency" "Currency",
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "containers" (
    "id" UUID NOT NULL,
    "containerNo" TEXT NOT NULL,
    "bookingNo" TEXT,
    "shippingLineSupplierId" UUID,
    "portOfLoadingId" UUID,
    "portOfArrivalId" UUID,
    "etd" DATE,
    "eta" DATE,
    "statusId" UUID NOT NULL,
    "totalShippingCost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "currency" "Currency" NOT NULL DEFAULT 'USD',
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "amountLyd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "costBusinessDate" DATE,
    "allocationMethod" "AllocationMethod" NOT NULL DEFAULT 'EQUAL',
    "carCount" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "containers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "orderNo" TEXT NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "auctionId" UUID NOT NULL,
    "lotNo" TEXT NOT NULL,
    "vin" TEXT NOT NULL,
    "vinActive" BOOLEAN NOT NULL DEFAULT true,
    "modelYear" INTEGER NOT NULL,
    "makeId" UUID,
    "modelId" UUID,
    "modelText" TEXT,
    "damageTypeId" UUID,
    "yardLocation" TEXT,
    "containerId" UUID,
    "customerId" UUID,
    "statusId" UUID NOT NULL,
    "portOfArrivalId" UUID,
    "dealCurrency" "Currency" NOT NULL DEFAULT 'USD',
    "salePrice" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "saleRateSnapshot" DECIMAL(18,6),
    "saleStatus" "SaleStatus" NOT NULL DEFAULT 'NONE',
    "saleBusinessDate" DATE,
    "salesEmployeeId" UUID,
    "customsMode" "CustomsMode" NOT NULL DEFAULT 'ESTIMATE',
    "customsRateSnapshot" DECIMAL(9,6),
    "auctionDeadlineDays" INTEGER NOT NULL,
    "kBid" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "lAuctionFees" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "mUsTowing" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "nUsTotal" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "pOceanShare" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "qCif" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "rCustoms" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "sPort" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "tLocal" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "uRepair" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "companyFinesUsd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "vTotalCost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "discountsTotal" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "wNet" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "wNetUsd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "xProfitUsd" DECIMAL(18,4),
    "yMargin" DECIMAL(12,6),
    "customerFines" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "abPaid" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "acRemaining" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "adAuctionDeadline" DATE NOT NULL,
    "currentLocationText" TEXT,
    "mainPhotoId" UUID,
    "trackingToken" TEXT NOT NULL,
    "trackingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "trackingHidePrice" BOOLEAN NOT NULL DEFAULT false,
    "trackingHideBalance" BOOLEAN NOT NULL DEFAULT false,
    "internalNotes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_cost_entries" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "costType" "CostType" NOT NULL,
    "businessDate" DATE NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" "Currency" NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL,
    "amountLyd" DECIMAL(18,4) NOT NULL,
    "settlement" "Settlement" NOT NULL DEFAULT 'PAYABLE',
    "supplierId" UUID,
    "cashAccountId" UUID,
    "description" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "order_cost_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "container_allocations" (
    "id" UUID NOT NULL,
    "containerId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "basisValue" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "manualAmount" DECIMAL(18,4),
    "amountUsd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "finesUsd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "computedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "container_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_history" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "statusId" UUID NOT NULL,
    "locationText" TEXT,
    "businessAt" TIMESTAMPTZ(3) NOT NULL,
    "userId" UUID,
    "note" TEXT,
    "visibleToCustomer" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "overrideReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "domestic_shipments" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "destinationCityId" UUID,
    "destinationText" TEXT,
    "carrierName" TEXT,
    "driverName" TEXT,
    "driverPhone" TEXT,
    "costAmount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "currency" "Currency" NOT NULL DEFAULT 'LYD',
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "amountLyd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "payer" "DomesticPayer" NOT NULL,
    "settlement" "Settlement" NOT NULL DEFAULT 'CASH',
    "supplierId" UUID,
    "cashAccountId" UUID,
    "costEntryId" UUID,
    "businessDate" DATE NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "domestic_shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "files" (
    "id" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "originalName" TEXT,
    "uploadedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photos" (
    "id" UUID NOT NULL,
    "ownerType" "PhotoOwner" NOT NULL,
    "ownerId" UUID NOT NULL,
    "stage" "PhotoStage" NOT NULL,
    "fileKey" TEXT NOT NULL,
    "thumbKey" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "visibleToCustomer" BOOLEAN NOT NULL DEFAULT false,
    "showOnContainerCars" BOOLEAN NOT NULL DEFAULT true,
    "isMain" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "caption" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "receiptNo" TEXT NOT NULL,
    "customerId" UUID NOT NULL,
    "orderId" UUID,
    "kind" "PaymentKind" NOT NULL DEFAULT 'RECEIPT',
    "businessDate" DATE NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" "Currency" NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL,
    "amountLyd" DECIMAL(18,4) NOT NULL,
    "amountInDealCurrency" DECIMAL(18,4),
    "paymentMethodId" UUID,
    "cashAccountId" UUID NOT NULL,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL,
    "amountLyd" DECIMAL(18,4) NOT NULL,
    "amountInDealCurrency" DECIMAL(18,4) NOT NULL,
    "businessDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discounts" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "kind" "DiscountKind" NOT NULL,
    "value" DECIMAL(18,6) NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "businessDate" DATE NOT NULL,
    "requestedById" UUID,
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "decisionNote" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "discounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fines" (
    "id" UUID NOT NULL,
    "orderId" UUID,
    "containerId" UUID,
    "fineTypeId" UUID NOT NULL,
    "businessDate" DATE NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" "Currency" NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL,
    "amountLyd" DECIMAL(18,4) NOT NULL,
    "chargedTo" "ChargedTo" NOT NULL,
    "status" "FineStatus" NOT NULL DEFAULT 'PENDING',
    "settlement" "Settlement" NOT NULL DEFAULT 'PAYABLE',
    "supplierId" UUID,
    "cashAccountId" UUID,
    "waivedById" UUID,
    "waiveReason" TEXT,
    "attachmentId" UUID,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "fines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "businessDate" DATE NOT NULL,
    "categoryId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" "Currency" NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL,
    "amountLyd" DECIMAL(18,4) NOT NULL,
    "cashAccountId" UUID NOT NULL,
    "attachmentId" UUID,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" UUID NOT NULL,
    "supplierId" UUID NOT NULL,
    "businessDate" DATE NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" "Currency" NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL,
    "amountLyd" DECIMAL(18,4) NOT NULL,
    "cashAccountId" UUID NOT NULL,
    "isAdvance" BOOLEAN NOT NULL DEFAULT false,
    "orderId" UUID,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_transfers" (
    "id" UUID NOT NULL,
    "kind" "TransferKind" NOT NULL,
    "fromCashAccountId" UUID NOT NULL,
    "toCashAccountId" UUID NOT NULL,
    "businessDate" DATE NOT NULL,
    "fromAmount" DECIMAL(18,4) NOT NULL,
    "toAmount" DECIMAL(18,4) NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "feeAmount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "cash_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_adjustments" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "orderId" UUID,
    "kind" "AdjustmentKind" NOT NULL,
    "businessDate" DATE NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" "Currency" NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL,
    "amountLyd" DECIMAL(18,4) NOT NULL,
    "reason" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "customer_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_merges" (
    "id" UUID NOT NULL,
    "sourceCustomerId" UUID NOT NULL,
    "targetCustomerId" UUID NOT NULL,
    "movedCounts" JSONB NOT NULL,
    "mergedById" UUID NOT NULL,
    "mergedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_merges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_transactions" (
    "id" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "kind" "EmployeeTxKind" NOT NULL,
    "businessDate" DATE NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" "Currency" NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountUsd" DECIMAL(18,4) NOT NULL,
    "amountLyd" DECIMAL(18,4) NOT NULL,
    "orderId" UUID,
    "payrollRunId" UUID,
    "cashAccountId" UUID,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "employee_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" UUID NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "status" "PayrollStatus" NOT NULL DEFAULT 'DRAFT',
    "businessDate" DATE NOT NULL,
    "postedAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_lines" (
    "id" UUID NOT NULL,
    "payrollRunId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "currency" "Currency" NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "base" DECIMAL(18,4) NOT NULL,
    "bonuses" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "advanceRecovery" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "net" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "payroll_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "isContra" BOOLEAN NOT NULL DEFAULT false,
    "parentId" UUID,
    "isPostable" BOOLEAN NOT NULL DEFAULT true,
    "subledger" "Subledger" NOT NULL DEFAULT 'NONE',
    "currency" "Currency",
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "systemKey" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" UUID NOT NULL,
    "entryNo" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT,
    "descriptionAr" TEXT NOT NULL,
    "kind" "EntryKind" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "reversesEntryId" UUID,
    "postedById" UUID,
    "postedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "accountId" UUID NOT NULL,
    "debitUsd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "creditUsd" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "currency" "Currency" NOT NULL,
    "amountOriginal" DECIMAL(18,4) NOT NULL,
    "exchangeRate" DECIMAL(18,6) NOT NULL,
    "amountLyd" DECIMAL(18,4) NOT NULL,
    "customerId" UUID,
    "supplierId" UUID,
    "orderId" UUID,
    "employeeId" UUID,
    "cashAccountId" UUID,
    "containerId" UUID,
    "memo" TEXT,

    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fiscal_periods" (
    "id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "PeriodStatus" NOT NULL DEFAULT 'OPEN',
    "closedById" UUID,
    "closedAt" TIMESTAMPTZ(3),
    "reopenLog" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "fiscal_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tracking_views" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "via" "TrackingVia" NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracking_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tracking_lookup_attempts" (
    "id" UUID NOT NULL,
    "ip" TEXT NOT NULL,
    "vin" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracking_lookup_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit_hits" (
    "id" BIGSERIAL NOT NULL,
    "bucket" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_limit_hits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "admin_grants_userId_capability_key" ON "admin_grants"("userId", "capability");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE INDEX "login_attempts_username_at_idx" ON "login_attempts"("username", "at");

-- CreateIndex
CREATE INDEX "login_attempts_ip_at_idx" ON "login_attempts"("ip", "at");

-- CreateIndex
CREATE INDEX "idempotency_keys_createdAt_idx" ON "idempotency_keys"("createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_at_idx" ON "audit_logs"("at");

-- CreateIndex
CREATE INDEX "audit_logs_userId_at_idx" ON "audit_logs"("userId", "at");

-- CreateIndex
CREATE INDEX "audit_logs_module_action_idx" ON "audit_logs"("module", "action");

-- CreateIndex
CREATE INDEX "notifications_userId_readAt_idx" ON "notifications"("userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_dedupeKey_key" ON "notifications"("userId", "dedupeKey");

-- CreateIndex
CREATE INDEX "backups_startedAt_idx" ON "backups"("startedAt");

-- CreateIndex
CREATE INDEX "recycle_bin_entries_entityType_entityId_idx" ON "recycle_bin_entries"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "issued_documents_displayNo_key" ON "issued_documents"("displayNo");

-- CreateIndex
CREATE INDEX "issued_documents_entityType_entityId_idx" ON "issued_documents"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "issued_documents_docType_year_number_key" ON "issued_documents"("docType", "year", "number");

-- CreateIndex
CREATE INDEX "exchange_rates_effectiveDate_idx" ON "exchange_rates"("effectiveDate");

-- CreateIndex
CREATE INDEX "lookup_items_listType_isActive_idx" ON "lookup_items"("listType", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "lookup_items_listType_labelAr_parentId_key" ON "lookup_items"("listType", "labelAr", "parentId");

-- CreateIndex
CREATE UNIQUE INDEX "car_statuses_systemKey_key" ON "car_statuses"("systemKey");

-- CreateIndex
CREATE UNIQUE INDEX "customers_customerCode_key" ON "customers"("customerCode");

-- CreateIndex
CREATE INDEX "customers_phone1_idx" ON "customers"("phone1");

-- CreateIndex
CREATE INDEX "customers_phone2_idx" ON "customers"("phone2");

-- CreateIndex
CREATE INDEX "customers_name_idx" ON "customers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_supplierType_name_key" ON "suppliers"("supplierType", "name");

-- CreateIndex
CREATE UNIQUE INDEX "cash_accounts_nameAr_key" ON "cash_accounts"("nameAr");

-- CreateIndex
CREATE UNIQUE INDEX "cash_accounts_glAccountId_key" ON "cash_accounts"("glAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "employees_userId_key" ON "employees"("userId");

-- CreateIndex
CREATE INDEX "containers_containerNo_idx" ON "containers"("containerNo");

-- CreateIndex
CREATE INDEX "containers_eta_idx" ON "containers"("eta");

-- CreateIndex
CREATE UNIQUE INDEX "orders_orderNo_key" ON "orders"("orderNo");

-- CreateIndex
CREATE UNIQUE INDEX "orders_trackingToken_key" ON "orders"("trackingToken");

-- CreateIndex
CREATE INDEX "orders_lotNo_idx" ON "orders"("lotNo");

-- CreateIndex
CREATE INDEX "orders_containerId_idx" ON "orders"("containerId");

-- CreateIndex
CREATE INDEX "orders_customerId_idx" ON "orders"("customerId");

-- CreateIndex
CREATE INDEX "orders_statusId_idx" ON "orders"("statusId");

-- CreateIndex
CREATE INDEX "orders_purchaseDate_idx" ON "orders"("purchaseDate");

-- CreateIndex
CREATE INDEX "orders_auctionId_idx" ON "orders"("auctionId");

-- CreateIndex
CREATE INDEX "order_cost_entries_orderId_costType_idx" ON "order_cost_entries"("orderId", "costType");

-- CreateIndex
CREATE INDEX "order_cost_entries_supplierId_idx" ON "order_cost_entries"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "container_allocations_orderId_key" ON "container_allocations"("orderId");

-- CreateIndex
CREATE INDEX "container_allocations_containerId_idx" ON "container_allocations"("containerId");

-- CreateIndex
CREATE INDEX "status_history_orderId_businessAt_idx" ON "status_history"("orderId", "businessAt");

-- CreateIndex
CREATE INDEX "domestic_shipments_orderId_idx" ON "domestic_shipments"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "files_storageKey_key" ON "files"("storageKey");

-- CreateIndex
CREATE INDEX "photos_ownerType_ownerId_idx" ON "photos"("ownerType", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "payments_receiptNo_key" ON "payments"("receiptNo");

-- CreateIndex
CREATE INDEX "payments_orderId_idx" ON "payments"("orderId");

-- CreateIndex
CREATE INDEX "payments_customerId_businessDate_idx" ON "payments"("customerId", "businessDate");

-- CreateIndex
CREATE INDEX "payment_allocations_orderId_idx" ON "payment_allocations"("orderId");

-- CreateIndex
CREATE INDEX "payment_allocations_paymentId_idx" ON "payment_allocations"("paymentId");

-- CreateIndex
CREATE INDEX "discounts_orderId_idx" ON "discounts"("orderId");

-- CreateIndex
CREATE INDEX "discounts_status_idx" ON "discounts"("status");

-- CreateIndex
CREATE INDEX "fines_orderId_idx" ON "fines"("orderId");

-- CreateIndex
CREATE INDEX "fines_containerId_idx" ON "fines"("containerId");

-- CreateIndex
CREATE INDEX "fines_status_idx" ON "fines"("status");

-- CreateIndex
CREATE INDEX "expenses_businessDate_idx" ON "expenses"("businessDate");

-- CreateIndex
CREATE INDEX "supplier_payments_supplierId_idx" ON "supplier_payments"("supplierId");

-- CreateIndex
CREATE INDEX "customer_adjustments_customerId_idx" ON "customer_adjustments"("customerId");

-- CreateIndex
CREATE INDEX "employee_transactions_employeeId_businessDate_idx" ON "employee_transactions"("employeeId", "businessDate");

-- CreateIndex
CREATE INDEX "payroll_runs_periodYear_periodMonth_idx" ON "payroll_runs"("periodYear", "periodMonth");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_lines_payrollRunId_employeeId_key" ON "payroll_lines"("payrollRunId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_code_key" ON "accounts"("code");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_systemKey_key" ON "accounts"("systemKey");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_entryNo_key" ON "journal_entries"("entryNo");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_reversesEntryId_key" ON "journal_entries"("reversesEntryId");

-- CreateIndex
CREATE INDEX "journal_entries_businessDate_idx" ON "journal_entries"("businessDate");

-- CreateIndex
CREATE INDEX "journal_entries_sourceType_sourceId_idx" ON "journal_entries"("sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "journal_lines_accountId_entryId_idx" ON "journal_lines"("accountId", "entryId");

-- CreateIndex
CREATE INDEX "journal_lines_orderId_idx" ON "journal_lines"("orderId");

-- CreateIndex
CREATE INDEX "journal_lines_customerId_idx" ON "journal_lines"("customerId");

-- CreateIndex
CREATE INDEX "journal_lines_supplierId_idx" ON "journal_lines"("supplierId");

-- CreateIndex
CREATE INDEX "journal_lines_employeeId_idx" ON "journal_lines"("employeeId");

-- CreateIndex
CREATE INDEX "journal_lines_cashAccountId_idx" ON "journal_lines"("cashAccountId");

-- CreateIndex
CREATE INDEX "journal_lines_entryId_idx" ON "journal_lines"("entryId");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_periods_year_month_key" ON "fiscal_periods"("year", "month");

-- CreateIndex
CREATE INDEX "tracking_views_orderId_at_idx" ON "tracking_views"("orderId", "at");

-- CreateIndex
CREATE INDEX "tracking_lookup_attempts_ip_at_idx" ON "tracking_lookup_attempts"("ip", "at");

-- CreateIndex
CREATE INDEX "tracking_lookup_attempts_vin_at_idx" ON "tracking_lookup_attempts"("vin", "at");

-- CreateIndex
CREATE INDEX "rate_limit_hits_bucket_at_idx" ON "rate_limit_hits"("bucket", "at");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_field_permissions" ADD CONSTRAINT "role_field_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_grants" ADD CONSTRAINT "admin_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lookup_items" ADD CONSTRAINT "lookup_items_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "lookup_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "container_status_map" ADD CONSTRAINT "container_status_map_carStatusId_fkey" FOREIGN KEY ("carStatusId") REFERENCES "car_statuses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_accounts" ADD CONSTRAINT "cash_accounts_glAccountId_fkey" FOREIGN KEY ("glAccountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "containers" ADD CONSTRAINT "containers_shippingLineSupplierId_fkey" FOREIGN KEY ("shippingLineSupplierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_containerId_fkey" FOREIGN KEY ("containerId") REFERENCES "containers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_statusId_fkey" FOREIGN KEY ("statusId") REFERENCES "car_statuses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_salesEmployeeId_fkey" FOREIGN KEY ("salesEmployeeId") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_cost_entries" ADD CONSTRAINT "order_cost_entries_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_cost_entries" ADD CONSTRAINT "order_cost_entries_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "container_allocations" ADD CONSTRAINT "container_allocations_containerId_fkey" FOREIGN KEY ("containerId") REFERENCES "containers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "container_allocations" ADD CONSTRAINT "container_allocations_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_history" ADD CONSTRAINT "status_history_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_history" ADD CONSTRAINT "status_history_statusId_fkey" FOREIGN KEY ("statusId") REFERENCES "car_statuses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domestic_shipments" ADD CONSTRAINT "domestic_shipments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discounts" ADD CONSTRAINT "discounts_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fines" ADD CONSTRAINT "fines_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fines" ADD CONSTRAINT "fines_containerId_fkey" FOREIGN KEY ("containerId") REFERENCES "containers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_adjustments" ADD CONSTRAINT "customer_adjustments_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_transactions" ADD CONSTRAINT "employee_transactions_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_reversesEntryId_fkey" FOREIGN KEY ("reversesEntryId") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracking_views" ADD CONSTRAINT "tracking_views_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

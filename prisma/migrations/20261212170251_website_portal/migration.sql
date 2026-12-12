-- T31: public website (calculator requests, market listings) and customer portal accounts

-- CreateEnum
CREATE TYPE "ExpertVerdict" AS ENUM ('GOOD', 'CAUTION', 'BAD');

-- CreateEnum
CREATE TYPE "WebRequestKind" AS ENUM ('CALCULATOR', 'FIND_CAR', 'LISTING', 'CONTACT');

-- CreateEnum
CREATE TYPE "WebRequestStatus" AS ENUM ('NEW', 'CONTACTED', 'CLOSED');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "expertNote" TEXT,
ADD COLUMN     "expertVerdict" "ExpertVerdict",
ADD COLUMN     "listedAt" TIMESTAMPTZ(3),
ADD COLUMN     "listedForSale" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "listingNote" TEXT,
ADD COLUMN     "listingPriceUsd" DECIMAL(18,4);

-- CreateTable
CREATE TABLE "customer_accounts" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "loginPhone" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "lastLoginAt" TIMESTAMPTZ(3),
    "passwordSetAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,

    CONSTRAINT "customer_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_sessions" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "web_requests" (
    "id" UUID NOT NULL,
    "requestNo" TEXT NOT NULL,
    "kind" "WebRequestKind" NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "message" TEXT,
    "payload" JSONB NOT NULL,
    "orderId" UUID,
    "status" "WebRequestStatus" NOT NULL DEFAULT 'NEW',
    "staffNote" TEXT,
    "handledById" UUID,
    "handledAt" TIMESTAMPTZ(3),
    "ip" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "web_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_accounts_customerId_key" ON "customer_accounts"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_accounts_loginPhone_key" ON "customer_accounts"("loginPhone");

-- CreateIndex
CREATE UNIQUE INDEX "customer_sessions_tokenHash_key" ON "customer_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "customer_sessions_accountId_idx" ON "customer_sessions"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "web_requests_requestNo_key" ON "web_requests"("requestNo");

-- CreateIndex
CREATE INDEX "web_requests_status_createdAt_idx" ON "web_requests"("status", "createdAt");

-- CreateIndex
CREATE INDEX "web_requests_kind_createdAt_idx" ON "web_requests"("kind", "createdAt");

-- AddForeignKey
ALTER TABLE "customer_accounts" ADD CONSTRAINT "customer_accounts_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "customer_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Market listings are read by every public page view
CREATE INDEX "orders_listed_idx" ON "orders" ("listedAt") WHERE "listedForSale" AND "deletedAt" IS NULL;

-- A website request number is never reused (same rule as other document numbers, D-10)
ALTER TABLE "web_requests" ADD CONSTRAINT "web_requests_name_len" CHECK (char_length("name") BETWEEN 2 AND 80);
ALTER TABLE "web_requests" ADD CONSTRAINT "web_requests_phone_len" CHECK (char_length("phone") BETWEEN 7 AND 20);

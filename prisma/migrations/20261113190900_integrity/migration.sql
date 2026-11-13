-- ======================================================================
-- Integrity layer: partial unique indexes, checks, triggers.
-- ======================================================================

-- VIN unique among active (not deleted, not cancelled) orders  (D-11)
CREATE UNIQUE INDEX "orders_vin_active_key" ON "orders" ("vin") WHERE "vinActive" = true AND "deletedAt" IS NULL;
-- (auction, lot) unique among active orders  (D-13)
CREATE UNIQUE INDEX "orders_auction_lot_active_key" ON "orders" ("auctionId", "lotNo") WHERE "vinActive" = true AND "deletedAt" IS NULL;
-- search by last 6 of VIN
CREATE INDEX "orders_vin_last6_idx" ON "orders" (right("vin", 6));
CREATE INDEX "customers_name_trgm_idx" ON "customers" USING gin ("name" gin_trgm_ops);
-- container number unique among non-deleted
CREATE UNIQUE INDEX "containers_no_active_key" ON "containers" ("containerNo") WHERE "deletedAt" IS NULL;
-- one exchange rate per effective date among non-deleted
CREATE UNIQUE INDEX "exchange_rates_date_active_key" ON "exchange_rates" ("effectiveDate") WHERE "deletedAt" IS NULL;

-- money sanity checks
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_one_side_chk"
  CHECK ("debitUsd" >= 0 AND "creditUsd" >= 0 AND ("debitUsd" = 0 OR "creditUsd" = 0));
ALTER TABLE "fines" ADD CONSTRAINT "fines_target_chk" CHECK ("orderId" IS NOT NULL OR "containerId" IS NOT NULL);
ALTER TABLE "fines" ADD CONSTRAINT "fines_container_company_chk" CHECK ("orderId" IS NOT NULL OR "chargedTo" = 'COMPANY');
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_chk" CHECK ("amount" > 0 AND "exchangeRate" > 0);
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_amount_chk" CHECK ("amount" > 0 AND "exchangeRate" > 0);
ALTER TABLE "order_cost_entries" ADD CONSTRAINT "cost_amount_chk" CHECK ("amount" >= 0 AND "exchangeRate" > 0);
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_rate_chk" CHECK ("rate" > 0);
ALTER TABLE "orders" ADD CONSTRAINT "orders_vin_chk" CHECK ("vin" ~ '^[A-HJ-NPR-Z0-9]{17}$');
ALTER TABLE "orders" ADD CONSTRAINT "orders_sale_price_chk" CHECK ("salePrice" >= 0);

-- ----------------------------------------------------------------------
-- Journal entries must balance (checked at COMMIT, so multi-row inserts work)
-- ----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fc_check_entry_balanced() RETURNS trigger AS $$
DECLARE
  v_entry uuid;
  v_dr numeric; v_cr numeric; v_cnt int;
BEGIN
  v_entry := COALESCE(NEW."entryId", OLD."entryId");
  SELECT COALESCE(SUM("debitUsd"),0), COALESCE(SUM("creditUsd"),0), COUNT(*)
    INTO v_dr, v_cr, v_cnt FROM "journal_lines" WHERE "entryId" = v_entry;
  IF v_cnt < 2 THEN
    RAISE EXCEPTION 'JOURNAL_UNBALANCED: entry % has fewer than 2 lines', v_entry;
  END IF;
  IF v_dr <> v_cr THEN
    RAISE EXCEPTION 'JOURNAL_UNBALANCED: entry % debit % <> credit %', v_entry, v_dr, v_cr;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "journal_lines_balanced"
  AFTER INSERT OR UPDATE OR DELETE ON "journal_lines"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION fc_check_entry_balanced();

-- Journal lines are immutable once written (corrections = reversal entries)
CREATE OR REPLACE FUNCTION fc_block_mutation() RETURNS trigger AS $$
BEGIN
  IF current_setting('fc.allow_ledger_purge', true) = 'on' THEN
    RETURN COALESCE(OLD, NEW);
  END IF;
  RAISE EXCEPTION 'IMMUTABLE: % is append-only', TG_TABLE_NAME;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "journal_lines_immutable" BEFORE UPDATE OR DELETE ON "journal_lines"
  FOR EACH ROW EXECUTE FUNCTION fc_block_mutation();

-- Journal entries: only the isActive flag (false when reversed) may change.
CREATE OR REPLACE FUNCTION fc_journal_entry_guard() RETURNS trigger AS $$
BEGIN
  IF current_setting('fc.allow_ledger_purge', true) = 'on' THEN
    RETURN COALESCE(OLD, NEW);
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE: journal_entries cannot be deleted';
  END IF;
  IF NEW."entryNo" <> OLD."entryNo" OR NEW."businessDate" <> OLD."businessDate"
     OR NEW."sourceType" <> OLD."sourceType" OR NEW."sourceId" IS DISTINCT FROM OLD."sourceId"
     OR NEW."kind" <> OLD."kind" OR NEW."reversesEntryId" IS DISTINCT FROM OLD."reversesEntryId" THEN
    RAISE EXCEPTION 'IMMUTABLE: only isActive may change on journal_entries';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "journal_entries_guard" BEFORE UPDATE OR DELETE ON "journal_entries"
  FOR EACH ROW EXECUTE FUNCTION fc_journal_entry_guard();

-- ----------------------------------------------------------------------
-- Audit log is append-only for everyone (D-25). No bypass flag.
-- ----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fc_audit_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE: audit_logs is append-only';
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_logs_no_update" BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION fc_audit_append_only();
CREATE TRIGGER "audit_logs_no_truncate" BEFORE TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION fc_audit_append_only();

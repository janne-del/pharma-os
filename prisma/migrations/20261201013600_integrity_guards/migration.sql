-- Integrity guards that Prisma schema cannot express.

-- Stock can never go negative, even under concurrent sales.
ALTER TABLE "Batch" ADD CONSTRAINT "batch_qty_nonneg" CHECK ("quantityAvailable" >= 0 AND "quantityReserved" >= 0 AND "quantityReceived" >= 0);
ALTER TABLE "SaleItem" ADD CONSTRAINT "saleitem_qty_pos" CHECK ("quantity" > 0 AND "returnedQuantity" >= 0 AND "returnedQuantity" <= "quantity");
ALTER TABLE "PurchaseOrderItem" ADD CONSTRAINT "poitem_qty" CHECK ("quantity" > 0 AND "receivedQuantity" >= 0);
ALTER TABLE "GoodsReceiptItem" ADD CONSTRAINT "gritem_qty" CHECK ("quantity" >= 0 AND "damagedQuantity" >= 0);
ALTER TABLE "ReturnItem" ADD CONSTRAINT "returnitem_qty" CHECK ("quantity" > 0);
ALTER TABLE "StockAdjustment" ADD CONSTRAINT "adj_qty" CHECK ("quantity" > 0);
ALTER TABLE "Expense" ADD CONSTRAINT "expense_amount" CHECK ("amount" > 0);
ALTER TABLE "SalePayment" ADD CONSTRAINT "salepayment_amount" CHECK ("amount" > 0);
ALTER TABLE "Medicine" ADD CONSTRAINT "medicine_prices" CHECK ("sellingPrice" >= 0 AND "purchasePrice" >= 0);

-- Only one OPEN cash session per register.
CREATE UNIQUE INDEX "cashsession_one_open_per_register" ON "CashSession" ("registerId") WHERE "status" = 'OPEN';

-- Fast medicine search (case-insensitive prefix / contains).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "medicine_name_trgm" ON "Medicine" USING gin (lower("name") gin_trgm_ops);
CREATE INDEX "medicine_generic_trgm" ON "Medicine" USING gin (lower(coalesce("genericName", '')) gin_trgm_ops);

-- Audit log is append-only: block UPDATE and DELETE at the database level.
CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();

-- Inventory movements are append-only as well.
CREATE TRIGGER inventory_movement_no_update BEFORE UPDATE OR DELETE ON "InventoryMovement"
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();

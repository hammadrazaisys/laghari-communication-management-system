-- Non-destructive Phase 2 Inventory & Stock remediation migration
-- Preserves all existing rows (NULLs remain allowed for unique nullable columns).

ALTER TABLE "StockCountSession"
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'POSTED';

ALTER TABLE "StockMovement"
  ADD COLUMN IF NOT EXISTS "reversalOfId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "StockMovement_reversalOfId_key"
  ON "StockMovement"("reversalOfId");

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryDevice_imei2_key"
  ON "InventoryDevice"("imei2");

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryDevice_serialNumber_key"
  ON "InventoryDevice"("serialNumber");

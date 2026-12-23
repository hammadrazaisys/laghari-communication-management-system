-- AlterTable
ALTER TABLE "AccountSettlement" ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "rejectedAt" TIMESTAMP(3),
ADD COLUMN     "rejectedById" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "CashHandover" ADD COLUMN     "creditLedgerEntryId" TEXT,
ADD COLUMN     "debitLedgerEntryId" TEXT,
ADD COLUMN     "denominations" JSONB,
ADD COLUMN     "rejectedAt" TIMESTAMP(3),
ADD COLUMN     "rejectedById" TEXT,
ADD COLUMN     "reversalReason" TEXT,
ADD COLUMN     "reversedAt" TIMESTAMP(3),
ADD COLUMN     "reversedById" TEXT,
ADD COLUMN     "toUserId" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX "AccountSettlement_idempotencyKey_key" ON "AccountSettlement"("idempotencyKey");

-- CreateIndex
CREATE INDEX "AccountSettlement_branchId_status_idx" ON "AccountSettlement"("branchId", "status");

-- CreateIndex
CREATE INDEX "CashHandover_branchId_status_idx" ON "CashHandover"("branchId", "status");

-- CreateIndex
CREATE INDEX "CashHandover_shiftId_idx" ON "CashHandover"("shiftId");

-- CreateIndex
CREATE INDEX "CashHandover_fromUserId_idx" ON "CashHandover"("fromUserId");

-- CreateIndex
CREATE INDEX "CashHandover_toUserId_idx" ON "CashHandover"("toUserId");

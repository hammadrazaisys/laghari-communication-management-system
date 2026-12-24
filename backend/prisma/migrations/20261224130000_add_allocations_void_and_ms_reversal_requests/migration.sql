-- Non-destructive migration:
-- 1. PaymentAccount.masterAccountId + SharedAccountAllocationTransfer
-- 2. Sale.status + SaleVoidRequest (partial unique index: one REQUESTED per sale)
-- 3. MoneyServiceReversalRequest (partial unique index: one REQUESTED per transaction)

ALTER TABLE "PaymentAccount"
ADD COLUMN IF NOT EXISTS "masterAccountId" TEXT;

CREATE INDEX IF NOT EXISTS "PaymentAccount_masterAccountId_idx"
ON "PaymentAccount"("masterAccountId");

CREATE TABLE IF NOT EXISTS "SharedAccountAllocationTransfer" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "masterAccountId" TEXT NOT NULL,
    "fromAccountId" TEXT NOT NULL,
    "toAccountId" TEXT NOT NULL,
    "fromBranchId" TEXT NOT NULL,
    "toBranchId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "idempotencyKey" TEXT,
    "actorUserId" TEXT NOT NULL,
    "debitLedgerEntryId" TEXT,
    "creditLedgerEntryId" TEXT,
    "reversedById" TEXT,
    "reversalReason" TEXT,
    "reversedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SharedAccountAllocationTransfer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SharedAccountAllocationTransfer_reference_key"
ON "SharedAccountAllocationTransfer"("reference");

CREATE UNIQUE INDEX IF NOT EXISTS "SharedAccountAllocationTransfer_idempotencyKey_key"
ON "SharedAccountAllocationTransfer"("idempotencyKey");

CREATE INDEX IF NOT EXISTS "SharedAccountAllocationTransfer_masterAccountId_createdAt_idx"
ON "SharedAccountAllocationTransfer"("masterAccountId", "createdAt");

CREATE INDEX IF NOT EXISTS "SharedAccountAllocationTransfer_fromBranchId_idx"
ON "SharedAccountAllocationTransfer"("fromBranchId");

CREATE INDEX IF NOT EXISTS "SharedAccountAllocationTransfer_toBranchId_idx"
ON "SharedAccountAllocationTransfer"("toBranchId");

ALTER TABLE "Sale"
ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'POSTED';

CREATE TABLE IF NOT EXISTS "SaleVoidRequest" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT,
    "requestedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "reviewedById" TEXT,
    "resolutionNotes" TEXT,
    "refundAccountId" TEXT,
    "idempotencyKey" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SaleVoidRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SaleVoidRequest_idempotencyKey_key"
ON "SaleVoidRequest"("idempotencyKey");

CREATE INDEX IF NOT EXISTS "SaleVoidRequest_saleId_status_idx"
ON "SaleVoidRequest"("saleId", "status");

CREATE INDEX IF NOT EXISTS "SaleVoidRequest_branchId_status_idx"
ON "SaleVoidRequest"("branchId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "SaleVoidRequest_one_pending_per_sale_idx"
ON "SaleVoidRequest"("saleId")
WHERE "status" = 'REQUESTED';

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'SaleVoidRequest_saleId_fkey'
    ) THEN
        ALTER TABLE "SaleVoidRequest"
        ADD CONSTRAINT "SaleVoidRequest_saleId_fkey"
        FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "MoneyServiceReversalRequest" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT,
    "requestedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "reviewedById" TEXT,
    "resolutionNotes" TEXT,
    "idempotencyKey" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoneyServiceReversalRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MoneyServiceReversalRequest_idempotencyKey_key"
ON "MoneyServiceReversalRequest"("idempotencyKey");

CREATE INDEX IF NOT EXISTS "MoneyServiceReversalRequest_transactionId_status_idx"
ON "MoneyServiceReversalRequest"("transactionId", "status");

CREATE INDEX IF NOT EXISTS "MoneyServiceReversalRequest_branchId_status_idx"
ON "MoneyServiceReversalRequest"("branchId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "MoneyServiceReversalRequest_one_pending_per_txn_idx"
ON "MoneyServiceReversalRequest"("transactionId")
WHERE "status" = 'REQUESTED';

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'MoneyServiceReversalRequest_transactionId_fkey'
    ) THEN
        ALTER TABLE "MoneyServiceReversalRequest"
        ADD CONSTRAINT "MoneyServiceReversalRequest_transactionId_fkey"
        FOREIGN KEY ("transactionId") REFERENCES "MoneyServiceTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

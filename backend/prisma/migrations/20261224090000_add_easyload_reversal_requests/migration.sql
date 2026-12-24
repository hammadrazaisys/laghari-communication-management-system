-- CreateTable (non-destructive, zero modifications to existing tables/rows)
CREATE TABLE "EasyLoadReversalRequest" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT,
    "requestedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "reviewedById" TEXT,
    "resolutionNotes" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EasyLoadReversalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EasyLoadReversalRequest_transactionId_status_idx" ON "EasyLoadReversalRequest"("transactionId", "status");

-- CreateIndex
CREATE INDEX "EasyLoadReversalRequest_branchId_status_idx" ON "EasyLoadReversalRequest"("branchId", "status");

-- Partial unique index: at most one active REQUESTED reversal per Easy Load transaction
CREATE UNIQUE INDEX "EasyLoadReversalRequest_one_pending_per_txn_idx"
ON "EasyLoadReversalRequest"("transactionId")
WHERE "status" = 'REQUESTED';

-- AddForeignKey
ALTER TABLE "EasyLoadReversalRequest" ADD CONSTRAINT "EasyLoadReversalRequest_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "EasyLoadTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

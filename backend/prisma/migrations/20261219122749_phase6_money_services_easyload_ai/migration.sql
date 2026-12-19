-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AccountLedgerEntryType" ADD VALUE 'MONEY_SERVICE';
ALTER TYPE "AccountLedgerEntryType" ADD VALUE 'MONEY_SERVICE_REVERSAL';
ALTER TYPE "AccountLedgerEntryType" ADD VALUE 'EASY_LOAD';

-- CreateTable
CREATE TABLE "MoneyServiceProvider" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "supportedTypes" TEXT[] DEFAULT ARRAY['SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE']::TEXT[],
    "linkedAccountId" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoneyServiceProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyServiceFeeRule" (
    "id" TEXT NOT NULL,
    "providerId" TEXT,
    "serviceType" TEXT NOT NULL,
    "feeType" TEXT NOT NULL,
    "flatAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "percentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "minFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "maxFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MoneyServiceFeeRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyServiceFeeSlab" (
    "id" TEXT NOT NULL,
    "feeRuleId" TEXT NOT NULL,
    "minAmount" DOUBLE PRECISION NOT NULL,
    "maxAmount" DOUBLE PRECISION NOT NULL,
    "feeAmount" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "MoneyServiceFeeSlab_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyServiceDraft" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT,
    "userId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "providerId" TEXT,
    "serviceType" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "principalAmount" DOUBLE PRECISION NOT NULL,
    "serviceCharge" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "commission" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cashAccountId" TEXT,
    "digitalAccountId" TEXT,
    "senderName" TEXT,
    "senderPhone" TEXT,
    "recipientName" TEXT,
    "recipientPhone" TEXT,
    "providerRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "aiExtractionId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoneyServiceDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyServiceTransaction" (
    "id" TEXT NOT NULL,
    "txnNo" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT,
    "userId" TEXT NOT NULL,
    "draftId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "providerId" TEXT,
    "providerName" TEXT NOT NULL,
    "serviceType" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "principalAmount" DOUBLE PRECISION NOT NULL,
    "serviceCharge" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "commission" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cashAccountId" TEXT,
    "digitalAccountId" TEXT,
    "senderName" TEXT,
    "senderPhone" TEXT,
    "recipientName" TEXT,
    "recipientPhone" TEXT,
    "providerRef" TEXT,
    "idempotencyKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MoneyServiceTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyServiceReversal" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "MoneyServiceReversal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EasyLoadNetwork" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "commissionRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "linkedAccountId" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EasyLoadNetwork_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EasyLoadTransaction" (
    "id" TEXT NOT NULL,
    "txnNo" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT,
    "userId" TEXT NOT NULL,
    "networkId" TEXT NOT NULL,
    "walletAccountId" TEXT NOT NULL,
    "cashAccountId" TEXT,
    "customerPhone" TEXT NOT NULL,
    "loadAmount" DOUBLE PRECISION NOT NULL,
    "customerPaid" DOUBLE PRECISION NOT NULL,
    "commission" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "providerRef" TEXT,
    "idempotencyKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EasyLoadTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIReceiptExtraction" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "extractedJson" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'EXTRACTED',
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIReceiptExtraction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIUsageLog" (
    "id" TEXT NOT NULL,
    "branchId" TEXT,
    "userId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIUsageLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MoneyServiceProvider_code_key" ON "MoneyServiceProvider"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MoneyServiceTransaction_txnNo_key" ON "MoneyServiceTransaction"("txnNo");

-- CreateIndex
CREATE UNIQUE INDEX "MoneyServiceTransaction_idempotencyKey_key" ON "MoneyServiceTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "MoneyServiceTransaction_branchId_createdAt_idx" ON "MoneyServiceTransaction"("branchId", "createdAt");

-- CreateIndex
CREATE INDEX "MoneyServiceTransaction_providerRef_idx" ON "MoneyServiceTransaction"("providerRef");

-- CreateIndex
CREATE UNIQUE INDEX "MoneyServiceReversal_transactionId_key" ON "MoneyServiceReversal"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX "EasyLoadNetwork_code_key" ON "EasyLoadNetwork"("code");

-- CreateIndex
CREATE UNIQUE INDEX "EasyLoadTransaction_txnNo_key" ON "EasyLoadTransaction"("txnNo");

-- CreateIndex
CREATE UNIQUE INDEX "EasyLoadTransaction_idempotencyKey_key" ON "EasyLoadTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "EasyLoadTransaction_branchId_createdAt_idx" ON "EasyLoadTransaction"("branchId", "createdAt");

-- AddForeignKey
ALTER TABLE "MoneyServiceFeeRule" ADD CONSTRAINT "MoneyServiceFeeRule_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "MoneyServiceProvider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyServiceFeeSlab" ADD CONSTRAINT "MoneyServiceFeeSlab_feeRuleId_fkey" FOREIGN KEY ("feeRuleId") REFERENCES "MoneyServiceFeeRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyServiceReversal" ADD CONSTRAINT "MoneyServiceReversal_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "MoneyServiceTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EasyLoadTransaction" ADD CONSTRAINT "EasyLoadTransaction_networkId_fkey" FOREIGN KEY ("networkId") REFERENCES "EasyLoadNetwork"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

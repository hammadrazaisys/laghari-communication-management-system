-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AccountLedgerEntryType" ADD VALUE 'EXPENSE';
ALTER TYPE "AccountLedgerEntryType" ADD VALUE 'EXPENSE_REVERSAL';
ALTER TYPE "AccountLedgerEntryType" ADD VALUE 'CASH_HANDOVER';

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "branchId" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "expenseNo" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT,
    "categoryId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "description" TEXT NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "paymentAccountId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseReversal" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "approvedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseReversal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftCashCount" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "countedById" TEXT NOT NULL,
    "expectedCash" DOUBLE PRECISION NOT NULL,
    "actualCash" DOUBLE PRECISION NOT NULL,
    "variance" DOUBLE PRECISION NOT NULL,
    "varianceType" TEXT NOT NULL,
    "reason" TEXT,
    "denominations" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftCashCount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftClosingSnapshot" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "closedById" TEXT NOT NULL,
    "openingCash" DOUBLE PRECISION NOT NULL,
    "posCashIn" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "customerCashIn" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cashRefundsOut" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "moneyServiceIn" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "moneyServiceOut" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "easyLoadIn" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cashExpensesOut" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "handoversOut" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "expectedCash" DOUBLE PRECISION NOT NULL,
    "actualCash" DOUBLE PRECISION NOT NULL,
    "variance" DOUBLE PRECISION NOT NULL,
    "varianceReason" TEXT,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftClosingSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashHandover" (
    "id" TEXT NOT NULL,
    "handoverNo" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "fromAccountId" TEXT NOT NULL,
    "toAccountId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "acceptedById" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "notes" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashHandover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountSettlement" (
    "id" TEXT NOT NULL,
    "settlementNo" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expectedCash" DOUBLE PRECISION NOT NULL,
    "actualCash" DOUBLE PRECISION NOT NULL,
    "variance" DOUBLE PRECISION NOT NULL,
    "submittedAmount" DOUBLE PRECISION NOT NULL,
    "acceptedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "remainingCash" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCategory_name_branchId_key" ON "ExpenseCategory"("name", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_expenseNo_key" ON "Expense"("expenseNo");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_idempotencyKey_key" ON "Expense"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Expense_branchId_createdAt_idx" ON "Expense"("branchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseReversal_expenseId_key" ON "ExpenseReversal"("expenseId");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftClosingSnapshot_shiftId_key" ON "ShiftClosingSnapshot"("shiftId");

-- CreateIndex
CREATE UNIQUE INDEX "CashHandover_handoverNo_key" ON "CashHandover"("handoverNo");

-- CreateIndex
CREATE UNIQUE INDEX "CashHandover_idempotencyKey_key" ON "CashHandover"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "AccountSettlement_settlementNo_key" ON "AccountSettlement"("settlementNo");

-- CreateIndex
CREATE UNIQUE INDEX "AccountSettlement_shiftId_key" ON "AccountSettlement"("shiftId");

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseReversal" ADD CONSTRAINT "ExpenseReversal_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

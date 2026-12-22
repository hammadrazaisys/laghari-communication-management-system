-- CreateTable
CREATE TABLE "ShiftOpeningBalance" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "systemExpectedBalance" DOUBLE PRECISION NOT NULL,
    "declaredOpeningBalance" DOUBLE PRECISION NOT NULL,
    "variance" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftOpeningBalance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShiftOpeningBalance_shiftId_accountId_key" ON "ShiftOpeningBalance"("shiftId", "accountId");

-- AddForeignKey
ALTER TABLE "ShiftOpeningBalance" ADD CONSTRAINT "ShiftOpeningBalance_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

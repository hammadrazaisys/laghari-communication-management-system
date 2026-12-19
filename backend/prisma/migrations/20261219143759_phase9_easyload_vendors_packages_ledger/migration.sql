-- CreateTable
CREATE TABLE "EasyLoadVendor" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "address" TEXT,
    "branchId" TEXT,
    "openingBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EasyLoadVendor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EasyLoadPackage" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "networkId" TEXT NOT NULL,
    "packageType" TEXT NOT NULL DEFAULT 'HYBRID',
    "faceValue" DOUBLE PRECISION NOT NULL,
    "defaultCost" DOUBLE PRECISION NOT NULL,
    "defaultSalePrice" DOUBLE PRECISION NOT NULL,
    "validityDays" INTEGER,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EasyLoadPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EasyLoadVendorPurchase" (
    "id" TEXT NOT NULL,
    "purchaseNo" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "networkId" TEXT NOT NULL,
    "walletAccountId" TEXT NOT NULL,
    "packageId" TEXT,
    "packageQuantity" INTEGER,
    "faceValue" DOUBLE PRECISION NOT NULL,
    "purchaseCost" DOUBLE PRECISION NOT NULL,
    "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "creditPayable" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "paymentAccountId" TEXT,
    "paymentStatus" TEXT NOT NULL DEFAULT 'PAID',
    "reference" TEXT,
    "notes" TEXT,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EasyLoadVendorPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EasyLoadVendorLedgerEntry" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "purchaseId" TEXT,
    "entryType" TEXT NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "debit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "credit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "runningBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "paymentAccountId" TEXT,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EasyLoadVendorLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EasyLoadVendor_code_key" ON "EasyLoadVendor"("code");

-- CreateIndex
CREATE UNIQUE INDEX "EasyLoadPackage_code_key" ON "EasyLoadPackage"("code");

-- CreateIndex
CREATE UNIQUE INDEX "EasyLoadVendorPurchase_purchaseNo_key" ON "EasyLoadVendorPurchase"("purchaseNo");

-- CreateIndex
CREATE INDEX "EasyLoadVendorPurchase_branchId_createdAt_idx" ON "EasyLoadVendorPurchase"("branchId", "createdAt");

-- CreateIndex
CREATE INDEX "EasyLoadVendorPurchase_vendorId_createdAt_idx" ON "EasyLoadVendorPurchase"("vendorId", "createdAt");

-- CreateIndex
CREATE INDEX "EasyLoadVendorLedgerEntry_vendorId_branchId_createdAt_idx" ON "EasyLoadVendorLedgerEntry"("vendorId", "branchId", "createdAt");

-- AddForeignKey
ALTER TABLE "EasyLoadPackage" ADD CONSTRAINT "EasyLoadPackage_networkId_fkey" FOREIGN KEY ("networkId") REFERENCES "EasyLoadNetwork"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EasyLoadVendorPurchase" ADD CONSTRAINT "EasyLoadVendorPurchase_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "EasyLoadVendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EasyLoadVendorPurchase" ADD CONSTRAINT "EasyLoadVendorPurchase_networkId_fkey" FOREIGN KEY ("networkId") REFERENCES "EasyLoadNetwork"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EasyLoadVendorPurchase" ADD CONSTRAINT "EasyLoadVendorPurchase_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "EasyLoadPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EasyLoadVendorLedgerEntry" ADD CONSTRAINT "EasyLoadVendorLedgerEntry_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "EasyLoadVendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EasyLoadVendorLedgerEntry" ADD CONSTRAINT "EasyLoadVendorLedgerEntry_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "EasyLoadVendorPurchase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateEnum
CREATE TYPE "EasyLoadPackageMovementType" AS ENUM ('OPENING', 'PURCHASE_IN', 'SALE_OUT', 'RETURN_OUT', 'ADJUSTMENT');

-- AlterTable (non-destructive: existing rows keep exact walletAccountId values)
ALTER TABLE "EasyLoadVendorPurchase" ALTER COLUMN "walletAccountId" DROP NOT NULL;
ALTER TABLE "EasyLoadVendorPurchase" ADD COLUMN "idempotencyKey" TEXT;

-- CreateTable
CREATE TABLE "EasyLoadPackageStock" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EasyLoadPackageStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EasyLoadPackageStockMovement" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "movementType" "EasyLoadPackageMovementType" NOT NULL,
    "quantityDelta" INTEGER NOT NULL,
    "quantityBefore" INTEGER NOT NULL,
    "quantityAfter" INTEGER NOT NULL,
    "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "referenceNo" TEXT NOT NULL,
    "sourceModule" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "notes" TEXT,
    "idempotencyKey" TEXT,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EasyLoadPackageStockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EasyLoadVendorPurchase_idempotencyKey_key" ON "EasyLoadVendorPurchase"("idempotencyKey");

-- CreateIndex
CREATE INDEX "EasyLoadPackageStock_branchId_idx" ON "EasyLoadPackageStock"("branchId");

-- CreateIndex
CREATE UNIQUE INDEX "EasyLoadPackageStock_branchId_packageId_key" ON "EasyLoadPackageStock"("branchId", "packageId");

-- CreateIndex
CREATE UNIQUE INDEX "EasyLoadPackageStockMovement_idempotencyKey_key" ON "EasyLoadPackageStockMovement"("idempotencyKey");

-- CreateIndex
CREATE INDEX "EasyLoadPackageStockMovement_branchId_packageId_createdAt_idx" ON "EasyLoadPackageStockMovement"("branchId", "packageId", "createdAt");

-- CreateIndex
CREATE INDEX "EasyLoadPackageStockMovement_referenceNo_idx" ON "EasyLoadPackageStockMovement"("referenceNo");

-- AddForeignKey
ALTER TABLE "EasyLoadPackageStock" ADD CONSTRAINT "EasyLoadPackageStock_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "EasyLoadPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EasyLoadPackageStockMovement" ADD CONSTRAINT "EasyLoadPackageStockMovement_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "EasyLoadPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

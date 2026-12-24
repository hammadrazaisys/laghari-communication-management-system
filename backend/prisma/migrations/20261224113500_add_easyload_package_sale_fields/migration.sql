-- AlterTable (non-destructive: all existing rows stay saleType = 'LOAD' with original walletAccountId)
ALTER TABLE "EasyLoadTransaction" ALTER COLUMN "walletAccountId" DROP NOT NULL;
ALTER TABLE "EasyLoadTransaction" ADD COLUMN "saleType" TEXT NOT NULL DEFAULT 'LOAD';
ALTER TABLE "EasyLoadTransaction" ADD COLUMN "stockMode" TEXT;
ALTER TABLE "EasyLoadTransaction" ADD COLUMN "packageId" TEXT;
ALTER TABLE "EasyLoadTransaction" ADD COLUMN "packageQuantity" INTEGER;
ALTER TABLE "EasyLoadTransaction" ADD COLUMN "unitCostSnapshot" DOUBLE PRECISION;
ALTER TABLE "EasyLoadTransaction" ADD COLUMN "costBasisSnapshot" DOUBLE PRECISION;
ALTER TABLE "EasyLoadTransaction" ADD COLUMN "grossMargin" DOUBLE PRECISION;

-- CreateIndex
CREATE INDEX "EasyLoadTransaction_packageId_idx" ON "EasyLoadTransaction"("packageId");

-- AddForeignKey
ALTER TABLE "EasyLoadTransaction" ADD CONSTRAINT "EasyLoadTransaction_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "EasyLoadPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

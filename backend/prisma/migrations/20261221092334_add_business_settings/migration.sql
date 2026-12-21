-- CreateTable
CREATE TABLE "BusinessSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "businessName" TEXT NOT NULL DEFAULT 'Laghari Communication',
    "tagline" TEXT DEFAULT 'Multi-Branch Telecom & Mobile Shop Management System',
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "logoUrl" TEXT,
    "primaryColor" TEXT NOT NULL DEFAULT '#F97316',
    "secondaryColor" TEXT NOT NULL DEFAULT '#EA580C',
    "receiptBusinessName" TEXT DEFAULT 'Laghari Communication',
    "receiptPhone" TEXT DEFAULT '',
    "receiptAddress" TEXT DEFAULT '',
    "receiptFooter" TEXT NOT NULL DEFAULT 'Thank you for your business!',
    "currencySymbol" TEXT NOT NULL DEFAULT 'Rs',
    "currencyCode" TEXT NOT NULL DEFAULT 'PKR',
    "supportPhone" TEXT NOT NULL DEFAULT '',
    "supportEmail" TEXT NOT NULL DEFAULT '',
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessSetting_pkey" PRIMARY KEY ("id")
);

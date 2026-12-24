import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { easyLoadAdminService } from '../services/easyLoadAdminService.js';
import { accountService } from '../services/accountService.js';

async function expectError(fn: () => Promise<unknown>, expectedStatus: number, expectedCode?: string) {
  try {
    await fn();
    assert.fail(`Expected ${expectedStatus}${expectedCode ? `:${expectedCode}` : ''} but call succeeded`);
  } catch (err: any) {
    if (err?.code === 'ERR_ASSERTION') throw err;
    assert.equal(err?.statusCode, expectedStatus, `Expected status ${expectedStatus}, got ${err?.statusCode} (${err?.code}: ${err?.message})`);
    if (expectedCode) {
      assert.equal(err?.code, expectedCode, `Expected code ${expectedCode}, got ${err?.code}`);
    }
  }
}

async function main() {
  const dbRow = await prisma.$queryRaw<Array<{ current_database: string }>>`SELECT current_database()`;
  const currentDb = dbRow[0]?.current_database || '';
  assert.ok(
    currentDb.includes('elpkg_test') && !currentDb.includes('leghari_communication_db'),
    `Safety guard: refusing to run against non-disposable DB '${currentDb}'.`
  );

  const brA = await prisma.branch.create({ data: { code: 'PK-A', name: 'Pkg Branch A', city: 'Multan', status: 'ACTIVE' } });
  const brB = await prisma.branch.create({ data: { code: 'PK-B', name: 'Pkg Branch B', city: 'Lahore', status: 'ACTIVE' } });
  const superUser = await prisma.user.create({
    data: { username: 'pk_super', fullName: 'PK Super', passwordHash: 'x', role: 'SUPER_ADMIN', status: 'ACTIVE' },
  });
  const adminA = await prisma.user.create({
    data: { username: 'pk_admin_a', fullName: 'PK Admin A', passwordHash: 'x', role: 'ADMIN', assignedBranchId: brA.id, status: 'ACTIVE' },
  });
  const adminB = await prisma.user.create({
    data: { username: 'pk_admin_b', fullName: 'PK Admin B', passwordHash: 'x', role: 'ADMIN', assignedBranchId: brB.id, status: 'ACTIVE' },
  });
  const salesA = await prisma.user.create({
    data: { username: 'pk_sales_a', fullName: 'PK Sales A', passwordHash: 'x', role: 'SALES', assignedBranchId: brA.id, status: 'ACTIVE' },
  });

  const authSuper = { userId: superUser.id, username: superUser.username, fullName: superUser.fullName, role: 'SUPER_ADMIN' as const, assignedBranchId: null, permissions: [], sessionId: 's1' };
  const authAdminA = { userId: adminA.id, username: adminA.username, fullName: adminA.fullName, role: 'ADMIN' as const, assignedBranchId: brA.id, permissions: [], sessionId: 's2' };
  const authAdminB = { userId: adminB.id, username: adminB.username, fullName: adminB.fullName, role: 'ADMIN' as const, assignedBranchId: brB.id, permissions: [], sessionId: 's3' };
  const authSalesA = { userId: salesA.id, username: salesA.username, fullName: salesA.fullName, role: 'SALES' as const, assignedBranchId: brA.id, permissions: [], sessionId: 's4' };

  const jazz = await prisma.easyLoadNetwork.create({ data: { code: 'JAZZ', name: 'Jazz', commissionRate: 0, status: 'ACTIVE' } });
  const loadWalletA = await accountService.createAccount(authSuper, {
    name: 'QA Easy Load Wallet',
    type: 'LOAD_WALLET',
    provider: 'Jazz',
    accountNumber: 'T-LOAD-800',
    branchId: brA.id,
    openingBalance: 800,
  });
  const cashA = await accountService.createAccount(authSuper, {
    name: 'Cash Till A',
    type: 'PHYSICAL_CASH',
    provider: 'Cash',
    accountNumber: 'T-CASH-50',
    branchId: brA.id,
    openingBalance: 50,
  });
  const vendorA = await easyLoadAdminService.createVendor(authAdminA, {
    code: 'V-JAZZ-PK',
    name: 'QA Jazz Load Distributor',
    phone: '03001234567',
    branchId: brA.id,
    openingBalance: 5,
  });
  const activePkg = await easyLoadAdminService.createPackage(authAdminA, {
    code: 'QA-JAZZ-WEEKLY-001',
    name: 'QA Jazz Weekly Bundle',
    networkId: jazz.id,
    packageType: 'HYBRID',
    faceValue: 100,
    defaultCost: 90,
    defaultSalePrice: 110,
    status: 'ACTIVE',
  });
  const inactivePkg = await easyLoadAdminService.createPackage(authAdminA, {
    code: 'QA-JAZZ-OLD',
    name: 'Inactive Bundle',
    networkId: jazz.id,
    packageType: 'DATA',
    faceValue: 100,
    defaultCost: 90,
    defaultSalePrice: 110,
    status: 'INACTIVE',
  });

  // 1. Exact QA Scenario: Qty 10, Unit Cost 100, Paid 0, Starting payable Rs 5, Load Wallet Rs 800
  const pur1 = await easyLoadAdminService.postVendorPurchase(authAdminA, {
    branchId: brA.id,
    vendorId: vendorA.id,
    networkId: jazz.id,
    packageId: activePkg.id,
    packageQuantity: 10,
    unitCost: 100,
    purchaseCost: 1000,
    paidAmount: 0,
    reference: 'QA-PKGPUR-001',
    idempotencyKey: 'pkg-idem-1',
  });
  assert.equal((pur1 as any).purchaseType, 'PACKAGE');
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: loadWalletA.id } })).currentBalance, 800, 'Monetary load wallet MUST stay unchanged at Rs 800');
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 1005, 'Payable must be 5 + 1000 = 1005');
  const pkgsAfter = await easyLoadAdminService.listPackages(jazz.id, authAdminA, brA.id);
  const weeklyAfter = pkgsAfter.find((p) => p.id === activePkg.id)!;
  assert.equal(weeklyAfter.availableQuantity, 10, 'Package inventory must be +10 units');
  assert.equal(weeklyAfter.reconciliation.purchasedQty, 10);
  assert.equal(await prisma.easyLoadPackageStockMovement.count({ where: { packageId: activePkg.id, movementType: 'PURCHASE_IN' } }), 1);
  assert.equal(await prisma.auditLog.count({ where: { action: 'EASY_LOAD_PACKAGE_PURCHASE_POSTED', entityId: pur1.id } }), 1);
  console.log('PASS: 1. Credit package purchase adds +10 units, payable 5->1005, load wallet unchanged at 800');

  // 2. Idempotent retry creates zero duplicates
  const dupRes = await easyLoadAdminService.postVendorPurchase(authAdminA, {
    branchId: brA.id,
    vendorId: vendorA.id,
    networkId: jazz.id,
    packageId: activePkg.id,
    packageQuantity: 10,
    unitCost: 100,
    purchaseCost: 1000,
    paidAmount: 0,
    reference: 'QA-PKGPUR-001',
    idempotencyKey: 'pkg-idem-1',
  });
  assert.equal((dupRes as any).duplicate, true);
  assert.equal(await prisma.easyLoadVendorPurchase.count({ where: { packageId: activePkg.id } }), 1);
  assert.equal(await prisma.easyLoadPackageStockMovement.count({ where: { packageId: activePkg.id } }), 1);
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 1005);
  console.log('PASS: 2. Idempotent retry produces zero duplicate purchases, movements, or payable');

  // 3. Insufficient payment balance triggers atomic rollback (stock stays 10, payable stays 1005)
  await expectError(
    () =>
      easyLoadAdminService.postVendorPurchase(authAdminA, {
        branchId: brA.id,
        vendorId: vendorA.id,
        networkId: jazz.id,
        packageId: activePkg.id,
        packageQuantity: 2,
        unitCost: 100,
        purchaseCost: 200,
        paidAmount: 200,
        paymentAccountId: cashA.id,
        idempotencyKey: 'pkg-idem-insuff',
      }),
    400,
    'INSUFFICIENT_BALANCE'
  );
  assert.equal((await prisma.easyLoadPackageStock.findUniqueOrThrow({ where: { branchId_packageId: { branchId: brA.id, packageId: activePkg.id } } })).quantity, 10);
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 1005);
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: cashA.id } })).currentBalance, 50);
  console.log('PASS: 3. Insufficient payment balance atomically rolls back stock, payable, and cash');

  // 4. Invalid quantity, inactive package, negative stock guard
  await expectError(
    () =>
      easyLoadAdminService.postVendorPurchase(authAdminA, {
        branchId: brA.id,
        vendorId: vendorA.id,
        networkId: jazz.id,
        packageId: activePkg.id,
        packageQuantity: 0,
        unitCost: 100,
        purchaseCost: 100,
        paidAmount: 0,
      }),
    400,
    'INVALID_QUANTITY'
  );
  await expectError(
    () =>
      easyLoadAdminService.postVendorPurchase(authAdminA, {
        branchId: brA.id,
        vendorId: vendorA.id,
        networkId: jazz.id,
        packageId: inactivePkg.id,
        packageQuantity: 1,
        unitCost: 90,
        purchaseCost: 90,
        paidAmount: 0,
      }),
    400,
    'INACTIVE_PACKAGE'
  );
  await expectError(
    () =>
      prisma.$transaction((tx) =>
        easyLoadAdminService.postPackageStockMovementTx(tx, {
          branchId: brA.id,
          packageId: activePkg.id,
          movementType: 'SALE_OUT',
          quantityDelta: -999,
          referenceNo: 'TEST-NEG',
          sourceModule: 'TEST',
          sourceId: 'TEST-NEG',
          actorUserId: adminA.id,
        })
      ),
    400,
    'INSUFFICIENT_PACKAGE_STOCK'
  );
  console.log('PASS: 4. Invalid qty, inactive package, and negative stock all rejected cleanly');

  // 5. RBAC & branch isolation
  await expectError(
    () =>
      easyLoadAdminService.postVendorPurchase(authSalesA, {
        branchId: brA.id,
        vendorId: vendorA.id,
        networkId: jazz.id,
        packageId: activePkg.id,
        packageQuantity: 1,
        unitCost: 100,
        purchaseCost: 100,
        paidAmount: 0,
      }),
    403,
    'FORBIDDEN'
  );
  await expectError(
    () =>
      easyLoadAdminService.postVendorPurchase(authAdminB, {
        branchId: brA.id,
        vendorId: vendorA.id,
        networkId: jazz.id,
        packageId: activePkg.id,
        packageQuantity: 1,
        unitCost: 100,
        purchaseCost: 100,
        paidAmount: 0,
      }),
    403
  );
  const brBPackages = await easyLoadAdminService.listPackages(jazz.id, authAdminB, brB.id);
  assert.equal(brBPackages.find((p) => p.id === activePkg.id)?.availableQuantity, 0, 'Branch B must not see Branch A stock');
  console.log('PASS: 5. RBAC and branch isolation enforced for sales, cross-branch admin, and stock reads');

  // 6. Standard LOAD purchase still credits monetary LOAD_WALLET normally
  await easyLoadAdminService.postVendorPurchase(authAdminA, {
    branchId: brA.id,
    vendorId: vendorA.id,
    networkId: jazz.id,
    walletAccountId: loadWalletA.id,
    faceValue: 200,
    purchaseCost: 195,
    paidAmount: 0,
    idempotencyKey: 'load-idem-1',
  });
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: loadWalletA.id } })).currentBalance, 1000, 'Load purchase credits monetary wallet 800->1000');
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 1200, 'Payable 1005+195=1200');
  const purchasesList = await easyLoadAdminService.listPurchases(authAdminA, brA.id);
  assert.equal(purchasesList.filter((p) => p.purchaseType === 'PACKAGE').length, 1);
  assert.equal(purchasesList.filter((p) => p.purchaseType === 'LOAD').length, 1);
  console.log('PASS: 6. Load purchase preserves monetary wallet credit & listPurchases distinguishes PACKAGE vs LOAD');

  await prisma.$disconnect();
  console.log('ALL 6 PACKAGE INVENTORY & PURCHASE DISPOSABLE-DB TESTS PASSED!');
}

main().catch(async (err) => {
  console.error('TEST FAILED:', err);
  await prisma.$disconnect();
  process.exit(1);
});

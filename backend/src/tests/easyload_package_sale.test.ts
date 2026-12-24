import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { easyLoadAdminService } from '../services/easyLoadAdminService.js';
import { moneyServiceEngine } from '../services/moneyServiceEngine.js';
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
    currentDb.includes('elpkgsale_test') && !currentDb.includes('leghari_communication_db'),
    `Safety guard: refusing to run against non-disposable DB '${currentDb}'.`
  );

  const brA = await prisma.branch.create({ data: { code: 'PS-A', name: 'PkgSale Branch A', city: 'Multan', status: 'ACTIVE' } });
  const brB = await prisma.branch.create({ data: { code: 'PS-B', name: 'PkgSale Branch B', city: 'Lahore', status: 'ACTIVE' } });
  const superUser = await prisma.user.create({
    data: { username: 'ps_super', fullName: 'PS Super', passwordHash: 'x', role: 'SUPER_ADMIN', status: 'ACTIVE' },
  });
  const adminA = await prisma.user.create({
    data: { username: 'ps_admin_a', fullName: 'PS Admin A', passwordHash: 'x', role: 'ADMIN', assignedBranchId: brA.id, status: 'ACTIVE' },
  });
  const salesA = await prisma.user.create({
    data: { username: 'ps_sales_a', fullName: 'PS Sales A', passwordHash: 'x', role: 'SALES', assignedBranchId: brA.id, status: 'ACTIVE' },
  });
  const salesB = await prisma.user.create({
    data: { username: 'ps_sales_b', fullName: 'PS Sales B', passwordHash: 'x', role: 'SALES', assignedBranchId: brB.id, status: 'ACTIVE' },
  });

  const authSuper = { userId: superUser.id, username: superUser.username, fullName: superUser.fullName, role: 'SUPER_ADMIN' as const, assignedBranchId: null, permissions: [], sessionId: 's1' };
  const authAdminA = { userId: adminA.id, username: adminA.username, fullName: adminA.fullName, role: 'ADMIN' as const, assignedBranchId: brA.id, permissions: [], sessionId: 's2' };
  const authSalesA = { userId: salesA.id, username: salesA.username, fullName: salesA.fullName, role: 'SALES' as const, assignedBranchId: brA.id, permissions: [], sessionId: 's3' };
  const authSalesB = { userId: salesB.id, username: salesB.username, fullName: salesB.fullName, role: 'SALES' as const, assignedBranchId: brB.id, permissions: [], sessionId: 's4' };

  const shiftA = await prisma.shift.create({
    data: { shiftNo: 'SHF-PS-1', branchId: brA.id, userId: salesA.id, counterName: 'C1', status: 'ACTIVE', openingCash: 900 },
  });

  const jazz = await prisma.easyLoadNetwork.create({ data: { code: 'JAZZ', name: 'Jazz', commissionRate: 0, status: 'ACTIVE' } });
  const loadWalletA = await accountService.createAccount(authSuper, {
    name: 'QA Easy Load Wallet',
    type: 'LOAD_WALLET',
    provider: 'Jazz',
    accountNumber: 'T-LOAD-800',
    branchId: brA.id,
    openingBalance: 800,
    assignedUserIds: [salesA.id],
  });
  const tillA = await accountService.createAccount(authSuper, {
    name: 'QA Sales Counter Cash Till',
    type: 'PHYSICAL_CASH',
    provider: 'Cash',
    accountNumber: 'T-TILL-900',
    branchId: brA.id,
    openingBalance: 900,
    assignedUserIds: [salesA.id],
  });
  const vendorA = await easyLoadAdminService.createVendor(authAdminA, {
    code: 'V-PS-1',
    name: 'QA Jazz Load Distributor',
    phone: '03001234567',
    branchId: brA.id,
    openingBalance: 5,
  });

  // Master defaultCost=90, actual purchased cost=100 (matches QA baseline!)
  const stockedPkg = await easyLoadAdminService.createPackage(authAdminA, {
    code: 'QA-JAZZ-WEEKLY-001',
    name: 'QA Jazz Weekly Bundle',
    networkId: jazz.id,
    packageType: 'HYBRID',
    faceValue: 100,
    defaultCost: 90,
    defaultSalePrice: 110,
    status: 'ACTIVE',
  });
  const onDemandPkg = await easyLoadAdminService.createPackage(authAdminA, {
    code: 'JAZZ-ONDEMAND',
    name: 'On Demand Bundle',
    networkId: jazz.id,
    packageType: 'DATA',
    faceValue: 100,
    defaultCost: 100,
    defaultSalePrice: 110,
    status: 'ACTIVE',
  });

  // Purchase 10 units @ Rs 100/unit on credit (payable 5 -> 1005)
  await easyLoadAdminService.postVendorPurchase(authAdminA, {
    branchId: brA.id,
    vendorId: vendorA.id,
    networkId: jazz.id,
    packageId: stockedPkg.id,
    packageQuantity: 10,
    unitCost: 100,
    purchaseCost: 1000,
    paidAmount: 0,
    idempotencyKey: 'ps-pur-1',
  });

  // Verify listPackages exposes UNIT_STOCK & actualUnitCost=100 (NOT defaultCost=90)
  const listed = await easyLoadAdminService.listPackages(jazz.id, authSalesA, brA.id);
  const sPkg = listed.find((p) => p.id === stockedPkg.id)!;
  const oPkg = listed.find((p) => p.id === onDemandPkg.id)!;
  assert.equal(sPkg.stockMode, 'UNIT_STOCK');
  assert.equal(sPkg.availableQuantity, 10);
  assert.equal(sPkg.actualUnitCost, 100, 'Must expose actual purchase cost 100, not defaultCost 90');
  assert.equal(oPkg.stockMode, 'PROVIDER_LOAD');
  assert.equal(oPkg.hasStockHistory, false);
  console.log('PASS: 1. listPackages exposes UNIT_STOCK with actualUnitCost=100 and keeps on-demand package as PROVIDER_LOAD');

  // 2. Exact QA Scenario: sell 1 unit of QA Jazz Weekly Bundle for Rs 110
  const sale1 = await moneyServiceEngine.postEasyLoad(authSalesA, {
    branchId: brA.id,
    shiftId: shiftA.id,
    networkId: jazz.id,
    saleType: 'PACKAGE',
    stockMode: 'UNIT_STOCK',
    packageId: stockedPkg.id,
    packageQuantity: 1,
    cashAccountId: tillA.id,
    customerPhone: '03001234567',
    customerPaid: 110,
    idempotencyKey: 'ps-sale-1',
  });
  assert.equal(sale1.saleType, 'PACKAGE');
  assert.equal(sale1.stockMode, 'UNIT_STOCK');
  assert.equal(sale1.walletAccountId, null);
  assert.equal(sale1.costBasisSnapshot, 100, 'COGS must be Rs 100 (actual purchase cost)');
  assert.equal(sale1.grossMargin, 10, 'Gross margin must be Rs 10 (110 - 100)');
  assert.equal((await prisma.easyLoadPackageStock.findUniqueOrThrow({ where: { branchId_packageId: { branchId: brA.id, packageId: stockedPkg.id } } })).quantity, 9);
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: loadWalletA.id } })).currentBalance, 800, 'Load wallet unchanged at 800');
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } })).currentBalance, 1010, 'Cash till 900 -> 1010');
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 1005, 'Vendor payable unchanged at 1005');
  assert.equal(await prisma.easyLoadPackageStockMovement.count({ where: { packageId: stockedPkg.id, movementType: 'SALE_OUT' } }), 1);
  console.log('PASS: 2. Stock-backed package sale: stock 10->9, wallet 800->800, till 900->1010, COGS=100, margin=10, payable=1005');

  // 3. Idempotent retry creates zero duplicate stock/cash deductions
  const dup = await moneyServiceEngine.postEasyLoad(authSalesA, {
    branchId: brA.id,
    shiftId: shiftA.id,
    networkId: jazz.id,
    saleType: 'PACKAGE',
    stockMode: 'UNIT_STOCK',
    packageId: stockedPkg.id,
    packageQuantity: 1,
    cashAccountId: tillA.id,
    customerPhone: '03001234567',
    customerPaid: 110,
    idempotencyKey: 'ps-sale-1',
  });
  assert.equal(dup.id, sale1.id);
  assert.equal((await prisma.easyLoadPackageStock.findUniqueOrThrow({ where: { branchId_packageId: { branchId: brA.id, packageId: stockedPkg.id } } })).quantity, 9);
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } })).currentBalance, 1010);
  console.log('PASS: 3. Idempotent retry creates zero duplicate stock deductions or cash credits');

  // 4. Out-of-stock unit-stock package strictly fails (NEVER falls back to monetary wallet!)
  await expectError(
    () =>
      moneyServiceEngine.postEasyLoad(authSalesA, {
        branchId: brA.id,
        shiftId: shiftA.id,
        networkId: jazz.id,
        saleType: 'PACKAGE',
        packageId: stockedPkg.id,
        packageQuantity: 99,
        walletAccountId: loadWalletA.id,
        cashAccountId: tillA.id,
        customerPhone: '03001234567',
        customerPaid: 9900,
      }),
    400,
    'INSUFFICIENT_PACKAGE_STOCK'
  );
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: loadWalletA.id } })).currentBalance, 800);
  assert.equal((await prisma.easyLoadPackageStock.findUniqueOrThrow({ where: { branchId_packageId: { branchId: brA.id, packageId: stockedPkg.id } } })).quantity, 9);
  console.log('PASS: 4. Insufficient unit stock rejected (400) — never falls back to monetary wallet');

  // 5. Cross-branch / unauthorized shift rejected
  await expectError(
    () =>
      moneyServiceEngine.postEasyLoad(authSalesB, {
        branchId: brA.id,
        shiftId: shiftA.id,
        networkId: jazz.id,
        packageId: stockedPkg.id,
        packageQuantity: 1,
        cashAccountId: tillA.id,
        customerPhone: '03001234567',
        customerPaid: 110,
      }),
    403
  );
  console.log('PASS: 5. Cross-branch sale rejected (403)');

  // 6. On-demand LOAD / PROVIDER_LOAD package sale still debits monetary wallet
  await moneyServiceEngine.postEasyLoad(authSalesA, {
    branchId: brA.id,
    shiftId: shiftA.id,
    networkId: jazz.id,
    saleType: 'PACKAGE',
    packageId: onDemandPkg.id,
    packageQuantity: 1,
    walletAccountId: loadWalletA.id,
    cashAccountId: tillA.id,
    customerPhone: '03001234567',
    loadAmount: 100,
    customerPaid: 110,
    idempotencyKey: 'ps-ondemand-1',
  });
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: loadWalletA.id } })).currentBalance, 700, 'On-demand package debits wallet 800->700');
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } })).currentBalance, 1120, 'Till 1010->1120');
  console.log('PASS: 6. On-demand provider-load package preserves monetary wallet debit');

  // 7. Reversing unit-stock package sale restores unit stock (9->10) & refunds till (1120->1010), wallet stays 700!
  await easyLoadAdminService.reverseEasyLoad(authAdminA, {
    transactionId: sale1.id,
    branchId: brA.id,
    reason: 'QA reversal test',
  });
  assert.equal((await prisma.easyLoadPackageStock.findUniqueOrThrow({ where: { branchId_packageId: { branchId: brA.id, packageId: stockedPkg.id } } })).quantity, 10, 'Stock restored 9->10');
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } })).currentBalance, 1010, 'Till refunded 1120->1010');
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: loadWalletA.id } })).currentBalance, 700, 'Monetary load wallet NOT credited by unit-stock reversal');
  console.log('PASS: 7. Reversing unit-stock package sale restores unit stock & refunds till without crediting load wallet');

  await prisma.$disconnect();
  console.log('ALL 7 PACKAGE SALE DISPOSABLE-DB TESTS PASSED!');
}

main().catch(async (err) => {
  console.error('TEST FAILED:', err);
  await prisma.$disconnect();
  process.exit(1);
});

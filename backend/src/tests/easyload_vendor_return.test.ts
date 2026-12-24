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
    currentDb.includes('elvr_test') && !currentDb.includes('leghari_communication_db'),
    `Safety guard: refusing to run against non-disposable DB '${currentDb}'.`
  );

  const brA = await prisma.branch.create({ data: { code: 'VR-A', name: 'Return Branch A', city: 'Multan', status: 'ACTIVE' } });
  const brB = await prisma.branch.create({ data: { code: 'VR-B', name: 'Return Branch B', city: 'Lahore', status: 'ACTIVE' } });
  const superUser = await prisma.user.create({
    data: { username: 'vr_super', fullName: 'VR Super', passwordHash: 'x', role: 'SUPER_ADMIN', status: 'ACTIVE' },
  });
  const adminA = await prisma.user.create({
    data: { username: 'vr_admin_a', fullName: 'VR Admin A', passwordHash: 'x', role: 'ADMIN', assignedBranchId: brA.id, status: 'ACTIVE' },
  });
  const adminB = await prisma.user.create({
    data: { username: 'vr_admin_b', fullName: 'VR Admin B', passwordHash: 'x', role: 'ADMIN', assignedBranchId: brB.id, status: 'ACTIVE' },
  });
  const salesA = await prisma.user.create({
    data: { username: 'vr_sales_a', fullName: 'VR Sales A', passwordHash: 'x', role: 'SALES', assignedBranchId: brA.id, status: 'ACTIVE' },
  });

  const authSuper = { userId: superUser.id, username: superUser.username, fullName: superUser.fullName, role: 'SUPER_ADMIN' as const, assignedBranchId: null, permissions: [], sessionId: 's1' };
  const authAdminA = { userId: adminA.id, username: adminA.username, fullName: adminA.fullName, role: 'ADMIN' as const, assignedBranchId: brA.id, permissions: [], sessionId: 's2' };
  const authAdminB = { userId: adminB.id, username: adminB.username, fullName: adminB.fullName, role: 'ADMIN' as const, assignedBranchId: brB.id, permissions: [], sessionId: 's3' };
  const authSalesA = { userId: salesA.id, username: salesA.username, fullName: salesA.fullName, role: 'SALES' as const, assignedBranchId: brA.id, permissions: [], sessionId: 's4' };

  const jazz = await prisma.easyLoadNetwork.create({ data: { code: 'JAZZ', name: 'Jazz', commissionRate: 0, status: 'ACTIVE' } });
  const walletA = await accountService.createAccount(authSuper, {
    name: 'Branch A Load Wallet',
    type: 'LOAD_WALLET',
    provider: 'Jazz',
    accountNumber: 'LA-1',
    branchId: brA.id,
    openingBalance: 0,
  });
  const cashA = await accountService.createAccount(authSuper, {
    name: 'Branch A Cash Till',
    type: 'PHYSICAL_CASH',
    provider: 'Cash',
    accountNumber: 'CA-1',
    branchId: brA.id,
    openingBalance: 500,
  });
  const walletB = await accountService.createAccount(authSuper, {
    name: 'Branch B Load Wallet',
    type: 'LOAD_WALLET',
    provider: 'Jazz',
    accountNumber: 'LB-1',
    branchId: brB.id,
    openingBalance: 1000,
  });

  const vendorA = await easyLoadAdminService.createVendor(authAdminA, {
    code: 'V-JAZZ-A',
    name: 'Test Jazz Vendor',
    phone: '03001234567',
    branchId: brA.id,
    openingBalance: 0,
  });

  // Credit purchase: face Rs 300, cost Rs 290 (payable = 290, load wallet = 300)
  await easyLoadAdminService.postVendorPurchase(authAdminA, {
    branchId: brA.id,
    vendorId: vendorA.id,
    networkId: jazz.id,
    walletAccountId: walletA.id,
    faceValue: 300,
    purchaseCost: 290,
    paidAmount: 0,
  });

  // 1. Valid return (face == credit == 100)
  await easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
    branchId: brA.id,
    walletAccountId: walletA.id,
    networkId: jazz.id,
    faceValue: 100,
    creditAmount: 100,
    reason: 'Valid return 1',
    reference: 'VR-REF-1',
    idempotencyKey: 'vr-idem-1',
  });
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: walletA.id } })).currentBalance, 200);
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 190);
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: cashA.id } })).currentBalance, 500, 'Cash untouched');
  console.log('PASS: 1. Valid return reduces load wallet (300->200) and payable (290->190); Cash untouched');

  // 2. Partial cost-based credit return (face Rs 100, vendor credit Rs 95)
  await easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
    branchId: brA.id,
    walletAccountId: walletA.id,
    networkId: jazz.id,
    faceValue: 100,
    creditAmount: 95,
    reason: 'Discounted cost return',
    reference: 'VR-REF-2',
    idempotencyKey: 'vr-idem-2',
  });
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: walletA.id } })).currentBalance, 100, 'Wallet reduced by face 100');
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 95, 'Payable reduced by cost 95');
  console.log('PASS: 2. Cost-based return distinguishes face value (100) from credit amount (95)');

  // 3. Insufficient load balance (wallet=100, return face=150) + atomic rollback
  await expectError(
    () =>
      easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
        branchId: brA.id,
        walletAccountId: walletA.id,
        faceValue: 150,
        creditAmount: 50,
        reason: 'Too much load',
      }),
    400,
    'INSUFFICIENT_LOAD_BALANCE'
  );
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: walletA.id } })).currentBalance, 100);
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 95);
  console.log('PASS: 3. Insufficient load rejected (400) with atomic rollback');

  // 4. Exceeds vendor payable (payable=95, credit=100) + atomic rollback
  await expectError(
    () =>
      easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
        branchId: brA.id,
        walletAccountId: walletA.id,
        faceValue: 100,
        creditAmount: 100,
        reason: 'Exceeds payable',
      }),
    400,
    'EXCEEDS_VENDOR_PAYABLE'
  );
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: walletA.id } })).currentBalance, 100);
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 95);
  console.log('PASS: 4. Exceeding vendor payable rejected (400) — no negative payable created');

  // 5. Rejects non-LOAD_WALLET (PHYSICAL_CASH)
  await expectError(
    () =>
      easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
        branchId: brA.id,
        walletAccountId: cashA.id,
        faceValue: 10,
        creditAmount: 10,
        reason: 'Wrong wallet type',
      }),
    400,
    'INVALID_ACCOUNT_TYPE'
  );
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: cashA.id } })).currentBalance, 500);
  console.log('PASS: 5. Non-LOAD_WALLET account rejected (400 INVALID_ACCOUNT_TYPE)');

  // 6. Idempotency replay & duplicate reference & concurrent race
  await easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
    branchId: brA.id,
    walletAccountId: walletA.id,
    faceValue: 100,
    creditAmount: 100,
    reason: 'Retry same idem key',
    reference: 'VR-REF-1',
    idempotencyKey: 'vr-idem-1',
  });
  await expectError(
    () =>
      easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
        branchId: brA.id,
        walletAccountId: walletA.id,
        faceValue: 10,
        creditAmount: 10,
        reason: 'Dup ref',
        reference: 'VR-REF-1',
      }),
    409,
    'DUPLICATE_REFERENCE'
  );
  const race = await Promise.allSettled([
    easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
      branchId: brA.id,
      walletAccountId: walletA.id,
      faceValue: 60,
      creditAmount: 60,
      reason: 'Race 1',
      reference: 'VR-RACE-1',
    }),
    easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
      branchId: brA.id,
      walletAccountId: walletA.id,
      faceValue: 60,
      creditAmount: 60,
      reason: 'Race 2',
      reference: 'VR-RACE-2',
    }),
  ]);
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1, 'Only one concurrent return fits inside Rs 100 / Rs 95');
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: walletA.id } })).currentBalance, 40);
  assert.equal((await easyLoadAdminService.getVendorLedger(authAdminA, vendorA.id, brA.id)).summary.closingPayable, 35);
  console.log('PASS: 6. Idempotency replay, duplicate ref (409), and concurrent race all prevented extra postings');

  // 7. RBAC & branch isolation
  await expectError(
    () =>
      easyLoadAdminService.postVendorReturn(authSalesA, vendorA.id, {
        branchId: brA.id,
        walletAccountId: walletA.id,
        faceValue: 10,
        creditAmount: 10,
        reason: 'Sales attempt',
      }),
    403,
    'FORBIDDEN'
  );
  await expectError(
    () =>
      easyLoadAdminService.postVendorReturn(authAdminB, vendorA.id, {
        branchId: brA.id,
        walletAccountId: walletA.id,
        faceValue: 10,
        creditAmount: 10,
        reason: 'Cross branch admin',
      }),
    403
  );
  await expectError(
    () =>
      easyLoadAdminService.postVendorReturn(authAdminA, vendorA.id, {
        branchId: brA.id,
        walletAccountId: walletB.id,
        faceValue: 10,
        creditAmount: 10,
        reason: 'Cross branch wallet',
      }),
    403,
    'CROSS_BRANCH_FORBIDDEN'
  );
  console.log('PASS: 7. RBAC and branch isolation enforced for sales, cross-branch admin, and cross-branch wallet');

  await prisma.$disconnect();
  console.log('ALL 7 VENDOR RETURN DISPOSABLE-DB TESTS PASSED!');
}

main().catch(async (err) => {
  console.error('TEST FAILED:', err);
  await prisma.$disconnect();
  process.exit(1);
});

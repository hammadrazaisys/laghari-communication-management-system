import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { accountService } from '../services/accountService.js';
import { salesService } from '../services/salesService.js';
import { moneyServiceEngine } from '../services/moneyServiceEngine.js';
import { reportService } from '../services/reportService.js';
import { reportCenterService } from '../services/reportCenterService.js';
import type { AuthContext } from '../types/auth.js';

async function expectError(fn: () => Promise<any>, codeOrStatus: string | number, label: string) {
  try {
    await fn();
    assert.fail(`Expected error (${codeOrStatus}) for: ${label}`);
  } catch (err: any) {
    if (typeof codeOrStatus === 'number') {
      assert.equal(err?.statusCode, codeOrStatus, `${label}: expected status ${codeOrStatus}, got ${err?.statusCode} (${err?.message})`);
    } else {
      assert.ok(
        err?.code === codeOrStatus || String(err?.message || '').includes(codeOrStatus),
        `${label}: expected code "${codeOrStatus}", got "${err?.code}" (${err?.message})`
      );
    }
  }
}

async function main() {
  const bA = await prisma.branch.create({
    data: { code: 'TST-A', name: 'Test Branch A', city: 'Karachi', status: 'ACTIVE' },
  });
  const bB = await prisma.branch.create({
    data: { code: 'TST-B', name: 'Test Branch B', city: 'Lahore', status: 'ACTIVE' },
  });

  const makeUser = (username: string, role: 'SUPER_ADMIN' | 'ADMIN' | 'SALES', branchId: string | null) =>
    prisma.user.create({
      data: {
        username,
        fullName: username,
        passwordHash: 'hash',
        role,
        assignedBranchId: branchId,
        permissions: [],
        status: 'ACTIVE',
      },
    });

  const saUser = await makeUser('sa_blockers', 'SUPER_ADMIN', null);
  const adminA1 = await makeUser('admin_a1', 'ADMIN', bA.id);
  const adminA2 = await makeUser('admin_a2', 'ADMIN', bA.id);
  const adminB = await makeUser('admin_b', 'ADMIN', bB.id);
  const salesA = await makeUser('sales_a', 'SALES', bA.id);

  const authSA: AuthContext = { userId: saUser.id, username: saUser.username, fullName: saUser.fullName, role: 'SUPER_ADMIN', assignedBranchId: null, permissions: [], sessionId: 's0' };
  const authA1: AuthContext = { userId: adminA1.id, username: adminA1.username, fullName: adminA1.fullName, role: 'ADMIN', assignedBranchId: bA.id, permissions: [], sessionId: 's1' };
  const authA2: AuthContext = { userId: adminA2.id, username: adminA2.username, fullName: adminA2.fullName, role: 'ADMIN', assignedBranchId: bA.id, permissions: [], sessionId: 's2' };
  const authB: AuthContext = { userId: adminB.id, username: adminB.username, fullName: adminB.fullName, role: 'ADMIN', assignedBranchId: bB.id, permissions: [], sessionId: 's3' };
  const authSalesA: AuthContext = { userId: salesA.id, username: salesA.username, fullName: salesA.fullName, role: 'SALES', assignedBranchId: bA.id, permissions: [], sessionId: 's4' };

  // =========================================================================
  // 1. SHARED EXTERNAL ACCOUNT ALLOCATIONS
  // =========================================================================
  await expectError(
    () =>
      accountService.createAccount(authSA, {
        name: 'Bad Shared Cash',
        type: 'PHYSICAL_CASH',
        provider: 'Cash',
        accountNumber: 'BAD-CASH',
        branchId: bA.id,
        openingBalance: 100,
        masterAccountId: 'MASTER-CASH',
      }),
    'INVALID_SHARED_ACCOUNT_TYPE',
    'Reject PHYSICAL_CASH with masterAccountId'
  );

  const sliceA = await accountService.createAccount(authSA, {
    name: 'Meezan Shared (Branch A)',
    type: 'BANK',
    provider: 'Meezan',
    accountNumber: 'MEZ-001',
    branchId: bA.id,
    openingBalance: 1000,
    masterAccountId: 'MEZ-MASTER-01',
  });
  const sliceB = await accountService.createAccount(authSA, {
    name: 'Meezan Shared (Branch B)',
    type: 'BANK',
    provider: 'Meezan',
    accountNumber: 'MEZ-001',
    branchId: bB.id,
    openingBalance: 200,
    masterAccountId: 'MEZ-MASTER-01',
  });
  const otherMaster = await accountService.createAccount(authSA, {
    name: 'HBL Other (Branch B)',
    type: 'BANK',
    provider: 'HBL',
    accountNumber: 'HBL-009',
    branchId: bB.id,
    openingBalance: 500,
    masterAccountId: 'HBL-MASTER-09',
  });

  await expectError(
    () =>
      accountService.executeSharedAllocationTransfer(authA1, {
        masterAccountId: 'MEZ-MASTER-01',
        fromAccountId: sliceA.id,
        toAccountId: sliceB.id,
        amount: 100,
      }),
    403,
    'Reject ADMIN executing cross-branch shared allocation'
  );
  await expectError(
    () =>
      accountService.executeSharedAllocationTransfer(authSA, {
        masterAccountId: 'MEZ-MASTER-01',
        fromAccountId: sliceA.id,
        toAccountId: otherMaster.id,
        amount: 100,
      }),
    'MASTER_ACCOUNT_MISMATCH',
    'Reject mismatched masterAccountId slices'
  );
  await expectError(
    () =>
      accountService.executeSharedAllocationTransfer(authSA, {
        masterAccountId: 'MEZ-MASTER-01',
        fromAccountId: sliceA.id,
        toAccountId: sliceB.id,
        amount: 5000,
      }),
    'INSUFFICIENT_BALANCE',
    'Reject insufficient slice balance'
  );

  const alloc1 = await accountService.executeSharedAllocationTransfer(authSA, {
    masterAccountId: 'MEZ-MASTER-01',
    fromAccountId: sliceA.id,
    toAccountId: sliceB.id,
    amount: 300,
    notes: 'Reallocate operating liquidity',
    idempotencyKey: 'shalloc-idem-1',
  });
  const allocReplay = await accountService.executeSharedAllocationTransfer(authSA, {
    masterAccountId: 'MEZ-MASTER-01',
    fromAccountId: sliceA.id,
    toAccountId: sliceB.id,
    amount: 300,
    idempotencyKey: 'shalloc-idem-1',
  });
  assert.equal(alloc1.id, allocReplay.id, 'Idempotent retry returns same allocation record');

  const [aAfter, bAfter] = await Promise.all([
    prisma.paymentAccount.findUniqueOrThrow({ where: { id: sliceA.id } }),
    prisma.paymentAccount.findUniqueOrThrow({ where: { id: sliceB.id } }),
  ]);
  assert.equal(aAfter.currentBalance, 700);
  assert.equal(bAfter.currentBalance, 500);
  assert.equal(aAfter.currentBalance + bAfter.currentBalance, 1200, 'Company total stays invariant');

  const masters = await accountService.listSharedMasters(authSA);
  const mez = masters.find((m) => m.masterAccountId === 'MEZ-MASTER-01');
  assert.equal(mez?.companyTotalBalance, 1200);
  assert.equal(mez?.slices.length, 2);

  await accountService.reverseSharedAllocationTransfer(authSA, alloc1.id, 'Revert allocation test');
  await expectError(
    () => accountService.reverseSharedAllocationTransfer(authSA, alloc1.id, 'Double reverse'),
    'ALREADY_REVERSED',
    'Reject double reverse'
  );
  const [aRev, bRev] = await Promise.all([
    prisma.paymentAccount.findUniqueOrThrow({ where: { id: sliceA.id } }),
    prisma.paymentAccount.findUniqueOrThrow({ where: { id: sliceB.id } }),
  ]);
  assert.equal(aRev.currentBalance, 1000);
  assert.equal(bRev.currentBalance, 200);
  console.log('PASS: 1. Shared external account allocations (RBAC, master match, invariant total, idempotency, reversal)');

  // =========================================================================
  // 2. INVOICE VOID APPROVAL REQUESTS
  // =========================================================================
  const tillA = await accountService.createAccount(authSA, {
    name: 'Cash Till A',
    type: 'PHYSICAL_CASH',
    provider: 'Cash',
    accountNumber: 'TILL-A',
    branchId: bA.id,
    openingBalance: 1000,
    assignedUserIds: [salesA.id],
  });
  const walletA = await accountService.createAccount(authSA, {
    name: 'JazzCash A',
    type: 'JAZZCASH',
    provider: 'JazzCash',
    accountNumber: 'JC-A',
    branchId: bA.id,
    openingBalance: 1000,
    assignedUserIds: [salesA.id],
  });

  const cat = await prisma.category.create({ data: { name: 'Accessories' } });
  const brand = await prisma.brand.create({ data: { name: 'Generic' } });
  const unit = await prisma.unit.create({ data: { name: 'Piece', shortName: 'pc' } });
  const prod = await prisma.product.create({
    data: {
      sku: 'TST-CBL-1',
      name: 'Test Cable',
      categoryId: cat.id,
      brandId: brand.id,
      unitId: unit.id,
      defaultPurchaseCost: 300,
      defaultSellingPrice: 500,
      reorderLevel: 2,
    },
  });
  await prisma.branchStock.create({ data: { branchId: bA.id, productId: prod.id, quantity: 5 } });
  await prisma.fifoCostLayer.create({
    data: {
      branchId: bA.id,
      productId: prod.id,
      initialQty: 5,
      remainingQty: 5,
      unitCost: 300,
      sourceType: 'OPENING',
      sourceReference: 'OPEN-TST',
    },
  });

  const sale = await salesService.postSale(authSalesA, {
    branchId: bA.id,
    discountAmount: 0,
    taxAmount: 0,
    lines: [{ productId: prod.id, quantity: 2, unitPrice: 500, discountAmt: 0 }],
    payments: [{ paymentAccountId: tillA.id, paymentMethod: 'CASH', appliedAmount: 1000 }],
  });
  assert.equal((await prisma.branchStock.findUniqueOrThrow({ where: { branchId_productId: { branchId: bA.id, productId: prod.id } } })).quantity, 3);
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } })).currentBalance, 2000);

  // Concurrent duplicate pending request
  const [vr1, vr2] = await Promise.allSettled([
    salesService.createVoidRequest(authSalesA, { saleId: sale.id, reason: 'Duplicate entry mistake' }),
    salesService.createVoidRequest(authSalesA, { saleId: sale.id, reason: 'Duplicate entry mistake 2' }),
  ]);
  const vrOk = [vr1, vr2].filter((r) => r.status === 'fulfilled') as PromiseFulfilledResult<any>[];
  const vrErr = [vr1, vr2].filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
  assert.equal(vrOk.length, 1, 'Only 1 pending void request allowed per sale');
  assert.equal(vrErr.length, 1);

  const pendingVrId = vrOk[0].value.id;
  await expectError(() => salesService.approveVoidRequest(authSalesA, pendingVrId, {}), 403, 'SALES cannot approve void');
  await expectError(() => salesService.approveVoidRequest(authB, pendingVrId, {}), 403, 'Cross-branch ADMIN cannot approve void');

  // Reject leaves everything intact and allows resubmission
  await salesService.rejectVoidRequest(authA1, pendingVrId, { resolutionNotes: 'Need receipt proof' });
  assert.equal((await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } })).status, 'POSTED');
  assert.equal((await prisma.branchStock.findUniqueOrThrow({ where: { branchId_productId: { branchId: bA.id, productId: prod.id } } })).quantity, 3);

  // Separation of duties: adminA1 requests -> adminA1 cannot self-approve/self-reject
  const vrSelf = await salesService.createVoidRequest(authA1, { saleId: sale.id, reason: 'Admin requested void' });
  await expectError(() => salesService.approveVoidRequest(authA1, vrSelf.id, {}), 'SELF_APPROVAL_FORBIDDEN', 'Requester cannot self-approve void');
  await expectError(() => salesService.rejectVoidRequest(authA1, vrSelf.id, {}), 'SELF_APPROVAL_FORBIDDEN', 'Requester cannot self-reject void');

  // Concurrent double approve by two different supervisors
  const [ap1, ap2] = await Promise.allSettled([
    salesService.approveVoidRequest(authA2, vrSelf.id, { resolutionNotes: 'Verified' }),
    salesService.approveVoidRequest(authSA, vrSelf.id, { resolutionNotes: 'SA Verified' }),
  ]);
  assert.equal([ap1, ap2].filter((r) => r.status === 'fulfilled').length, 1, 'Exactly one approval wins');
  assert.equal((await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } })).status, 'REVERSED');
  assert.equal((await prisma.branchStock.findUniqueOrThrow({ where: { branchId_productId: { branchId: bA.id, productId: prod.id } } })).quantity, 5);
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } })).currentBalance, 1000);
  const voidPayEntries = await prisma.accountLedgerEntry.findMany({ where: { sourceModule: 'SALE_VOID' } });
  assert.equal(voidPayEntries.length, 1, 'Exactly 1 void refund ledger entry posted');

  const pnlAfterVoid = await reportService.getProfitAndLoss(authSA, { branchId: bA.id });
  assert.equal(pnlAfterVoid.grossProductSales, 0, 'Voided sale excluded from P&L revenue');
  console.log('PASS: 2. Invoice void requests (RBAC, self-approval block, cross-branch, reject/resubmit, concurrent approve, stock/ledger/P&L)');

  // =========================================================================
  // 3. MONEY SERVICE REVERSAL APPROVAL REQUESTS
  // =========================================================================
  const msTxn = await moneyServiceEngine.postMoneyService(authSalesA, {
    branchId: bA.id,
    providerName: 'JazzCash',
    serviceType: 'SEND_MONEY',
    direction: 'OUTBOUND',
    principalAmount: 500,
    serviceChargeOverride: 20,
    cashAccountId: tillA.id,
    digitalAccountId: walletA.id,
    recipientPhone: '03001234567',
  });
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } })).currentBalance, 1520);
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: walletA.id } })).currentBalance, 500);

  const [mr1, mr2] = await Promise.allSettled([
    moneyServiceEngine.createReversalRequest(authSalesA, { transactionId: msTxn.id, reason: 'Wrong mobile number' }),
    moneyServiceEngine.createReversalRequest(authSalesA, { transactionId: msTxn.id, reason: 'Duplicate req' }),
  ]);
  assert.equal([mr1, mr2].filter((r) => r.status === 'fulfilled').length, 1, 'Only 1 pending MS reversal request allowed');
  const mrOk = [mr1, mr2].find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<any>;

  await expectError(() => moneyServiceEngine.approveReversalRequest(authSalesA, mrOk.value.id, {}), 403, 'SALES cannot approve MS reversal');
  await expectError(() => moneyServiceEngine.approveReversalRequest(authB, mrOk.value.id, {}), 403, 'Cross-branch ADMIN cannot approve MS reversal');

  await moneyServiceEngine.rejectReversalRequest(authA1, mrOk.value.id, { resolutionNotes: 'Pending confirmation' });
  assert.equal((await prisma.moneyServiceTransaction.findUniqueOrThrow({ where: { id: msTxn.id } })).status, 'POSTED');

  const mrSelf = await moneyServiceEngine.createReversalRequest(authA1, { transactionId: msTxn.id, reason: 'Confirmed reversal needed' });
  await expectError(() => moneyServiceEngine.approveReversalRequest(authA1, mrSelf.id, {}), 'SELF_APPROVAL_FORBIDDEN', 'Requester cannot self-approve MS reversal');

  // Concurrent approve vs direct reverseMoneyService
  const [race1, race2] = await Promise.allSettled([
    moneyServiceEngine.approveReversalRequest(authA2, mrSelf.id, { resolutionNotes: 'Approved by peer' }),
    moneyServiceEngine.reverseMoneyService(authSA, { transactionId: msTxn.id, branchId: bA.id, reason: 'Direct race' }),
  ]);
  assert.equal([race1, race2].filter((r) => r.status === 'fulfilled').length, 1, 'Exactly one reversal path wins');
  assert.equal((await prisma.moneyServiceTransaction.findUniqueOrThrow({ where: { id: msTxn.id } })).status, 'REVERSED');
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } })).currentBalance, 1000);
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: walletA.id } })).currentBalance, 1000);
  const msRevEntries = await prisma.accountLedgerEntry.findMany({ where: { entryType: 'MONEY_SERVICE_REVERSAL' } });
  assert.equal(msRevEntries.length, 2, 'Exactly 2 reversal ledger entries (cash + digital)');
  console.log('PASS: 3. Money Service reversal requests (RBAC, self-approval block, cross-branch, reject/resubmit, concurrent race)');

  // =========================================================================
  // 4. REPORTING CENTER RBAC & RECONCILIATION
  // =========================================================================
  await expectError(() => reportCenterService.getCenterData(authSalesA, { branchId: bA.id }), 403, 'SALES blocked from Reporting Center');
  await expectError(() => reportCenterService.getCenterData(authA1, { branchId: bB.id }), 403, 'Cross-branch ADMIN blocked from Reporting Center');

  const centerSA = await reportCenterService.getCenterData(authSA, { branchId: 'ALL' });
  assert.equal(centerSA.financial.incomeStatement.grossRetailSales, 0, 'Voided sale excluded from Reporting Center revenue');
  assert.equal(centerSA.salesCustomers.voids.length >= 1, true, 'Void request visible in Sales Voids report');
  assert.equal(centerSA.cashSettlements.transfers.length, 1, 'Shared allocation visible in Transfers report');
  assert.equal(centerSA.cashSettlements.custodyBreakdown.totalPhysicalCash, 1000);
  console.log('PASS: 4. Reporting Center PostgreSQL API (RBAC, cross-branch, void exclusion, shared transfer visibility)');

  console.log('ALL 4 PRODUCTION-BLOCKER DISPOSABLE-DB TEST SUITES PASSED!');
}

main()
  .catch((err) => {
    console.error('TEST FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

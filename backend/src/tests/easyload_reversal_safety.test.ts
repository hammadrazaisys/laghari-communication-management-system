import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { easyLoadAdminService } from '../services/easyLoadAdminService.js';
import { moneyServiceEngine } from '../services/moneyServiceEngine.js';
import { accountService } from '../services/accountService.js';

async function expectError(fn: () => Promise<unknown>, expectedStatus: number, expectedCode?: string) {
  try {
    await fn();
    assert.fail(`Expected error ${expectedStatus}${expectedCode ? `:${expectedCode}` : ''} but call succeeded`);
  } catch (err: any) {
    if (err?.code === 'ERR_ASSERTION') throw err;
    assert.equal(err?.statusCode, expectedStatus, `Expected status ${expectedStatus}, got ${err?.statusCode} (${err?.code}: ${err?.message})`);
    if (expectedCode) {
      assert.equal(err?.code, expectedCode, `Expected code ${expectedCode}, got ${err?.code}`);
    }
  }
}

async function main() {
  // Hard safety guard: NEVER run against the main QA/production-like database
  const dbRow = await prisma.$queryRaw<Array<{ current_database: string }>>`SELECT current_database()`;
  const currentDb = dbRow[0]?.current_database || '';
  assert.ok(
    currentDb.includes('elrev_test') && !currentDb.includes('leghari_communication_db'),
    `Safety guard: refusing to run against non-disposable DB '${currentDb}'.`
  );
  console.log(`Running isolated Easy Load reversal safety test against disposable DB: ${currentDb}`);

  const brA = await prisma.branch.create({ data: { code: 'TST-A', name: 'Test Branch A', city: 'Multan', status: 'ACTIVE' } });
  const brB = await prisma.branch.create({ data: { code: 'TST-B', name: 'Test Branch B', city: 'Lahore', status: 'ACTIVE' } });
  const superAdmin = await prisma.user.create({
    data: { username: 'el_super', fullName: 'EL Super', passwordHash: 'x', role: 'SUPER_ADMIN', status: 'ACTIVE' },
  });
  const adminA = await prisma.user.create({
    data: { username: 'el_admin_a', fullName: 'EL Admin A', passwordHash: 'x', role: 'ADMIN', assignedBranchId: brA.id, status: 'ACTIVE' },
  });
  const adminB = await prisma.user.create({
    data: { username: 'el_admin_b', fullName: 'EL Admin B', passwordHash: 'x', role: 'ADMIN', assignedBranchId: brB.id, status: 'ACTIVE' },
  });
  const salesA = await prisma.user.create({
    data: { username: 'el_sales_a', fullName: 'EL Sales A', passwordHash: 'x', role: 'SALES', assignedBranchId: brA.id, status: 'ACTIVE' },
  });

  const authAdminA = { userId: adminA.id, username: adminA.username, fullName: adminA.fullName, role: 'ADMIN' as const, assignedBranchId: brA.id, permissions: [], sessionId: 'test-sess-admin-a' };
  const authAdminB = { userId: adminB.id, username: adminB.username, fullName: adminB.fullName, role: 'ADMIN' as const, assignedBranchId: brB.id, permissions: [], sessionId: 'test-sess-admin-b' };
  const authSalesA = { userId: salesA.id, username: salesA.username, fullName: salesA.fullName, role: 'SALES' as const, assignedBranchId: brA.id, permissions: [], sessionId: 'test-sess-sales-a' };
  const authSuper = { userId: superAdmin.id, username: superAdmin.username, fullName: superAdmin.fullName, role: 'SUPER_ADMIN' as const, assignedBranchId: null, permissions: [], sessionId: 'test-sess-super' };

  const network = await prisma.easyLoadNetwork.create({
    data: { code: 'JAZZ', name: 'Jazz', commissionRate: 0, status: 'ACTIVE' },
  });
  const wallet = await accountService.createAccount(authSuper, {
    name: 'Test Load Wallet',
    type: 'LOAD_WALLET',
    provider: 'Jazz',
    accountNumber: 'T-LOAD-1',
    branchId: brA.id,
    openingBalance: 1000,
    assignedUserIds: [salesA.id],
  });
  const till = await accountService.createAccount(authSuper, {
    name: 'Test Cash Till',
    type: 'PHYSICAL_CASH',
    provider: 'Cash',
    accountNumber: 'T-TILL-1',
    branchId: brA.id,
    openingBalance: 500,
    assignedUserIds: [salesA.id],
  });

  const postSale = async (key: string) =>
    moneyServiceEngine.postEasyLoad(authSalesA, {
      branchId: brA.id,
      networkId: network.id,
      walletAccountId: wallet.id,
      cashAccountId: till.id,
      customerPhone: '03001234567',
      loadAmount: 100,
      customerPaid: 100,
      idempotencyKey: key,
    });

  // 1. Concurrent duplicate createReversalRequest
  const tx1 = await postSale('el-race-1');
  const createResults = await Promise.allSettled([
    easyLoadAdminService.createReversalRequest(authSalesA, { transactionId: tx1.id, reason: 'Duplicate race request 1' }),
    easyLoadAdminService.createReversalRequest(authSalesA, { transactionId: tx1.id, reason: 'Duplicate race request 2' }),
  ]);
  const createdOk = createResults.filter((r) => r.status === 'fulfilled');
  const createdErr = createResults.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
  assert.equal(createdOk.length, 1, 'Exactly one concurrent reversal request should succeed');
  assert.equal(createdErr.length, 1, 'Second concurrent reversal request must fail');
  assert.equal(createdErr[0].reason?.statusCode, 409);
  const req1 = (createdOk[0] as PromiseFulfilledResult<any>).value;
  console.log('PASS: 1. Concurrent duplicate createReversalRequest allows exactly 1 pending row (409 on second)');

  // 2. RBAC & Cross-branch isolation (including spoofed branchId in reverseEasyLoad body)
  await expectError(() => easyLoadAdminService.approveReversalRequest(authSalesA, req1.id, {}), 403, 'FORBIDDEN');
  await expectError(() => easyLoadAdminService.rejectReversalRequest(authSalesA, req1.id, {}), 403, 'FORBIDDEN');
  await expectError(() => easyLoadAdminService.createReversalRequest(authAdminB, { transactionId: tx1.id, reason: 'Cross branch try' }), 403, 'CROSS_BRANCH_FORBIDDEN');
  await expectError(() => easyLoadAdminService.approveReversalRequest(authAdminB, req1.id, {}), 403, 'CROSS_BRANCH_FORBIDDEN');
  await expectError(() => easyLoadAdminService.rejectReversalRequest(authAdminB, req1.id, {}), 403, 'CROSS_BRANCH_FORBIDDEN');
  await expectError(() => easyLoadAdminService.reverseEasyLoad(authAdminB, { transactionId: tx1.id, branchId: brA.id, reason: 'Spoofed branchId try' }), 403, 'CROSS_BRANCH_FORBIDDEN');
  console.log('PASS: 2. RBAC & cross-branch isolation enforced across all reversal endpoints');

  // 3. Concurrent double approveReversalRequest
  const approveResults = await Promise.allSettled([
    easyLoadAdminService.approveReversalRequest(authAdminA, req1.id, { resolutionNotes: 'Approve 1' }),
    easyLoadAdminService.approveReversalRequest(authAdminA, req1.id, { resolutionNotes: 'Approve 2' }),
  ]);
  assert.equal(approveResults.filter((r) => r.status === 'fulfilled').length, 1, 'Exactly one approve must succeed');
  assert.equal(approveResults.filter((r) => r.status === 'rejected').length, 1, 'Second concurrent approve must fail');
  const tx1RevEntries = await prisma.accountLedgerEntry.findMany({ where: { referenceNo: `ELREV-${tx1.txnNo}` } });
  const tx1OrigEntries = await prisma.accountLedgerEntry.findMany({ where: { sourceModule: 'EASY_LOAD', sourceId: tx1.txnNo } });
  assert.equal(tx1RevEntries.length, 2, 'Exactly 2 compensating ledger entries (wallet IN + till OUT)');
  assert.ok(tx1RevEntries.every((e) => e.idempotencyKey && e.reversalOfId), 'Reversal entries must include idempotencyKey and reversalOfId');
  assert.ok(tx1RevEntries.some((e) => e.reversalOfId === tx1OrigEntries.find((o) => o.accountId === wallet.id)?.id));
  assert.ok(tx1RevEntries.some((e) => e.reversalOfId === tx1OrigEntries.find((o) => o.accountId === till.id)?.id));
  await expectError(() => easyLoadAdminService.createReversalRequest(authSalesA, { transactionId: tx1.id, reason: 'After reversed' }), 409, 'ALREADY_REVERSED');
  console.log('PASS: 3. Concurrent double approveReversalRequest creates exactly 2 ledger entries with idempotencyKey & reversalOfId');

  // 4. Concurrent approve vs reject
  const tx2 = await postSale('el-race-2');
  const req2 = await easyLoadAdminService.createReversalRequest(authSalesA, { transactionId: tx2.id, reason: 'Approve vs reject race' });
  const avsR = await Promise.allSettled([
    easyLoadAdminService.approveReversalRequest(authAdminA, req2.id, { resolutionNotes: 'Approve' }),
    easyLoadAdminService.rejectReversalRequest(authAdminA, req2.id, { resolutionNotes: 'Reject' }),
  ]);
  assert.equal(avsR.filter((r) => r.status === 'fulfilled').length, 1, 'Exactly one of approve/reject must win');
  const req2After = await prisma.easyLoadReversalRequest.findUniqueOrThrow({ where: { id: req2.id } });
  const tx2After = await prisma.easyLoadTransaction.findUniqueOrThrow({ where: { id: tx2.id } });
  const tx2RevCount = await prisma.accountLedgerEntry.count({ where: { referenceNo: `ELREV-${tx2.txnNo}` } });
  if (req2After.status === 'APPROVED') {
    assert.equal(tx2After.status, 'REVERSED');
    assert.equal(tx2RevCount, 2);
  } else {
    assert.equal(req2After.status, 'REJECTED');
    assert.equal(tx2After.status, 'POSTED');
    assert.equal(tx2RevCount, 0);
  }
  console.log(`PASS: 4. Concurrent approve vs reject stayed 100% consistent (winner=${req2After.status}, revEntries=${tx2RevCount})`);

  // 5. Concurrent approveReversalRequest vs direct reverseEasyLoad
  const tx3 = await postSale('el-race-3');
  const req3 = await easyLoadAdminService.createReversalRequest(authSalesA, { transactionId: tx3.id, reason: 'Approve vs direct race' });
  const avsD = await Promise.allSettled([
    easyLoadAdminService.approveReversalRequest(authAdminA, req3.id, { resolutionNotes: 'Via request' }),
    easyLoadAdminService.reverseEasyLoad(authAdminA, { transactionId: tx3.id, branchId: brA.id, reason: 'Via direct' }),
  ]);
  assert.equal(avsD.filter((r) => r.status === 'fulfilled').length, 1, 'Exactly one of approve/direct must win');
  const tx3RevCount = await prisma.accountLedgerEntry.count({ where: { referenceNo: `ELREV-${tx3.txnNo}` } });
  assert.equal(tx3RevCount, 2, 'No duplicate compensating entries allowed across approve + direct');
  console.log('PASS: 5. Concurrent approve vs direct reverseEasyLoad creates exactly 2 ledger entries');

  // 6. Reject leaves financials untouched & allows resubmission
  const tx4 = await postSale('el-race-4');
  const req4a = await easyLoadAdminService.createReversalRequest(authSalesA, { transactionId: tx4.id, reason: 'Initial request' });
  await easyLoadAdminService.rejectReversalRequest(authAdminA, req4a.id, { resolutionNotes: 'Need proof' });
  assert.equal((await prisma.easyLoadTransaction.findUniqueOrThrow({ where: { id: tx4.id } })).status, 'POSTED');
  assert.equal(await prisma.accountLedgerEntry.count({ where: { referenceNo: `ELREV-${tx4.txnNo}` } }), 0);
  const req4b = await easyLoadAdminService.createReversalRequest(authSalesA, { transactionId: tx4.id, reason: 'Resubmitted with proof' });
  assert.equal(req4b.status, 'REQUESTED');
  console.log('PASS: 6. Rejection preserves transaction/balances and allows resubmission');

  // 7. Atomic rollback when till lacks funds for refund
  const walletBefore = await prisma.paymentAccount.findUniqueOrThrow({ where: { id: wallet.id } });
  const tillBefore = await prisma.paymentAccount.findUniqueOrThrow({ where: { id: till.id } });
  // Drain till temporarily below 100 in disposable test DB
  await prisma.$transaction((tx) =>
    accountService.postLedgerMovementTx(tx, {
      accountId: till.id,
      branchId: brA.id,
      entryType: 'CASH_OUT',
      sourceModule: 'TEST_DRAIN',
      sourceId: 'DRAIN-1',
      referenceNo: 'DRAIN-1',
      description: 'Drain for rollback test',
      direction: 'OUT',
      amount: tillBefore.currentBalance,
      actorUserId: superAdmin.id,
    })
  );
  await expectError(() => easyLoadAdminService.approveReversalRequest(authAdminA, req4b.id, {}), 400, 'INSUFFICIENT_BALANCE');
  assert.equal((await prisma.easyLoadReversalRequest.findUniqueOrThrow({ where: { id: req4b.id } })).status, 'REQUESTED');
  assert.equal((await prisma.easyLoadTransaction.findUniqueOrThrow({ where: { id: tx4.id } })).status, 'POSTED');
  assert.equal((await prisma.paymentAccount.findUniqueOrThrow({ where: { id: wallet.id } })).currentBalance, walletBefore.currentBalance);
  assert.equal(await prisma.accountLedgerEntry.count({ where: { referenceNo: `ELREV-${tx4.txnNo}` } }), 0);
  console.log('PASS: 7. Insufficient till funds atomically rolls back request, transaction, and wallet balance');

  // 8. Final wallet ledger net sum reconciliation
  const walletEntries = await prisma.accountLedgerEntry.findMany({ where: { accountId: wallet.id } });
  const walletNet = Math.round(walletEntries.reduce((s, e) => s + e.credit - e.debit, 0) * 100) / 100;
  const walletFinal = await prisma.paymentAccount.findUniqueOrThrow({ where: { id: wallet.id } });
  assert.equal(walletFinal.currentBalance, walletNet);
  console.log(`PASS: 8. Wallet balance reconciles with full ledger net sum (${walletFinal.currentBalance})`);

  await prisma.$disconnect();
  console.log('ALL 8 DISPOSABLE-DB SAFETY INVARIANTS PASSED!');
}

main().catch(async (err) => {
  console.error('TEST FAILED:', err);
  await prisma.$disconnect();
  process.exit(1);
});

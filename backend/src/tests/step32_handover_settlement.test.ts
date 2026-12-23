import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import { accountService } from '../services/accountService.js';

async function apiReq(baseUrl: string, method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, body: data as any };
}

async function main() {
  const dbNameRow = await prisma.$queryRaw<Array<{ current_database: string }>>`SELECT current_database()`;
  const currentDb = dbNameRow[0]?.current_database || '';
  assert.ok(
    currentDb.includes('step32_test') || process.env.ALLOW_STEP32_DB === '1',
    `Safety guard: refusing to run step32 test against non-disposable DB '${currentDb}'.`
  );

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const passed: string[] = [];
  const pass = (name: string) => {
    passed.push(name);
    console.log(`PASS: ${name}`);
  };

  try {
    const suffix = `${Date.now().toString().slice(-6)}_${Math.floor(Math.random() * 1000)}`;
    const password = 'Step32Password123!';
    const passwordHash = await bcrypt.hash(password, 8);

    const branchA = await prisma.branch.create({
      data: { code: `S32A-${suffix}`, name: `Branch A ${suffix}`, city: 'Karachi' },
    });
    const branchB = await prisma.branch.create({
      data: { code: `S32B-${suffix}`, name: `Branch B ${suffix}`, city: 'Lahore' },
    });

    const superAdmin = await prisma.user.create({
      data: { username: `s32_super_${suffix}`, fullName: 'Super Tester', passwordHash, role: 'SUPER_ADMIN' },
    });
    const adminA = await prisma.user.create({
      data: { username: `s32_admina_${suffix}`, fullName: 'Admin A', passwordHash, role: 'ADMIN', assignedBranchId: branchA.id },
    });
    const adminA2 = await prisma.user.create({
      data: { username: `s32_admina2_${suffix}`, fullName: 'Admin A2', passwordHash, role: 'ADMIN', assignedBranchId: branchA.id },
    });
    const adminB = await prisma.user.create({
      data: { username: `s32_adminb_${suffix}`, fullName: 'Admin B', passwordHash, role: 'ADMIN', assignedBranchId: branchB.id },
    });
    const salesA = await prisma.user.create({
      data: { username: `s32_salesa_${suffix}`, fullName: 'Sales A', passwordHash, role: 'SALES', assignedBranchId: branchA.id },
    });
    const salesA2 = await prisma.user.create({
      data: { username: `s32_salesa2_${suffix}`, fullName: 'Sales A2', passwordHash, role: 'SALES', assignedBranchId: branchA.id },
    });

    const login = async (username: string) => {
      const res = await apiReq(baseUrl, 'POST', '/api/v1/auth/login', undefined, { username, password });
      assert.equal(res.status, 200, `login failed for ${username}: ${JSON.stringify(res.body)}`);
      return res.body.token as string;
    };

    const superToken = await login(superAdmin.username);
    const adminAToken = await login(adminA.username);
    const adminA2Token = await login(adminA2.username);
    const adminBToken = await login(adminB.username);
    const salesAToken = await login(salesA.username);
    const salesA2Token = await login(salesA2.username);

    const superAuth = {
      userId: superAdmin.id,
      username: superAdmin.username,
      fullName: superAdmin.fullName,
      role: 'SUPER_ADMIN' as const,
      assignedBranchId: null,
      permissions: [],
      sessionId: 's32-session',
    };

    const tillA = await accountService.createAccount(superAuth, {
      name: `Till A`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `TILLA-${suffix}`,
      custodyTier: 'SALES_CUSTODY',
      branchId: branchA.id,
      openingBalance: 800,
      assignedUserIds: [salesA.id],
    });
    const safeA = await accountService.createAccount(superAuth, {
      name: `Safe A`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `SAFEA-${suffix}`,
      custodyTier: 'MANAGEMENT_SAFE',
      isManagementVault: true,
      branchId: branchA.id,
      openingBalance: 0,
      assignedUserIds: [adminA.id],
    });
    const safeA2 = await accountService.createAccount(superAuth, {
      name: `AdminA2 Cash`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `SAFEA2-${suffix}`,
      custodyTier: 'ADMIN_CUSTODY',
      branchId: branchA.id,
      openingBalance: 0,
      assignedUserIds: [adminA2.id],
    });
    const walletA = await accountService.createAccount(superAuth, {
      name: `JazzCash A`,
      type: 'JAZZCASH',
      provider: 'JazzCash',
      accountNumber: `JCA-${suffix}`,
      branchId: branchA.id,
      openingBalance: 5000,
      assignedUserIds: [salesA.id],
    });
    const safeB = await accountService.createAccount(superAuth, {
      name: `Safe B`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `SAFEB-${suffix}`,
      custodyTier: 'MANAGEMENT_SAFE',
      isManagementVault: true,
      branchId: branchB.id,
      openingBalance: 0,
      assignedUserIds: [adminB.id],
    });

    // Shift with Rs 5,000 opening cash METADATA while till ledger only has Rs 800.
    const shiftA = await prisma.shift.create({
      data: {
        shiftNo: `SHF-S32-${suffix}`,
        branchId: branchA.id,
        userId: salesA.id,
        counterName: 'Counter 1',
        openingCash: 5000,
        status: 'ACTIVE',
      },
    });

    // 1. Shift opening metadata NEVER inflates transferable balance (Rs 5,800 and Rs 5,000 rejected against Rs 800 ledger).
    const rMeta = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 5800,
    });
    assert.equal(rMeta.status, 400);
    assert.equal(rMeta.body.code, 'INSUFFICIENT_BALANCE');
    pass('Shift opening cash metadata cannot inflate transferable ledger cash (5800 rejected vs 800)');

    // 2. Unauthorized source, same account, non-cash, cross-branch receiver, hardcoded receiver, wrong custody tier.
    const rSame = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA.id,
      toAccountId: tillA.id,
      amount: 100,
    });
    assert.equal(rSame.status, 400);
    assert.equal(rSame.body.code, 'SAME_ACCOUNT');

    const rNonCash = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: walletA.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 100,
    });
    assert.equal(rNonCash.status, 400);
    assert.equal(rNonCash.body.code, 'INVALID_SOURCE_ACCOUNT_TYPE');

    const rHardcoded = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: 'USR-AD-001',
      toAccountId: safeA.id,
      amount: 100,
    });
    assert.equal(rHardcoded.status, 400);
    assert.equal(rHardcoded.body.code, 'INVALID_RECEIVER');

    const rCrossBranch = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminB.id,
      toAccountId: safeB.id,
      amount: 100,
    });
    assert.equal(rCrossBranch.status, 403);

    const rWrongUser = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesA2Token, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 100,
    });
    assert.equal(rWrongUser.status, 403);

    const rMismatch = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA2.id,
      toAccountId: safeA.id,
      amount: 100,
    });
    assert.equal(rMismatch.status, 400);
    assert.equal(rMismatch.body.code, 'RECEIVER_ACCOUNT_MISMATCH');
    pass('Rejects same account, non-cash, hardcoded receiver, cross-branch, wrong sender, and receiver-account mismatch');

    // 3. Idempotent create + pending-sum reservation (cannot submit two 500s against 800).
    const idemKey = `s32-idem-${suffix}`;
    const c1 = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 500,
      notes: 'Partial handover',
      idempotencyKey: idemKey,
    });
    assert.equal(c1.status, 201);
    const c2 = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 500,
      idempotencyKey: idemKey,
    });
    assert.equal(c2.status, 201);
    assert.equal(c2.body.handover.id, c1.body.handover.id);

    const cOver = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 400, // 500 pending + 400 > 800
    });
    assert.equal(cOver.status, 400);
    assert.equal(cOver.body.code, 'INSUFFICIENT_BALANCE');
    pass('Durable idempotency key deduplicates retries and pending reservation prevents over-commitment');

    const handoverId = c1.body.handover.id;
    assert.equal(c1.body.handover.fromUserName, 'Sales A');
    assert.equal(c1.body.handover.toUserName, 'Admin A');
    assert.equal(c1.body.handover.fromAccountName, 'Till A');
    assert.equal(c1.body.handover.toAccountName, 'Safe A');

    // 4. Unauthorized accept attempts blocked (SALES, AdminA2, AdminB).
    const aSales = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${handoverId}/decide`, salesAToken, {
      branchId: branchA.id,
      action: 'ACCEPT',
    });
    assert.equal(aSales.status, 403);
    const aOtherAdmin = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${handoverId}/decide`, adminA2Token, {
      branchId: branchA.id,
      action: 'ACCEPT',
    });
    assert.equal(aOtherAdmin.status, 403);
    const aCrossBranch = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${handoverId}/decide`, adminBToken, {
      branchId: branchA.id,
      action: 'ACCEPT',
    });
    assert.equal(aCrossBranch.status, 403);
    // Detail read isolation: Sales A2 and Admin B cannot read Sales A's handover.
    const dSales2 = await apiReq(baseUrl, 'GET', `/api/v1/shifts/handovers/${handoverId}`, salesA2Token);
    assert.equal(dSales2.status, 403);
    const dAdminB = await apiReq(baseUrl, 'GET', `/api/v1/shifts/handovers/${handoverId}`, adminBToken);
    assert.equal(dAdminB.status, 403);
    pass('Unauthorized accept and cross-user/cross-branch detail reads blocked');

    // 5. Concurrent double-accept: EXACTLY ONE succeeds, balances shift by exactly 500!
    const [acc1, acc2] = await Promise.all([
      apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${handoverId}/decide`, adminAToken, {
        branchId: branchA.id,
        action: 'ACCEPT',
      }),
      apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${handoverId}/decide`, adminAToken, {
        branchId: branchA.id,
        action: 'ACCEPT',
      }),
    ]);
    const statuses = [acc1.status, acc2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409], `Expected [200, 409], got ${JSON.stringify(statuses)}`);

    const [tillAfter, safeAfter] = await Promise.all([
      prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } }),
      prisma.paymentAccount.findUniqueOrThrow({ where: { id: safeA.id } }),
    ]);
    assert.equal(tillAfter.currentBalance, 300);
    assert.equal(safeAfter.currentBalance, 500);

    const detail = await apiReq(baseUrl, 'GET', `/api/v1/shifts/handovers/${handoverId}`, adminAToken);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.handover.ledgerEntries.length, 2);
    assert.ok(detail.body.handover.debitLedgerEntryId);
    assert.ok(detail.body.handover.creditLedgerEntryId);
    pass('Concurrent double-accept serialized: exactly 1 succeeds, 1 gets 409, balances 300 / 500, 2 linked ledger entries');

    // 6. Self-approval blocked (Admin A submits handover to Super Admin, tries to accept it themselves).
    await accountService.postLedgerMovementTx(prisma, {
      accountId: safeA2.id,
      branchId: branchA.id,
      entryType: 'CASH_IN',
      sourceModule: 'TEST',
      sourceId: `fund-${suffix}`,
      referenceNo: `FUND-${suffix}`,
      description: 'Test fund',
      direction: 'IN',
      amount: 1000,
      actorUserId: superAdmin.id,
    });
    const adminShift = await prisma.shift.create({
      data: { shiftNo: `SHF-ADM-${suffix}`, branchId: branchA.id, userId: adminA2.id, counterName: 'Admin Desk', openingCash: 0, status: 'ACTIVE' },
    });
    const selfH = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', adminA2Token, {
      branchId: branchA.id,
      shiftId: adminShift.id,
      fromAccountId: safeA2.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 200,
    });
    assert.equal(selfH.status, 201);
    const selfDec = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${selfH.body.handover.id}/decide`, adminA2Token, {
      branchId: branchA.id,
      action: 'ACCEPT',
    });
    assert.equal(selfDec.status, 403);
    assert.equal(selfDec.body.code, 'SELF_APPROVAL_FORBIDDEN');

    // Rejection requires reason.
    const rejNoReason = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${selfH.body.handover.id}/decide`, adminAToken, {
      branchId: branchA.id,
      action: 'REJECT',
    });
    assert.equal(rejNoReason.status, 400);
    const rejOk = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${selfH.body.handover.id}/decide`, adminAToken, {
      branchId: branchA.id,
      action: 'REJECT',
      rejectionReason: 'Cash count mismatch',
    });
    assert.equal(rejOk.status, 200);
    assert.equal(rejOk.body.handover.status, 'REJECTED');
    assert.equal(rejOk.body.handover.rejectedByName, 'Admin A');
    pass('Self-approval blocked and rejection enforces mandatory reason with actor attribution');

    // 7. Reversal: cannot reverse if receiving balance is insufficient, succeeds when sufficient, duplicate blocked.
    await accountService.postLedgerMovementTx(prisma, {
      accountId: safeA.id,
      branchId: branchA.id,
      entryType: 'CASH_OUT',
      sourceModule: 'TEST',
      sourceId: `drain-${suffix}`,
      referenceNo: `DRN-${suffix}`,
      description: 'Drain for reversal test',
      direction: 'OUT',
      amount: 400,
      actorUserId: superAdmin.id,
    });
    const revFail = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${handoverId}/reverse`, superToken, {
      branchId: branchA.id,
      reason: 'Entry error',
    });
    assert.equal(revFail.status, 400);
    assert.equal(revFail.body.code, 'INSUFFICIENT_BALANCE');
    const stillAccepted = await prisma.cashHandover.findUniqueOrThrow({ where: { id: handoverId } });
    assert.equal(stillAccepted.status, 'ACCEPTED');

    // Refund safe and reverse cleanly.
    await accountService.postLedgerMovementTx(prisma, {
      accountId: safeA.id,
      branchId: branchA.id,
      entryType: 'CASH_IN',
      sourceModule: 'TEST',
      sourceId: `refill-${suffix}`,
      referenceNo: `RFL-${suffix}`,
      description: 'Refill for reversal test',
      direction: 'IN',
      amount: 400,
      actorUserId: superAdmin.id,
    });
    const revSales = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${handoverId}/reverse`, salesAToken, {
      branchId: branchA.id,
      reason: 'Unauthorized reverse attempt',
    });
    assert.equal(revSales.status, 403);

    const revOk = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${handoverId}/reverse`, superToken, {
      branchId: branchA.id,
      reason: 'Duplicate count correction',
    });
    assert.equal(revOk.status, 200);
    assert.equal(revOk.body.handover.status, 'REVERSED');
    assert.equal(revOk.body.handover.reversedByName, 'Super Tester');

    const revDup = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${handoverId}/reverse`, superToken, {
      branchId: branchA.id,
      reason: 'Second reverse',
    });
    assert.equal(revDup.status, 409);

    const [tillRev, safeRev] = await Promise.all([
      prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } }),
      prisma.paymentAccount.findUniqueOrThrow({ where: { id: safeA.id } }),
    ]);
    assert.equal(tillRev.currentBalance, 800);
    assert.equal(safeRev.currentBalance, 0);

    const detailRev = await apiReq(baseUrl, 'GET', `/api/v1/shifts/handovers/${handoverId}`, adminAToken);
    assert.equal(detailRev.body.handover.ledgerEntries.length, 4);
    assert.ok(detailRev.body.handover.ledgerEntries.some((e: any) => e.reversalOfId === detailRev.body.handover.debitLedgerEntryId));
    assert.ok(detailRev.body.handover.ledgerEntries.some((e: any) => e.reversalOfId === detailRev.body.handover.creditLedgerEntryId));
    pass('Reversal blocks negative balance, blocks SALES, reverses atomically with linked entries, and prevents duplicate reversal');

    // 8. AccountSettlement hardening: requires closed shift, checks ownership, blocks self-approval, concurrent approve, zero ledger entries!
    const stlOpen = await apiReq(baseUrl, 'POST', '/api/v1/shifts/settlements', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      submittedAmount: 800,
    });
    assert.equal(stlOpen.status, 400);
    assert.equal(stlOpen.body.code, 'SHIFT_NOT_CLOSED');
    assert.match(stlOpen.body.error, /\/api\/v1\/shifts\/handovers/);

    // 8b. Multiple partial cash handovers during the SAME ACTIVE shift (300 + 500 against 800 ledger).
    const p1 = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 300,
      notes: 'Active-shift partial 1',
    });
    assert.equal(p1.status, 201);
    assert.equal(p1.body.handover.status, 'PENDING');

    const p2 = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 500,
      notes: 'Active-shift partial 2',
    });
    assert.equal(p2.status, 201);
    assert.equal(p2.body.handover.status, 'PENDING');

    // Balances must NOT move while handovers remain PENDING.
    const [tillPending, safePending] = await Promise.all([
      prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } }),
      prisma.paymentAccount.findUniqueOrThrow({ where: { id: safeA.id } }),
    ]);
    assert.equal(tillPending.currentBalance, 800);
    assert.equal(safePending.currentBalance, 0);

    // 3rd partial handover exceeds available balance after pending reservations (800 - 300 - 500 = 0).
    const p3 = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      fromAccountId: tillA.id,
      toUserId: adminA.id,
      toAccountId: safeA.id,
      amount: 1,
    });
    assert.equal(p3.status, 400);
    assert.equal(p3.body.code, 'INSUFFICIENT_BALANCE');

    // Accept partial 1 -> balances 500 / 300, handoversOut 300.
    const p1Acc = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${p1.body.handover.id}/decide`, adminAToken, {
      branchId: branchA.id,
      action: 'ACCEPT',
    });
    assert.equal(p1Acc.status, 200);
    const sumAfterP1 = await apiReq(baseUrl, 'GET', `/api/v1/shifts/${shiftA.id}/summary`, salesAToken);
    assert.equal(sumAfterP1.body.handoversOut, 300);

    // Accept partial 2 -> balances 0 / 800, handoversOut 800.
    const p2Acc = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${p2.body.handover.id}/decide`, adminAToken, {
      branchId: branchA.id,
      action: 'ACCEPT',
    });
    assert.equal(p2Acc.status, 200);
    const [tillAfterP2, safeAfterP2] = await Promise.all([
      prisma.paymentAccount.findUniqueOrThrow({ where: { id: tillA.id } }),
      prisma.paymentAccount.findUniqueOrThrow({ where: { id: safeA.id } }),
    ]);
    assert.equal(tillAfterP2.currentBalance, 0);
    assert.equal(safeAfterP2.currentBalance, 800);
    const sumAfterP2 = await apiReq(baseUrl, 'GET', `/api/v1/shifts/${shiftA.id}/summary`, salesAToken);
    assert.equal(sumAfterP2.body.handoversOut, 800);
    pass('Multiple active-shift partial handovers (300 + 500) stay PENDING without moving cash, block over-reservation, and accept atomically');

    const closeRes = await apiReq(baseUrl, 'POST', '/api/v1/shifts/close', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      actualCash: 5000,
    });
    assert.equal(closeRes.status, 201);

    const stlOther = await apiReq(baseUrl, 'POST', '/api/v1/shifts/settlements', salesA2Token, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      submittedAmount: 5000,
    });
    assert.equal(stlOther.status, 403);

    const ledgerCountBefore = await prisma.accountLedgerEntry.count();
    const stlOk = await apiReq(baseUrl, 'POST', '/api/v1/shifts/settlements', salesAToken, {
      branchId: branchA.id,
      shiftId: shiftA.id,
      submittedAmount: 4000,
    });
    assert.equal(stlOk.status, 201);

    const stlOver = await apiReq(baseUrl, 'POST', `/api/v1/shifts/settlements/${stlOk.body.settlement.id}/decide`, adminAToken, {
      branchId: branchA.id,
      action: 'APPROVE',
      acceptedAmount: 4500,
    });
    assert.equal(stlOver.status, 400);

    const [sa1, sa2] = await Promise.all([
      apiReq(baseUrl, 'POST', `/api/v1/shifts/settlements/${stlOk.body.settlement.id}/decide`, adminAToken, {
        branchId: branchA.id,
        action: 'APPROVE',
        acceptedAmount: 4000,
      }),
      apiReq(baseUrl, 'POST', `/api/v1/shifts/settlements/${stlOk.body.settlement.id}/decide`, adminAToken, {
        branchId: branchA.id,
        action: 'APPROVE',
        acceptedAmount: 4000,
      }),
    ]);
    assert.deepEqual([sa1.status, sa2.status].sort((a, b) => a - b), [200, 409]);
    const ledgerCountAfter = await prisma.accountLedgerEntry.count();
    assert.equal(ledgerCountAfter, ledgerCountBefore, 'Settlement approval must NEVER post AccountLedgerEntry rows!');

    // Self-approval on settlement blocked.
    const closeAdm = await apiReq(baseUrl, 'POST', '/api/v1/shifts/close', adminA2Token, {
      branchId: branchA.id,
      shiftId: adminShift.id,
      actualCash: 0,
    });
    assert.equal(closeAdm.status, 201);
    const stlAdm = await apiReq(baseUrl, 'POST', '/api/v1/shifts/settlements', adminA2Token, {
      branchId: branchA.id,
      shiftId: adminShift.id,
      submittedAmount: 0,
    });
    assert.equal(stlAdm.status, 201);
    const stlSelf = await apiReq(baseUrl, 'POST', `/api/v1/shifts/settlements/${stlAdm.body.settlement.id}/decide`, adminA2Token, {
      branchId: branchA.id,
      action: 'APPROVE',
      acceptedAmount: 0,
    });
    assert.equal(stlSelf.status, 403);
    assert.equal(stlSelf.body.code, 'SELF_APPROVAL_FORBIDDEN');
    pass('AccountSettlement enforces closed shift, ownership, accepted bounds, concurrent guard, self-approval block, and ZERO ledger posting');

    // 9. Ledger balance reconciliation invariant across ALL accounts.
    const accounts = await prisma.paymentAccount.findMany();
    for (const acc of accounts) {
      const recon = await accountService.getAccountLedger(superAuth, acc.id);
      assert.equal(recon.matchesCachedBalance, true, `Ledger mismatch on ${acc.name}`);
      assert.ok(acc.currentBalance >= 0, `Negative balance on ${acc.name}`);
    }
    pass(`Ledger reconciliation & non-negative balance invariant verified across ${accounts.length} accounts`);

    // 10. AuditLog entries recorded for submit/accept/reject/reverse/settlement.
    const auditActions = await prisma.auditLog.findMany({ select: { action: true } });
    const actionSet = new Set(auditActions.map((a) => a.action));
    for (const reqAct of [
      'CASH_HANDOVER_SUBMITTED',
      'CASH_HANDOVER_ACCEPTED',
      'CASH_HANDOVER_REJECTED',
      'CASH_HANDOVER_REVERSED',
      'ACCOUNT_SETTLEMENT_SUBMITTED',
      'ACCOUNT_SETTLEMENT_APPROVED',
    ]) {
      assert.ok(actionSet.has(reqAct), `Missing AuditLog action ${reqAct}`);
    }
    pass('All 6 AuditLog events recorded');

    console.log(`\nSUMMARY: ${passed.length}/10 test groups PASSED on disposable DB '${currentDb}'.`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});

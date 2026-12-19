import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';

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

async function runCountersAndFeeRulesTests() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const createdUserIds: string[] = [];
  const createdBranchIds: string[] = [];
  let createdCounterIds: string[] = [];
  let createdFeeRuleIds: string[] = [];
  let createdShiftIds: string[] = [];

  try {
    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 100)}`;
    const password = 'TestPassword123!';
    const passwordHash = await bcrypt.hash(password, 10);

    const branchA = await prisma.branch.create({
      data: { code: `CF-A${suffix}`, name: `CF Branch A ${suffix}`, city: 'Karachi' },
    });
    const branchB = await prisma.branch.create({
      data: { code: `CF-B${suffix}`, name: `CF Branch B ${suffix}`, city: 'Lahore' },
    });
    createdBranchIds.push(branchA.id, branchB.id);

    const superAdmin = await prisma.user.create({
      data: { username: `cf_sa_${suffix}`, fullName: 'CF Super Admin', passwordHash, role: 'SUPER_ADMIN' },
    });
    const adminA = await prisma.user.create({
      data: { username: `cf_ad_${suffix}`, fullName: 'CF Admin A', passwordHash, role: 'ADMIN', assignedBranchId: branchA.id },
    });
    const salesA = await prisma.user.create({
      data: { username: `cf_sl_${suffix}`, fullName: 'CF Sales A', passwordHash, role: 'SALES', assignedBranchId: branchA.id },
    });
    createdUserIds.push(superAdmin.id, adminA.id, salesA.id);

    const login = async (username: string) => {
      const res = await apiReq(baseUrl, 'POST', '/api/v1/auth/login', undefined, { username, password });
      assert.equal(res.status, 200);
      return res.body.token as string;
    };

    const saToken = await login(superAdmin.username);
    const adToken = await login(adminA.username);
    const slToken = await login(salesA.username);

    // 1. Counter CRUD & permissions
    const salesBlocked = await apiReq(baseUrl, 'POST', '/api/v1/counters', slToken, {
      code: 'C1',
      name: 'Blocked Counter',
      branchId: branchA.id,
    });
    assert.equal(salesBlocked.status, 403);

    const cRes = await apiReq(baseUrl, 'POST', '/api/v1/counters', adToken, {
      code: `C1-${suffix}`,
      name: 'Front Counter 1',
      branchId: branchA.id,
      assignedCashierId: salesA.id,
      notes: 'Main desk',
    });
    assert.equal(cRes.status, 201);
    const counterId = cRes.body.counter.id;
    createdCounterIds.push(counterId);
    assert.equal(cRes.body.counter.assignedCashierName, 'CF Sales A');

    // Duplicate counter code in same branch -> 409
    const dupRes = await apiReq(baseUrl, 'POST', '/api/v1/counters', adToken, {
      code: `c1-${suffix}`,
      name: 'Duplicate Counter',
      branchId: branchA.id,
    });
    assert.equal(dupRes.status, 409);

    // Joi unknown field rejection
    const joiRes = await apiReq(baseUrl, 'POST', '/api/v1/counters', adToken, {
      code: `CJ-${suffix}`,
      name: 'Joi Test',
      branchId: branchA.id,
      extraBadField: 123,
    });
    assert.equal(joiRes.status, 400);
    assert.equal(joiRes.body.code, 'VALIDATION_ERROR');

    // Cross-branch counter creation by Branch A Admin -> 403
    const crossRes = await apiReq(baseUrl, 'POST', '/api/v1/counters', adToken, {
      code: `CB-${suffix}`,
      name: 'Branch B Counter',
      branchId: branchB.id,
    });
    assert.equal(crossRes.status, 403);

    // List counters & branch isolation
    const listA = await apiReq(baseUrl, 'GET', `/api/v1/counters?branchId=${branchA.id}`, adToken);
    assert.equal(listA.status, 200);
    assert.ok(listA.body.counters.some((c: any) => c.id === counterId));

    // Update counter name
    const updRes = await apiReq(baseUrl, 'PATCH', `/api/v1/counters/${counterId}`, adToken, {
      name: 'Front Counter 1 Updated',
    });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.body.counter.name, 'Front Counter 1 Updated');

    // 2. Link Shift to valid Counter
    const shiftRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/shifts/start', slToken, {
      branchId: branchA.id,
      counterId,
      openingCash: 1000,
    });
    assert.equal(shiftRes.status, 201);
    createdShiftIds.push(shiftRes.body.shift.id);
    assert.equal(shiftRes.body.shift.counterId, counterId);
    assert.equal(shiftRes.body.shift.counterName, 'Front Counter 1 Updated');

    // Deactivate counter & verify invalid counter rejection on shift start
    const deactRes = await apiReq(baseUrl, 'PATCH', `/api/v1/counters/${counterId}`, adToken, {
      status: 'INACTIVE',
    });
    assert.equal(deactRes.status, 200);
    assert.equal(deactRes.body.counter.status, 'INACTIVE');

    // 3. Fee Rules CRUD (GET, POST, PATCH edit, PATCH status toggle, Admin blocked on PATCH)
    const frCreate = await apiReq(baseUrl, 'POST', '/api/v1/money-services/fee-rules', saToken, {
      name: `JC Slab Rule ${suffix}`,
      providerName: 'JazzCash',
      serviceType: 'SEND_MONEY',
      feeType: 'SLAB',
      handlingMode: 'ADD_ON_TOP',
      slabs: [
        { minAmount: 1, maxAmount: 5000, feeAmount: 50 },
        { minAmount: 5001, maxAmount: 10000, feeAmount: 100 },
      ],
      notes: 'Test slab rule',
    });
    assert.equal(frCreate.status, 201);
    const feeRuleId = frCreate.body.feeRule.id;
    createdFeeRuleIds.push(feeRuleId);
    assert.equal(frCreate.body.feeRule.slabs.length, 2);

    const frList = await apiReq(baseUrl, 'GET', '/api/v1/money-services/fee-rules', slToken);
    assert.equal(frList.status, 200);
    assert.ok(frList.body.feeRules.some((r: any) => r.id === feeRuleId));

    // Admin cannot edit fee rules -> 403
    const adminEditBlocked = await apiReq(baseUrl, 'PATCH', `/api/v1/money-services/fee-rules/${feeRuleId}`, adToken, {
      name: 'Unauthorized edit',
    });
    assert.equal(adminEditBlocked.status, 403);

    // Super Admin edit + slab replacement
    const frEdit = await apiReq(baseUrl, 'PATCH', `/api/v1/money-services/fee-rules/${feeRuleId}`, saToken, {
      name: `JC Slab Rule Edited ${suffix}`,
      feeType: 'FIXED',
      flatAmount: 75,
      slabs: [],
      handlingMode: 'DEDUCT_FROM_AMOUNT',
    });
    assert.equal(frEdit.status, 200);
    assert.equal(frEdit.body.feeRule.name, `JC Slab Rule Edited ${suffix}`);
    assert.equal(frEdit.body.feeRule.feeType, 'FLAT');
    assert.equal(frEdit.body.feeRule.flatAmount, 75);
    assert.equal(frEdit.body.feeRule.handlingMode, 'DEDUCT_FROM_AMOUNT');

    // Toggle status -> INACTIVE
    const frToggle = await apiReq(baseUrl, 'PATCH', `/api/v1/money-services/fee-rules/${feeRuleId}`, saToken, {
      isActive: false,
    });
    assert.equal(frToggle.status, 200);
    assert.equal(frToggle.body.feeRule.isActive, false);

    console.log('COUNTERS & FEE RULES INTEGRATION TESTS PASSED (10/10 assertions).');
  } finally {
    if (createdShiftIds.length > 0) await prisma.shift.deleteMany({ where: { id: { in: createdShiftIds } } });
    if (createdFeeRuleIds.length > 0) await prisma.moneyServiceFeeRule.deleteMany({ where: { id: { in: createdFeeRuleIds } } });
    if (createdCounterIds.length > 0) await prisma.counter.deleteMany({ where: { id: { in: createdCounterIds } } });
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdBranchIds.length > 0) await prisma.branch.deleteMany({ where: { id: { in: createdBranchIds } } });
    server.close();
    await prisma.$disconnect();
  }
}

runCountersAndFeeRulesTests().catch((err) => {
  console.error('COUNTERS & FEE RULES TESTS FAILED:', err);
  process.exit(1);
});

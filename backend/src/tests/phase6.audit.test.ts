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

async function runPhase6AuditTests() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const suffix = `${Date.now().toString().slice(-6)}_${Math.floor(Math.random() * 1000)}`;
    const password = 'Audit6Password123!';
    const passwordHash = await bcrypt.hash(password, 10);

    const branchA = await prisma.branch.create({
      data: { code: `P6A-${suffix}`, name: `P6 Audit Branch A ${suffix}`, city: 'Karachi' },
    });

    const superAdmin = await prisma.user.create({
      data: { username: `p6a_super_${suffix}`, fullName: 'P6A Super', passwordHash, role: 'SUPER_ADMIN' },
    });
    const salesUser = await prisma.user.create({
      data: { username: `p6a_sales_${suffix}`, fullName: 'P6A Sales', passwordHash, role: 'SALES', assignedBranchId: branchA.id },
    });

    const login = async (username: string) => {
      const res = await apiReq(baseUrl, 'POST', '/api/v1/auth/login', undefined, { username, password });
      assert.equal(res.status, 200);
      return res.body.token as string;
    };

    const superToken = await login(superAdmin.username);
    const salesToken = await login(salesUser.username);

    const superAuth = {
      userId: superAdmin.id,
      username: superAdmin.username,
      fullName: superAdmin.fullName,
      role: 'SUPER_ADMIN' as const,
      assignedBranchId: null,
      permissions: [],
      sessionId: 'p6a-session',
    };

    // 1. Send Money Mandatory Reconciliation:
    // Opening cash: 20,000, Opening digital: 50,000 -> Send 10,000 + Fee 100 -> Closing cash: 30,100, Closing digital: 40,000
    const cash1 = await accountService.createAccount(superAuth, {
      name: `P6A Cash1 ${suffix}`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `P6AC1-${suffix}`,
      custodyTier: 'SALES_CUSTODY',
      branchId: branchA.id,
      openingBalance: 20000,
      assignedUserIds: [salesUser.id],
    });
    const dig1 = await accountService.createAccount(superAuth, {
      name: `P6A Dig1 ${suffix}`,
      type: 'JAZZCASH',
      provider: 'JazzCash',
      accountNumber: `P6AD1-${suffix}`,
      branchId: branchA.id,
      openingBalance: 50000,
      assignedUserIds: [salesUser.id],
    });

    const sendRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
      branchId: branchA.id,
      providerName: 'JazzCash',
      serviceType: 'SEND_MONEY',
      direction: 'OUTBOUND',
      principalAmount: 10000,
      serviceChargeOverride: 100,
      cashAccountId: cash1.id,
      digitalAccountId: dig1.id,
    });
    assert.equal(sendRes.status, 201);
    const c1After = await prisma.paymentAccount.findUnique({ where: { id: cash1.id } });
    const d1After = await prisma.paymentAccount.findUnique({ where: { id: dig1.id } });
    assert.equal(c1After?.currentBalance, 30100);
    assert.equal(d1After?.currentBalance, 40000);

    // 2. Cash Out Mandatory Reconciliation:
    // Opening cash: 30,000, Opening digital: 20,000 -> Cash Out 10,000 - Fee 100 -> Closing cash: 20,100, Closing digital: 30,000
    const cash2 = await accountService.createAccount(superAuth, {
      name: `P6A Cash2 ${suffix}`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `P6AC2-${suffix}`,
      custodyTier: 'SALES_CUSTODY',
      branchId: branchA.id,
      openingBalance: 30000,
      assignedUserIds: [salesUser.id],
    });
    const dig2 = await accountService.createAccount(superAuth, {
      name: `P6A Dig2 ${suffix}`,
      type: 'EASYPAISA',
      provider: 'Easypaisa',
      accountNumber: `P6AD2-${suffix}`,
      branchId: branchA.id,
      openingBalance: 20000,
      assignedUserIds: [salesUser.id],
    });

    const outRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
      branchId: branchA.id,
      providerName: 'Easypaisa',
      serviceType: 'CASH_OUT',
      direction: 'INBOUND',
      principalAmount: 10000,
      serviceChargeOverride: 100,
      cashAccountId: cash2.id,
      digitalAccountId: dig2.id,
    });
    assert.equal(outRes.status, 201);
    const c2After = await prisma.paymentAccount.findUnique({ where: { id: cash2.id } });
    const d2After = await prisma.paymentAccount.findUnique({ where: { id: dig2.id } });
    assert.equal(c2After?.currentBalance, 20100);
    assert.equal(d2After?.currentBalance, 30000);

    // 3. Draft creation does NOT alter balances
    const draftRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/drafts', salesToken, {
      branchId: branchA.id,
      serviceType: 'SEND_MONEY',
      direction: 'OUTBOUND',
      principalAmount: 5000,
      cashAccountId: cash1.id,
      digitalAccountId: dig1.id,
    });
    assert.equal(draftRes.status, 201);
    const c1AfterDraft = await prisma.paymentAccount.findUnique({ where: { id: cash1.id } });
    assert.equal(c1AfterDraft?.currentBalance, 30100);

    // 4. AI Mock Extraction Safety: Blocked in production when GEMINI_API_KEY is missing
    const prevEnv = process.env.NODE_ENV;
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.NODE_ENV = 'production';
    delete process.env.GEMINI_API_KEY;
    try {
      const prodAiRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/ai/extract', salesToken, {
        branchId: branchA.id,
        fileName: 'test.jpg',
        mimeType: 'image/jpeg',
        fileSize: 512,
        base64Content: 'dGVzdA==',
      });
      assert.equal(prodAiRes.status, 503);
      assert.equal(prodAiRes.body.code, 'AI_UNAVAILABLE');
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }

    // 5. Concurrent Digital Wallet Deductions (dig1 has 40,000; two simultaneous 30,000 Send Money -> [201, 400])
    const [conc1, conc2] = await Promise.all([
      apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
        branchId: branchA.id,
        providerName: 'JazzCash',
        serviceType: 'SEND_MONEY',
        direction: 'OUTBOUND',
        principalAmount: 30000,
        cashAccountId: cash1.id,
        digitalAccountId: dig1.id,
      }),
      apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
        branchId: branchA.id,
        providerName: 'JazzCash',
        serviceType: 'SEND_MONEY',
        direction: 'OUTBOUND',
        principalAmount: 30000,
        cashAccountId: cash1.id,
        digitalAccountId: dig1.id,
      }),
    ]);
    assert.deepEqual([conc1.status, conc2.status].sort(), [201, 400]);

    // 6. Role & Branch Security + Joi Unknown Field Rejection
    const salesProvRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/providers', salesToken, {
      code: `BLK_${suffix}`,
      name: 'Blocked Provider',
    });
    assert.equal(salesProvRes.status, 403);

    const superAllWrite = await apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', superToken, {
      branchId: 'ALL',
      providerName: 'JazzCash',
      serviceType: 'SEND_MONEY',
      direction: 'OUTBOUND',
      principalAmount: 1000,
      cashAccountId: cash1.id,
      digitalAccountId: dig1.id,
    });
    assert.equal(superAllWrite.status, 400);

    const joiUnknown = await apiReq(baseUrl, 'POST', '/api/v1/money-services/providers', superToken, {
      code: `JOI_${suffix}`,
      name: 'Joi Provider',
      unknownField: true,
    });
    assert.equal(joiUnknown.status, 400);
    assert.equal(joiUnknown.body.code, 'VALIDATION_ERROR');

    console.log('PHASE 6 AUDIT TESTS PASSED (6/6 scenarios).');
  } finally {
    server.close();
  }
}

runPhase6AuditTests()
  .catch((err) => {
    console.error('PHASE 6 AUDIT TESTS FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

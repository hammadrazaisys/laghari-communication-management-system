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

async function runPhase6Tests() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const suffix = Date.now().toString().slice(-6);
    const password = 'Phase6Password123!';
    const passwordHash = await bcrypt.hash(password, 10);

    const branch = await prisma.branch.create({
      data: { code: `P6-${suffix}`, name: `Phase 6 Branch ${suffix}`, city: 'Karachi' },
    });

    const superAdmin = await prisma.user.create({
      data: { username: `p6_super_${suffix}`, fullName: 'P6 Super', passwordHash, role: 'SUPER_ADMIN' },
    });
    const salesUser = await prisma.user.create({
      data: { username: `p6_sales_${suffix}`, fullName: 'P6 Sales', passwordHash, role: 'SALES', assignedBranchId: branch.id },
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
      sessionId: 'p6-session',
    };

    const cashTill = await accountService.createAccount(superAuth, {
      name: `P6 Cash Till ${suffix}`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `P6C-${suffix}`,
      custodyTier: 'SALES_CUSTODY',
      branchId: branch.id,
      openingBalance: 50000,
      assignedUserIds: [salesUser.id],
    });

    const jazzCash = await accountService.createAccount(superAuth, {
      name: `P6 JazzCash ${suffix}`,
      type: 'JAZZCASH',
      provider: 'JazzCash',
      accountNumber: `P6J-${suffix}`,
      branchId: branch.id,
      openingBalance: 50000,
      assignedUserIds: [salesUser.id],
    });

    // 1. Provider & Fee Rule (Flat 100) + Overlapping Slab Rejection
    const provRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/providers', superToken, {
      code: `JC_${suffix}`,
      name: `JazzCash ${suffix}`,
      supportedTypes: ['SEND_MONEY', 'CASH_OUT'],
    });
    assert.equal(provRes.status, 201);
    const providerId = provRes.body.provider.id;

    const feeRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/fee-rules', superToken, {
      providerId,
      serviceType: 'SEND_MONEY',
      feeType: 'FLAT',
      flatAmount: 100,
    });
    assert.equal(feeRes.status, 201);

    const overlapRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/fee-rules', superToken, {
      providerId,
      serviceType: 'CASH_OUT',
      feeType: 'SLAB',
      slabs: [
        { minAmount: 0, maxAmount: 5000, feeAmount: 50 },
        { minAmount: 4000, maxAmount: 10000, feeAmount: 100 },
      ],
    });
    assert.equal(overlapRes.status, 400);

    // 2. Send Money Reconciliation (10,000 + 100 fee -> Cash +10,100, Digital -10,000)
    const sendRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
      branchId: branch.id,
      providerId,
      providerName: `JazzCash ${suffix}`,
      serviceType: 'SEND_MONEY',
      direction: 'OUTBOUND',
      principalAmount: 10000,
      cashAccountId: cashTill.id,
      digitalAccountId: jazzCash.id,
      providerRef: `REF-${suffix}`,
    });
    assert.equal(sendRes.status, 201);
    assert.equal(sendRes.body.transaction.serviceCharge, 100);

    const cashAfterSend = await prisma.paymentAccount.findUnique({ where: { id: cashTill.id } });
    const jcAfterSend = await prisma.paymentAccount.findUnique({ where: { id: jazzCash.id } });
    assert.equal(cashAfterSend?.currentBalance, 60100);
    assert.equal(jcAfterSend?.currentBalance, 40000);

    // 3. Duplicate Provider Reference Rejection
    const dupRefRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
      branchId: branch.id,
      providerId,
      providerName: `JazzCash ${suffix}`,
      serviceType: 'SEND_MONEY',
      direction: 'OUTBOUND',
      principalAmount: 1000,
      cashAccountId: cashTill.id,
      digitalAccountId: jazzCash.id,
      providerRef: `REF-${suffix}`,
    });
    assert.equal(dupRefRes.status, 409);

    // 4. Cash Out Reconciliation (10,000 - 100 fee -> Digital +10,000, Cash -9,900)
    const cashOutRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
      branchId: branch.id,
      providerId,
      providerName: `JazzCash ${suffix}`,
      serviceType: 'CASH_OUT',
      direction: 'INBOUND',
      principalAmount: 10000,
      serviceChargeOverride: 100,
      cashAccountId: cashTill.id,
      digitalAccountId: jazzCash.id,
    });
    assert.equal(cashOutRes.status, 201);

    const cashAfterOut = await prisma.paymentAccount.findUnique({ where: { id: cashTill.id } });
    const jcAfterOut = await prisma.paymentAccount.findUnique({ where: { id: jazzCash.id } });
    assert.equal(cashAfterOut?.currentBalance, 50200);
    assert.equal(jcAfterOut?.currentBalance, 50000);

    // 5. Easy Load Network & Transaction (Wallet -1,000, Cash +1,000, Commission 20)
    const netRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/easyload/networks', superToken, {
      code: `JAZZ_${suffix}`,
      name: `Jazz ${suffix}`,
      commissionRate: 2,
    });
    assert.equal(netRes.status, 201);

    const elRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/easyload/transactions', salesToken, {
      branchId: branch.id,
      networkId: netRes.body.network.id,
      walletAccountId: jazzCash.id,
      cashAccountId: cashTill.id,
      customerPhone: '03001234567',
      loadAmount: 1000,
      customerPaid: 1000,
    });
    assert.equal(elRes.status, 201);
    assert.equal(elRes.body.transaction.commission, 20);

    // 6. AI Receipt Scanner (Draft only, never auto-posts) + Invalid MIME rejection
    const aiRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/ai/extract', salesToken, {
      branchId: branch.id,
      fileName: 'receipt.jpg',
      mimeType: 'image/jpeg',
      fileSize: 1024,
      base64Content: 'dGVzdA==',
      mockOverride: {
        providerName: 'JazzCash',
        serviceType: 'SEND_MONEY',
        direction: 'OUTBOUND',
        principalAmount: 2500,
        serviceCharge: 25,
        providerRef: `AI-${suffix}`,
        confidence: 0.92,
      },
    });
    assert.equal(aiRes.status, 201);
    assert.equal(aiRes.body.draft.status, 'DRAFT');
    assert.equal(aiRes.body.draft.source, 'AI_RECEIPT');

    const badMimeRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/ai/extract', salesToken, {
      branchId: branch.id,
      fileName: 'malware.exe',
      mimeType: 'application/x-msdownload',
      fileSize: 1024,
      base64Content: 'dGVzdA==',
    });
    assert.equal(badMimeRes.status, 400);

    // 7. Reversal + Duplicate Reversal Rejection
    const revRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/reversals', superToken, {
      transactionId: sendRes.body.transaction.id,
      branchId: branch.id,
      reason: 'Customer cancelled send money',
    });
    assert.equal(revRes.status, 201);

    const dupRevRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/reversals', superToken, {
      transactionId: sendRes.body.transaction.id,
      branchId: branch.id,
      reason: 'Duplicate reversal',
    });
    assert.equal(dupRevRes.status, 409);

    console.log('PHASE 6 LIVE DB + HTTP INTEGRATION TESTS PASSED (7/7 scenarios).');
  } finally {
    server.close();
  }
}

runPhase6Tests()
  .catch((err) => {
    console.error('PHASE 6 TESTS FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import { accountService } from '../services/accountService.js';
import { inventoryMasterService } from '../services/inventoryMasterService.js';
import { supplierService } from '../services/supplierService.js';
import { purchaseService } from '../services/purchaseService.js';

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

async function runPhase7Tests() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const suffix = `${Date.now().toString().slice(-6)}_${Math.floor(Math.random() * 1000)}`;
    const password = 'Phase7Password123!';
    const passwordHash = await bcrypt.hash(password, 10);

    const branch = await prisma.branch.create({
      data: { code: `P7-${suffix}`, name: `Phase 7 Branch ${suffix}`, city: 'Karachi' },
    });

    const superAdmin = await prisma.user.create({
      data: { username: `p7_super_${suffix}`, fullName: 'P7 Super', passwordHash, role: 'SUPER_ADMIN' },
    });
    const salesUser = await prisma.user.create({
      data: { username: `p7_sales_${suffix}`, fullName: 'P7 Sales', passwordHash, role: 'SALES', assignedBranchId: branch.id },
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
      sessionId: 'p7-session',
    };

    const cashTill = await accountService.createAccount(superAuth, {
      name: `P7 Cash Till ${suffix}`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `P7C-${suffix}`,
      custodyTier: 'SALES_CUSTODY',
      branchId: branch.id,
      openingBalance: 10000,
      assignedUserIds: [salesUser.id],
    });

    const mgmtSafe = await accountService.createAccount(superAuth, {
      name: `P7 Mgmt Safe ${suffix}`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `P7M-${suffix}`,
      custodyTier: 'MANAGEMENT_SAFE',
      branchId: branch.id,
      openingBalance: 0,
      isManagementVault: true,
    });

    const jazzCash = await accountService.createAccount(superAuth, {
      name: `P7 JazzCash ${suffix}`,
      type: 'JAZZCASH',
      provider: 'JazzCash',
      accountNumber: `P7J-${suffix}`,
      branchId: branch.id,
      openingBalance: 50000,
      assignedUserIds: [salesUser.id],
    });

    // 1. Expense Category Configuration & Sales Restriction
    const salesCatRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses/categories', salesToken, {
      name: `Blocked Cat ${suffix}`,
    });
    assert.equal(salesCatRes.status, 403);

    const catRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses/categories', superToken, {
      name: `Utilities ${suffix}`,
      branchId: branch.id,
    });
    assert.equal(catRes.status, 201);
    const categoryId = catRes.body.category.id;

    // 2. Open Shift with Rs. 10,000 opening cash
    const shiftRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/shifts/start', salesToken, {
      branchId: branch.id,
      counterName: 'Counter P7',
      openingCash: 10000,
    });
    assert.equal(shiftRes.status, 201);
    const shiftId = shiftRes.body.shift.id;

    // 3. Mandatory Rs. 28,200 Closing Cash Scenario:
    // POS cash sales: +25,000
    const cat = await inventoryMasterService.createCategory(superAuth, `P7InvCat ${suffix}`);
    const brd = await inventoryMasterService.createBrand(superAuth, `P7InvBrd ${suffix}`);
    const unt = await inventoryMasterService.createUnit(superAuth, `P7InvUnt ${suffix}`, `U${suffix.slice(-3)}`);
    const prod = await inventoryMasterService.createProduct(superAuth, {
      sku: `P7-SKU-${suffix}`,
      name: `P7 Product ${suffix}`,
      categoryId: cat.id,
      brandId: brd.id,
      unitId: unt.id,
      productType: 'ACCESSORY',
      imeiTracked: false,
      defaultPurchaseCost: 15000,
      defaultSellingPrice: 25000,
      reorderLevel: 1,
    });
    const sup = await supplierService.createSupplier(superAuth, {
      name: `P7 Sup ${suffix}`,
      phone: '03001112233',
      openingBalance: 0,
      branchId: branch.id,
    });
    await purchaseService.createPurchase(superAuth, {
      branchId: branch.id,
      supplierId: sup.id,
      paymentMethod: 'CREDIT',
      discountAmount: 0,
      taxAmount: 0,
      additionalCharges: 0,
      paidAmount: 0,
      lines: [{ productId: prod.id, quantity: 2, unitCost: 15000 }],
    });

    const saleRes = await apiReq(baseUrl, 'POST', '/api/v1/sales', salesToken, {
      branchId: branch.id,
      shiftId,
      lines: [{ productId: prod.id, quantity: 1, unitPrice: 25000 }],
      payments: [{ paymentAccountId: cashTill.id, paymentMethod: 'CASH', appliedAmount: 25000 }],
    });
    assert.equal(saleRes.status, 201);

    // Send Money cash received: +10,100
    const sendRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
      branchId: branch.id,
      shiftId,
      providerName: 'JazzCash',
      serviceType: 'SEND_MONEY',
      direction: 'OUTBOUND',
      principalAmount: 10000,
      serviceChargeOverride: 100,
      cashAccountId: cashTill.id,
      digitalAccountId: jazzCash.id,
    });
    assert.equal(sendRes.status, 201);

    // Cash Out paid: -9,900
    const outRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
      branchId: branch.id,
      shiftId,
      providerName: 'JazzCash',
      serviceType: 'CASH_OUT',
      direction: 'INBOUND',
      principalAmount: 10000,
      serviceChargeOverride: 100,
      cashAccountId: cashTill.id,
      digitalAccountId: jazzCash.id,
    });
    assert.equal(outRes.status, 201);

    // Cash expense: -2,000
    const expRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses', salesToken, {
      branchId: branch.id,
      shiftId,
      categoryId,
      amount: 2000,
      description: 'Electricity bill',
      paymentMethod: 'CASH',
      paymentAccountId: cashTill.id,
    });
    assert.equal(expRes.status, 201);

    // Completed cash handover: -5,000
    const hndRes = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesToken, {
      branchId: branch.id,
      shiftId,
      fromAccountId: cashTill.id,
      toAccountId: mgmtSafe.id,
      amount: 5000,
    });
    assert.equal(hndRes.status, 201);

    const decHndRes = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${hndRes.body.handover.id}/decide`, superToken, {
      branchId: branch.id,
      action: 'ACCEPT',
    });
    assert.equal(decHndRes.status, 200);

    // Verify Expected Closing Cash = 28,200
    const sumRes = await apiReq(baseUrl, 'GET', `/api/v1/shifts/${shiftId}/summary`, salesToken);
    assert.equal(sumRes.status, 200);
    assert.equal(sumRes.body.expectedCash, 28200);

    // 4. Physical Cash Counting (Balanced, Shortage 200, Excess 300)
    const cntBal = await apiReq(baseUrl, 'POST', '/api/v1/shifts/cash-count', salesToken, {
      shiftId,
      branchId: branch.id,
      actualCash: 28200,
    });
    assert.equal(cntBal.status, 201);
    assert.equal(cntBal.body.cashCount.varianceType, 'BALANCED');

    const cntShort = await apiReq(baseUrl, 'POST', '/api/v1/shifts/cash-count', salesToken, {
      shiftId,
      branchId: branch.id,
      actualCash: 28000,
      reason: 'Shortage test',
    });
    assert.equal(cntShort.status, 201);
    assert.equal(cntShort.body.cashCount.varianceType, 'SHORTAGE');
    assert.equal(cntShort.body.cashCount.variance, -200);

    const cntExc = await apiReq(baseUrl, 'POST', '/api/v1/shifts/cash-count', salesToken, {
      shiftId,
      branchId: branch.id,
      actualCash: 28500,
      reason: 'Excess test',
    });
    assert.equal(cntExc.status, 201);
    assert.equal(cntExc.body.cashCount.varianceType, 'EXCESS');
    assert.equal(cntExc.body.cashCount.variance, 300);

    // 5. Shift Closure + Duplicate Closure Rejection + Closed Shift Expense Rejection
    const closeRes = await apiReq(baseUrl, 'POST', '/api/v1/shifts/close', salesToken, {
      shiftId,
      branchId: branch.id,
      actualCash: 28200,
    });
    assert.equal(closeRes.status, 201);
    assert.equal(closeRes.body.snapshot.expectedCash, 28200);

    const dupCloseRes = await apiReq(baseUrl, 'POST', '/api/v1/shifts/close', salesToken, {
      shiftId,
      branchId: branch.id,
      actualCash: 28200,
    });
    assert.equal(dupCloseRes.status, 409);

    const closedExpRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses', salesToken, {
      branchId: branch.id,
      shiftId,
      categoryId,
      amount: 100,
      description: 'After close',
      paymentMethod: 'CASH',
      paymentAccountId: cashTill.id,
    });
    assert.equal(closedExpRes.status, 403);

    // 6. Settlement Submission & Approval + Duplicate Approval Rejection
    const stlRes = await apiReq(baseUrl, 'POST', '/api/v1/shifts/settlements', salesToken, {
      branchId: branch.id,
      shiftId,
      submittedAmount: 28200,
    });
    assert.equal(stlRes.status, 201);

    const appStlRes = await apiReq(baseUrl, 'POST', `/api/v1/shifts/settlements/${stlRes.body.settlement.id}/decide`, superToken, {
      branchId: branch.id,
      action: 'APPROVE',
    });
    assert.equal(appStlRes.status, 200);
    assert.equal(appStlRes.body.settlement.status, 'APPROVED');

    const dupStlRes = await apiReq(baseUrl, 'POST', `/api/v1/shifts/settlements/${stlRes.body.settlement.id}/decide`, superToken, {
      branchId: branch.id,
      action: 'APPROVE',
    });
    assert.equal(dupStlRes.status, 409);

    // 7. Expense Reversal + Joi Unknown Field Rejection
    const revExpRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses/reversals', superToken, {
      expenseId: expRes.body.expense.id,
      branchId: branch.id,
      reason: 'Duplicate bill',
    });
    assert.equal(revExpRes.status, 201);

    const joiRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses/categories', superToken, {
      name: `JoiCat ${suffix}`,
      unknownHackField: true,
    });
    assert.equal(joiRes.status, 400);
    assert.equal(joiRes.body.code, 'VALIDATION_ERROR');

    console.log('PHASE 7 LIVE DB + HTTP INTEGRATION TESTS PASSED (7/7 scenarios).');
  } finally {
    server.close();
  }
}

runPhase7Tests()
  .catch((err) => {
    console.error('PHASE 7 TESTS FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

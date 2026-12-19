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

async function runPhase8Tests() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const suffix = `${Date.now().toString().slice(-6)}_${Math.floor(Math.random() * 1000)}`;
    const password = 'Phase8Password123!';
    const passwordHash = await bcrypt.hash(password, 10);

    const branchA = await prisma.branch.create({
      data: { code: `P8A-${suffix}`, name: `Phase 8 Branch A ${suffix}`, city: 'Karachi' },
    });
    const branchB = await prisma.branch.create({
      data: { code: `P8B-${suffix}`, name: `Phase 8 Branch B ${suffix}`, city: 'Lahore' },
    });

    const superAdmin = await prisma.user.create({
      data: { username: `p8_super_${suffix}`, fullName: 'P8 Super', passwordHash, role: 'SUPER_ADMIN' },
    });
    const salesUser = await prisma.user.create({
      data: { username: `p8_sales_${suffix}`, fullName: 'P8 Sales', passwordHash, role: 'SALES', assignedBranchId: branchA.id },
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
      sessionId: 'p8-session',
    };

    const cashTill = await accountService.createAccount(superAuth, {
      name: `P8 Cash ${suffix}`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `P8C-${suffix}`,
      custodyTier: 'SALES_CUSTODY',
      branchId: branchA.id,
      openingBalance: 100000,
      assignedUserIds: [salesUser.id],
    });
    const jazzCash = await accountService.createAccount(superAuth, {
      name: `P8 JC ${suffix}`,
      type: 'JAZZCASH',
      provider: 'JazzCash',
      accountNumber: `P8J-${suffix}`,
      branchId: branchA.id,
      openingBalance: 100000,
      assignedUserIds: [salesUser.id],
    });

    // 1. Mandatory Profit & Loss Reconciliation Scenario:
    // Net product sales: 500,000 | COGS: 350,000 | MS fee: 45,000 | Easy Load comm: 25,000 | Expenses: 80,000
    // Expected: Gross profit 150,000 | Total gross earnings 220,000 | Net operating profit 140,000
    const cat = await inventoryMasterService.createCategory(superAuth, `P8Cat ${suffix}`);
    const brd = await inventoryMasterService.createBrand(superAuth, `P8Brd ${suffix}`);
    const unt = await inventoryMasterService.createUnit(superAuth, `P8Unt ${suffix}`, `U${suffix.slice(-3)}`);
    const prod = await inventoryMasterService.createProduct(superAuth, {
      sku: `P8-SKU-${suffix}`,
      name: `P8 Product ${suffix}`,
      categoryId: cat.id,
      brandId: brd.id,
      unitId: unt.id,
      productType: 'ACCESSORY',
      imeiTracked: false,
      defaultPurchaseCost: 35000,
      defaultSellingPrice: 50000,
      reorderLevel: 1,
    });
    const sup = await supplierService.createSupplier(superAuth, {
      name: `P8 Sup ${suffix}`,
      phone: '03001112233',
      openingBalance: 0,
      branchId: branchA.id,
    });
    await purchaseService.createPurchase(superAuth, {
      branchId: branchA.id,
      supplierId: sup.id,
      paymentMethod: 'CREDIT',
      discountAmount: 0,
      taxAmount: 0,
      additionalCharges: 0,
      paidAmount: 0,
      lines: [{ productId: prod.id, quantity: 10, unitCost: 35000 }],
    });

    const saleRes = await apiReq(baseUrl, 'POST', '/api/v1/sales', salesToken, {
      branchId: branchA.id,
      lines: [{ productId: prod.id, quantity: 10, unitPrice: 50000 }],
      payments: [{ paymentAccountId: cashTill.id, paymentMethod: 'CASH', appliedAmount: 500000 }],
    });
    assert.equal(saleRes.status, 201);

    const msRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/transactions', salesToken, {
      branchId: branchA.id,
      providerName: 'JazzCash',
      serviceType: 'SEND_MONEY',
      direction: 'OUTBOUND',
      principalAmount: 10000,
      serviceChargeOverride: 45000,
      cashAccountId: cashTill.id,
      digitalAccountId: jazzCash.id,
    });
    assert.equal(msRes.status, 201);

    const netRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/easyload/networks', superToken, {
      code: `P8EL_${suffix}`,
      name: `P8 Network ${suffix}`,
      commissionRate: 50,
    });
    assert.equal(netRes.status, 201);

    const elRes = await apiReq(baseUrl, 'POST', '/api/v1/money-services/easyload/transactions', salesToken, {
      branchId: branchA.id,
      networkId: netRes.body.network.id,
      walletAccountId: jazzCash.id,
      cashAccountId: cashTill.id,
      customerPhone: '03001234567',
      loadAmount: 50000,
      customerPaid: 50000,
    });
    assert.equal(elRes.status, 201);

    const expCatRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses/categories', superToken, {
      name: `P8ExpCat ${suffix}`,
      branchId: branchA.id,
    });
    assert.equal(expCatRes.status, 201);

    const expRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses', salesToken, {
      branchId: branchA.id,
      categoryId: expCatRes.body.category.id,
      amount: 80000,
      description: 'Rent',
      paymentMethod: 'CASH',
      paymentAccountId: cashTill.id,
    });
    assert.equal(expRes.status, 201);

    const pnlRes = await apiReq(baseUrl, 'GET', `/api/v1/reports/profit-and-loss?branchId=${branchA.id}`, superToken);
    assert.equal(pnlRes.status, 200);
    assert.equal(pnlRes.body.netProductSales, 500000);
    assert.equal(pnlRes.body.netCogs, 350000);
    assert.equal(pnlRes.body.grossProductProfit, 150000);
    assert.equal(pnlRes.body.moneyServiceFeeIncome, 45000);
    assert.equal(pnlRes.body.easyLoadCommission, 25000);
    assert.equal(pnlRes.body.totalGrossEarnings, 220000);
    assert.equal(pnlRes.body.operatingExpenses, 80000);
    assert.equal(pnlRes.body.netOperatingProfit, 140000);

    // 2. Role & Branch Security
    const salesPnlRes = await apiReq(baseUrl, 'GET', '/api/v1/reports/profit-and-loss', salesToken);
    assert.equal(salesPnlRes.status, 403);

    const salesDashRes = await apiReq(baseUrl, 'GET', '/api/v1/reports/dashboard', salesToken);
    assert.equal(salesDashRes.status, 200);
    assert.equal(salesDashRes.body.mySalesTotal, 500000);

    const crossBranchRes = await apiReq(baseUrl, 'GET', `/api/v1/reports/sales?branchId=${branchB.id}`, salesToken);
    assert.equal(crossBranchRes.status, 403);

    // 3. Inventory, Receivables/Payables & Cash Flow Reports
    const invRes = await apiReq(baseUrl, 'GET', `/api/v1/reports/inventory?branchId=${branchA.id}`, superToken);
    assert.equal(invRes.status, 200);
    assert.equal(invRes.body.fifoValuation, 0);

    const rpRes = await apiReq(baseUrl, 'GET', `/api/v1/reports/receivables-payables?branchId=${branchA.id}`, superToken);
    assert.equal(rpRes.status, 200);
    assert.equal(rpRes.body.totalPayables, 350000);

    const cfRes = await apiReq(baseUrl, 'GET', `/api/v1/reports/cash-flow?branchId=${branchA.id}`, superToken);
    assert.equal(cfRes.status, 200);

    // 4. Joi Invalid Date Range & Unknown Field Rejection
    const badDateRes = await apiReq(
      baseUrl,
      'GET',
      '/api/v1/reports/profit-and-loss?from=2026-12-20T00:00:00Z&to=2026-12-01T00:00:00Z',
      superToken
    );
    assert.equal(badDateRes.status, 400);
    assert.equal(badDateRes.body.code, 'INVALID_DATE_RANGE');

    const joiUnknownRes = await apiReq(baseUrl, 'GET', '/api/v1/reports/sales?unknownParam=1', superToken);
    assert.equal(joiUnknownRes.status, 400);
    assert.equal(joiUnknownRes.body.code, 'VALIDATION_ERROR');

    console.log('PHASE 8 LIVE DB + HTTP INTEGRATION TESTS PASSED (4/4 scenarios).');
  } finally {
    server.close();
  }
}

runPhase8Tests()
  .catch((err) => {
    console.error('PHASE 8 TESTS FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

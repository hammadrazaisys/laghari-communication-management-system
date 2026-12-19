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

async function runPhase7AuditTests() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const suffix = `${Date.now().toString().slice(-6)}_${Math.floor(Math.random() * 1000)}`;
    const password = 'Audit7Password123!';
    const passwordHash = await bcrypt.hash(password, 10);

    const branch = await prisma.branch.create({
      data: { code: `P7A-${suffix}`, name: `P7 Audit Branch ${suffix}`, city: 'Karachi' },
    });

    const superAdmin = await prisma.user.create({
      data: { username: `p7a_super_${suffix}`, fullName: 'P7A Super', passwordHash, role: 'SUPER_ADMIN' },
    });
    const salesUser = await prisma.user.create({
      data: { username: `p7a_sales_${suffix}`, fullName: 'P7A Sales', passwordHash, role: 'SALES', assignedBranchId: branch.id },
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
      sessionId: 'p7a-session',
    };

    // Mandatory Complete Cash Reconciliation Scenario (Expected: Rs. 30,200):
    // Opening: 10,000 + POS: 25,000 + Send Money: 10,100 + Cust Collection: 3,000 + Mgmt Transfer In: 5,000 + Supplier Refund: 1,000
    // - Cash Out: 9,900 - Expenses: 2,000 - Cash Purchase: 4,000 - Supplier Payment: 3,000 - Handover: 5,000 = 30,200
    const cashTill = await accountService.createAccount(superAuth, {
      name: `P7A Cash Till ${suffix}`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `P7AC-${suffix}`,
      custodyTier: 'SALES_CUSTODY',
      branchId: branch.id,
      openingBalance: 10000,
      assignedUserIds: [salesUser.id],
    });

    const mgmtSafe = await accountService.createAccount(superAuth, {
      name: `P7A Mgmt Safe ${suffix}`,
      type: 'PHYSICAL_CASH',
      provider: 'Cash',
      accountNumber: `P7AM-${suffix}`,
      custodyTier: 'MANAGEMENT_SAFE',
      branchId: branch.id,
      openingBalance: 50000,
      isManagementVault: true,
    });

    const jazzCash = await accountService.createAccount(superAuth, {
      name: `P7A JazzCash ${suffix}`,
      type: 'JAZZCASH',
      provider: 'JazzCash',
      accountNumber: `P7AJ-${suffix}`,
      branchId: branch.id,
      openingBalance: 50000,
      assignedUserIds: [salesUser.id],
    });

    const shiftRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/shifts/start', salesToken, {
      branchId: branch.id,
      counterName: 'Counter Audit 7',
      openingCash: 10000,
    });
    assert.equal(shiftRes.status, 201);
    const shiftId = shiftRes.body.shift.id;

    // Master data
    const cat = await inventoryMasterService.createCategory(superAuth, `P7ACat ${suffix}`);
    const brd = await inventoryMasterService.createBrand(superAuth, `P7ABrd ${suffix}`);
    const unt = await inventoryMasterService.createUnit(superAuth, `P7AUnt ${suffix}`, `U${suffix.slice(-3)}`);
    const prod = await inventoryMasterService.createProduct(superAuth, {
      sku: `P7A-SKU-${suffix}`,
      name: `P7A Product ${suffix}`,
      categoryId: cat.id,
      brandId: brd.id,
      unitId: unt.id,
      productType: 'ACCESSORY',
      imeiTracked: false,
      defaultPurchaseCost: 2000,
      defaultSellingPrice: 25000,
      reorderLevel: 1,
    });
    const sup = await supplierService.createSupplier(superAuth, {
      name: `P7A Sup ${suffix}`,
      phone: '03001112233',
      openingBalance: 0,
      branchId: branch.id,
    });

    // Cash purchase: -4,000 (2 units @ 2,000, paid 4,000 cash) + Credit purchase: 3,000 (2 units @ 1,500)
    await purchaseService.createPurchase(superAuth, {
      branchId: branch.id,
      supplierId: sup.id,
      paymentMethod: 'CASH',
      paymentAccountId: cashTill.id,
      discountAmount: 0,
      taxAmount: 0,
      additionalCharges: 0,
      paidAmount: 4000,
      lines: [{ productId: prod.id, quantity: 2, unitCost: 2000 }],
    });
    const creditPurch = await purchaseService.createPurchase(superAuth, {
      branchId: branch.id,
      supplierId: sup.id,
      paymentMethod: 'CREDIT',
      discountAmount: 0,
      taxAmount: 0,
      additionalCharges: 0,
      paidAmount: 0,
      lines: [{ productId: prod.id, quantity: 2, unitCost: 1500 }],
    });

    // Supplier payment: -3,000 cash
    await purchaseService.recordSupplierPayment(superAuth, {
      supplierId: sup.id,
      branchId: branch.id,
      amount: 3000,
      paymentMethod: 'CASH',
      paymentAccountId: cashTill.id,
    });

    // Supplier cash refund: +1,000 cash (via purchase return of 1 unit @ 1500 with 1000 cash refund)
    await purchaseService.postPurchaseReturn(superAuth, {
      purchaseId: creditPurch.id,
      branchId: branch.id,
      refundAmount: 1000,
      refundMethod: 'CASH',
      refundAccountId: cashTill.id,
      reason: 'Supplier cash refund test',
      lines: [{ productId: prod.id, quantity: 1 }],
    });

    // POS cash sale: +25,000
    const saleRes = await apiReq(baseUrl, 'POST', '/api/v1/sales', salesToken, {
      branchId: branch.id,
      shiftId,
      lines: [{ productId: prod.id, quantity: 1, unitPrice: 25000 }],
      payments: [{ paymentAccountId: cashTill.id, paymentMethod: 'CASH', appliedAmount: 25000 }],
    });
    assert.equal(saleRes.status, 201);

    // Customer credit sale + Rs. 3,000 cash collection
    const custRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/customers', salesToken, {
      name: `P7A Cust ${suffix}`,
      mobile: '03009990011',
      branchId: branch.id,
    });
    assert.equal(custRes.status, 201);
    const custSaleRes = await apiReq(baseUrl, 'POST', '/api/v1/sales', salesToken, {
      branchId: branch.id,
      shiftId,
      customerId: custRes.body.customer.id,
      lines: [{ productId: prod.id, quantity: 1, unitPrice: 5000 }],
      payments: [],
    });
    assert.equal(custSaleRes.status, 201);
    const collRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/customers/collect', salesToken, {
      customerId: custRes.body.customer.id,
      branchId: branch.id,
      shiftId,
      saleId: custSaleRes.body.sale.id,
      amount: 3000,
      paymentMethod: 'CASH',
      paymentAccountId: cashTill.id,
    });
    assert.equal(collRes.status, 201);

    // Cash received from management: +5,000 (AccountTransfer)
    await accountService.executeTransfer(superAuth, {
      branchId: branch.id,
      fromAccountId: mgmtSafe.id,
      toAccountId: cashTill.id,
      amount: 5000,
      notes: 'Float issued by management',
    });

    // Send Money: +10,100 cash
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

    // Cash Out: -9,900 cash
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

    // Cash Expense: -2,000
    const expCatRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses/categories', superToken, {
      name: `P7A ExpCat ${suffix}`,
      branchId: branch.id,
    });
    assert.equal(expCatRes.status, 201);
    const expRes = await apiReq(baseUrl, 'POST', '/api/v1/expenses', salesToken, {
      branchId: branch.id,
      shiftId,
      categoryId: expCatRes.body.category.id,
      amount: 2000,
      description: 'Shop tea & supplies',
      paymentMethod: 'CASH',
      paymentAccountId: cashTill.id,
    });
    assert.equal(expRes.status, 201);

    // Completed Cash Handover: -5,000
    const hndRes = await apiReq(baseUrl, 'POST', '/api/v1/shifts/handovers', salesToken, {
      branchId: branch.id,
      shiftId,
      fromAccountId: cashTill.id,
      toAccountId: mgmtSafe.id,
      amount: 5000,
    });
    assert.equal(hndRes.status, 201);
    const decRes = await apiReq(baseUrl, 'POST', `/api/v1/shifts/handovers/${hndRes.body.handover.id}/decide`, superToken, {
      branchId: branch.id,
      action: 'ACCEPT',
    });
    assert.equal(decRes.status, 200);

    // Verify Shift Summary Expected Cash == Rs. 30,200 AND PaymentAccount.currentBalance == Rs. 30,200
    const sumRes = await apiReq(baseUrl, 'GET', `/api/v1/shifts/${shiftId}/summary`, salesToken);
    assert.equal(sumRes.status, 200);
    assert.equal(sumRes.body.expectedCash, 30200);

    const tillAfter = await prisma.paymentAccount.findUnique({ where: { id: cashTill.id } });
    assert.equal(tillAfter?.currentBalance, 30200);

    console.log('PHASE 7 AUDIT TESTS PASSED (Rs. 30,200 complete cash reconciliation verified).');
  } finally {
    server.close();
  }
}

runPhase7AuditTests()
  .catch((err) => {
    console.error('PHASE 7 AUDIT TESTS FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import { inventoryMasterService as inventoryService } from '../services/inventoryMasterService.js';
import { supplierService } from '../services/supplierService.js';
import { purchaseService } from '../services/purchaseService.js';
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

async function runPhase5AuditTests() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
  const suffix = Date.now().toString().slice(-6);
  const password = 'AuditPassword123!';
  const passwordHash = await bcrypt.hash(password, 10);

  const branchA = await prisma.branch.create({
    data: { code: `P5A-${suffix}`, name: `Phase5 Audit Branch A ${suffix}`, city: 'Karachi' },
  });
  const branchB = await prisma.branch.create({
    data: { code: `P5B-${suffix}`, name: `Phase5 Audit Branch B ${suffix}`, city: 'Lahore' },
  });

  const superAdmin = await prisma.user.create({
    data: {
      username: `p5a_super_${suffix}`,
      fullName: 'P5 Audit Super Admin',
      passwordHash,
      role: 'SUPER_ADMIN',
    },
  });
  const salesUserA = await prisma.user.create({
    data: {
      username: `p5a_sales_${suffix}`,
      fullName: 'P5 Audit Sales A',
      passwordHash,
      role: 'SALES',
      assignedBranchId: branchA.id,
    },
  });
  const salesUserB = await prisma.user.create({
    data: {
      username: `p5a_salesb_${suffix}`,
      fullName: 'P5 Audit Sales B',
      passwordHash,
      role: 'SALES',
      assignedBranchId: branchB.id,
    },
  });

  const login = async (username: string) => {
    const res = await apiReq(baseUrl, 'POST', '/api/v1/auth/login', undefined, { username, password });
    assert.equal(res.status, 200);
    return res.body.token as string;
  };

  const superToken = await login(superAdmin.username);
  const salesAToken = await login(salesUserA.username);
  const salesBToken = await login(salesUserB.username);

  const superAuth = {
    userId: superAdmin.id,
    username: superAdmin.username,
    fullName: superAdmin.fullName,
    role: 'SUPER_ADMIN' as const,
    assignedBranchId: null,
    permissions: [],
    sessionId: 'audit-session',
  };

  // Master data
  const category = await inventoryService.createCategory(superAuth, `P5A Cat ${suffix}`);
  const brand = await inventoryService.createBrand(superAuth, `P5A Brand ${suffix}`);
  const unit = await inventoryService.createUnit(superAuth, `P5A Unit ${suffix}`, `U${suffix.slice(-3)}`);

  const prodFifo = await inventoryService.createProduct(superAuth, {
    sku: `P5A-FIFO-${suffix}`,
    name: `P5A FIFO Item ${suffix}`,
    categoryId: category.id,
    brandId: brand.id,
    unitId: unit.id,
    productType: 'ACCESSORY',
    imeiTracked: false,
    defaultPurchaseCost: 1000,
    defaultSellingPrice: 1500,
    reorderLevel: 2,
  });

  const prodLedger = await inventoryService.createProduct(superAuth, {
    sku: `P5A-LDG-${suffix}`,
    name: `P5A Ledger Item ${suffix}`,
    categoryId: category.id,
    brandId: brand.id,
    unitId: unit.id,
    productType: 'ACCESSORY',
    imeiTracked: false,
    defaultPurchaseCost: 500,
    defaultSellingPrice: 1000,
    reorderLevel: 1,
  });

  const supplier = await supplierService.createSupplier(superAuth, {
    name: `P5A Supplier ${suffix}`,
    phone: '03001112233',
    openingBalance: 0,
    branchId: branchA.id,
  });

  const cashTillA = await accountService.createAccount(superAuth, {
    name: `P5A Cash Till ${suffix}`,
    type: 'PHYSICAL_CASH',
    provider: 'Cash',
    accountNumber: `CASH-${suffix}`,
    custodyTier: 'SALES_CUSTODY',
    branchId: branchA.id,
    openingBalance: 100000,
    assignedUserIds: [salesUserA.id],
  });

  const jazzCashA = await accountService.createAccount(superAuth, {
    name: `P5A JazzCash ${suffix}`,
    type: 'JAZZCASH',
    provider: 'JazzCash',
    accountNumber: `JC-${suffix}`,
    branchId: branchA.id,
    openingBalance: 50000,
    assignedUserIds: [salesUserA.id],
  });

  const inactiveAcc = await accountService.createAccount(superAuth, {
    name: `P5A Inactive ${suffix}`,
    type: 'PHYSICAL_CASH',
    provider: 'Cash',
    accountNumber: `INACT-${suffix}`,
    custodyTier: 'SALES_CUSTODY',
    branchId: branchA.id,
    openingBalance: 1000,
    assignedUserIds: [salesUserA.id],
  });
  await prisma.paymentAccount.update({ where: { id: inactiveAcc.id }, data: { status: 'INACTIVE' } });

  // 1. Shift Opening & Duplicate Shift Rejection
  const shiftRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/shifts/start', salesAToken, {
    branchId: branchA.id,
    counterName: 'Counter Audit 1',
    openingCash: 5000,
  });
  assert.equal(shiftRes.status, 201);
  const shiftA = shiftRes.body.shift;

  const dupShiftRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/shifts/start', salesAToken, {
    branchId: branchA.id,
    counterName: 'Counter Audit 2',
    openingCash: 0,
  });
  assert.equal(dupShiftRes.status, 409);

  // 2. Mandatory FIFO Reconciliation Scenario:
  // Layer A: 3 units @ 1000, Layer B: 5 units @ 1200
  await purchaseService.createPurchase(superAuth, {
    branchId: branchA.id,
    supplierId: supplier.id,
    paymentMethod: 'CREDIT',
    discountAmount: 0,
    taxAmount: 0,
    additionalCharges: 0,
    paidAmount: 0,
    lines: [{ productId: prodFifo.id, quantity: 3, unitCost: 1000 }],
  });
  await purchaseService.createPurchase(superAuth, {
    branchId: branchA.id,
    supplierId: supplier.id,
    paymentMethod: 'CREDIT',
    discountAmount: 0,
    taxAmount: 0,
    additionalCharges: 0,
    paidAmount: 0,
    lines: [{ productId: prodFifo.id, quantity: 5, unitCost: 1200 }],
  });

  // Sell 5 units @ 1500
  const fifoSaleRes = await apiReq(baseUrl, 'POST', '/api/v1/sales', salesAToken, {
    branchId: branchA.id,
    shiftId: shiftA.id,
    lines: [{ productId: prodFifo.id, quantity: 5, unitPrice: 1500 }],
    payments: [{ paymentAccountId: cashTillA.id, paymentMethod: 'CASH', appliedAmount: 7500, tenderedAmount: 8000 }],
  });
  assert.equal(fifoSaleRes.status, 201);
  const fifoSale = fifoSaleRes.body.sale;
  assert.equal(fifoSale.grandTotal, 7500);
  assert.equal(fifoSale.totalCogs, 5400); // 3*1000 + 2*1200
  assert.equal(fifoSale.grossProfit, 2100);

  const stockAfterFifo = await prisma.branchStock.findUnique({
    where: { branchId_productId: { branchId: branchA.id, productId: prodFifo.id } },
  });
  assert.equal(stockAfterFifo?.quantity, 3);
  const remainingLayers = await prisma.fifoCostLayer.findMany({
    where: { branchId: branchA.id, productId: prodFifo.id, remainingQty: { gt: 0 } },
  });
  const remainingVal = remainingLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0);
  assert.equal(remainingVal, 3600); // 3 * 1200

  // 3. Mandatory Customer Ledger Reconciliation Scenario:
  // Purchase 10,000 -> Pay 4,000 -> Receivable 6,000 -> Pay 2,000 -> Receivable 4,000 -> Return 1,000 -> Final 3,000
  await purchaseService.createPurchase(superAuth, {
    branchId: branchA.id,
    supplierId: supplier.id,
    paymentMethod: 'CREDIT',
    discountAmount: 0,
    taxAmount: 0,
    additionalCharges: 0,
    paidAmount: 0,
    lines: [{ productId: prodLedger.id, quantity: 20, unitCost: 500 }],
  });

  const custRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/customers', salesAToken, {
    name: `Ledger Customer ${suffix}`,
    mobile: '03009998877',
    branchId: branchA.id,
  });
  assert.equal(custRes.status, 201);
  const customerId = custRes.body.customer.id;

  const custSaleRes = await apiReq(baseUrl, 'POST', '/api/v1/sales', salesAToken, {
    branchId: branchA.id,
    shiftId: shiftA.id,
    customerId,
    lines: [{ productId: prodLedger.id, quantity: 10, unitPrice: 1000 }],
    payments: [{ paymentAccountId: cashTillA.id, paymentMethod: 'CASH', appliedAmount: 4000 }],
  });
  assert.equal(custSaleRes.status, 201);
  const custSaleId = custSaleRes.body.sale.id;

  const collectRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/customers/collect', salesAToken, {
    customerId,
    branchId: branchA.id,
    shiftId: shiftA.id,
    saleId: custSaleId,
    amount: 2000,
    paymentMethod: 'JAZZCASH',
    paymentAccountId: jazzCashA.id,
  });
  assert.equal(collectRes.status, 201);

  const returnCreditRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/returns', salesAToken, {
    saleId: custSaleId,
    branchId: branchA.id,
    shiftId: shiftA.id,
    refundAmount: 0,
    refundMethod: 'NONE',
    reason: 'Customer returned 1 unit against receivable',
    lines: [{ productId: prodLedger.id, quantity: 1, condition: 'RESALABLE' }],
  });
  assert.equal(returnCreditRes.status, 201);

  const ledgerRes = await apiReq(baseUrl, 'GET', `/api/v1/sales/customers/${customerId}/ledger`, salesAToken);
  assert.equal(ledgerRes.status, 200);
  assert.equal(ledgerRes.body.closingBalance, 3000);

  // 4. Excess Return Quantity Rejection
  const excessRetRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/returns', salesAToken, {
    saleId: custSaleId,
    branchId: branchA.id,
    refundAmount: 0,
    reason: 'Excess return test',
    lines: [{ productId: prodLedger.id, quantity: 10, condition: 'RESALABLE' }],
  });
  assert.equal(excessRetRes.status, 400);

  // 5. Inactive Account Rejection
  const inactivePayRes = await apiReq(baseUrl, 'POST', '/api/v1/sales', salesAToken, {
    branchId: branchA.id,
    lines: [{ productId: prodLedger.id, quantity: 1, unitPrice: 1000 }],
    payments: [{ paymentAccountId: inactiveAcc.id, paymentMethod: 'CASH', appliedAmount: 1000 }],
  });
  assert.equal(inactivePayRes.status, 404);

  // 6. Concurrency: Two simultaneous sales competing for remaining 3 units of prodFifo (each requesting 2 units)
  const [c1, c2] = await Promise.all([
    apiReq(baseUrl, 'POST', '/api/v1/sales', salesAToken, {
      branchId: branchA.id,
      customerId,
      lines: [{ productId: prodFifo.id, quantity: 2, unitPrice: 1500 }],
      payments: [],
    }),
    apiReq(baseUrl, 'POST', '/api/v1/sales', salesAToken, {
      branchId: branchA.id,
      customerId,
      lines: [{ productId: prodFifo.id, quantity: 2, unitPrice: 1500 }],
      payments: [],
    }),
  ]);
  const statuses = [c1.status, c2.status].sort();
  assert.deepEqual(statuses, [201, 400]);

  // 7. Role & Branch Security + Joi Unknown Field Rejection
  const superWriteRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/shifts/start', superToken, {
    branchId: 'ALL',
    counterName: 'Blocked Super',
    openingCash: 0,
  });
  assert.equal(superWriteRes.status, 400);

  const crossBranchRes = await apiReq(baseUrl, 'POST', '/api/v1/sales', salesBToken, {
    branchId: branchA.id,
    lines: [{ productId: prodLedger.id, quantity: 1, unitPrice: 1000 }],
    payments: [],
  });
  assert.equal(crossBranchRes.status, 403);

  const joiUnknownRes = await apiReq(baseUrl, 'POST', '/api/v1/sales/customers', salesAToken, {
    name: 'Joi Test',
    mobile: '03001234567',
    unknownHackField: true,
  });
  assert.equal(joiUnknownRes.status, 400);
  assert.equal(joiUnknownRes.body.code, 'VALIDATION_ERROR');

  console.log('PHASE 5 AUDIT TESTS PASSED (7/7 scenarios).');
  } finally {
    server.close();
  }
}

runPhase5AuditTests()
  .catch((err) => {
    console.error('PHASE 5 AUDIT TESTS FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

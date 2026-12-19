import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import bcrypt from 'bcryptjs';

async function run() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

  const ts = Date.now();
  const userIds: string[] = [];
  let brId = '';
  let catId = '';
  let brandId = '';
  let unitId = '';
  let prodId = '';
  let supId = '';
  let cashAccId = '';
  let bankAccId = '';
  let inactiveAccId = '';

  try {
    const saUsername = `sa_p4a_${ts}`;
    const saPassword = 'StrongPassword123!';
    const bootRes = await fetch(`${baseUrl}/auth/bootstrap`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-bootstrap-token': env.BOOTSTRAP_SUPER_ADMIN_TOKEN || '',
      },
      body: JSON.stringify({ username: saUsername, fullName: 'Phase4 Audit SA', password: saPassword }),
    });
    if (bootRes.status === 201) {
      userIds.push(((await bootRes.json()) as any).user.id);
    } else {
      const sa = await prisma.user.create({
        data: {
          username: saUsername,
          fullName: 'Phase4 Audit SA',
          passwordHash: await bcrypt.hash(saPassword, 10),
          role: 'SUPER_ADMIN',
        },
      });
      userIds.push(sa.id);
    }

    const saToken = ((await (await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: saUsername, password: saPassword }),
    })).json()) as any).token as string;
    const headers = { 'content-type': 'application/json', authorization: `Bearer ${saToken}` };

    brId = ((await (await fetch(`${baseUrl}/branches`, { method: 'POST', headers, body: JSON.stringify({ code: `A4${ts.toString().slice(-5)}`, name: 'Audit Branch', city: 'Karachi' }) })).json()) as any).branch.id;

    // Create SALES user & verify 403 on account creation
    const salesUsername = `sales_p4a_${ts}`;
    const salesUserRes = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ username: salesUsername, fullName: 'Sales Audit', password: 'SalesPassword123!', role: 'SALES', assignedBranchId: brId }),
    });
    userIds.push(((await salesUserRes.json()) as any).user.id);
    const salesToken = ((await (await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: salesUsername, password: 'SalesPassword123!' }),
    })).json()) as any).token as string;

    const salesCreateAcc = await fetch(`${baseUrl}/accounts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${salesToken}` },
      body: JSON.stringify({ name: 'Unauth', type: 'PHYSICAL_CASH', provider: 'Till', accountNumber: 'T1', branchId: brId }),
    });
    assert.equal(salesCreateAcc.status, 403);

    // Super Admin ALL scope write blocked (400)
    const allWriteAcc = await fetch(`${baseUrl}/accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'All Scope', type: 'PHYSICAL_CASH', provider: 'Till', accountNumber: 'T2', branchId: 'ALL' }),
    });
    assert.equal(allWriteAcc.status, 400);

    // Create accounts
    cashAccId = ((await (await fetch(`${baseUrl}/accounts`, { method: 'POST', headers, body: JSON.stringify({ name: `Cash ${ts}`, type: 'PHYSICAL_CASH', provider: 'Till', accountNumber: `C-${ts}`, branchId: brId, openingBalance: 50000 }) })).json()) as any).account.id;
    bankAccId = ((await (await fetch(`${baseUrl}/accounts`, { method: 'POST', headers, body: JSON.stringify({ name: `Bank ${ts}`, type: 'BANK', provider: 'Meezan', accountNumber: `B-${ts}`, branchId: brId, openingBalance: 10000 }) })).json()) as any).account.id;
    inactiveAccId = ((await (await fetch(`${baseUrl}/accounts`, { method: 'POST', headers, body: JSON.stringify({ name: `Inact ${ts}`, type: 'BANK', provider: 'HBL', accountNumber: `I-${ts}`, branchId: brId, openingBalance: 10000 }) })).json()) as any).account.id;
    await fetch(`${baseUrl}/accounts/${inactiveAccId}`, { method: 'PATCH', headers, body: JSON.stringify({ status: 'INACTIVE' }) });

    // Same-account transfer rejected
    const sameTrf = await fetch(`${baseUrl}/accounts/transfers`, { method: 'POST', headers, body: JSON.stringify({ fromAccountId: cashAccId, toAccountId: cashAccId, branchId: brId, amount: 1000 }) });
    assert.equal(sameTrf.status, 400);

    // Insufficient balance transfer rejected
    const insTrf = await fetch(`${baseUrl}/accounts/transfers`, { method: 'POST', headers, body: JSON.stringify({ fromAccountId: bankAccId, toAccountId: cashAccId, branchId: brId, amount: 999999 }) });
    assert.equal(insTrf.status, 400);

    // Duplicate transfer idempotency
    const idemKey = `trf-idem-${ts}`;
    const t1 = await fetch(`${baseUrl}/accounts/transfers`, { method: 'POST', headers, body: JSON.stringify({ fromAccountId: cashAccId, toAccountId: bankAccId, branchId: brId, amount: 5000, idempotencyKey: idemKey }) });
    assert.equal(t1.status, 201);
    const t2 = await fetch(`${baseUrl}/accounts/transfers`, { method: 'POST', headers, body: JSON.stringify({ fromAccountId: cashAccId, toAccountId: bankAccId, branchId: brId, amount: 5000, idempotencyKey: idemKey }) });
    assert.equal(t2.status, 201);
    assert.equal(((await t1.json()) as any).transfer.id, ((await t2.json()) as any).transfer.id);

    // Purchase + Account integration
    catId = ((await (await fetch(`${baseUrl}/inventory/categories`, { method: 'POST', headers, body: JSON.stringify({ name: `A4Cat_${ts}` }) })).json()) as any).category.id;
    brandId = ((await (await fetch(`${baseUrl}/inventory/brands`, { method: 'POST', headers, body: JSON.stringify({ name: `A4Br_${ts}` }) })).json()) as any).brand.id;
    unitId = ((await (await fetch(`${baseUrl}/inventory/units`, { method: 'POST', headers, body: JSON.stringify({ name: `A4Un_${ts}`, shortName: 'PCS' }) })).json()) as any).unit.id;
    prodId = ((await (await fetch(`${baseUrl}/inventory/products`, { method: 'POST', headers, body: JSON.stringify({ sku: `A4SKU-${ts}`, name: 'Audit Cable', categoryId: catId, brandId, unitId, defaultPurchaseCost: 1000, defaultSellingPrice: 1500 }) })).json()) as any).product.id;
    supId = ((await (await fetch(`${baseUrl}/purchases/suppliers`, { method: 'POST', headers, body: JSON.stringify({ name: `Audit Sup ${ts}`, phone: '03001112223', branchId: brId }) })).json()) as any).supplier.id;

    // Inactive account rejected on purchase
    const inactPur = await fetch(`${baseUrl}/purchases`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ supplierId: supId, branchId: brId, paidAmount: 1000, paymentMethod: 'BANK', paymentAccountId: inactiveAccId, lines: [{ productId: prodId, quantity: 1, unitCost: 1000 }] }),
    });
    assert.equal(inactPur.status, 404);

    // Cash purchase (5 @ 1000 = 5000, paid 5000 from cashAccId -> 45000 - 5000 = 40000)
    const cashPur = await fetch(`${baseUrl}/purchases`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ supplierId: supId, branchId: brId, paidAmount: 5000, paymentMethod: 'CASH', paymentAccountId: cashAccId, lines: [{ productId: prodId, quantity: 5, unitCost: 1000 }] }),
    });
    assert.equal(cashPur.status, 201);
    const cashLed = (await (await fetch(`${baseUrl}/accounts/${cashAccId}/ledger`, { headers })).json()) as any;
    assert.equal(cashLed.reconciledBalance, 40000);
    assert.equal(cashLed.matchesCachedBalance, true);

    console.log('PHASE 4 AUDIT TESTS PASSED (10/10).');
  } finally {
    if (supId) {
      await prisma.supplierLedgerEntry.deleteMany({ where: { supplierId: supId } });
      await prisma.purchaseLine.deleteMany({ where: { purchase: { supplierId: supId } } });
      await prisma.purchase.deleteMany({ where: { supplierId: supId } });
      await prisma.supplier.deleteMany({ where: { id: supId } });
    }
    if (brId) {
      await prisma.stockMovement.deleteMany({ where: { branchId: brId } });
      await prisma.fifoCostLayer.deleteMany({ where: { branchId: brId } });
      await prisma.branchStock.deleteMany({ where: { branchId: brId } });
      await prisma.accountTransfer.deleteMany({ where: { branchId: brId } });
      await prisma.accountLedgerEntry.deleteMany({ where: { branchId: brId } });
      await prisma.paymentAccount.deleteMany({ where: { branchId: brId } });
      await prisma.auditLog.deleteMany({ where: { branchId: brId } });
    }
    if (prodId) await prisma.product.deleteMany({ where: { id: prodId } });
    if (catId) await prisma.category.deleteMany({ where: { id: catId } });
    if (brandId) await prisma.brand.deleteMany({ where: { id: brandId } });
    if (unitId) await prisma.unit.deleteMany({ where: { id: unitId } });
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (brId) await prisma.branch.deleteMany({ where: { id: brId } });
    server.close();
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

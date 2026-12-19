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
  let saUserId = '';
  let brId = '';
  let catId = '';
  let brandId = '';
  let unitId = '';
  let prodId = '';
  let supId = '';

  try {
    const saUsername = `sa_p3_${ts}`;
    const saPassword = 'StrongPassword123!';
    const bootRes = await fetch(`${baseUrl}/auth/bootstrap`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-bootstrap-token': env.BOOTSTRAP_SUPER_ADMIN_TOKEN || '',
      },
      body: JSON.stringify({ username: saUsername, fullName: 'Phase3 SA', password: saPassword }),
    });
    if (bootRes.status === 201) {
      saUserId = ((await bootRes.json()) as any).user.id;
    } else {
      saUserId = (
        await prisma.user.create({
          data: {
            username: saUsername,
            fullName: 'Phase3 SA',
            passwordHash: await bcrypt.hash(saPassword, 10),
            role: 'SUPER_ADMIN',
          },
        })
      ).id;
    }

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: saUsername, password: saPassword }),
    });
    assert.equal(loginRes.status, 200);
    const token = ((await loginRes.json()) as any).token as string;
    const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };

    brId = ((await (await fetch(`${baseUrl}/branches`, { method: 'POST', headers, body: JSON.stringify({ code: `P3B${ts.toString().slice(-4)}`, name: 'P3 Branch', city: 'Karachi' }) })).json()) as any).branch.id;
    catId = ((await (await fetch(`${baseUrl}/inventory/categories`, { method: 'POST', headers, body: JSON.stringify({ name: `P3Cat_${ts}` }) })).json()) as any).category.id;
    brandId = ((await (await fetch(`${baseUrl}/inventory/brands`, { method: 'POST', headers, body: JSON.stringify({ name: `P3Brand_${ts}` }) })).json()) as any).brand.id;
    unitId = ((await (await fetch(`${baseUrl}/inventory/units`, { method: 'POST', headers, body: JSON.stringify({ name: `P3Unit_${ts}`, shortName: 'PCS' }) })).json()) as any).unit.id;
    prodId = ((await (await fetch(`${baseUrl}/inventory/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sku: `P3SKU-${ts}`, name: 'P3 Charger', categoryId: catId, brandId, unitId, defaultPurchaseCost: 500, defaultSellingPrice: 800, imeiTracked: false }),
    })).json()) as any).product.id;

    // 1. Create Supplier
    const supRes = await fetch(`${baseUrl}/purchases/suppliers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `Karachi Wholesale ${ts}`, phone: '03001234567', branchId: brId, openingBalance: 0 }),
    });
    assert.equal(supRes.status, 201);
    supId = ((await supRes.json()) as any).supplier.id;

    // 2. Partial Purchase: 10 @ 500 = 5,000; Paid = 2,000; Outstanding = 3,000
    const purRes = await fetch(`${baseUrl}/purchases`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        supplierId: supId,
        branchId: brId,
        paidAmount: 2000,
        paymentMethod: 'CASH',
        lines: [{ productId: prodId, quantity: 10, unitCost: 500 }],
      }),
    });
    assert.equal(purRes.status, 201);
    const purJson = ((await purRes.json()) as any).purchase;
    assert.equal(purJson.grandTotal, 5000);
    assert.equal(purJson.outstandingAmount, 3000);
    assert.equal(purJson.paymentStatus, 'PARTIALLY_PAID');

    // 3. Supplier Payment: Rs 1,000 -> Remaining Payable = 2,000
    const payRes = await fetch(`${baseUrl}/purchases/payments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ supplierId: supId, branchId: brId, amount: 1000, paymentMethod: 'BANK' }),
    });
    assert.equal(payRes.status, 201);

    // 4. Purchase Return: 2 @ 500 = 1,000 -> Remaining Payable = 1,000
    const retRes = await fetch(`${baseUrl}/purchases/returns`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        purchaseId: purJson.id,
        branchId: brId,
        reason: 'Defective chargers',
        lines: [{ productId: prodId, quantity: 2 }],
      }),
    });
    assert.equal(retRes.status, 201);

    // 5. Verify Supplier Ledger reconciliation: 5000 - (2000 + 1000) - 1000 = 1000
    const ledRes = await fetch(`${baseUrl}/purchases/suppliers/${supId}/ledger?branchId=${brId}`, { headers });
    assert.equal(ledRes.status, 200);
    const ledJson = (await ledRes.json()) as any;
    assert.equal(ledJson.totalPurchases, 5000);
    assert.equal(ledJson.totalPayments, 3000);
    assert.equal(ledJson.totalReturns, 1000);
    assert.equal(ledJson.closingBalance, 1000);

    console.log('PHASE 3 LIVE DB + HTTP INTEGRATION TESTS PASSED (5/5).');
  } finally {
    if (supId) {
      await prisma.supplierLedgerEntry.deleteMany({ where: { supplierId: supId } });
      await prisma.purchaseReturnLine.deleteMany({ where: { return: { supplierId: supId } } });
      await prisma.purchaseReturn.deleteMany({ where: { supplierId: supId } });
      await prisma.supplierPayment.deleteMany({ where: { supplierId: supId } });
      await prisma.purchaseLine.deleteMany({ where: { purchase: { supplierId: supId } } });
      await prisma.purchase.deleteMany({ where: { supplierId: supId } });
      await prisma.supplier.deleteMany({ where: { id: supId } });
    }
    if (brId) {
      await prisma.stockMovement.deleteMany({ where: { branchId: brId } });
      await prisma.fifoCostLayer.deleteMany({ where: { branchId: brId } });
      await prisma.branchStock.deleteMany({ where: { branchId: brId } });
      await prisma.auditLog.deleteMany({ where: { branchId: brId } });
    }
    if (prodId) await prisma.product.deleteMany({ where: { id: prodId } });
    if (catId) await prisma.category.deleteMany({ where: { id: catId } });
    if (brandId) await prisma.brand.deleteMany({ where: { id: brandId } });
    if (unitId) await prisma.unit.deleteMany({ where: { id: unitId } });
    if (saUserId) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: saUserId } });
      await prisma.session.deleteMany({ where: { userId: saUserId } });
      await prisma.user.deleteMany({ where: { id: saUserId } });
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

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
  let cashAccId = '';
  let jcAccId = '';
  let custId = '';

  try {
    const saUsername = `sa_p5_${ts}`;
    const saPassword = 'StrongPassword123!';
    const bootRes = await fetch(`${baseUrl}/auth/bootstrap`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-bootstrap-token': env.BOOTSTRAP_SUPER_ADMIN_TOKEN || '',
      },
      body: JSON.stringify({ username: saUsername, fullName: 'Phase5 SA', password: saPassword }),
    });
    if (bootRes.status === 201) {
      saUserId = ((await bootRes.json()) as any).user.id;
    } else {
      saUserId = (
        await prisma.user.create({
          data: {
            username: saUsername,
            fullName: 'Phase5 SA',
            passwordHash: await bcrypt.hash(saPassword, 10),
            role: 'SUPER_ADMIN',
          },
        })
      ).id;
    }

    const token = ((await (await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: saUsername, password: saPassword }),
    })).json()) as any).token as string;
    const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };

    brId = ((await (await fetch(`${baseUrl}/branches`, { method: 'POST', headers, body: JSON.stringify({ code: `P5B${ts.toString().slice(-4)}`, name: 'P5 Branch', city: 'Karachi' }) })).json()) as any).branch.id;
    catId = ((await (await fetch(`${baseUrl}/inventory/categories`, { method: 'POST', headers, body: JSON.stringify({ name: `P5Cat_${ts}` }) })).json()) as any).category.id;
    brandId = ((await (await fetch(`${baseUrl}/inventory/brands`, { method: 'POST', headers, body: JSON.stringify({ name: `P5Br_${ts}` }) })).json()) as any).brand.id;
    unitId = ((await (await fetch(`${baseUrl}/inventory/units`, { method: 'POST', headers, body: JSON.stringify({ name: `P5Un_${ts}`, shortName: 'PCS' }) })).json()) as any).unit.id;
    prodId = ((await (await fetch(`${baseUrl}/inventory/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sku: `P5SKU-${ts}`, name: 'P5 Charger', categoryId: catId, brandId, unitId, defaultPurchaseCost: 500, defaultSellingPrice: 800 }),
    })).json()) as any).product.id;

    // Opening stock: 10 @ 500
    await fetch(`${baseUrl}/inventory/opening-stock`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ branchId: brId, productId: prodId, quantity: 10, unitCost: 500, reference: `OPEN-P5-${ts}` }),
    });

    cashAccId = ((await (await fetch(`${baseUrl}/accounts`, { method: 'POST', headers, body: JSON.stringify({ name: `P5 Cash ${ts}`, type: 'PHYSICAL_CASH', provider: 'Till', accountNumber: `C5-${ts}`, branchId: brId, openingBalance: 10000 }) })).json()) as any).account.id;
    jcAccId = ((await (await fetch(`${baseUrl}/accounts`, { method: 'POST', headers, body: JSON.stringify({ name: `P5 JC ${ts}`, type: 'JAZZCASH', provider: 'JazzCash', accountNumber: `J5-${ts}`, branchId: brId, openingBalance: 5000 }) })).json()) as any).account.id;

    // Start shift
    const shiftRes = await fetch(`${baseUrl}/sales/shifts/start`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ branchId: brId, counterName: 'Counter 1', openingCash: 10000 }),
    });
    assert.equal(shiftRes.status, 201);
    const shiftId = ((await shiftRes.json()) as any).shift.id;

    // Create Customer
    const custRes = await fetch(`${baseUrl}/sales/customers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `Ahmed Raza ${ts}`, mobile: '03009998887', branchId: brId }),
    });
    assert.equal(custRes.status, 201);
    custId = ((await custRes.json()) as any).customer.id;

    // 1. Walk-in unpaid sale rejected (400)
    const walkinUnpaid = await fetch(`${baseUrl}/sales`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ branchId: brId, shiftId, lines: [{ productId: prodId, quantity: 1, unitPrice: 800 }], payments: [] }),
    });
    assert.equal(walkinUnpaid.status, 400);

    // 2. Split-payment Walk-in Sale: 5 @ 800 = 4000 (Cash 2000 + JazzCash 2000), COGS = 2500, Profit = 1500
    const splitSale = await fetch(`${baseUrl}/sales`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        branchId: brId,
        shiftId,
        lines: [{ productId: prodId, quantity: 5, unitPrice: 800 }],
        payments: [
          { paymentAccountId: cashAccId, paymentMethod: 'CASH', appliedAmount: 2000, tenderedAmount: 2000 },
          { paymentAccountId: jcAccId, paymentMethod: 'JAZZCASH', appliedAmount: 2000 },
        ],
      }),
    });
    assert.equal(splitSale.status, 201);
    const splitJson = ((await splitSale.json()) as any).sale;
    assert.equal(splitJson.grandTotal, 4000);
    assert.equal(splitJson.totalCogs, 2500);
    assert.equal(splitJson.grossProfit, 1500);

    // 3. Credit Sale for Registered Customer: 2 @ 800 = 1600, Paid = 0
    const creditSale = await fetch(`${baseUrl}/sales`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        branchId: brId,
        shiftId,
        customerId: custId,
        lines: [{ productId: prodId, quantity: 2, unitPrice: 800 }],
        payments: [],
      }),
    });
    assert.equal(creditSale.status, 201);
    const creditSaleId = ((await creditSale.json()) as any).sale.id;

    // 4. Collect Customer Payment: Rs 1,000 -> Outstanding = 600
    const colRes = await fetch(`${baseUrl}/sales/customers/collect`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ customerId: custId, branchId: brId, shiftId, saleId: creditSaleId, amount: 1000, paymentMethod: 'CASH', paymentAccountId: cashAccId }),
    });
    assert.equal(colRes.status, 201);

    // 5. Partial Sale Return on splitSale: 1 @ 800 = 800, refund 800 from cashAccId
    const retRes = await fetch(`${baseUrl}/sales/returns`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        saleId: splitJson.id,
        branchId: brId,
        shiftId,
        refundAmount: 800,
        refundMethod: 'CASH',
        refundAccountId: cashAccId,
        reason: 'Customer returned 1 unit',
        lines: [{ productId: prodId, quantity: 1, condition: 'RESALABLE' }],
      }),
    });
    assert.equal(retRes.status, 201);

    // 6. Verify Customer Ledger closing balance = 1600 - 1000 = 600
    const custLed = (await (await fetch(`${baseUrl}/sales/customers/${custId}/ledger?branchId=${brId}`, { headers })).json()) as any;
    assert.equal(custLed.closingBalance, 600);

    console.log('PHASE 5 LIVE DB + HTTP INTEGRATION TESTS PASSED (6/6).');
  } finally {
    if (brId) {
      await prisma.customerLedgerEntry.deleteMany({ where: { branchId: brId } });
      await prisma.saleReturnLine.deleteMany({ where: { return: { branchId: brId } } });
      await prisma.saleReturn.deleteMany({ where: { branchId: brId } });
      await prisma.customerPayment.deleteMany({ where: { branchId: brId } });
      await prisma.salePayment.deleteMany({ where: { sale: { branchId: brId } } });
      await prisma.saleLine.deleteMany({ where: { sale: { branchId: brId } } });
      await prisma.sale.deleteMany({ where: { branchId: brId } });
      await prisma.shift.deleteMany({ where: { branchId: brId } });
      await prisma.customer.deleteMany({ where: { branchId: brId } });
      await prisma.stockMovement.deleteMany({ where: { branchId: brId } });
      await prisma.fifoCostLayer.deleteMany({ where: { branchId: brId } });
      await prisma.branchStock.deleteMany({ where: { branchId: brId } });
      await prisma.accountLedgerEntry.deleteMany({ where: { branchId: brId } });
      await prisma.paymentAccount.deleteMany({ where: { branchId: brId } });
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

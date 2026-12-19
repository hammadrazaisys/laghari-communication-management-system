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
  let br1Id = '';
  let br2Id = '';
  let catId = '';
  let brandId = '';
  let unitId = '';
  let prodNonSerialId = '';
  let prodSerialId = '';

  try {
    // Bootstrap or login Super Admin
    const saUsername = `sa_p2_${ts}`;
    const saPassword = 'StrongPassword123!';
    const bootRes = await fetch(`${baseUrl}/auth/bootstrap`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-bootstrap-token': env.BOOTSTRAP_SUPER_ADMIN_TOKEN || '',
      },
      body: JSON.stringify({ username: saUsername, fullName: 'Phase2 SA', password: saPassword }),
    });
    if (bootRes.status === 201) {
      saUserId = ((await bootRes.json()) as any).user.id;
    } else {
      saUserId = (
        await prisma.user.create({
          data: {
            username: saUsername,
            fullName: 'Phase2 SA',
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

    // Create 2 branches
    br1Id = ((await (await fetch(`${baseUrl}/branches`, { method: 'POST', headers, body: JSON.stringify({ code: `P2A${ts.toString().slice(-4)}`, name: 'Branch A', city: 'Karachi' }) })).json()) as any).branch.id;
    br2Id = ((await (await fetch(`${baseUrl}/branches`, { method: 'POST', headers, body: JSON.stringify({ code: `P2B${ts.toString().slice(-4)}`, name: 'Branch B', city: 'Lahore' }) })).json()) as any).branch.id;

    // Master Data
    catId = ((await (await fetch(`${baseUrl}/inventory/categories`, { method: 'POST', headers, body: JSON.stringify({ name: `Cat_${ts}` }) })).json()) as any).category.id;
    brandId = ((await (await fetch(`${baseUrl}/inventory/brands`, { method: 'POST', headers, body: JSON.stringify({ name: `Brand_${ts}` }) })).json()) as any).brand.id;
    unitId = ((await (await fetch(`${baseUrl}/inventory/units`, { method: 'POST', headers, body: JSON.stringify({ name: `Unit_${ts}`, shortName: 'PCS' }) })).json()) as any).unit.id;

    // Joi unknown field rejection
    const badProd = await fetch(`${baseUrl}/inventory/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sku: `BAD-${ts}`, name: 'Bad', categoryId: catId, brandId, unitId, extraField: 123 }),
    });
    assert.equal(badProd.status, 400);

    // Create non-serialized & serialized products
    prodNonSerialId = ((await (await fetch(`${baseUrl}/inventory/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sku: `CHG-${ts}`, name: 'Type-C Charger', categoryId: catId, brandId, unitId, defaultPurchaseCost: 500, defaultSellingPrice: 800, imeiTracked: false }),
    })).json()) as any).product.id;

    prodSerialId = ((await (await fetch(`${baseUrl}/inventory/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sku: `PHN-${ts}`, name: 'Galaxy A15', categoryId: catId, brandId, unitId, defaultPurchaseCost: 40000, defaultSellingPrice: 45000, imeiTracked: true }),
    })).json()) as any).product.id;

    // Opening Stock (Non-serialized: 10 @ 500)
    const openNon = await fetch(`${baseUrl}/inventory/opening-stock`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ branchId: br1Id, productId: prodNonSerialId, quantity: 10, unitCost: 500, reference: `OPEN-NS-${ts}` }),
    });
    assert.equal(openNon.status, 201);

    // Opening Stock (Serialized: 1 @ 40000)
    const imei1 = `356999${ts.toString().slice(-9)}`;
    const openSer = await fetch(`${baseUrl}/inventory/opening-stock`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ branchId: br1Id, productId: prodSerialId, quantity: 1, unitCost: 40000, reference: `OPEN-S-${ts}`, devices: [{ imei1, condition: 'NEW' }] }),
    });
    assert.equal(openSer.status, 201);

    // Duplicate IMEI rejected (409)
    const dupImei = await fetch(`${baseUrl}/inventory/opening-stock`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ branchId: br1Id, productId: prodSerialId, quantity: 1, unitCost: 40000, reference: `OPEN-DUP-${ts}`, devices: [{ imei1, condition: 'NEW' }] }),
    });
    assert.equal(dupImei.status, 409);

    // Negative adjustment > available rejected (400)
    const badAdj = await fetch(`${baseUrl}/inventory/adjustments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ branchId: br1Id, productId: prodNonSerialId, adjustmentType: 'ADJUSTMENT_OUT', quantity: 99, reason: 'Too many', reference: `ADJ-BAD-${ts}` }),
    });
    assert.equal(badAdj.status, 400);

    // Valid negative adjustment (2 units) -> 8 remaining
    const goodAdj = await fetch(`${baseUrl}/inventory/adjustments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ branchId: br1Id, productId: prodNonSerialId, adjustmentType: 'ADJUSTMENT_OUT', quantity: 2, reason: 'Damaged', reference: `ADJ-OK-${ts}` }),
    });
    assert.equal(goodAdj.status, 201);

    // Branch transfer dispatch (3 units BR1 -> BR2) & receive
    const trfDisp = await fetch(`${baseUrl}/inventory/transfers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ fromBranchId: br1Id, toBranchId: br2Id, productId: prodNonSerialId, quantity: 3, reference: `TRF-${ts}` }),
    });
    assert.equal(trfDisp.status, 201);
    const trfId = ((await trfDisp.json()) as any).transfer.id;

    const trfRecv = await fetch(`${baseUrl}/inventory/transfers/${trfId}/receive`, {
      method: 'POST',
      headers,
    });
    assert.equal(trfRecv.status, 200);

    // Duplicate receipt rejected (409)
    const dupRecv = await fetch(`${baseUrl}/inventory/transfers/${trfId}/receive`, {
      method: 'POST',
      headers,
    });
    assert.equal(dupRecv.status, 409);

    // Physical Stock Count on BR2 (system=3, counted=4 -> variance +1)
    const countRes = await fetch(`${baseUrl}/inventory/counts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ branchId: br2Id, productId: prodNonSerialId, countedQty: 4, reason: 'Found extra unit', reference: `CNT-${ts}` }),
    });
    assert.equal(countRes.status, 201);
    assert.equal(((await countRes.json()) as any).session.variance, 1);

    console.log('PHASE 2 LIVE DB + HTTP INTEGRATION TESTS PASSED (10/10).');
  } finally {
    const branchIds = [br1Id, br2Id].filter(Boolean);
    const prodIds = [prodNonSerialId, prodSerialId].filter(Boolean);
    if (branchIds.length > 0) {
      await prisma.stockCountSession.deleteMany({ where: { branchId: { in: branchIds } } });
      await prisma.stockTransfer.deleteMany({ where: { fromBranchId: { in: branchIds } } });
      await prisma.stockMovement.deleteMany({ where: { branchId: { in: branchIds } } });
      await prisma.inventoryDevice.deleteMany({ where: { branchId: { in: branchIds } } });
      await prisma.fifoCostLayer.deleteMany({ where: { branchId: { in: branchIds } } });
      await prisma.branchStock.deleteMany({ where: { branchId: { in: branchIds } } });
      await prisma.auditLog.deleteMany({ where: { branchId: { in: branchIds } } });
    }
    if (prodIds.length > 0) await prisma.product.deleteMany({ where: { id: { in: prodIds } } });
    if (catId) await prisma.category.deleteMany({ where: { id: catId } });
    if (brandId) await prisma.brand.deleteMany({ where: { id: brandId } });
    if (unitId) await prisma.unit.deleteMany({ where: { id: unitId } });
    if (saUserId) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: saUserId } });
      await prisma.session.deleteMany({ where: { userId: saUserId } });
      await prisma.user.deleteMany({ where: { id: saUserId } });
    }
    if (branchIds.length > 0) await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
    server.close();
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

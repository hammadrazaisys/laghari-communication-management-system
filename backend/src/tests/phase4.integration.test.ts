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
  let cashAccId = '';
  let jcAccId = '';

  try {
    const saUsername = `sa_p4_${ts}`;
    const saPassword = 'StrongPassword123!';
    const bootRes = await fetch(`${baseUrl}/auth/bootstrap`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-bootstrap-token': env.BOOTSTRAP_SUPER_ADMIN_TOKEN || '',
      },
      body: JSON.stringify({ username: saUsername, fullName: 'Phase4 SA', password: saPassword }),
    });
    if (bootRes.status === 201) {
      saUserId = ((await bootRes.json()) as any).user.id;
    } else {
      saUserId = (
        await prisma.user.create({
          data: {
            username: saUsername,
            fullName: 'Phase4 SA',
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

    brId = ((await (await fetch(`${baseUrl}/branches`, { method: 'POST', headers, body: JSON.stringify({ code: `P4B${ts.toString().slice(-4)}`, name: 'P4 Branch', city: 'Karachi' }) })).json()) as any).branch.id;

    // 1. Create Physical Cash account (Rs 100,000) & JazzCash (Rs 50,000)
    const cashRes = await fetch(`${baseUrl}/accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `Main Safe ${ts}`, type: 'PHYSICAL_CASH', provider: 'Safe', accountNumber: `SAFE-${ts}`, branchId: brId, openingBalance: 100000, custodyTier: 'MANAGEMENT_SAFE' }),
    });
    assert.equal(cashRes.status, 201);
    cashAccId = ((await cashRes.json()) as any).account.id;

    const jcRes = await fetch(`${baseUrl}/accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `JazzCash ${ts}`, type: 'JAZZCASH', provider: 'JazzCash', accountNumber: `0300-${ts.toString().slice(-7)}`, branchId: brId, openingBalance: 50000 }),
    });
    assert.equal(jcRes.status, 201);
    jcAccId = ((await jcRes.json()) as any).account.id;

    // 2. Reject custodyTier on non-PHYSICAL_CASH
    const badTier = await fetch(`${baseUrl}/accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Bad JC', type: 'JAZZCASH', provider: 'JazzCash', accountNumber: '0300111', branchId: brId, custodyTier: 'SALES_CUSTODY' }),
    });
    assert.equal(badTier.status, 400);

    // 3. Internal Transfer: Cash -> JazzCash Rs 20,000
    const trfRes = await fetch(`${baseUrl}/accounts/transfers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ fromAccountId: cashAccId, toAccountId: jcAccId, branchId: brId, amount: 20000 }),
    });
    assert.equal(trfRes.status, 201);
    const trfId = ((await trfRes.json()) as any).transfer.id;

    // 4. Ledger reconciliation: Cash = 80,000, JazzCash = 70,000
    const cashLed = (await (await fetch(`${baseUrl}/accounts/${cashAccId}/ledger`, { headers })).json()) as any;
    assert.equal(cashLed.reconciledBalance, 80000);
    assert.equal(cashLed.matchesCachedBalance, true);

    const jcLed = (await (await fetch(`${baseUrl}/accounts/${jcAccId}/ledger`, { headers })).json()) as any;
    assert.equal(jcLed.reconciledBalance, 70000);
    assert.equal(jcLed.matchesCachedBalance, true);

    // 5. Reverse transfer -> Cash back to 100,000, JazzCash back to 50,000
    const revRes = await fetch(`${baseUrl}/accounts/transfers/${trfId}/reverse`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Entered wrong amount' }),
    });
    assert.equal(revRes.status, 200);

    const cashLedAfter = (await (await fetch(`${baseUrl}/accounts/${cashAccId}/ledger`, { headers })).json()) as any;
    assert.equal(cashLedAfter.reconciledBalance, 100000);

    console.log('PHASE 4 LIVE DB + HTTP INTEGRATION TESTS PASSED (5/5).');
  } finally {
    if (brId) {
      await prisma.accountTransfer.deleteMany({ where: { branchId: brId } });
      await prisma.accountLedgerEntry.deleteMany({ where: { branchId: brId } });
      await prisma.paymentAccount.deleteMany({ where: { branchId: brId } });
      await prisma.auditLog.deleteMany({ where: { branchId: brId } });
    }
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

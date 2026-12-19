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

  const createdUserIds: string[] = [];
  const createdBranchIds: string[] = [];

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as any;
    assert.equal(healthJson.db, 'connected');

    // 2. Super Admin bootstrap (or login if already bootstrapped)
    const saUsername = `sa_int_${Date.now()}`;
    const saPassword = 'StrongPassword123!';
    const bootRes = await fetch(`${baseUrl}/auth/bootstrap`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-bootstrap-token': env.BOOTSTRAP_SUPER_ADMIN_TOKEN || '',
      },
      body: JSON.stringify({
        username: saUsername,
        fullName: 'Integration Super Admin',
        password: saPassword,
      }),
    });

    if (bootRes.status === 201) {
      const bootJson = (await bootRes.json()) as any;
      createdUserIds.push(bootJson.user.id);

      // Duplicate bootstrap must be rejected with 409
      const dupBootRes = await fetch(`${baseUrl}/auth/bootstrap`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-bootstrap-token': env.BOOTSTRAP_SUPER_ADMIN_TOKEN || '',
        },
        body: JSON.stringify({
          username: `${saUsername}_2`,
          fullName: 'Dup',
          password: saPassword,
        }),
      });
      assert.equal(dupBootRes.status, 409);
    } else {
      const sa = await prisma.user.create({
        data: {
          username: saUsername,
          fullName: 'Integration Super Admin',
          passwordHash: await bcrypt.hash(saPassword, 10),
          role: 'SUPER_ADMIN',
        },
      });
      createdUserIds.push(sa.id);
    }

    // 3. Invalid login rejected
    const badLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: saUsername, password: 'WrongPassword!' }),
    });
    assert.equal(badLoginRes.status, 401);

    // 4. Valid login
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: saUsername, password: saPassword }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = (await loginRes.json()) as any;
    const saToken = loginJson.token as string;
    assert.ok(saToken);

    // 5. Protected /me without token -> 401, with token -> 200
    const unauthMe = await fetch(`${baseUrl}/auth/me`);
    assert.equal(unauthMe.status, 401);
    const authMe = await fetch(`${baseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${saToken}` },
    });
    assert.equal(authMe.status, 200);

    // 6. Joi unknown field rejection on branch creation -> 400 VALIDATION_ERROR
    const badBranchRes = await fetch(`${baseUrl}/branches`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${saToken}`,
      },
      body: JSON.stringify({
        code: `T${Date.now().toString().slice(-5)}`,
        name: 'Test Branch',
        city: 'Karachi',
        unexpectedField: 'should_fail',
      }),
    });
    assert.equal(badBranchRes.status, 400);
    const badBranchJson = (await badBranchRes.json()) as any;
    assert.equal(badBranchJson.code, 'VALIDATION_ERROR');

    // 7. Create Branch
    const brCode = `BR${Date.now().toString().slice(-5)}`;
    const brRes = await fetch(`${baseUrl}/branches`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${saToken}`,
      },
      body: JSON.stringify({ code: brCode, name: 'Integration Branch', city: 'Karachi' }),
    });
    assert.equal(brRes.status, 201);
    const brJson = (await brRes.json()) as any;
    const branchId = brJson.branch.id as string;
    createdBranchIds.push(branchId);

    // 8. Create SALES user & test deactivate -> login blocked
    const salesUsername = `sales_${Date.now()}`;
    const salesRes = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${saToken}`,
      },
      body: JSON.stringify({
        username: salesUsername,
        fullName: 'Integration Sales',
        password: 'SalesPassword123!',
        role: 'SALES',
        assignedBranchId: branchId,
      }),
    });
    assert.equal(salesRes.status, 201);
    const salesJson = (await salesRes.json()) as any;
    const salesUserId = salesJson.user.id as string;
    createdUserIds.push(salesUserId);

    // Deactivate SALES user
    const deactRes = await fetch(`${baseUrl}/users/${salesUserId}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${saToken}`,
      },
      body: JSON.stringify({ status: 'INACTIVE' }),
    });
    assert.equal(deactRes.status, 200);

    const inactiveLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: salesUsername, password: 'SalesPassword123!' }),
    });
    assert.equal(inactiveLogin.status, 403);

    // 9. Logout revokes session
    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { authorization: `Bearer ${saToken}` },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutMe = await fetch(`${baseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${saToken}` },
    });
    assert.equal(afterLogoutMe.status, 401);

    // 10. Verify Audit Logs persisted in PostgreSQL
    const auditCount = await prisma.auditLog.count({
      where: { entityId: { in: [branchId, salesUserId] } },
    });
    assert.ok(auditCount >= 3, `Expected >= 3 audit logs, got ${auditCount}`);

    console.log('PHASE 1 LIVE DB + HTTP INTEGRATION TESTS PASSED (10/10).');
  } finally {
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdBranchIds.length > 0) {
      await prisma.branch.deleteMany({ where: { id: { in: createdBranchIds } } });
    }
    server.close();
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

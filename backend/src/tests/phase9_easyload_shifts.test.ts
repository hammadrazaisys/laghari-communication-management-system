import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { createApp } from '../app.js';
import type { Server } from 'node:http';

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  const app = createApp();
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const BASE = `http://localhost:${port}/api/v1`;

  async function api(path: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
    const res = await fetch(`${BASE}${path}`, {
      method: opts.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as any;
    return { status: res.status, ok: res.ok, data };
  }

  const suffix = Date.now().toString().slice(-6);
  const pwHash = await bcrypt.hash('TestPass#1', 10);
  const createdIds: any = {};

  try {
    const brA = await prisma.branch.create({ data: { code: `EL9-A-${suffix}`, name: 'EL9 Branch A', city: 'Karachi' } });
    const brB = await prisma.branch.create({ data: { code: `EL9-B-${suffix}`, name: 'EL9 Branch B', city: 'Lahore' } });
    createdIds.branches = [brA.id, brB.id];

    const sa = await prisma.user.create({ data: { username: `el9_sa_${suffix}`, fullName: 'EL9 SA', passwordHash: pwHash, role: 'SUPER_ADMIN', status: 'ACTIVE' } });
    const sales = await prisma.user.create({ data: { username: `el9_s_${suffix}`, fullName: 'EL9 Sales', passwordHash: pwHash, role: 'SALES', status: 'ACTIVE', assignedBranchId: brA.id } });
    createdIds.users = [sa.id, sales.id];

    const saToken = (await api('/auth/login', { method: 'POST', body: { username: sa.username, password: 'TestPass#1' } })).data.token;
    const sToken = (await api('/auth/login', { method: 'POST', body: { username: sales.username, password: 'TestPass#1' } })).data.token;
    assert(saToken && sToken, 'Tokens issued');

    // Accounts: SALES_CUSTODY till + MANAGEMENT_SAFE + LOAD_WALLET + JazzCash
    const till = await prisma.paymentAccount.create({
      data: { branchId: brA.id, name: 'EL9 Till', type: 'PHYSICAL_CASH', provider: 'CASH', accountNumber: `EL9T-${suffix}`, custodyTier: 'SALES_CUSTODY', openingBalance: 10000, currentBalance: 10000, assignedUserIds: [sales.id], status: 'ACTIVE', createdById: sa.id },
    });
    const bank = await prisma.paymentAccount.create({
      data: { branchId: brA.id, name: 'EL9 Bank', type: 'BANK', provider: 'HBL', accountNumber: `EL9B-${suffix}`, openingBalance: 50000, currentBalance: 50000, assignedUserIds: [sa.id], status: 'ACTIVE', createdById: sa.id },
    });
    const wallet = await prisma.paymentAccount.create({
      data: { branchId: brA.id, name: 'EL9 Wallet', type: 'LOAD_WALLET', provider: 'Jazz', accountNumber: `EL9W-${suffix}`, openingBalance: 5000, currentBalance: 5000, assignedUserIds: [sa.id, sales.id], status: 'ACTIVE', createdById: sa.id },
    });
    const shift = await prisma.shift.create({
      data: { shiftNo: `EL9-SHF-${suffix}`, branchId: brA.id, userId: sales.id, counterName: 'C1', openingCash: 10000, status: 'ACTIVE' },
    });
    const expCat = await prisma.expenseCategory.create({ data: { name: `EL9 Exp ${suffix}`, status: 'ACTIVE', createdById: sa.id } });
    createdIds.expCat = expCat.id;

    // 1. Cash expense custody attribution check
    const conflict = await api('/expenses', {
      method: 'POST', token: saToken,
      body: { branchId: brA.id, categoryId: expCat.id, amount: 200, description: 'SA from till', paymentMethod: 'CASH', paymentAccountId: till.id },
    });
    assert(conflict.status === 409 && conflict.data.code === 'SHIFT_CUSTODY_CONFLICT', `Expected 409 SHIFT_CUSTODY_CONFLICT, got ${conflict.status} ${JSON.stringify(conflict.data)}`);

    const salesExp = await api('/expenses', {
      method: 'POST', token: sToken,
      body: { branchId: brA.id, categoryId: expCat.id, amount: 200, description: 'Tea from till', paymentMethod: 'CASH', paymentAccountId: till.id },
    });
    assert(salesExp.ok && salesExp.data.expense?.shiftId === shift.id, `Expected auto-linked shiftId, got ${JSON.stringify(salesExp.data)}`);

    const sumRes = await api(`/shifts/${shift.id}/summary`, { token: sToken });
    assert(sumRes.ok && Number(sumRes.data.expectedCash) === 9800, `Expected 9800 after auto-linked cash expense, got ${JSON.stringify(sumRes.data.expectedCash)}`);

    // 2. Easy Load Network, Vendor, Package, Purchase, Payment & Ledger
    const net = await api('/money-services/easyload/networks', { method: 'POST', token: saToken, body: { code: `EL9N${suffix}`, name: 'EL9 Jazz', commissionRate: 2 } });
    assert(net.ok, `Create network failed: ${net.status}`);
    createdIds.netId = net.data.network.id;

    const vend = await api('/money-services/easyload/vendors', { method: 'POST', token: saToken, body: { code: `EL9V${suffix}`, name: 'EL9 Vendor', phone: '03001112233', branchId: brA.id } });
    assert(vend.ok, `Create vendor failed: ${vend.status}`);
    createdIds.vendorId = vend.data.vendor.id;

    const pkg = await api('/money-services/easyload/packages', { method: 'POST', token: saToken, body: { code: `EL9P${suffix}`, name: 'EL9 Monthly', networkId: createdIds.netId, packageType: 'HYBRID', faceValue: 1000, defaultCost: 950, defaultSalePrice: 1000, validityDays: 30 } });
    assert(pkg.ok, `Create package failed: ${pkg.status}`);
    createdIds.pkgId = pkg.data.package.id;

    const pur = await api('/money-services/easyload/purchases', {
      method: 'POST', token: saToken,
      body: { branchId: brA.id, vendorId: createdIds.vendorId, networkId: createdIds.netId, walletAccountId: wallet.id, faceValue: 10000, purchaseCost: 9800, paidAmount: 5000, paymentAccountId: bank.id },
    });
    assert(pur.ok && Number(pur.data.purchase.creditPayable) === 4800, `Purchase failed: ${pur.status} ${JSON.stringify(pur.data)}`);

    const pay = await api(`/money-services/easyload/vendors/${createdIds.vendorId}/payments`, {
      method: 'POST', token: saToken,
      body: { branchId: brA.id, amount: 4800, paymentAccountId: bank.id, notes: 'Clear payable' },
    });
    assert(pay.ok, `Vendor payment failed: ${pay.status}`);

    const ledger = await api(`/money-services/easyload/vendors/${createdIds.vendorId}/ledger?branchId=${brA.id}`, { token: saToken });
    assert(ledger.ok && Number(ledger.data.summary.totalPurchases) === 9800 && Number(ledger.data.summary.totalPayments) === 9800 && Number(ledger.data.summary.closingPayable) === 0, `Ledger mismatch: ${JSON.stringify(ledger.data.summary)}`);

    // 3. Easy Load transaction + history list
    const elTxn = await api('/money-services/easyload/transactions', {
      method: 'POST', token: sToken,
      body: { branchId: brA.id, shiftId: shift.id, networkId: createdIds.netId, walletAccountId: wallet.id, cashAccountId: till.id, customerPhone: '03009998877', loadAmount: 500, customerPaid: 500 },
    });
    assert(elTxn.ok, `EasyLoad txn failed: ${elTxn.status} ${JSON.stringify(elTxn.data)}`);
    const elList = await api(`/money-services/easyload/transactions?branchId=${brA.id}`, { token: sToken });
    assert(elList.ok && (elList.data.transactions || []).length === 1, `Expected 1 EL txn, got ${JSON.stringify(elList.data)}`);

    // 4. Shift, Settlement & Handover list endpoints
    const shiftsList = await api(`/shifts?branchId=${brA.id}`, { token: sToken });
    assert(shiftsList.ok && (shiftsList.data.shifts || []).length === 1, 'Expected 1 shift in list');
    const handoversList = await api(`/shifts/handovers?branchId=${brA.id}`, { token: sToken });
    const settlementsList = await api(`/shifts/settlements?branchId=${brA.id}`, { token: sToken });
    assert(handoversList.ok && settlementsList.ok, 'Expected handover & settlement lists 200');

    console.log('PHASE 9 EASY LOAD, SHIFT LISTS & EXPENSE CUSTODY TESTS PASSED (10/10 assertions).');
  } finally {
    await prisma.easyLoadVendorLedgerEntry.deleteMany({ where: { branchId: { in: createdIds.branches || [] } } }).catch(() => {});
    await prisma.easyLoadVendorPurchase.deleteMany({ where: { branchId: { in: createdIds.branches || [] } } }).catch(() => {});
    await prisma.easyLoadTransaction.deleteMany({ where: { branchId: { in: createdIds.branches || [] } } }).catch(() => {});
    if (createdIds.pkgId) await prisma.easyLoadPackage.deleteMany({ where: { id: createdIds.pkgId } }).catch(() => {});
    if (createdIds.vendorId) await prisma.easyLoadVendor.deleteMany({ where: { id: createdIds.vendorId } }).catch(() => {});
    if (createdIds.netId) await prisma.easyLoadNetwork.deleteMany({ where: { id: createdIds.netId } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { branchId: { in: createdIds.branches || [] } } }).catch(() => {});
    await prisma.expense.deleteMany({ where: { branchId: { in: createdIds.branches || [] } } }).catch(() => {});
    if (createdIds.expCat) await prisma.expenseCategory.deleteMany({ where: { id: createdIds.expCat } }).catch(() => {});
    await prisma.accountLedgerEntry.deleteMany({ where: { branchId: { in: createdIds.branches || [] } } }).catch(() => {});
    await prisma.shift.deleteMany({ where: { branchId: { in: createdIds.branches || [] } } }).catch(() => {});
    await prisma.paymentAccount.deleteMany({ where: { branchId: { in: createdIds.branches || [] } } }).catch(() => {});
    await prisma.session.deleteMany({ where: { userId: { in: createdIds.users || [] } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: createdIds.users || [] } } }).catch(() => {});
    await prisma.branch.deleteMany({ where: { id: { in: createdIds.branches || [] } } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

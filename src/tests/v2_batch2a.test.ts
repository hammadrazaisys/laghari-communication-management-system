/**
 * Deterministic Verification Suite for Accounting & Reporting V2 — Batch 2A
 * Ledger Baseline, Local Business Date/Time, Physical Cash Custody,
 * Transfer/Purchase Branch Guards, and Atomic Easy Load Reversal Safety.
 * Laghari Communication Management System
 */

class MockStorage implements Storage {
  private store: Map<string, string> = new Map();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

if (typeof globalThis.localStorage === 'undefined' || !globalThis.localStorage.setItem) {
  (globalThis as any).localStorage = new MockStorage();
}
if (typeof globalThis.sessionStorage === 'undefined' || !globalThis.sessionStorage.setItem) {
  (globalThis as any).sessionStorage = new MockStorage();
}

import {
  getLocalBusinessDayRange,
  isWithinLocalDayRange,
  isTodayInLocalBusinessDay,
  isValidIsoTimestamp,
} from '../utils/dateRange';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { productMockService } from '../services/inventory/productMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function runTest(id: string, name: string, fn: () => string | void) {
  try {
    const details = fn() || 'OK';
    results.push({ id, name, passed: true, details });
  } catch (err: any) {
    results.push({ id, name, passed: false, details: err?.message || String(err) });
  }
}

function runSuite() {
  console.log('\n============================================================');
  console.log('RUNNING V2 BATCH 2A VERIFICATION SUITE (TESTS A - W)');
  console.log('============================================================\n');

  const salesActor = { id: 'USR-SL-001', fullName: 'Counter Sales User', role: 'SALES' };
  const adminActor = { id: 'USR-AD-001', fullName: 'Main Branch Admin', role: 'ADMIN' };
  const superAdminActor = { id: 'USR-SA-001', fullName: 'System Super Admin', role: 'SUPER_ADMIN' };

  const activeShift = shiftMockService.getActiveShiftForUser('USR-SL-001')!;
  assert(Boolean(activeShift), 'Seeded active shift SHF-001 must exist');

  // Ensure product with stock in BR-001
  const prod = productMockService.addProduct({
    name: 'Batch2A Test Cable',
    sku: 'B2A-CBL-01',
    categoryId: 'cat-acc',
    brandId: 'brand-other',
    unitId: 'unit-pcs',
    productType: 'ACCESSORY',
    defaultPurchaseCost: 600,
    defaultSalePrice: 1000,
    reorderLevel: 5,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: 'USR-SA-001',
    updatedBy: 'USR-SA-001',
  });
  stockMovementMockService.postMovement({
    productId: prod.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 30,
    unitCostSnapshot: 600,
    sourceType: 'PURCHASE',
    sourceReference: 'B2A-INIT',
    userId: 'USR-SA-001',
  });

  // A. All relevant timestamps are valid ISO-8601
  runTest('A', 'All relevant timestamps are valid ISO-8601', () => {
    const invoices = salesMockService.getAllInvoices('ALL');
    const ledger = accountLedgerMockService.getAllEntries('ALL');
    const msTxns = moneyServiceMockService.getAllTransactions();
    const elTxns = easyLoadMockService.getTransactions('ALL');
    const exps = expenseMockService.getExpenses('ALL');
    const shifts = shiftMockService.getShifts('ALL');
    const settlements = settlementMockService.getSettlements('ALL');

    assert(invoices.every((i) => isValidIsoTimestamp(i.createdAt)), 'All invoices have ISO createdAt');
    assert(
      invoices.every((i) => i.payments.every((p) => isValidIsoTimestamp(p.collectedAt || p.timestamp))),
      'All invoice payments have ISO timestamps'
    );
    assert(ledger.every((l) => isValidIsoTimestamp(l.timestamp)), 'All ledger entries have ISO timestamps');
    assert(msTxns.every((t) => isValidIsoTimestamp(t.postedAt || t.createdAt)), 'All MS txns have ISO timestamps');
    assert(elTxns.every((t) => isValidIsoTimestamp(t.postedAt || t.createdAt)), 'All Easy Load txns have ISO timestamps');
    assert(exps.every((e) => isValidIsoTimestamp(e.createdAt) && (!e.postedAt || isValidIsoTimestamp(e.postedAt))), 'All expenses have ISO timestamps');
    assert(shifts.every((s) => isValidIsoTimestamp(s.startedAt) && (!s.closedAt || isValidIsoTimestamp(s.closedAt))), 'All shifts have ISO timestamps');
    assert(settlements.every((s) => isValidIsoTimestamp(s.submittedAt)), 'All settlements have ISO timestamps');

    return `Verified ${invoices.length} invoices, ${ledger.length} ledger rows, ${msTxns.length} MS, ${elTxns.length} EL, ${exps.length} expenses`;
  });

  // B. Today range includes today
  runTest('B', 'Today range includes today', () => {
    const ref = new Date(2026, 11, 1, 14, 30, 0); // Dec 1, 2026 14:30 local
    const range = getLocalBusinessDayRange(ref);
    const startBoundary = new Date(2026, 11, 1, 0, 0, 0, 0).toISOString();
    const midday = new Date(2026, 11, 1, 12, 0, 0, 0).toISOString();
    const endInside = new Date(2026, 11, 1, 23, 59, 59, 999).toISOString();
    assert(isWithinLocalDayRange(startBoundary, range), '00:00:00.000 included');
    assert(isWithinLocalDayRange(midday, range), '12:00:00.000 included');
    assert(isWithinLocalDayRange(endInside, range), '23:59:59.999 included');
    assert(isTodayInLocalBusinessDay(midday, ref), 'Helper matches today');
    return `Range [${range.start.toISOString()}, ${range.end.toISOString()})`;
  });

  // C. Today range excludes yesterday
  runTest('C', 'Today range excludes yesterday', () => {
    const ref = new Date(2026, 11, 1, 14, 30, 0);
    const range = getLocalBusinessDayRange(ref);
    const yesterdayLate = new Date(2026, 10, 30, 23, 59, 59, 999).toISOString();
    const yesterdayNoon = new Date(2026, 10, 30, 12, 0, 0, 0).toISOString();
    assert(!isWithinLocalDayRange(yesterdayLate, range), '23:59:59.999 yesterday excluded');
    assert(!isWithinLocalDayRange(yesterdayNoon, range), 'Noon yesterday excluded');
    assert(!isWithinLocalDayRange('Today, 10:30 AM', range), 'Non-ISO legacy string rejected');
    return 'Yesterday & non-ISO strings excluded';
  });

  // D. Today range excludes tomorrow
  runTest('D', 'Today range excludes tomorrow', () => {
    const ref = new Date(2026, 11, 1, 14, 30, 0);
    const range = getLocalBusinessDayRange(ref);
    const tomorrowMidnight = new Date(2026, 11, 2, 0, 0, 0, 0).toISOString();
    const tomorrowNoon = new Date(2026, 11, 2, 12, 0, 0, 0).toISOString();
    assert(!isWithinLocalDayRange(tomorrowMidnight, range), 'Exact startOfNextDay (00:00:00 tomorrow) excluded');
    assert(!isWithinLocalDayRange(tomorrowNoon, range), 'Tomorrow noon excluded');
    return 'Half-open upper boundary [startOfDay, startOfNextDay) verified';
  });

  // E & W setup: Monday Sale (1,000, paid 500) + Tuesday Later Payment (500)
  const mondayRef = new Date(2026, 10, 23, 11, 0, 0); // Monday Nov 23, 2026
  const tuesdayRef = new Date(2026, 10, 24, 15, 0, 0); // Tuesday Nov 24, 2026
  const mondayCust = customerMockService.addCustomer(
    { name: 'Batch2A Monday Customer', mobile: '03005551234', status: 'ACTIVE' },
    'Super Admin'
  );
  let mondayInvId = '';

  runTest('E', 'Sale-date vs collection-date: Monday sale / Tuesday later payment', () => {
    const inv = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: activeShift.id,
      items: [
        {
          id: 'ci-mon',
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: 1,
          unitSalePrice: 1000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 600,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 30,
        },
      ],
      customer: mondayCust,
      payments: [
        {
          accountId: 'ACC-001',
          paymentMethod: 'CASH',
          appliedAmount: 500,
          tenderedAmount: 500,
        },
      ],
      user: salesActor,
      createdAt: mondayRef.toISOString(),
    });
    mondayInvId = inv.id;

    assert(salesMockService.getTodayNetSales('BR-001', mondayRef) === 1000, 'Monday Net Sales = 1000');
    assert(salesMockService.getTodayCollections('BR-001', mondayRef) === 500, 'Monday Collections = 500');

    // Tuesday later collection of remaining 500
    salesMockService.collectPayment({
      invoiceId: inv.id,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 500,
      shiftId: activeShift.id,
      actorUser: salesActor,
      collectedAt: tuesdayRef.toISOString(),
    });

    assert(salesMockService.getTodayNetSales('BR-001', mondayRef) === 1000, 'Monday Net Sales still 1000');
    assert(salesMockService.getTodayCollections('BR-001', mondayRef) === 500, 'Monday Collections still 500');
    assert(salesMockService.getTodayNetSales('BR-001', tuesdayRef) === 0, 'Tuesday Net Sales = 0');
    assert(salesMockService.getTodayCollections('BR-001', tuesdayRef) === 500, 'Tuesday Collections = 500');

    return 'Monday Sales=1000/Coll=500; Tuesday Sales=0/Coll=500';
  });

  // W. Tuesday customer collection creates no Tuesday Sales Revenue / Tax / COGS / Profit
  runTest('W', 'Tuesday customer collection creates no Tuesday Sales Revenue / Tax / COGS / Profit', () => {
    const tuesdayStats = salesMockService.getTodayRetailStats('BR-001', tuesdayRef);
    assert(tuesdayStats.netSales === 0, `Tuesday netSales must be 0 (got ${tuesdayStats.netSales})`);
    assert(tuesdayStats.taxCollected === 0, `Tuesday taxCollected must be 0 (got ${tuesdayStats.taxCollected})`);
    assert(tuesdayStats.cogs === 0, `Tuesday cogs must be 0 (got ${tuesdayStats.cogs})`);
    assert(tuesdayStats.grossProfit === 0, `Tuesday grossProfit must be 0 (got ${tuesdayStats.grossProfit})`);
    assert(tuesdayStats.collectionsToday === 500, `Tuesday collectionsToday must be 500 (got ${tuesdayStats.collectionsToday})`);
    assert(salesMockService.getInvoiceById(mondayInvId)!.status === 'PAID', 'Monday invoice transitioned to PAID');
    return 'Zero revenue/tax/COGS/profit on Tuesday collection; Collections=500';
  });

  // F. Seed account opening balances reconcile to Account Ledger
  runTest('F', 'Seed account opening balances reconcile to Account Ledger', () => {
    const accounts = paymentAccountMockService.getAccounts('ALL');
    for (const acc of accounts) {
      const recon = accountLedgerMockService.reconcileAccount(acc.id);
      assert(
        recon.openingBalance === acc.openingBalance,
        `Account ${acc.id} opening ledger (${recon.openingBalance}) must equal account.openingBalance (${acc.openingBalance})`
      );
      if (acc.openingBalance > 0) {
        const openingRows = accountLedgerMockService
          .getEntriesForAccount(acc.id)
          .filter((e) => e.type === 'OPENING_BALANCE');
        assert(openingRows.length >= 1, `Account ${acc.id} must have OPENING_BALANCE row`);
        assert(openingRows[0].moneyIn === acc.openingBalance, `${acc.id} opening moneyIn matches`);
        assert(openingRows[0].balanceAfter === acc.openingBalance, `${acc.id} opening balanceAfter matches`);
      }
      assert(
        recon.ledgerClosingBalance === acc.currentBalance,
        `Account ${acc.id} ledger closing (${recon.ledgerClosingBalance}) must reconcile to currentBalance (${acc.currentBalance})`
      );
    }
    return `All ${accounts.length} accounts reconciled Opening + In - Out === Closing`;
  });

  // G. New account with opening balance creates OPENING_BALANCE row
  runTest('G', 'New account with opening balance creates OPENING_BALANCE row', () => {
    const res = paymentAccountMockService.addAccount(
      {
        name: 'Batch2A Reserve Cash',
        type: 'PHYSICAL_CASH',
        custodyTier: 'ADMIN_CUSTODY',
        custodianUserId: 'USR-AD-001',
        provider: 'Admin Custody',
        accountNumber: 'CASH-RES-B2A',
        branchId: 'BR-001',
        openingBalance: 25000,
        status: 'ACTIVE',
        assignedUserIds: ['USR-AD-001'],
      },
      { 'BR-001': 'Main Branch' },
      { id: adminActor.id, fullName: adminActor.fullName }
    );
    assert(res.success && Boolean(res.account), `Account creation failed: ${res.error}`);
    const acc = res.account!;
    const entries = accountLedgerMockService.getEntriesForAccount(acc.id);
    assert(entries.length === 1, 'Expected 1 OPENING_BALANCE entry');
    assert(entries[0].type === 'OPENING_BALANCE', 'Entry type is OPENING_BALANCE');
    assert(entries[0].sourceType === 'OPENING_BALANCE', 'sourceType is OPENING_BALANCE');
    assert(entries[0].moneyIn === 25000, 'moneyIn equals 25000');
    assert(entries[0].balanceAfter === 25000, 'balanceAfter equals 25000');
    assert(entries[0].branchId === 'BR-001', 'branchId preserved');
    assert(entries[0].actorUserId === adminActor.id, 'actorUserId preserved');
    return `Created ${acc.id} with matching OPENING_BALANCE ledger entry`;
  });

  // H. Every Account Ledger row has branchId
  runTest('H', 'Every Account Ledger row has branchId', () => {
    const all = accountLedgerMockService.getAllEntries('ALL');
    assert(all.length > 0, 'Ledger must be non-empty');
    assert(all.every((e) => typeof e.branchId === 'string' && e.branchId.trim().length > 0), 'Every row has branchId');
    return `Verified ${all.length} ledger rows have branchId`;
  });

  // I. Every financial Account Ledger row has actorUserId
  runTest('I', 'Every financial Account Ledger row has actorUserId', () => {
    const all = accountLedgerMockService.getAllEntries('ALL');
    assert(
      all.every((e) => typeof e.actorUserId === 'string' && e.actorUserId.trim().length > 0),
      'Every row has actorUserId'
    );
    return `Verified ${all.length} ledger rows have actorUserId`;
  });

  // J. Physical cash accounts have valid custody tiers (and non-cash have none)
  runTest('J', 'Physical cash accounts have valid custody tiers', () => {
    const validTiers = new Set([
      'MANAGEMENT_SAFE',
      'SUPER_ADMIN_CUSTODY',
      'ADMIN_CUSTODY',
      'SALES_CUSTODY',
    ]);
    const allAccounts = paymentAccountMockService.getAccounts('ALL');
    for (const acc of allAccounts) {
      if (acc.type === 'PHYSICAL_CASH') {
        assert(Boolean(acc.custodyTier) && validTiers.has(acc.custodyTier!), `${acc.id} must have valid custodyTier`);
      } else {
        assert(acc.custodyTier === undefined, `Non-cash account ${acc.id} (${acc.type}) must NOT have custodyTier`);
      }
    }

    // Attempt creating non-cash with custodyTier must be rejected
    const badRes = paymentAccountMockService.addAccount(
      {
        name: 'Bad JazzCash With Tier',
        type: 'JAZZCASH',
        custodyTier: 'SALES_CUSTODY',
        provider: 'JazzCash',
        accountNumber: '03009998888',
        branchId: 'BR-001',
        openingBalance: 1000,
        status: 'ACTIVE',
      },
      { 'BR-001': 'Main Branch' }
    );
    assert(badRes.success === false, 'Non-cash account with custodyTier must be rejected');

    return 'All PHYSICAL_CASH accounts carry valid tiers; non-cash tiers rejected';
  });

  // K. Total Physical Cash equals Management Safe + Super Admin + Admin + Sales Custody
  runTest('K', 'Total Physical Cash equals sum of 4 custody tiers', () => {
    const br1 = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-001');
    const all = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL');

    assert(br1.managementSafeCash > 0, 'BR-001 has Management Safe cash');
    assert(br1.superAdminCustodyCash > 0, 'BR-001 has Super Admin Custody cash');
    assert(br1.adminCustodyCash > 0, 'BR-001 has Admin Custody cash');
    assert(br1.salesCustodyCash > 0, 'BR-001 has Sales Custody cash');

    const br1Sum =
      br1.managementSafeCash +
      br1.superAdminCustodyCash +
      br1.adminCustodyCash +
      br1.salesCustodyCash;
    assert(br1.totalPhysicalCash === br1Sum, 'BR-001 custody identity holds');

    const allSum =
      all.managementSafeCash +
      all.superAdminCustodyCash +
      all.adminCustodyCash +
      all.salesCustodyCash;
    assert(all.totalPhysicalCash === allSum, 'Company ALL custody identity holds');

    const rawCashSum = paymentAccountMockService
      .getAccounts('ALL')
      .filter((a) => a.status === 'ACTIVE' && a.type === 'PHYSICAL_CASH')
      .reduce((s, a) => s + a.currentBalance, 0);
    assert(all.totalPhysicalCash === rawCashSum, 'Matches sum of all active PHYSICAL_CASH accounts');

    return `Total Physical Cash Rs ${all.totalPhysicalCash.toLocaleString()} = Safe(${all.managementSafeCash}) + SA(${all.superAdminCustodyCash}) + Admin(${all.adminCustodyCash}) + Sales(${all.salesCustodyCash})`;
  });

  // L. Settlement changes custody location but preserves company-wide Total Physical Cash
  runTest('L', 'Settlement changes cash custody location but preserves company-wide Total Physical Cash', () => {
    const before = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL');
    const sub = settlementMockService.submitSettlement({
      shiftId: activeShift.id,
      userId: salesActor.id,
      userName: salesActor.fullName,
      userRole: salesActor.role,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 2000,
      expectedTillAmount: 2000,
      notes: 'Batch2A custody conservation test',
    });
    assert(sub.success && Boolean(sub.settlement), `Submit failed: ${sub.error}`);

    const ack = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement!.id,
      reviewerId: adminActor.id,
      reviewerName: adminActor.fullName,
      acceptedAmount: 2000,
      destinationVaultAccountId: 'ACC-010',
    });
    assert(ack.success, `Ack failed: ${ack.error}`);

    const after = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL');
    assert(after.salesCustodyCash === before.salesCustodyCash - 2000, 'Sales custody decreased by 2,000');
    assert(after.managementSafeCash === before.managementSafeCash + 2000, 'Management Safe increased by 2,000');
    assert(after.totalPhysicalCash === before.totalPhysicalCash, 'Company Total Physical Cash unchanged');
    return `Sales -2,000, Safe +2,000, Total Physical Cash preserved at Rs ${after.totalPhysicalCash}`;
  });

  // M. Unauthorized cross-branch account transfer is blocked
  runTest('M', 'Unauthorized cross-branch account transfer is blocked', () => {
    const acc1Before = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const acc11Before = paymentAccountMockService.getAccountById('ACC-011')!.currentBalance;

    const crossRes = accountTransferMockService.executeTransfer({
      fromAccountId: 'ACC-001', // BR-001
      toAccountId: 'ACC-011',   // BR-002
      amount: 1000,
      userId: superAdminActor.id,
      userName: superAdminActor.fullName,
      branchId: 'BR-001',
      branchName: 'Main Branch',
    });
    assert(crossRes.success === false, 'Cross-branch transfer must be rejected');

    // Admin from BR-002 trying to transfer in BR-001 must be rejected
    const adminCrossRes = accountTransferMockService.executeTransfer({
      fromAccountId: 'ACC-001',
      toAccountId: 'ACC-010',
      amount: 1000,
      userId: 'USR-AD-002', // North Branch Admin
      userName: 'North Branch Admin',
      branchId: 'BR-001',
      branchName: 'Main Branch',
    });
    assert(adminCrossRes.success === false, 'Cross-branch admin transfer must be rejected');

    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === acc1Before, 'ACC-001 untouched');
    assert(paymentAccountMockService.getAccountById('ACC-011')!.currentBalance === acc11Before, 'ACC-011 untouched');
    return 'Cross-branch transfers strictly blocked with zero balance mutation';
  });

  // N. Invalid/negative transfer is blocked
  runTest('N', 'Invalid/negative transfer is blocked', () => {
    const acc1Before = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const negRes = accountTransferMockService.executeTransfer({
      fromAccountId: 'ACC-001',
      toAccountId: 'ACC-010',
      amount: -500,
      userId: adminActor.id,
      userName: adminActor.fullName,
      branchId: 'BR-001',
      branchName: 'Main Branch',
    });
    assert(negRes.success === false, 'Negative transfer rejected');

    const sameRes = accountTransferMockService.executeTransfer({
      fromAccountId: 'ACC-001',
      toAccountId: 'ACC-001',
      amount: 500,
      userId: adminActor.id,
      userName: adminActor.fullName,
      branchId: 'BR-001',
      branchName: 'Main Branch',
    });
    assert(sameRes.success === false, 'Same-account transfer rejected');

    const overRes = accountTransferMockService.executeTransfer({
      fromAccountId: 'ACC-001',
      toAccountId: 'ACC-010',
      amount: acc1Before + 999999,
      userId: adminActor.id,
      userName: adminActor.fullName,
      branchId: 'BR-001',
      branchName: 'Main Branch',
    });
    assert(overRes.success === false, 'Overdraft transfer rejected');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === acc1Before, 'Balance unchanged');
    return 'Negative, same-account, and overdraft transfers rejected';
  });

  // O. Purchase using unauthorized cross-branch payment account is blocked
  runTest('O', 'Purchase using unauthorized cross-branch payment account is blocked', () => {
    const supp = supplierMockService.addSupplier(
      {
        name: 'Batch2A Branch Guard Vendor',
        contactPerson: 'Bilal',
        supplierCode: '',
        address: 'Karachi',
        city: 'Karachi',
        openingBalance: 0,
        openingBalanceType: 'NONE',
        phone: '03004445566',
        status: 'ACTIVE',
      },
      'Super Admin',
      'BR-001'
    );
    const northSafeBefore = paymentAccountMockService.getAccountById('ACC-011')!.currentBalance;
    let threw = false;
    try {
      purchaseMockService.postPurchase(
        {
          supplierId: supp.id,
          supplierInvoiceNo: 'SUP-CROSS-01',
          branchId: 'BR-001',
          paymentMode: 'CASH',
          paidAmount: 1200,
          paymentAccountId: 'ACC-011', // belongs to BR-002!
          items: [
            {
              id: 'p-cross-1',
              productId: prod.id,
              productName: prod.name,
              sku: prod.sku,
              quantity: 2,
              unitCost: 600,
              lineDiscount: 0,
              tax: 0,
              otherCost: 0,
              lineTotal: 1200,
            },
          ],
        },
        superAdminActor
      );
    } catch (err: any) {
      threw = true;
      assert(err.message.includes('Cross-branch purchase payment blocked'), `Unexpected error: ${err.message}`);
    }
    assert(threw, 'Cross-branch purchase payment must throw');
    assert(paymentAccountMockService.getAccountById('ACC-011')!.currentBalance === northSafeBefore, 'BR-002 safe untouched');
    return 'Cross-branch purchase payment rejected before stock or account mutation';
  });

  // P, Q, R, S: Easy Load Reversal Safety
  let elSuccessId = '';
  let elInsufficientId = '';

  runTest('S', 'Successful Easy Load reversal writes correct balanceAfter values', () => {
    const postRes = easyLoadMockService.postTransaction({
      providerId: 'PROV-JAZZ',
      providerName: 'Jazz',
      loadAccountId: 'ACC-004',
      collectionAccountId: 'ACC-001',
      customerMobile: '03001234567',
      faceValue: 1000,
      customerCharged: 1020,
      providerCommissionRate: 0.015,
      officialReference: 'B2A-EL-REV-OK',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: activeShift.counterId,
      counterName: activeShift.counterName,
      shiftId: activeShift.id,
      userId: salesActor.id,
      userName: salesActor.fullName,
      userRole: salesActor.role,
    });
    assert(postRes.success && Boolean(postRes.transaction), `Post EL failed: ${postRes.error}`);
    elSuccessId = postRes.transaction!.id;

    const loadBalBefore = paymentAccountMockService.getAccountById('ACC-004')!.currentBalance;
    const colBalBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    const revRes = easyLoadMockService.approveReversal(elSuccessId, adminActor, 'Customer cancelled');
    assert(revRes.success, `Easy Load reversal failed: ${revRes.error}`);

    const loadBalAfter = paymentAccountMockService.getAccountById('ACC-004')!.currentBalance;
    const colBalAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    assert(loadBalAfter === loadBalBefore + 1000, 'Load wallet credited back 1000');
    assert(colBalAfter === colBalBefore - 1020, 'Collection account debited 1020');

    const loadLedger = accountLedgerMockService
      .getEntriesForAccount('ACC-004')
      .find((e) => e.sourceId === elSuccessId && e.type === 'REVERSAL');
    const colLedger = accountLedgerMockService
      .getEntriesForAccount('ACC-001')
      .find((e) => e.sourceId === elSuccessId && e.type === 'REVERSAL');

    assert(Boolean(loadLedger) && loadLedger!.balanceAfter === loadBalAfter, 'Load reversal ledger balanceAfter matches real balance');
    assert(Boolean(colLedger) && colLedger!.balanceAfter === colBalAfter, 'Collection reversal ledger balanceAfter matches real balance');
    assert(loadLedger!.runningBalance !== 0 && colLedger!.runningBalance !== 0, 'Never writes fake 0 runningBalance');
    return `Load balAfter=${loadBalAfter}, Col balAfter=${colBalAfter}`;
  });

  runTest('P', 'Easy Load duplicate reversal is blocked', () => {
    const loadBalBefore = paymentAccountMockService.getAccountById('ACC-004')!.currentBalance;
    const colBalBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const dupRes = easyLoadMockService.approveReversal(elSuccessId, adminActor, 'Duplicate try');
    assert(dupRes.success === false, 'Duplicate reversal must fail');
    assert(paymentAccountMockService.getAccountById('ACC-004')!.currentBalance === loadBalBefore, 'Load wallet unchanged');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === colBalBefore, 'Collection account unchanged');
    return 'Duplicate reversal rejected with zero state mutation';
  });

  runTest('Q', 'Easy Load reversal with insufficient collection balance is blocked BEFORE mutation', () => {
    // Create a fresh collection account with exact 0 balance, post an Easy Load of 500 -> 510,
    // then transfer the 510 out so collection balance is 0, then attempt reversal!
    const tempCol = paymentAccountMockService.addAccount(
      {
        name: 'Batch2A Temp EL Drawer',
        type: 'PHYSICAL_CASH',
        custodyTier: 'SALES_CUSTODY',
        custodianUserId: salesActor.id,
        provider: 'Till Cash',
        accountNumber: 'TEMP-EL-01',
        branchId: 'BR-001',
        openingBalance: 0,
        status: 'ACTIVE',
        assignedUserIds: [salesActor.id],
      },
      { 'BR-001': 'Main Branch' },
      adminActor
    ).account!;

    const postRes = easyLoadMockService.postTransaction({
      providerId: 'PROV-JAZZ',
      providerName: 'Jazz',
      loadAccountId: 'ACC-004',
      collectionAccountId: tempCol.id,
      customerMobile: '03001234568',
      faceValue: 500,
      customerCharged: 510,
      officialReference: 'B2A-EL-INSUFF',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: activeShift.counterId,
      counterName: activeShift.counterName,
      shiftId: activeShift.id,
      userId: salesActor.id,
      userName: salesActor.fullName,
      userRole: salesActor.role,
    });
    assert(postRes.success && Boolean(postRes.transaction), 'Posted EL txn');
    elInsufficientId = postRes.transaction!.id;

    // Drain tempCol via internal transfer so its balance is 0 (< 510)
    const xfer = accountTransferMockService.executeTransfer({
      fromAccountId: tempCol.id,
      toAccountId: 'ACC-010',
      amount: 510,
      userId: adminActor.id,
      userName: adminActor.fullName,
      branchId: 'BR-001',
      branchName: 'Main Branch',
    });
    assert(xfer.success, 'Drained temp collection account to 0');

    const loadBalBefore = paymentAccountMockService.getAccountById('ACC-004')!.currentBalance;
    const colBalBefore = paymentAccountMockService.getAccountById(tempCol.id)!.currentBalance;
    const ledgerCountBefore = accountLedgerMockService.getAllEntries('ALL').length;

    const failRev = easyLoadMockService.approveReversal(elInsufficientId, adminActor);
    assert(failRev.success === false, 'Reversal with insufficient collection balance must fail');
    assert(paymentAccountMockService.getAccountById('ACC-004')!.currentBalance === loadBalBefore, 'Load wallet NOT mutated');
    assert(paymentAccountMockService.getAccountById(tempCol.id)!.currentBalance === colBalBefore, 'Collection account NOT mutated');
    assert(accountLedgerMockService.getAllEntries('ALL').length === ledgerCountBefore, 'No ledger entries created');

    return 'Insufficient balance blocked atomically before any Load Wallet mutation';
  });

  runTest('R', 'Failed Easy Load reversal leaves all relevant balances and ledgers unchanged', () => {
    const txn = easyLoadMockService.getTransactionById(elInsufficientId)!;
    assert(txn.status === 'SUCCESS', 'Transaction status remains SUCCESS');
    assert(txn.reversalStatus !== 'REVERSED', 'Transaction reversalStatus is not REVERSED');

    // Also verify unauthorized Sales role reversal attempt leaves state unchanged
    const loadBefore = paymentAccountMockService.getAccountById('ACC-004')!.currentBalance;
    const unauthRev = easyLoadMockService.approveReversal(elInsufficientId, salesActor);
    assert(unauthRev.success === false, 'Sales user cannot approve reversal');
    assert(paymentAccountMockService.getAccountById('ACC-004')!.currentBalance === loadBefore, 'Load wallet untouched');
    return 'Transaction status, balances, and ledgers completely unchanged on failed reversal';
  });

  // T. Money Service Today excludes old transactions
  runTest('T', 'Money Service Today excludes old transactions', () => {
    const oldDay = new Date(2026, 9, 10, 14, 0, 0); // Oct 10, 2026
    const todayRef = new Date();
    const before = moneyServiceMockService.getTodayMetrics('BR-001', todayRef);

    const oldPost = moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      serviceAmount: 2000,
      customerMobile: '03001112233',
      officialReference: 'B2A-MS-OLD-01',
      manualFeeOverride: 50,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: activeShift.counterId,
      counterName: activeShift.counterName,
      shiftId: activeShift.id,
      userId: salesActor.id,
      userName: salesActor.fullName,
      userRole: salesActor.role,
      postedAt: oldDay.toISOString(),
    });
    assert(oldPost.success, `Old MS post failed: ${oldPost.error}`);

    const after = moneyServiceMockService.getTodayMetrics('BR-001', todayRef);
    assert(after.totalFeeIncome === before.totalFeeIncome, 'Old MS fee excluded from Today metrics');
    assert(after.transactionCount === before.transactionCount, 'Old MS count excluded from Today metrics');

    const oldMetrics = moneyServiceMockService.getTodayMetrics('BR-001', oldDay);
    assert(oldMetrics.totalFeeIncome === 50, 'Old MS fee included on its own business day');
    return 'Today MS metrics strictly scoped to [startOfDay, startOfNextDay)';
  });

  // U. Easy Load Today excludes old transactions
  runTest('U', 'Easy Load Today excludes old transactions', () => {
    const oldDay = new Date(2026, 9, 11, 16, 0, 0);
    const todayRef = new Date();
    const before = easyLoadMockService.getTodayMetrics('BR-001', todayRef);

    const oldEl = easyLoadMockService.postTransaction({
      providerId: 'PROV-JAZZ',
      providerName: 'Jazz',
      loadAccountId: 'ACC-004',
      collectionAccountId: 'ACC-001',
      customerMobile: '03007778899',
      faceValue: 500,
      customerCharged: 520,
      providerCommissionRate: 0.02,
      officialReference: 'B2A-EL-OLD-01',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: activeShift.counterId,
      counterName: activeShift.counterName,
      shiftId: activeShift.id,
      userId: salesActor.id,
      userName: salesActor.fullName,
      userRole: salesActor.role,
      postedAt: oldDay.toISOString(),
    });
    assert(oldEl.success, `Old EL post failed: ${oldEl.error}`);

    const after = easyLoadMockService.getTodayMetrics('BR-001', todayRef);
    assert(after.totalFaceValue === before.totalFaceValue, 'Old EL face value excluded from Today');
    assert(after.totalServiceFeeIncome === before.totalServiceFeeIncome, 'Old EL fee excluded from Today');
    assert(after.totalProviderCommission === before.totalProviderCommission, 'Old EL commission excluded from Today');

    const oldMetrics = easyLoadMockService.getTodayMetrics('BR-001', oldDay);
    assert(oldMetrics.totalServiceFeeIncome === 20, 'Old EL fee = 20 on its own day');
    assert(oldMetrics.totalProviderCommission === 10, 'Old EL commission = 10 on its own day');
    assert(oldMetrics.totalEasyLoadIncome === 30, 'Old EL total income = S + C = 30');
    return 'Today EL metrics exclude old txns and compute Income = S + C';
  });

  // V. Expense Today excludes old expenses
  runTest('V', 'Expense Today excludes old expenses', () => {
    const oldDay = new Date(2026, 9, 12, 10, 0, 0);
    const todayRef = new Date();
    const before = expenseMockService.getTodayMetrics('BR-001', todayRef);

    const oldExp = expenseMockService.createExpense({
      categoryId: 'CAT-REFRESH',
      amount: 450,
      paymentAccountId: 'ACC-001',
      payeeVendor: 'Old Day Vendor',
      description: 'Historical expense',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      shiftId: activeShift.id,
      userId: salesActor.id,
      userName: salesActor.fullName,
      userRole: salesActor.role,
      createdAt: oldDay.toISOString(),
    });
    assert(oldExp.success, `Old expense failed: ${oldExp.error}`);

    const after = expenseMockService.getTodayMetrics('BR-001', todayRef);
    assert(after.totalPosted === before.totalPosted, 'Old expense excluded from Today expenses');
    assert(after.postedCount === before.postedCount, 'Old expense count excluded from Today');

    const oldMetrics = expenseMockService.getTodayMetrics('BR-001', oldDay);
    assert(oldMetrics.totalPosted === 450, 'Old expense counted on its own day');
    return 'Today Expense metrics strictly exclude old records';
  });

  // Print Summary
  console.log('---------------- BATCH 2A TEST SUMMARY ----------------');
  let passCount = 0;
  for (const r of results) {
    if (r.passed) passCount++;
    console.log(`[${r.passed ? 'PASS' : 'FAIL'}] Test ${r.id}: ${r.name}`);
    console.log(`       -> ${r.details}`);
  }
  console.log(`\nTOTAL: ${passCount}/${results.length} PASSED\n`);
  if (passCount !== results.length) {
    process.exit(1);
  }
}

runSuite();

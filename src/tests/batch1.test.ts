/**
 * Deterministic Test Suite for Repair Batch 1 & 1.1: Core Foundation & Custody Integrity Hardening
 * Laghari Communication Management System
 */

// Memory Storage Polyfill for headless testing environment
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

import { authService } from '../services/auth/authService';
import { inMemoryUserTestService as userMockService } from './helpers/inMemoryUserTestService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { STORAGE_KEYS } from '../constants/config';
import { Permission } from '../types/auth';
import { productMockService } from '../services/inventory/productMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { inventoryValuationService } from '../services/inventory/inventoryValuationService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { posCartService } from '../services/sales/posCartService';
import { salesCalculationService } from '../services/sales/salesCalculationService';
import { salesMockService } from '../services/sales/salesMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

interface TestResult {
  id: number;
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function assert(condition: boolean | undefined | null, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTestSuite() {
  console.log('\n============================================================');
  console.log('RUNNING BATCH 1 & BATCH 2 VERIFICATION SUITE (TESTS 1 - 53)');
  console.log('============================================================\n');

  // -------------------------------------------------------------
  // Test 1: New User Authentication
  // -------------------------------------------------------------
  try {
    const testPermissions: Permission[] = ['OPERATE_POS', 'PROCESS_SALE'];
    const addResult = userMockService.addUser({
      username: 'test.sales1',
      fullName: 'Test Sales Person',
      email: 'test.sales1@laghari.pk',
      phone: '03001234567',
      role: 'SALES',
      assignedBranchId: 'BR-001',
      password: 'Secret@123',
      permissions: testPermissions,
    });

    assert(addResult.success === true, `User creation failed: ${addResult.error}`);

    const loginRes = await authService.login({
      username: 'test.sales1',
      password: 'Secret@123',
      role: 'SALES',
      branchId: 'BR-001',
    });

    assert(loginRes.success === true, `Login should succeed: ${loginRes.error}`);
    assert(loginRes.data?.user.username === 'test.sales1', 'Username matches');
    assert(loginRes.data?.user.role === 'SALES', 'Role is SALES');
    assert(loginRes.data?.assignedBranch === 'BR-001', 'Assigned branch is BR-001');
    assert(
      Boolean(loginRes.data?.permissions.includes('OPERATE_POS')),
      'Contains assigned OPERATE_POS permission'
    );

    results.push({
      id: 1,
      name: 'New User Authentication',
      passed: true,
      details: 'Created new user in userMockService and authenticated successfully via authService with correct role & permissions.',
    });
  } catch (err: any) {
    results.push({ id: 1, name: 'New User Authentication', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 2: User Deactivation
  // -------------------------------------------------------------
  try {
    const user = userMockService.findByUsername('test.sales1')!;
    assert(Boolean(user), 'User test.sales1 exists');
    userMockService.updateUser(user.id, { status: 'INACTIVE' });

    const loginRes = await authService.login({
      username: 'test.sales1',
      password: 'Secret@123',
      role: 'SALES',
      branchId: 'BR-001',
    });

    assert(loginRes.success === false, 'Login must fail for inactive user');
    const errText = loginRes.error?.toLowerCase() || '';
    assert(
      errText.includes('inactive') || errText.includes('deactivated') || errText.includes('disabled'),
      `Error message describes deactivation (got: ${loginRes.error})`
    );

    results.push({
      id: 2,
      name: 'User Deactivation',
      passed: true,
      details: 'Deactivated user was immediately blocked from authentication.',
    });
  } catch (err: any) {
    results.push({ id: 2, name: 'User Deactivation', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 3: User Reactivation
  // -------------------------------------------------------------
  try {
    const user = userMockService.findByUsername('test.sales1')!;
    assert(Boolean(user), 'User test.sales1 exists');
    userMockService.updateUser(user.id, { status: 'ACTIVE' });

    const loginRes = await authService.login({
      username: 'test.sales1',
      password: 'Secret@123',
      role: 'SALES',
      branchId: 'BR-001',
    });

    assert(loginRes.success === true, `Login should succeed after user reactivation: ${loginRes.error}`);

    results.push({
      id: 3,
      name: 'User Reactivation',
      passed: true,
      details: 'Reactivated user successfully logged in again.',
    });
  } catch (err: any) {
    results.push({ id: 3, name: 'User Reactivation', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 4: Password Change
  // -------------------------------------------------------------
  try {
    const user = userMockService.findByUsername('test.sales1')!;
    assert(Boolean(user), 'User test.sales1 exists');
    userMockService.changePassword(user.id, 'NewPass@456');

    const failLogin = await authService.login({
      username: 'test.sales1',
      password: 'Secret@123', // Old password
      role: 'SALES',
      branchId: 'BR-001',
    });
    assert(failLogin.success === false, 'Old password must be rejected');

    const okLogin = await authService.login({
      username: 'test.sales1',
      password: 'NewPass@456', // New password
      role: 'SALES',
      branchId: 'BR-001',
    });
    assert(okLogin.success === true, 'New password must authenticate successfully');

    results.push({
      id: 4,
      name: 'Password Change',
      passed: true,
      details: 'Old password rejected and new password accepted.',
    });
  } catch (err: any) {
    results.push({ id: 4, name: 'Password Change', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 5: Session Persistence — Remember Me OFF
  // -------------------------------------------------------------
  try {
    localStorage.clear();
    sessionStorage.clear();

    const loginRes = await authService.login({
      username: 'test.sales1',
      password: 'NewPass@456',
      role: 'SALES',
      branchId: 'BR-001',
      rememberMe: false,
    });
    assert(loginRes.success === true, `Login successful: ${loginRes.error}`);

    const inSession = sessionStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
    const inLocal = localStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
    assert(Boolean(inSession), 'Session stored in sessionStorage');
    assert(!inLocal, 'Session NOT stored in localStorage');

    // Simulate browser restart / tab close (clear sessionStorage)
    sessionStorage.clear();
    const restored = authService.getStoredSession();
    assert(restored === null, 'Session is not restored after browser restart when Remember Me is OFF');

    results.push({
      id: 5,
      name: 'Session Persistence (Remember Me OFF)',
      passed: true,
      details: 'Session isolated to sessionStorage; not restored after simulated restart.',
    });
  } catch (err: any) {
    results.push({ id: 5, name: 'Session Persistence (Remember Me OFF)', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 6: Session Persistence — Remember Me ON
  // -------------------------------------------------------------
  try {
    localStorage.clear();
    sessionStorage.clear();

    const loginRes = await authService.login({
      username: 'test.sales1',
      password: 'NewPass@456',
      role: 'SALES',
      branchId: 'BR-001',
      rememberMe: true,
    });
    assert(loginRes.success === true, `Login successful: ${loginRes.error}`);

    const inLocal = localStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
    assert(Boolean(inLocal), 'Session stored in localStorage');

    const restored = authService.getStoredSession();
    assert(restored !== null, 'Session restored from localStorage');
    assert(restored?.user.username === 'test.sales1', 'Restored correct user');

    results.push({
      id: 6,
      name: 'Session Persistence (Remember Me ON)',
      passed: true,
      details: 'Session persisted in localStorage and successfully restored.',
    });
  } catch (err: any) {
    results.push({ id: 6, name: 'Session Persistence (Remember Me ON)', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 7: Negative Balance Rejection
  // -------------------------------------------------------------
  try {
    const acc = paymentAccountMockService.getAccountById('ACC-001')!;
    const initialBal = acc.currentBalance;
    assert(acc.allowNegativeBalance !== true, 'Account does not allow negative balance');

    let threwError = false;
    try {
      paymentAccountMockService.updateBalance('ACC-001', -(initialBal + 5000));
    } catch {
      threwError = true;
    }

    assert(threwError === true, 'updateBalance must throw an error when debiting beyond zero');
    const afterAcc = paymentAccountMockService.getAccountById('ACC-001')!;
    assert(
      afterAcc.currentBalance === initialBal,
      `Balance must remain untouched (expected ${initialBal}, got ${afterAcc.currentBalance})`
    );

    results.push({
      id: 7,
      name: 'Negative Balance Safety Protection',
      passed: true,
      details: 'Overdraft transaction threw exception and left balance completely unmodified.',
    });
  } catch (err: any) {
    results.push({ id: 7, name: 'Negative Balance Safety Protection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 8: Settlement Wrong Account Protection (Digital Destination)
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 5000);

    const sub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });
    assert(sub.success === true, `Submission failed: ${sub.error}`);

    // Attempt settlement deposit into a digital wallet ACC-002 (JazzCash) with valid reviewer
    const badAck = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement!.id,
      reviewerId: 'USR-AD-001',
      reviewerName: 'Branch Manager',
      destinationVaultAccountId: 'ACC-002', // JazzCash digital account
      acceptedAmount: 1000,
    });

    assert(badAck.success === false, 'Deposit into digital account must be rejected');
    const errText = badAck.error?.toLowerCase() || '';
    assert(
      errText.includes('physical_cash') ||
        errText.includes('physical') ||
        errText.includes('management safe') ||
        errText.includes('vault'),
      `Error explains wrong account type: ${badAck.error}`
    );

    results.push({
      id: 8,
      name: 'Settlement Wrong Account Protection',
      passed: true,
      details: 'Attempted physical cash deposit into digital account was rejected with clear error.',
    });
  } catch (err: any) {
    results.push({ id: 8, name: 'Settlement Wrong Account Protection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 9: Full Settlement
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 10000);
    const drawerBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const vaultBefore = paymentAccountMockService.getAccountById('ACC-010')!.currentBalance;

    const subRes = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 3000,
    });
    assert(subRes.success === true && subRes.settlement !== undefined, `Settlement submission failed: ${subRes.error}`);
    const setRecord = subRes.settlement!;

    const ackRes = settlementMockService.acknowledgeSettlement({
      settlementId: setRecord.id,
      reviewerId: 'USR-AD-001',
      reviewerName: 'Branch Manager',
      destinationVaultAccountId: 'ACC-010', // Main Safe
      acceptedAmount: 3000,
      notes: 'Full verification',
    });

    assert(ackRes.success === true, `Full settlement acknowledgment succeeded: ${ackRes.error}`);
    const updatedRecord = settlementMockService.getSettlementById(setRecord.id)!;
    assert(updatedRecord.status === 'ACCEPTED', 'Status is ACCEPTED');
    assert(updatedRecord.submittedAmount === 3000, 'submittedAmount is 3000');
    assert(updatedRecord.acceptedAmount === 3000, 'acceptedAmount is 3000');
    assert(updatedRecord.remainingAmount === 0, 'remainingAmount is 0');

    const drawerAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const vaultAfter = paymentAccountMockService.getAccountById('ACC-010')!.currentBalance;
    assert(drawerAfter === drawerBefore - 3000, 'Drawer debited by exactly 3000');
    assert(vaultAfter === vaultBefore + 3000, 'Vault credited by exactly 3000');

    results.push({
      id: 9,
      name: 'Full Settlement & Atomic Transfer',
      passed: true,
      details: 'Full settlement marked ACCEPTED, 3000 moved atomically from drawer to safe vault.',
    });
  } catch (err: any) {
    results.push({ id: 9, name: 'Full Settlement & Atomic Transfer', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 10: Partial Settlement
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 10000);
    const drawerBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const vaultBefore = paymentAccountMockService.getAccountById('ACC-010')!.currentBalance;

    const subRes = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 4000,
    });
    assert(subRes.success === true, `Partial settlement submission failed: ${subRes.error}`);
    const setRecord = subRes.settlement!;

    // Acknowledge only 2500 out of 4000
    const ackRes = settlementMockService.acknowledgeSettlement({
      settlementId: setRecord.id,
      reviewerId: 'USR-AD-001',
      reviewerName: 'Branch Manager',
      destinationVaultAccountId: 'ACC-010',
      acceptedAmount: 2500,
      notes: 'Partial physical cash verified, 1500 discrepancy',
    });

    assert(ackRes.success === true, `Partial acknowledgment succeeded: ${ackRes.error}`);
    const updatedRecord = settlementMockService.getSettlementById(setRecord.id)!;
    assert(updatedRecord.status === 'PARTIALLY_ACCEPTED', `Status should be PARTIALLY_ACCEPTED, got ${updatedRecord.status}`);
    assert(updatedRecord.submittedAmount === 4000, 'submittedAmount preserved as 4000');
    assert(updatedRecord.acceptedAmount === 2500, 'acceptedAmount is 2500');
    assert(updatedRecord.remainingAmount === 1500, 'remainingAmount is 1500');

    const drawerAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const vaultAfter = paymentAccountMockService.getAccountById('ACC-010')!.currentBalance;
    assert(drawerAfter === drawerBefore - 2500, 'Only accepted 2500 debited from drawer');
    assert(vaultAfter === vaultBefore + 2500, 'Only accepted 2500 credited to safe vault');

    results.push({
      id: 10,
      name: 'Partial Settlement & Discrepancy Tracking',
      passed: true,
      details: 'Status set to PARTIALLY_ACCEPTED; 2500 custody moved, 1500 remaining tracked.',
    });
  } catch (err: any) {
    results.push({ id: 10, name: 'Partial Settlement & Discrepancy Tracking', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 11: Self-Approval Block
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 5000);
    const subRes = settlementMockService.submitSettlement({
      shiftId: 'SHF-AD-001',
      userId: 'USR-AD-001', // Main Branch Admin submits
      userName: 'Main Branch Admin',
      userRole: 'ADMIN',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });
    assert(subRes.success === true, 'Submission succeeded');

    // Attempt self-approval with matching reviewerId
    const selfAck = settlementMockService.acknowledgeSettlement({
      settlementId: subRes.settlement!.id,
      reviewerId: 'USR-AD-001',
      reviewerName: 'Main Branch Admin',
      destinationVaultAccountId: 'ACC-010',
      acceptedAmount: 1000,
    });

    assert(selfAck.success === false, 'Self-approval must be rejected');
    const errText = selfAck.error?.toLowerCase() || '';
    assert(
      errText.includes('self-approval'),
      `Error explains self-approval: ${selfAck.error}`
    );

    results.push({
      id: 11,
      name: 'Self-Approval Block',
      passed: true,
      details: 'Self-approval was blocked with descriptive security error.',
    });
  } catch (err: any) {
    results.push({ id: 11, name: 'Self-Approval Block', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 12: Duplicate Acceptance Prevention
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 5000);
    const subRes = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });
    const sId = subRes.settlement!.id;

    // First ack
    const ack1 = settlementMockService.acknowledgeSettlement({
      settlementId: sId,
      reviewerId: 'USR-AD-001',
      reviewerName: 'Branch Manager',
      destinationVaultAccountId: 'ACC-010',
      acceptedAmount: 1000,
    });
    assert(ack1.success === true, 'First ack succeeds');

    // Second ack attempt
    const ack2 = settlementMockService.acknowledgeSettlement({
      settlementId: sId,
      reviewerId: 'USR-AD-001',
      reviewerName: 'Branch Manager',
      destinationVaultAccountId: 'ACC-010',
      acceptedAmount: 1000,
    });
    assert(ack2.success === false, 'Duplicate ack must fail');
    const errText = ack2.error?.toLowerCase() || '';
    assert(
      errText.includes('duplicate') || errText.includes('already'),
      `Duplicate error message: ${ack2.error}`
    );

    results.push({
      id: 12,
      name: 'Duplicate Acceptance Prevention',
      passed: true,
      details: 'Second acknowledgment attempt rejected without duplicate custody debit.',
    });
  } catch (err: any) {
    results.push({ id: 12, name: 'Duplicate Acceptance Prevention', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 13: Dashboard Dynamic Balance
  // -------------------------------------------------------------
  try {
    const dataBefore = dashboardMockService.getDashboardData('BR-001');
    const cashCardBefore = dataBefore.summaryCards.find((c) => c.id === 'expected-cash')!;
    const initialExpected = cashCardBefore.amount;

    // Credit physical cash account
    paymentAccountMockService.updateBalance('ACC-010', 15000);

    const dataAfter = dashboardMockService.getDashboardData('BR-001');
    const cashCardAfter = dataAfter.summaryCards.find((c) => c.id === 'expected-cash')!;
    assert(
      cashCardAfter.amount === initialExpected + 15000,
      `Expected cash should increase by 15000 (was ${initialExpected}, now ${cashCardAfter.amount})`
    );

    results.push({
      id: 13,
      name: 'Dashboard Dynamic Account Balances',
      passed: true,
      details: 'Dashboard dynamically updated expected physical cash when account ledger mutated.',
    });
  } catch (err: any) {
    results.push({ id: 13, name: 'Dashboard Dynamic Account Balances', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 14: Active Shift Count
  // -------------------------------------------------------------
  try {
    const dataBefore = dashboardMockService.getDashboardData('BR-001');
    const shiftCardBefore = dataBefore.summaryCards.find((c) => c.id === 'active-shifts')!;
    const beforeCount = shiftCardBefore.amount;

    // Start a new shift
    const newShift = shiftMockService.startShift({
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CNT-002',
      counterName: 'Main Counter 2',
      userId: 'usr-sales-dyn',
      userName: 'Dynamic Sales User',
      openingCash: 5000,
      openingJazzCash: 0,
      openingEasyPaisa: 0,
      openingLoadWallet: 0,
    });
    assert(newShift.success === true, 'Shift started');

    const dataAfter = dashboardMockService.getDashboardData('BR-001');
    const shiftCardAfter = dataAfter.summaryCards.find((c) => c.id === 'active-shifts')!;
    assert(
      shiftCardAfter.amount === beforeCount + 1,
      `Active shifts increased by 1 (was ${beforeCount}, now ${shiftCardAfter.amount})`
    );

    results.push({
      id: 14,
      name: 'Active Shift Count Integration',
      passed: true,
      details: 'Active shift count dynamically reflected new counter shift opening.',
    });
  } catch (err: any) {
    results.push({ id: 14, name: 'Active Shift Count Integration', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 15: Branch Isolation
  // -------------------------------------------------------------
  try {
    const accsBr1 = paymentAccountMockService.getAccounts('BR-001');
    const accsBr2 = paymentAccountMockService.getAccounts('BR-002');
    const accsAll = paymentAccountMockService.getAccounts('ALL');

    assert(accsBr1.every((a) => a.branchId === 'BR-001'), 'BR-001 accounts belong strictly to BR-001');
    assert(accsBr2.every((a) => a.branchId === 'BR-002'), 'BR-002 accounts belong strictly to BR-002');
    assert(accsAll.length >= accsBr1.length + accsBr2.length, 'ALL aggregates accounts');

    const dashBr1 = dashboardMockService.getDashboardData('BR-001');
    const dashBr2 = dashboardMockService.getDashboardData('BR-002');
    const dashAll = dashboardMockService.getDashboardData('ALL');

    const cash1 = dashBr1.summaryCards.find((c) => c.id === 'expected-cash')!.amount;
    const cash2 = dashBr2.summaryCards.find((c) => c.id === 'expected-cash')!.amount;
    const cashAll = dashAll.summaryCards.find((c) => c.id === 'expected-cash')!.amount;

    assert(cashAll >= cash1 + cash2, `Consolidated cash (${cashAll}) aggregates branches (${cash1} + ${cash2})`);

    results.push({
      id: 15,
      name: 'Branch Isolation & Cross-Branch Aggregation',
      passed: true,
      details: 'Accounts and metrics strictly isolated by branch, with cross-branch consolidation working properly.',
    });
  } catch (err: any) {
    results.push({ id: 15, name: 'Branch Isolation & Cross-Branch Aggregation', passed: false, details: err.message });
  }

  // =============================================================
  // REPAIR BATCH 1.1 — SETTLEMENT SECURITY HARDENING TESTS (16–24)
  // =============================================================

  // -------------------------------------------------------------
  // Test 16: Cross-Branch Vault Protection
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 5000);
    const sub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 2000,
    });
    assert(sub.success === true, 'Settlement submission succeeded');

    const drawerBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const northVaultBefore = paymentAccountMockService.getAccountById('ACC-011')!.currentBalance;

    // Attempt to deposit BR-001 till cash into BR-002 management safe (ACC-011)
    const crossAck = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement!.id,
      reviewerId: 'USR-AD-001',
      reviewerName: 'Branch Manager',
      destinationVaultAccountId: 'ACC-011', // BR-002 safe!
      acceptedAmount: 2000,
    });

    assert(crossAck.success === false, 'Cross-branch vault deposit must be blocked');
    assert(
      crossAck.error?.toLowerCase().includes('cross-branch') ||
        crossAck.error?.toLowerCase().includes('branch'),
      `Error explains cross-branch violation: ${crossAck.error}`
    );

    const drawerAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const northVaultAfter = paymentAccountMockService.getAccountById('ACC-011')!.currentBalance;
    assert(drawerAfter === drawerBefore, 'Drawer balance must remain untouched');
    assert(northVaultAfter === northVaultBefore, 'North vault balance must remain untouched');

    results.push({
      id: 16,
      name: 'Cross-Branch Vault Protection',
      passed: true,
      details: 'Attempted deposit into another branch vault was blocked with zero balance alteration.',
    });
  } catch (err: any) {
    results.push({ id: 16, name: 'Cross-Branch Vault Protection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 17: Digital Source Protection
  // -------------------------------------------------------------
  try {
    const digitalSub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-002', // JazzCash Main
      submittedAmount: 1000,
    });

    assert(digitalSub.success === false, 'Settlement from digital account must be blocked');
    const errText = digitalSub.error?.toLowerCase() || '';
    assert(
      errText.includes('physical_cash') ||
        errText.includes('prohibited') ||
        errText.includes('digital'),
      `Error describes prohibited digital source: ${digitalSub.error}`
    );

    results.push({
      id: 17,
      name: 'Digital Source Protection',
      passed: true,
      details: 'Attempt to submit settlement from digital wallet account was blocked.',
    });
  } catch (err: any) {
    results.push({ id: 17, name: 'Digital Source Protection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 18: Cross-Branch Source Protection
  // -------------------------------------------------------------
  try {
    // ACC-006 is North Till Cash (BR-002), but settlement is created for BR-001
    paymentAccountMockService.updateBalance('ACC-006', 5000);
    const crossSourceSub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001', // BR-001
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-006', // BR-002 till
      submittedAmount: 1000,
    });

    assert(crossSourceSub.success === false, 'Cross-branch source drawer must be blocked');
    assert(
      crossSourceSub.error?.toLowerCase().includes('cross-branch') ||
        crossSourceSub.error?.toLowerCase().includes('branch'),
      `Error describes cross-branch source violation: ${crossSourceSub.error}`
    );

    results.push({
      id: 18,
      name: 'Cross-Branch Source Protection',
      passed: true,
      details: 'Creating settlement with a source account from another branch was blocked.',
    });
  } catch (err: any) {
    results.push({ id: 18, name: 'Cross-Branch Source Protection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 19: Unauthorized Sales Reviewer
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 5000);
    const sub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1500,
    });
    assert(sub.success === true, 'Settlement submission succeeded');

    // Sales staff USR-SL-002 attempts to approve USR-SL-001's settlement
    const salesAck = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement!.id,
      reviewerId: 'USR-SL-002', // SALES role!
      reviewerName: 'Hamza Khan',
      destinationVaultAccountId: 'ACC-010',
      acceptedAmount: 1500,
    });

    assert(salesAck.success === false, 'Sales reviewer must be blocked from acknowledging settlements');
    assert(
      salesAck.error?.toLowerCase().includes('sales') ||
        salesAck.error?.toLowerCase().includes('unauthorized'),
      `Error explains sales role unauthorized: ${salesAck.error}`
    );

    results.push({
      id: 19,
      name: 'Unauthorized Sales Reviewer Block',
      passed: true,
      details: 'Sales personnel attempt to review/acknowledge settlement was rejected.',
    });
  } catch (err: any) {
    results.push({ id: 19, name: 'Unauthorized Sales Reviewer Block', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 20: Missing Reviewer Identity
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 5000);
    const sub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });
    assert(sub.success === true, 'Submission succeeded');

    // Attempt approval with missing reviewerId
    const anonAck = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement!.id,
      reviewerId: '', // Missing reviewerId
      reviewerName: 'Unknown Supervisor',
      destinationVaultAccountId: 'ACC-010',
      acceptedAmount: 1000,
    });

    assert(anonAck.success === false, 'Missing reviewerId must be rejected');
    assert(
      anonAck.error?.toLowerCase().includes('reviewer') ||
        anonAck.error?.toLowerCase().includes('authenticated'),
      `Error explains missing reviewer ID: ${anonAck.error}`
    );

    results.push({
      id: 20,
      name: 'Missing Reviewer Identity Block',
      passed: true,
      details: 'Settlement acceptance without reviewerId was blocked.',
    });
  } catch (err: any) {
    results.push({ id: 20, name: 'Missing Reviewer Identity Block', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 21: Admin Cross-Branch Approval
  // -------------------------------------------------------------
  try {
    // Create BR-002 settlement
    paymentAccountMockService.updateBalance('ACC-006', 5000);
    const sub = settlementMockService.submitSettlement({
      shiftId: 'SHF-003',
      userId: 'USR-SL-003', // North sales cashier
      userName: 'North Retail Operator',
      userRole: 'SALES',
      branchId: 'BR-002',
      branchName: 'North Plaza Branch',
      sourceAccountId: 'ACC-006',
      submittedAmount: 1200,
    });
    assert(sub.success === true, 'BR-002 settlement created');

    // USR-AD-001 is Main Branch Admin (BR-001). Attempting to approve BR-002 settlement
    const crossAdminAck = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement!.id,
      reviewerId: 'USR-AD-001', // BR-001 Admin!
      reviewerName: 'Main Branch Admin',
      destinationVaultAccountId: 'ACC-011', // North Safe
      acceptedAmount: 1200,
    });

    assert(crossAdminAck.success === false, 'Branch Admin from another branch must be blocked');
    assert(
      crossAdminAck.error?.toLowerCase().includes('branch') ||
        crossAdminAck.error?.toLowerCase().includes('violation'),
      `Error explains branch authorization violation: ${crossAdminAck.error}`
    );

    results.push({
      id: 21,
      name: 'Admin Cross-Branch Approval Block',
      passed: true,
      details: 'Branch Admin attempt to approve another branch settlement was blocked.',
    });
  } catch (err: any) {
    results.push({ id: 21, name: 'Admin Cross-Branch Approval Block', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 22: Super Admin Approval
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-006', 5000);
    const sub = settlementMockService.submitSettlement({
      shiftId: 'SHF-003',
      userId: 'USR-SL-003', // North sales cashier (BR-002)
      userName: 'North Retail Operator',
      userRole: 'SALES',
      branchId: 'BR-002',
      branchName: 'North Plaza Branch',
      sourceAccountId: 'ACC-006',
      submittedAmount: 1800,
    });
    assert(sub.success === true, 'BR-002 settlement created');

    const drawerBefore = paymentAccountMockService.getAccountById('ACC-006')!.currentBalance;
    const vaultBefore = paymentAccountMockService.getAccountById('ACC-011')!.currentBalance;

    // USR-SA-001 is Super Admin with enterprise scope
    const superAck = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement!.id,
      reviewerId: 'USR-SA-001', // Super Admin
      reviewerName: 'System Super Admin',
      destinationVaultAccountId: 'ACC-011', // BR-002 management vault
      acceptedAmount: 1800,
    });

    assert(superAck.success === true, `Super Admin must be authorized company-wide: ${superAck.error}`);
    const drawerAfter = paymentAccountMockService.getAccountById('ACC-006')!.currentBalance;
    const vaultAfter = paymentAccountMockService.getAccountById('ACC-011')!.currentBalance;
    assert(drawerAfter === drawerBefore - 1800, 'Drawer debited 1800');
    assert(vaultAfter === vaultBefore + 1800, 'Vault credited 1800');

    results.push({
      id: 22,
      name: 'Super Admin Enterprise Approval',
      passed: true,
      details: 'Super Admin successfully approved BR-002 settlement into BR-002 management vault.',
    });
  } catch (err: any) {
    results.push({ id: 22, name: 'Super Admin Enterprise Approval', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 23: Self Rejection
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 5000);
    const sub = settlementMockService.submitSettlement({
      shiftId: 'SHF-AD-001',
      userId: 'USR-AD-001', // Submitted by USR-AD-001
      userName: 'Main Branch Admin',
      userRole: 'ADMIN',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });
    assert(sub.success === true, 'Submission succeeded');

    // Attempt self-rejection
    const selfRej = settlementMockService.rejectSettlement({
      settlementId: sub.settlement!.id,
      reviewerId: 'USR-AD-001', // Same user!
      reviewerName: 'Main Branch Admin',
      reason: 'I want to reject my own handover',
    });

    assert(selfRej.success === false, 'Self-rejection must be blocked');
    assert(
      selfRej.error?.toLowerCase().includes('self-rejection') ||
        selfRej.error?.toLowerCase().includes('prohibited'),
      `Error explains self-rejection prohibited: ${selfRej.error}`
    );

    results.push({
      id: 23,
      name: 'Self-Rejection Block',
      passed: true,
      details: 'Settlement creator attempt to reject their own settlement was blocked.',
    });
  } catch (err: any) {
    results.push({ id: 23, name: 'Self-Rejection Block', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 24: Normal Drawer as Destination
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 5000);
    const sub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'usr-sales-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });
    assert(sub.success === true, 'Submission succeeded');

    // Normal physical cash drawer in BR-001 that is NOT a management vault
    const anotherDrawer = paymentAccountMockService
      .getAccounts('BR-001')
      .find((a) => a.type === 'PHYSICAL_CASH' && !a.isManagementVault);
    assert(Boolean(anotherDrawer), 'Normal physical cash drawer found in BR-001');

    // Attempt to settle into another sales drawer instead of management vault
    const drawerAck = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement!.id,
      reviewerId: 'USR-AD-001',
      reviewerName: 'Branch Manager',
      destinationVaultAccountId: anotherDrawer!.id, // Normal drawer!
      acceptedAmount: 1000,
    });

    assert(drawerAck.success === false, 'Settlement into normal sales drawer must be blocked');
    assert(
      drawerAck.error?.toLowerCase().includes('management vault') ||
        drawerAck.error?.toLowerCase().includes('vault'),
      `Error explains destination is not a management vault: ${drawerAck.error}`
    );

    results.push({
      id: 24,
      name: 'Normal Drawer Destination Rejection',
      passed: true,
      details: 'Attempt to deposit till settlement into another sales drawer instead of safe vault was blocked.',
    });
  } catch (err: any) {
    results.push({ id: 24, name: 'Normal Drawer Destination Rejection', passed: false, details: err.message });
  }

  // =============================================================
  // REPAIR BATCH 1.2 — SUBMITTER & SHIFT INTEGRITY TESTS (25–31)
  // =============================================================

  // -------------------------------------------------------------
  // Test 25: Unknown User Settlement Submission -> REJECTED
  // -------------------------------------------------------------
  try {
    const ghostSub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'USR-GHOST-999',
      userName: 'Ghost Submitter',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });

    assert(ghostSub.success === false, 'Unknown user settlement must be blocked');
    const errText = ghostSub.error?.toLowerCase() || '';
    assert(
      errText.includes('unknown') || errText.includes('exist'),
      `Error explains unknown submitter: ${ghostSub.error}`
    );

    results.push({
      id: 25,
      name: 'Unknown User Settlement Rejection',
      passed: true,
      details: 'Unregistered user ID rejected at submission time.',
    });
  } catch (err: any) {
    results.push({ id: 25, name: 'Unknown User Settlement Rejection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 26: Inactive User Settlement Submission -> REJECTED
  // -------------------------------------------------------------
  try {
    const inactiveSub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'USR-IN-001', // Inactive Staff Member
      userName: 'Inactive Staff Member',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });

    assert(inactiveSub.success === false, 'Inactive user settlement must be blocked');
    const errText = inactiveSub.error?.toLowerCase() || '';
    assert(
      errText.includes('inactive'),
      `Error explains inactive user: ${inactiveSub.error}`
    );

    results.push({
      id: 26,
      name: 'Inactive User Settlement Rejection',
      passed: true,
      details: 'Inactive user attempt to submit settlement was rejected.',
    });
  } catch (err: any) {
    results.push({ id: 26, name: 'Inactive User Settlement Rejection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 27: Another User's Cash Drawer Settlement -> REJECTED
  // -------------------------------------------------------------
  try {
    // ACC-001 is assigned to USR-SL-001 and USR-SL-002.
    // Create an unassigned sales drawer for BR-001 assigned strictly to USR-SL-002
    const otherTill = paymentAccountMockService.addAccount(
      {
        name: 'Restricted Counter 2 Till',
        type: 'PHYSICAL_CASH',
        provider: 'Till Cash',
        accountNumber: 'CASH-RESTRICT-02',
        branchId: 'BR-001',
        openingBalance: 10000,
        status: 'ACTIVE',
        assignedUserIds: ['USR-SL-002'], // NOT assigned to USR-SL-001
      },
      { 'BR-001': 'Main Branch' }
    );
    assert(otherTill.success === true && Boolean(otherTill.account), 'Created isolated till');

    // USR-SL-001 attempts to submit custody from USR-SL-002's drawer
    const wrongDrawerSub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'USR-SL-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: otherTill.account!.id,
      submittedAmount: 1000,
    });

    assert(wrongDrawerSub.success === false, 'Submitting unassigned drawer must be rejected');
    const errText = wrongDrawerSub.error?.toLowerCase() || '';
    assert(
      errText.includes('not assigned') || errText.includes('unauthorized drawer'),
      `Error explains unassigned drawer: ${wrongDrawerSub.error}`
    );

    results.push({
      id: 27,
      name: "Another User's Cash Drawer Rejection",
      passed: true,
      details: "Sales cashier attempt to submit from another cashier's unassigned drawer was rejected.",
    });
  } catch (err: any) {
    results.push({ id: 27, name: "Another User's Cash Drawer Rejection", passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 28: Fake Shift ID Settlement Submission -> REJECTED
  // -------------------------------------------------------------
  try {
    const fakeShiftSub = settlementMockService.submitSettlement({
      shiftId: 'FAKE-SHF-999',
      userId: 'USR-SL-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });

    assert(fakeShiftSub.success === false, 'Fake shift submission must be rejected');
    const errText = fakeShiftSub.error?.toLowerCase() || '';
    assert(
      errText.includes('invalid shift') || errText.includes('does not exist'),
      `Error explains fake shift: ${fakeShiftSub.error}`
    );

    results.push({
      id: 28,
      name: 'Fake Shift ID Rejection',
      passed: true,
      details: 'Arbitrary/non-existent shift ID was rejected with descriptive error.',
    });
  } catch (err: any) {
    results.push({ id: 28, name: 'Fake Shift ID Rejection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 29: Cross-User Shift Settlement -> REJECTED
  // -------------------------------------------------------------
  try {
    // SHF-002 belongs to USR-SL-002 (Hamza Khan). USR-SL-001 attempts to use it.
    const crossUserShiftSub = settlementMockService.submitSettlement({
      shiftId: 'SHF-002',
      userId: 'USR-SL-001', // Submitter is USR-SL-001
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });

    assert(crossUserShiftSub.success === false, 'Cross-user shift submission must be rejected');
    const errText = crossUserShiftSub.error?.toLowerCase() || '';
    assert(
      errText.includes('cross-user') || errText.includes('belongs to user'),
      `Error explains cross-user shift violation: ${crossUserShiftSub.error}`
    );

    results.push({
      id: 29,
      name: 'Cross-User Shift Rejection',
      passed: true,
      details: "Attempt to submit settlement referencing another cashier's shift was rejected.",
    });
  } catch (err: any) {
    results.push({ id: 29, name: 'Cross-User Shift Rejection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 30: Cross-Branch Shift Settlement -> REJECTED
  // -------------------------------------------------------------
  try {
    // SHF-003 belongs to BR-002. USR-SL-001 attempts to submit for BR-001 referencing SHF-003.
    const crossBranchShiftSub = settlementMockService.submitSettlement({
      shiftId: 'SHF-003', // BR-002 shift
      userId: 'USR-SL-001',
      userName: 'Counter Sales User',
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
    });

    assert(crossBranchShiftSub.success === false, 'Cross-branch shift submission must be rejected');
    const errText = crossBranchShiftSub.error?.toLowerCase() || '';
    assert(
      errText.includes('cross-user') || errText.includes('cross-branch') || errText.includes('branch'),
      `Error explains cross-branch shift violation: ${crossBranchShiftSub.error}`
    );

    results.push({
      id: 30,
      name: 'Cross-Branch Shift Rejection',
      passed: true,
      details: 'Attempt to submit settlement with a shift from another branch was rejected.',
    });
  } catch (err: any) {
    results.push({ id: 30, name: 'Cross-Branch Shift Rejection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 31: Valid Canonical Settlement Submission -> ACCEPTED / CREATED
  // -------------------------------------------------------------
  try {
    paymentAccountMockService.updateBalance('ACC-001', 5000);
    const validSub = settlementMockService.submitSettlement({
      shiftId: 'SHF-001',
      userId: 'USR-SL-001',
      userName: 'Manipulated Fake Name In Params', // Should NOT be used in settlement
      userRole: 'ADMIN', // Should NOT be trusted in params
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1500,
      recipientSupervisorId: 'USR-AD-001',
      recipientSupervisorName: 'Branch Manager',
      notes: 'End of shift till handover',
    });

    assert(validSub.success === true && Boolean(validSub.settlement), `Valid submission failed: ${validSub.error}`);
    const s = validSub.settlement!;

    assert(s.userId === 'USR-SL-001', 'Canonical userId is USR-SL-001');
    assert(s.userName === 'Counter Sales User', `Canonical userName resolved from userMockService (got: ${s.userName})`);
    assert(s.userRole === 'SALES', `Canonical userRole resolved from userMockService (got: ${s.userRole})`);
    assert(s.branchId === 'BR-001', 'BranchId is BR-001');
    assert(s.branchName === 'Main Branch', 'BranchName is Main Branch');
    assert(s.shiftId === 'SHF-001', 'ShiftId is SHF-001');
    assert(s.submittedAmount === 1500, 'Submitted amount is 1500');
    assert(s.status === 'SUBMITTED', 'Status is SUBMITTED');

    results.push({
      id: 31,
      name: 'Valid Canonical Settlement Submission',
      passed: true,
      details: 'Active authorized cashier created settlement with canonical data resolved and verified.',
    });
  } catch (err: any) {
    results.push({ id: 31, name: 'Valid Canonical Settlement Submission', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 32: Weighted Average Purchase
  // (10 @ 1,000 + 10 @ 1,200 -> Qty 20, WAC 1,100, Value 22,000)
  // -------------------------------------------------------------
  try {
    const prod = productMockService.addProduct({
      name: 'WAC Type-C Fast Cable',
      sku: 'SKU-WAC-01',
      categoryId: 'cat-acc',
      brandId: 'brand-other',
      unitId: 'unit-pcs',
      productType: 'ACCESSORY',
      defaultPurchaseCost: 1000,
      defaultSalePrice: 1500,
      reorderLevel: 5,
      imeiTracking: false,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'usr-superadmin',
      updatedBy: 'usr-superadmin',
    });

    // 1st purchase: 10 @ 1000 in BR-001
    stockMovementMockService.postMovement({
      productId: prod.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 10,
      unitCostSnapshot: 1000,
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-PUR-32A',
      userId: 'usr-superadmin',
    });

    // 2nd purchase: 10 @ 1200 in BR-001
    stockMovementMockService.postMovement({
      productId: prod.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 10,
      unitCostSnapshot: 1200,
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-PUR-32B',
      userId: 'usr-superadmin',
    });

    const qty = inventoryStockService.getAvailableQuantity(prod.id, 'BR-001');
    const fifoVal = inventoryValuationService.getFifoCostValue(prod.id, 'BR-001');
    assert(qty === 20, `Total quantity must be 20 (got ${qty})`);
    assert(fifoVal === 22000, `FIFO inventory cost value must be 22,000 (got ${fifoVal})`);

    results.push({
      id: 32,
      name: 'FIFO Layer Purchase Costing',
      passed: true,
      details: 'Two separate FIFO layers (10@1000 + 10@1200) yield Qty 20 and Valuation 22,000.',
    });
  } catch (err: any) {
    results.push({ id: 32, name: 'FIFO Layer Purchase Costing', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 33: Non-Serialized FIFO COGS
  // (Sell 3 from oldest layer 10 @ 1,000 -> COGS 3,000, Remaining 17, Valuation 19,000)
  // -------------------------------------------------------------
  let test33ProdId = '';
  let test33InvoiceId = '';
  try {
    const prod = productMockService.getProducts().find((p) => p.sku === 'SKU-WAC-01')!;
    test33ProdId = prod.id;

    // Start shift to allow POS sale
    let activeShift = shiftMockService.getActiveShiftForUser('USR-SL-001');
    if (!activeShift) {
      const shiftRes = shiftMockService.startShift({
        userId: 'USR-SL-001',
        userName: 'Counter Sales User',
        branchId: 'BR-001',
        branchName: 'Main Branch',
        counterId: 'CNT-001',
        counterName: 'Cash Counter 1',
        openingCash: 5000,
        openingJazzCash: 0,
        openingEasyPaisa: 0,
        openingLoadWallet: 0,
      });
      activeShift = shiftRes.shift;
    }
    assert(Boolean(activeShift), 'Active shift must be present for POS sale');

    // Sell 3 units
    const invoice = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: activeShift!.id,
        items: [
          {
            id: 'cart-t33',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 3,
            unitSalePrice: 1500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 1000,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 20,
          },
        ],
        payments: [
          {
            accountId: 'ACC-001',
            accountName: 'Main Cash Drawer',
            paymentMethod: 'CASH',
            amount: 4500,
            tenderedAmount: 4500,
          },
        ],
      },
      { id: 'USR-SL-001', fullName: 'Counter Sales User', role: 'SALES' }
    );
    test33InvoiceId = invoice.id;

    assert(invoice.lines[0].lineCOGS === 3000, `FIFO Line COGS must be 3,000 (got ${invoice.lines[0].lineCOGS})`);
    assert(invoice.totalCOGS === 3000, `Invoice total COGS must be 3,000 (got ${invoice.totalCOGS})`);

    const remQty = inventoryStockService.getAvailableQuantity(prod.id, 'BR-001');
    const remVal = inventoryValuationService.getFifoCostValue(prod.id, 'BR-001');
    assert(remQty === 17, `Remaining quantity must be 17 (got ${remQty})`);
    assert(remVal === 19000, `Remaining FIFO valuation must be 19,000 (got ${remVal})`);

    results.push({
      id: 33,
      name: 'Non-Serialized FIFO Stock-Out COGS',
      passed: true,
      details: 'Selling 3 units consumed oldest FIFO layer (3@1000 = 3,000 COGS), leaving 17 units worth 19,000.',
    });
  } catch (err: any) {
    results.push({ id: 33, name: 'Non-Serialized FIFO Stock-Out COGS', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 34: Historical Snapshot Immutability under FIFO
  // -------------------------------------------------------------
  try {
    const prod = productMockService.getProductById(test33ProdId)!;

    stockMovementMockService.postMovement({
      productId: prod.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 10,
      unitCostSnapshot: 1500,
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-PUR-34',
      userId: 'usr-superadmin',
    });

    // Verify historical invoice COGS remains IMMUTABLE regardless of later purchases
    const oldInvoice = salesMockService.getInvoiceById(test33InvoiceId)!;
    assert(oldInvoice.lines[0].lineCOGS === 3000, `Historical line COGS must remain 3,000 (got ${oldInvoice.lines[0].lineCOGS})`);
    assert(oldInvoice.totalCOGS === 3000, `Historical total COGS must remain 3,000 (got ${oldInvoice.totalCOGS})`);

    results.push({
      id: 34,
      name: 'FIFO Historical Cost Snapshot Immutability',
      passed: true,
      details: 'Subsequent purchase at 1,500 did not mutate historical invoice COGS snapshot (3,000).',
    });
  } catch (err: any) {
    results.push({ id: 34, name: 'FIFO Historical Cost Snapshot Immutability', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 35: Exact Single IMEI COGS
  // (Device cost 40,000 -> Sale COGS 40,000)
  // -------------------------------------------------------------
  try {
    const phoneProd = productMockService.addProduct({
      name: 'Redmi Test Model 10',
      sku: 'SKU-PHN-T35',
      categoryId: 'cat-phn',
      brandId: 'brand-other',
      unitId: 'unit-pcs',
      productType: 'NEW_PHONE',
      defaultPurchaseCost: 40000,
      defaultSalePrice: 48000,
      reorderLevel: 1,
      imeiTracking: true,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'usr-superadmin',
      updatedBy: 'usr-superadmin',
    });

    const dev = inventoryDeviceMockService.registerDevice({
      productId: phoneProd.id,
      imei1: '869000111222331',
      condition: 'NEW',
      purchaseCostSnapshot: 40000,
      salePriceSnapshot: 48000,
      branchId: 'BR-001',
      stockStatus: 'AVAILABLE',
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-35',
    });

    stockMovementMockService.postMovement({
      productId: phoneProd.id,
      deviceId: dev.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 1,
      unitCostSnapshot: 40000,
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-35',
      userId: 'usr-superadmin',
    });

    const activeShift = shiftMockService.getActiveShiftForUser('USR-SL-001')!;
    const invoice = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: activeShift.id,
        items: [
          {
            id: 'cart-t35',
            productId: phoneProd.id,
            productName: phoneProd.name,
            sku: phoneProd.sku,
            quantity: 1,
            unitSalePrice: 48000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 40000,
            selectedDeviceIds: [dev.id],
            imeis: [dev.imei1],
            availableBranchStock: 1,
          },
        ],
        payments: [
          {
            accountId: 'ACC-001',
            accountName: 'Main Cash Drawer',
            paymentMethod: 'CASH',
            amount: 48000,
            tenderedAmount: 48000,
          },
        ],
      },
      { id: 'USR-SL-001', fullName: 'Counter Sales User', role: 'SALES' }
    );

    assert(invoice.lines[0].lineCOGS === 40000, `Line COGS must be 40,000 (got ${invoice.lines[0].lineCOGS})`);
    assert(invoice.totalCOGS === 40000, `Total COGS must be 40,000 (got ${invoice.totalCOGS})`);
    assert(inventoryDeviceMockService.getDeviceById(dev.id)!.stockStatus === 'SOLD', 'Device status must be SOLD');

    results.push({
      id: 35,
      name: 'Exact Single IMEI Acquisition Costing',
      passed: true,
      details: 'Handset purchased at 40,000 accurately yielded sale COGS 40,000 and status SOLD.',
    });
  } catch (err: any) {
    results.push({ id: 35, name: 'Exact Single IMEI Acquisition Costing', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 36: Multi-IMEI Exact COGS
  // (Device A 40,000 + Device B 42,000 -> COGS 82,000, not 84,000)
  // -------------------------------------------------------------
  try {
    const phoneProd = productMockService.addProduct({
      name: 'Multi-IMEI Test Handset',
      sku: 'SKU-PHN-T36',
      categoryId: 'cat-phn',
      brandId: 'brand-other',
      unitId: 'unit-pcs',
      productType: 'NEW_PHONE',
      defaultPurchaseCost: 40000,
      defaultSalePrice: 50000,
      reorderLevel: 1,
      imeiTracking: true,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'usr-superadmin',
      updatedBy: 'usr-superadmin',
    });

    const devA = inventoryDeviceMockService.registerDevice({
      productId: phoneProd.id,
      imei1: '869000111222441',
      condition: 'NEW',
      purchaseCostSnapshot: 40000,
      salePriceSnapshot: 50000,
      branchId: 'BR-001',
      stockStatus: 'AVAILABLE',
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-36A',
    });

    const devB = inventoryDeviceMockService.registerDevice({
      productId: phoneProd.id,
      imei1: '869000111222442',
      condition: 'NEW',
      purchaseCostSnapshot: 42000,
      salePriceSnapshot: 50000,
      branchId: 'BR-001',
      stockStatus: 'AVAILABLE',
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-36B',
    });

    stockMovementMockService.postMovement({
      productId: phoneProd.id,
      deviceId: devA.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 1,
      unitCostSnapshot: 40000,
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-36A',
      userId: 'usr-superadmin',
    });

    stockMovementMockService.postMovement({
      productId: phoneProd.id,
      deviceId: devB.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 1,
      unitCostSnapshot: 42000,
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-36B',
      userId: 'usr-superadmin',
    });

    const activeShift = shiftMockService.getActiveShiftForUser('USR-SL-001')!;
    const invoice = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: activeShift.id,
        items: [
          {
            id: 'cart-t36',
            productId: phoneProd.id,
            productName: phoneProd.name,
            sku: phoneProd.sku,
            quantity: 2,
            unitSalePrice: 50000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 41000,
            deviceCostSnapshots: [40000, 42000],
            selectedDeviceIds: [devA.id, devB.id],
            imeis: [devA.imei1, devB.imei1],
            availableBranchStock: 2,
          },
        ],
        payments: [
          {
            accountId: 'ACC-001',
            accountName: 'Main Cash Drawer',
            paymentMethod: 'CASH',
            amount: 100000,
            tenderedAmount: 100000,
          },
        ],
      },
      { id: 'USR-SL-001', fullName: 'Counter Sales User', role: 'SALES' }
    );

    assert(invoice.lines[0].lineCOGS === 82000, `Multi-IMEI line COGS must be 82,000 (got ${invoice.lines[0].lineCOGS}), not 84,000!`);
    assert(invoice.totalCOGS === 82000, `Invoice total COGS must be 82,000 (got ${invoice.totalCOGS})`);

    results.push({
      id: 36,
      name: 'Multi-IMEI Exact Acquisition Costing',
      passed: true,
      details: 'Handsets costing 40,000 and 42,000 correctly summed to COGS 82,000 (never 84,000).',
    });
  } catch (err: any) {
    results.push({ id: 36, name: 'Multi-IMEI Exact Acquisition Costing', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 37: IMEI Historical Cost Preservation
  // (Changing product master default cost does not alter sold device COGS)
  // -------------------------------------------------------------
  try {
    const prod = productMockService.getProducts().find((p) => p.sku === 'SKU-PHN-T36')!;
    productMockService.updateProduct(prod.id, {
      defaultPurchaseCost: 99000,
      defaultSalePrice: 120000,
    });

    const movements = stockMovementMockService.getMovementsByProduct(prod.id, 'BR-001');
    const saleMovements = movements.filter((m) => m.movementType === 'POS_SALE_OUT');
    assert(saleMovements.length === 2, 'Should have 2 POS_SALE_OUT movements');
    const costs = saleMovements.map((m) => m.unitCostSnapshot).sort();
    assert(costs[0] === 40000 && costs[1] === 42000, `Historical snapshots must remain 40,000 and 42,000 (got ${costs})`);

    results.push({
      id: 37,
      name: 'IMEI Historical Cost Preservation',
      passed: true,
      details: 'Changing product defaultPurchaseCost to 99,000 did not alter historical IMEI movement snapshots.',
    });
  } catch (err: any) {
    results.push({ id: 37, name: 'IMEI Historical Cost Preservation', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 38: Inventory Serialized Valuation
  // (Available IMEIs 40,000 + 42,000 + 45,000 -> Valuation 127,000)
  // -------------------------------------------------------------
  try {
    const phoneProd = productMockService.addProduct({
      name: 'Valuation Test Handset',
      sku: 'SKU-PHN-T38',
      categoryId: 'cat-phn',
      brandId: 'brand-other',
      unitId: 'unit-pcs',
      productType: 'NEW_PHONE',
      defaultPurchaseCost: 40000,
      defaultSalePrice: 50000,
      reorderLevel: 1,
      imeiTracking: true,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'usr-superadmin',
      updatedBy: 'usr-superadmin',
    });

    inventoryDeviceMockService.registerDevice({
      productId: phoneProd.id,
      imei1: '869000111222551',
      condition: 'NEW',
      purchaseCostSnapshot: 40000,
      salePriceSnapshot: 50000,
      branchId: 'BR-001',
      stockStatus: 'AVAILABLE',
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-38A',
    });
    inventoryDeviceMockService.registerDevice({
      productId: phoneProd.id,
      imei1: '869000111222552',
      condition: 'NEW',
      purchaseCostSnapshot: 42000,
      salePriceSnapshot: 50000,
      branchId: 'BR-001',
      stockStatus: 'AVAILABLE',
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-38B',
    });
    inventoryDeviceMockService.registerDevice({
      productId: phoneProd.id,
      imei1: '869000111222553',
      condition: 'NEW',
      purchaseCostSnapshot: 45000,
      salePriceSnapshot: 50000,
      branchId: 'BR-001',
      stockStatus: 'AVAILABLE',
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-38C',
    });

    const stock = inventoryStockService.getProductStock(phoneProd, 'BR-001');
    assert(stock.availableQuantity === 3, `Available quantity must be 3 (got ${stock.availableQuantity})`);
    assert(stock.costValue === 127000, `Serialized valuation must be 127,000 (got ${stock.costValue})`);

    results.push({
      id: 38,
      name: 'Inventory Serialized Valuation',
      passed: true,
      details: 'Available IMEIs (40,000 + 42,000 + 45,000) accurately produced valuation of 127,000.',
    });
  } catch (err: any) {
    results.push({ id: 38, name: 'Inventory Serialized Valuation', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 39: Supplier Branch Isolation
  // (BR-001 payable 100,000, BR-002 payable 50,000 -> separate, no combined 150,000 running balance)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Branch Isolation Supplier Co',
      contactPerson: 'Zahid Khan',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999001',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    // Credit entry in BR-001: 100,000
    supplierLedgerMockService.addEntry({
      supplierId: supp.id,
      entryType: 'CREDIT_PURCHASE',
      reference: 'PUR-ISO-01',
      credit: 100000,
      debit: 0,
      branchId: 'BR-001',
      userId: 'usr-superadmin',
      userName: 'Super Admin',
    });

    // Credit entry in BR-002: 50,000
    supplierLedgerMockService.addEntry({
      supplierId: supp.id,
      entryType: 'CREDIT_PURCHASE',
      reference: 'PUR-ISO-02',
      credit: 50000,
      debit: 0,
      branchId: 'BR-002',
      userId: 'usr-superadmin',
      userName: 'Super Admin',
    });

    const balBR1 = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');
    const balBR2 = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-002');
    const balAll = supplierLedgerMockService.getSupplierBalance(supp.id, 'ALL');

    assert(balBR1 === 100000, `BR-001 payable must be 100,000 (got ${balBR1})`);
    assert(balBR2 === 50000, `BR-002 payable must be 50,000 (got ${balBR2})`);
    assert(balAll === 150000, `Consolidated ALL payable must be 150,000 (got ${balAll})`);

    const br1Entries = supplierLedgerMockService.getEntriesForSupplier(supp.id, 'BR-001');
    const br2Entries = supplierLedgerMockService.getEntriesForSupplier(supp.id, 'BR-002');

    assert(br1Entries[br1Entries.length - 1].runningBalance === 100000, 'BR-001 running balance must be 100,000');
    assert(br2Entries[br2Entries.length - 1].runningBalance === 50000, 'BR-002 running balance must be 50,000 (not 150,000)');

    results.push({
      id: 39,
      name: 'Supplier Branch Isolation',
      passed: true,
      details: 'BR-001 (100,000) and BR-002 (50,000) ledgers maintain isolated running balances.',
    });
  } catch (err: any) {
    results.push({ id: 39, name: 'Supplier Branch Isolation', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 40: Supplier Payment Running Balance
  // (Opening 100,000, Payment 30,000 -> Balance 70,000, Ledger running balance 70,000, not 40,000)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Payment Running Bal Supplier',
      contactPerson: 'Imran Ali',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999002',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    supplierLedgerMockService.addEntry({
      supplierId: supp.id,
      entryType: 'CREDIT_PURCHASE',
      reference: 'PUR-PAY-01',
      credit: 100000,
      debit: 0,
      branchId: 'BR-001',
      userId: 'usr-superadmin',
      userName: 'Super Admin',
    });

    // Ensure ACC-005 has balance
    paymentAccountMockService.updateBalance('ACC-005', 100000);
    const accBefore = paymentAccountMockService.getAccountById('ACC-005')!.currentBalance;

    supplierPaymentMockService.postPayment(
      {
        supplierId: supp.id,
        amount: 30000,
        paymentAccountId: 'ACC-005',
        branchId: 'BR-001',
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const suppBal = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');
    assert(suppBal === 70000, `Supplier payable must be 70,000 (got ${suppBal})`);

    const accAfter = paymentAccountMockService.getAccountById('ACC-005')!.currentBalance;
    assert(accAfter === accBefore - 30000, `Account balance must decrease by exactly 30,000`);

    const accEntries = accountLedgerMockService.getEntriesForAccount('ACC-005');
    const lastAccEntry = accEntries[0]; // descending
    assert(lastAccEntry.runningBalance === accAfter, `Account ledger runningBalance must be ${accAfter} (got ${lastAccEntry.runningBalance}), double subtraction fixed!`);

    results.push({
      id: 40,
      name: 'Supplier Payment Running Balance Integrity',
      passed: true,
      details: 'Payment of 30,000 against 100,000 payable produced closing 70,000; account running balance matched actual balance.',
    });
  } catch (err: any) {
    results.push({ id: 40, name: 'Supplier Payment Running Balance Integrity', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 41: Credit Purchase Payable
  // (Credit purchase 100,000 -> Supplier payable +100,000, Cash 0, Expense 0)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Credit Test Vendor',
      contactPerson: 'Kashif',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999003',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    const expBefore = expenseMockService.getTodayMetrics().totalPosted;
    const initialPayable = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');

    const purchase = purchaseMockService.postPurchase(
      {
        supplierId: supp.id,
        supplierInvoiceNo: 'INV-CRED-01',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'item-t41',
            productId: 'prod-cbl-01',
            productName: 'USB-C Cable',
            sku: 'ACC-0001',
            quantity: 100,
            unitCost: 1000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 100000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const finalPayable = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');
    const expAfter = expenseMockService.getTodayMetrics().totalPosted;

    assert(purchase.grandTotal === 100000, 'Grand total is 100,000');
    assert(purchase.outstandingAmount === 100000, 'Outstanding amount is 100,000');
    assert(finalPayable === initialPayable + 100000, `Supplier payable increased by 100,000 (got ${finalPayable})`);
    assert(expAfter === expBefore, 'Operating expenses must not change on inventory purchase');

    results.push({
      id: 41,
      name: 'Credit Purchase Payable Posting',
      passed: true,
      details: 'Credit purchase of 100,000 increased supplier payable by 100,000 with 0 cash impact and 0 operating expense.',
    });
  } catch (err: any) {
    results.push({ id: 41, name: 'Credit Purchase Payable Posting', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 42: Cash Purchase
  // (Cash purchase 100,000 -> Inventory +100,000, Cash -100,000, Expense 0)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Cash Test Vendor',
      contactPerson: 'Sajid',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999004',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    paymentAccountMockService.updateBalance('ACC-001', 150000);
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const expBefore = expenseMockService.getTodayMetrics().totalPosted;

    const purchase = purchaseMockService.postPurchase(
      {
        supplierId: supp.id,
        supplierInvoiceNo: 'INV-CASH-01',
        branchId: 'BR-001',
        paymentMode: 'CASH',
        paidAmount: 100000,
        paymentAccountId: 'ACC-001',
        items: [
          {
            id: 'item-t42',
            productId: 'prod-cbl-01',
            productName: 'USB-C Cable',
            sku: 'ACC-0001',
            quantity: 100,
            unitCost: 1000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 100000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const cashAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const expAfter = expenseMockService.getTodayMetrics().totalPosted;
    const suppBalance = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');

    assert(purchase.paidAmount === 100000, 'Paid amount is 100,000');
    assert(purchase.outstandingAmount === 0, 'Outstanding is 0');
    assert(cashAfter === cashBefore - 100000, 'Cash drawer decreased by 100,000');
    assert(suppBalance === 0, `Supplier net payable remains 0 for cash purchase (got ${suppBalance})`);
    assert(expAfter === expBefore, 'Operating expenses must not change on cash purchase');

    results.push({
      id: 42,
      name: 'Cash Purchase Asset Movement',
      passed: true,
      details: 'Cash purchase of 100,000 deducted cash drawer by 100,000, zeroed payable, and generated 0 operating expense.',
    });
  } catch (err: any) {
    results.push({ id: 42, name: 'Cash Purchase Asset Movement', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 43: Partial Purchase
  // (Purchase 100,000, Paid 40,000 -> Cash -40,000, Payable +60,000, Inventory +100,000, Expense 0)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Partial Test Vendor',
      contactPerson: 'Farhan',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999005',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    paymentAccountMockService.updateBalance('ACC-001', 100000);
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const expBefore = expenseMockService.getTodayMetrics().totalPosted;

    const purchase = purchaseMockService.postPurchase(
      {
        supplierId: supp.id,
        supplierInvoiceNo: 'INV-PART-01',
        branchId: 'BR-001',
        paymentMode: 'PARTIAL',
        paidAmount: 40000,
        paymentAccountId: 'ACC-001',
        items: [
          {
            id: 'item-t43',
            productId: 'prod-cbl-01',
            productName: 'USB-C Cable',
            sku: 'ACC-0001',
            quantity: 100,
            unitCost: 1000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 100000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const cashAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const expAfter = expenseMockService.getTodayMetrics().totalPosted;
    const suppBalance = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');

    assert(purchase.paidAmount === 40000, 'Paid amount is 40,000');
    assert(purchase.outstandingAmount === 60000, 'Outstanding amount is 60,000');
    assert(cashAfter === cashBefore - 40000, 'Cash drawer decreased by 40,000');
    assert(suppBalance === 60000, `Supplier payable increased by 60,000 (got ${suppBalance})`);
    assert(expAfter === expBefore, 'Operating expenses must not change on partial purchase');

    results.push({
      id: 43,
      name: 'Partial Purchase Execution',
      passed: true,
      details: 'Purchase 100,000 with 40,000 paid: Cash -40,000, Payable +60,000, Operating expense 0.',
    });
  } catch (err: any) {
    results.push({ id: 43, name: 'Partial Purchase Execution', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 44: Credit Purchase Return
  // (Credit purchase 100,000, Return 20,000 -> Payable 80,000, Inventory cost -20,000, Cash 0)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Credit Return Vendor',
      contactPerson: 'Naveed',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999006',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    const purchase = purchaseMockService.postPurchase(
      {
        supplierId: supp.id,
        supplierInvoiceNo: 'INV-PRET-01',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'item-t44',
            productId: 'prod-cbl-01',
            productName: 'USB-C Cable',
            sku: 'ACC-0001',
            quantity: 50,
            unitCost: 2000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 100000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    purchaseReturnMockService.postReturn(
      {
        purchaseId: purchase.id,
        resolutionMode: 'SUPPLIER_CREDIT',
        reason: 'Faulty internal wire',
        items: [
          {
            productId: 'prod-cbl-01',
            quantity: 10,
            unitCost: 2000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const cashAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const finalPayable = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');

    assert(cashAfter === cashBefore, 'No cash movement on credit purchase return');
    assert(finalPayable === 80000, `Supplier payable reduced to 80,000 (got ${finalPayable})`);

    results.push({
      id: 44,
      name: 'Credit Purchase Return Settlement',
      passed: true,
      details: 'Returning 20,000 of credit purchase reduced payable to 80,000 with zero cash movement.',
    });
  } catch (err: any) {
    results.push({ id: 44, name: 'Credit Purchase Return Settlement', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 45: Paid Purchase Immediate Refund
  // (Paid purchase 100,000, Return 20,000, Refund 20,000 -> Inventory -20,000, Cash +20,000, no fake payable)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Immediate Refund Vendor',
      contactPerson: 'Babar',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999007',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    paymentAccountMockService.updateBalance('ACC-001', 150000);
    const purchase = purchaseMockService.postPurchase(
      {
        supplierId: supp.id,
        supplierInvoiceNo: 'INV-REF-01',
        branchId: 'BR-001',
        paymentMode: 'CASH',
        paidAmount: 100000,
        paymentAccountId: 'ACC-001',
        items: [
          {
            id: 'item-t45',
            productId: 'prod-cbl-01',
            productName: 'USB-C Cable',
            sku: 'ACC-0001',
            quantity: 50,
            unitCost: 2000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 100000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const cashBeforeReturn = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    purchaseReturnMockService.postReturn(
      {
        purchaseId: purchase.id,
        resolutionMode: 'IMMEDIATE_REFUND',
        receivingAccountId: 'ACC-001',
        reason: 'Damaged connectors on 10 units',
        items: [
          {
            productId: 'prod-cbl-01',
            quantity: 10,
            unitCost: 2000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const cashAfterReturn = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const suppBal = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');

    assert(cashAfterReturn === cashBeforeReturn + 20000, `Cash drawer received immediate refund of 20,000 (got ${cashAfterReturn})`);
    assert(suppBal === 0, `Supplier payable remained 0 with no fake liability (got ${suppBal})`);

    results.push({
      id: 45,
      name: 'Paid Purchase Immediate Refund',
      passed: true,
      details: 'Immediate refund deposited 20,000 into cash drawer with zero fake supplier payable created.',
    });
  } catch (err: any) {
    results.push({ id: 45, name: 'Paid Purchase Immediate Refund', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 46: Supplier Credit Return
  // (Paid purchase return 20,000 with SUPPLIER_CREDIT -> No cash inflow, supplier advance -20,000)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Supplier Credit Advance Vendor',
      contactPerson: 'Waqas',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999008',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    paymentAccountMockService.updateBalance('ACC-001', 150000);
    const purchase = purchaseMockService.postPurchase(
      {
        supplierId: supp.id,
        supplierInvoiceNo: 'INV-SCRED-01',
        branchId: 'BR-001',
        paymentMode: 'CASH',
        paidAmount: 100000,
        paymentAccountId: 'ACC-001',
        items: [
          {
            id: 'item-t46',
            productId: 'prod-cbl-01',
            productName: 'USB-C Cable',
            sku: 'ACC-0001',
            quantity: 50,
            unitCost: 2000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 100000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    purchaseReturnMockService.postReturn(
      {
        purchaseId: purchase.id,
        resolutionMode: 'SUPPLIER_CREDIT',
        reason: 'Vendor store credit voucher',
        items: [
          {
            productId: 'prod-cbl-01',
            quantity: 10,
            unitCost: 2000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const cashAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const suppBal = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');

    assert(cashAfter === cashBefore, 'No cash movement for supplier credit resolution');
    assert(suppBal === -20000, `Supplier ledger reflects -20,000 advance/credit voucher (got ${suppBal})`);

    results.push({
      id: 46,
      name: 'Supplier Credit Voucher Return',
      passed: true,
      details: 'Paid purchase return with SUPPLIER_CREDIT accurately recorded -20,000 supplier advance with 0 cash impact.',
    });
  } catch (err: any) {
    results.push({ id: 46, name: 'Supplier Credit Voucher Return', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 47: Returned IMEI Status
  // (Return device to supplier -> Status RETURNED_TO_SUPPLIER, not LOST)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'IMEI Return Vendor Co',
      contactPerson: 'Hamza',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999009',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    const phoneProd = productMockService.addProduct({
      name: 'Returnable Handset Test',
      sku: 'SKU-PHN-T47',
      categoryId: 'cat-phn',
      brandId: 'brand-other',
      unitId: 'unit-pcs',
      productType: 'NEW_PHONE',
      defaultPurchaseCost: 50000,
      defaultSalePrice: 58000,
      reorderLevel: 1,
      imeiTracking: true,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'usr-superadmin',
      updatedBy: 'usr-superadmin',
    });

    const purchase = purchaseMockService.postPurchase(
      {
        supplierId: supp.id,
        supplierInvoiceNo: 'INV-DEVRET-01',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'item-t47',
            productId: phoneProd.id,
            productName: phoneProd.name,
            sku: phoneProd.sku,
            quantity: 1,
            unitCost: 50000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 50000,
            devices: [
              {
                imei1: '869000111222991',
                condition: 'NEW',
                unitCost: 50000,
                intendedSalePrice: 58000,
              },
            ],
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const dev = inventoryDeviceMockService.getDeviceByImei('869000111222991')!;
    assert(Boolean(dev), 'Device must be registered in inventory');
    assert(dev.stockStatus === 'AVAILABLE', 'Initial status must be AVAILABLE');

    purchaseReturnMockService.postReturn(
      {
        purchaseId: purchase.id,
        resolutionMode: 'SUPPLIER_CREDIT',
        reason: 'Display line defect from factory',
        items: [
          {
            productId: phoneProd.id,
            quantity: 1,
            unitCost: 50000,
            deviceIds: [dev.id],
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const updatedDev = inventoryDeviceMockService.getDeviceById(dev.id)!;
    assert(updatedDev.stockStatus === 'RETURNED_TO_SUPPLIER', `Device stockStatus must be RETURNED_TO_SUPPLIER (got ${updatedDev.stockStatus}), not LOST!`);

    results.push({
      id: 47,
      name: 'Returned IMEI Status Lifecycle Integrity',
      passed: true,
      details: 'Device returned to supplier received explicit status RETURNED_TO_SUPPLIER (bug fixed from LOST).',
    });
  } catch (err: any) {
    results.push({ id: 47, name: 'Returned IMEI Status Lifecycle Integrity', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 48: Negative Stock Protection
  // (Attempt stock-out beyond available -> Blocked)
  // -------------------------------------------------------------
  try {
    const prod = productMockService.addProduct({
      name: 'Zero Stock Accessory',
      sku: 'SKU-NEG-01',
      categoryId: 'cat-acc',
      brandId: 'brand-other',
      unitId: 'unit-pcs',
      productType: 'ACCESSORY',
      defaultPurchaseCost: 500,
      defaultSalePrice: 900,
      reorderLevel: 5,
      imeiTracking: false,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'usr-superadmin',
      updatedBy: 'usr-superadmin',
    });

    let threw = false;
    try {
      stockMovementMockService.postMovement({
        productId: prod.id,
        branchId: 'BR-001',
        movementType: 'POS_SALE_OUT',
        quantity: 5,
        unitCostSnapshot: 500,
        sourceType: 'POS_SALE',
        sourceReference: 'TEST-NEG-FAIL',
        userId: 'usr-superadmin',
      });
    } catch (err: any) {
      threw = true;
      assert(err.message.includes('Insufficient stock') || err.message.includes('Negative stock'), 'Error message describes negative stock guard');
    }

    assert(threw === true, 'Attempting stock-out with 0 inventory must throw an exception');

    results.push({
      id: 48,
      name: 'Negative Stock Guard Protection',
      passed: true,
      details: 'Stock-out exceeding available branch stock was strictly blocked with descriptive error.',
    });
  } catch (err: any) {
    results.push({ id: 48, name: 'Negative Stock Guard Protection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 49: Cross-Branch IMEI Protection
  // (Attempt BR-001 sale using BR-002 device -> Blocked)
  // -------------------------------------------------------------
  try {
    const phoneProd = productMockService.addProduct({
      name: 'Cross-Branch Test Phone',
      sku: 'SKU-PHN-T49',
      categoryId: 'cat-phn',
      brandId: 'brand-other',
      unitId: 'unit-pcs',
      productType: 'NEW_PHONE',
      defaultPurchaseCost: 35000,
      defaultSalePrice: 42000,
      reorderLevel: 1,
      imeiTracking: true,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'usr-superadmin',
      updatedBy: 'usr-superadmin',
    });

    const devBR2 = inventoryDeviceMockService.registerDevice({
      productId: phoneProd.id,
      imei1: '869000111222881',
      condition: 'NEW',
      purchaseCostSnapshot: 35000,
      salePriceSnapshot: 42000,
      branchId: 'BR-002', // located at BR-002
      stockStatus: 'AVAILABLE',
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DEV-49',
    });

    const cartRes = posCartService.addItem(phoneProd, 'BR-001', devBR2);
    assert(cartRes.success === false, 'posCartService must reject adding cross-branch device');
    assert(cartRes.error?.includes('another branch') || cartRes.error?.includes('branch BR-002'), 'Error describes cross-branch block');

    let postThrew = false;
    try {
      const activeShift = shiftMockService.getActiveShiftForUser('USR-SL-001')!;
      salesMockService.postSale(
        {
          branchId: 'BR-001',
          shiftId: activeShift.id,
          items: [
            {
              id: 'cart-t49',
              productId: phoneProd.id,
              productName: phoneProd.name,
              sku: phoneProd.sku,
              quantity: 1,
              unitSalePrice: 42000,
              discountType: 'FIXED',
              discountValue: 0,
              taxMode: 'NO_TAX',
              taxRate: 0,
              costBasisSnapshot: 35000,
              selectedDeviceIds: [devBR2.id],
              imeis: [devBR2.imei1],
              availableBranchStock: 1,
            },
          ],
          payments: [
            {
              accountId: 'ACC-001',
              accountName: 'Main Cash Drawer',
              paymentMethod: 'CASH',
              amount: 42000,
              tenderedAmount: 42000,
            },
          ],
        },
        { id: 'USR-SL-001', fullName: 'Counter Sales User', role: 'SALES' }
      );
    } catch (err: any) {
      postThrew = true;
      assert(err.message.includes('belongs to branch BR-002') || err.message.includes('branch'), 'Error notes branch mismatch');
    }

    assert(postThrew === true, 'salesMockService must reject sale of cross-branch device');

    results.push({
      id: 49,
      name: 'Cross-Branch Handset Isolation Protection',
      passed: true,
      details: 'Attempted sale in BR-001 using a device located at BR-002 was blocked at cart and posting.',
    });
  } catch (err: any) {
    results.push({ id: 49, name: 'Cross-Branch Handset Isolation Protection', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 50: Product Master Cost Edit
  // (Change product defaultPurchaseCost after purchase/sale -> FIFO layers & historical COGS unchanged)
  // -------------------------------------------------------------
  try {
    const prod = productMockService.getProducts().find((p) => p.sku === 'SKU-WAC-01')!;
    const oldFifoVal = inventoryValuationService.getFifoCostValue(prod.id, 'BR-001');

    // Mutate product master
    productMockService.updateProduct(prod.id, {
      defaultPurchaseCost: 999999,
      defaultSalePrice: 1999999,
    });

    const fifoValAfter = inventoryValuationService.getFifoCostValue(prod.id, 'BR-001');
    assert(Math.abs(fifoValAfter - oldFifoVal) < 0.01, `FIFO valuation must remain derived from historical layers (${oldFifoVal}), not master cost (got ${fifoValAfter})`);

    const invoice = salesMockService.getInvoiceById(test33InvoiceId)!;
    assert(invoice.lines[0].lineCOGS === 3000, 'Past sales invoice line COGS must remain unchanged');
    assert(invoice.totalCOGS === 3000, 'Past sales invoice total COGS must remain unchanged');

    results.push({
      id: 50,
      name: 'Product Master Cost Edit Immutability',
      passed: true,
      details: 'Changing defaultPurchaseCost to 999,999 did not modify FIFO layers or historical invoice COGS.',
    });
  } catch (err: any) {
    results.push({ id: 50, name: 'Product Master Cost Edit Immutability', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 51: Damage Cost Write-off
  // (2 units @ 1,100, Damage 1 -> Qty -1, Inventory -1,100, Damage cost 1,100, FIFO cost preserved)
  // -------------------------------------------------------------
  try {
    const prod = productMockService.addProduct({
      name: 'Damage Test Earphones',
      sku: 'SKU-DMG-01',
      categoryId: 'cat-acc',
      brandId: 'brand-other',
      unitId: 'unit-pcs',
      productType: 'ACCESSORY',
      defaultPurchaseCost: 1100,
      defaultSalePrice: 2000,
      reorderLevel: 1,
      imeiTracking: false,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'usr-superadmin',
      updatedBy: 'usr-superadmin',
    });

    stockMovementMockService.postMovement({
      productId: prod.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 2,
      unitCostSnapshot: 1100,
      sourceType: 'PURCHASE',
      sourceReference: 'TEST-DMG-PUR',
      userId: 'usr-superadmin',
    });

    const currentFifoUnit = inventoryValuationService.getOldestAvailableUnitCost(prod.id, 'BR-001');
    assert(currentFifoUnit === 1100, 'Oldest FIFO layer unit cost is 1,100');

    // Post DAMAGE_OUT
    const dmgMov = stockMovementMockService.postMovement({
      productId: prod.id,
      branchId: 'BR-001',
      movementType: 'DAMAGE_OUT',
      quantity: 1,
      unitCostSnapshot: currentFifoUnit,
      sourceType: 'DAMAGE',
      sourceReference: 'DMG-TEST-01',
      userId: 'usr-superadmin',
      notes: 'Crushed packaging in warehouse',
    });

    const remQty = inventoryStockService.getAvailableQuantity(prod.id, 'BR-001');
    const remStock = inventoryStockService.getProductStock(prod, 'BR-001');

    assert(remQty === 1, `Remaining quantity is 1 (got ${remQty})`);
    assert(dmgMov.unitCostSnapshot === 1100, `Damage cost snapshot is 1,100`);
    assert(dmgMov.totalCostSnapshot === 1100, `Total damage write-off is 1,100`);
    assert(remStock.costValue === 1100, `Remaining inventory value is 1,100 (got ${remStock.costValue})`);

    results.push({
      id: 51,
      name: 'Damage & Loss Write-off Costing',
      passed: true,
      details: '1 unit damage out decreased quantity to 1, captured FIFO cost write-off of 1,100, and updated remaining FIFO valuation.',
    });
  } catch (err: any) {
    results.push({ id: 51, name: 'Damage & Loss Write-off Costing', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 52: Supplier Payment Is Not Expense
  // (Pay supplier 30,000 -> Payable -30,000, Account -30,000, Operating Expense unchanged)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Expense Check Supplier',
      contactPerson: 'Tariq',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999010',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    supplierLedgerMockService.addEntry({
      supplierId: supp.id,
      entryType: 'CREDIT_PURCHASE',
      reference: 'PUR-EXPCHK-01',
      credit: 50000,
      debit: 0,
      branchId: 'BR-001',
      userId: 'usr-superadmin',
      userName: 'Super Admin',
    });

    paymentAccountMockService.updateBalance('ACC-005', 50000);
    const expBefore = expenseMockService.getTodayMetrics().totalPosted;

    supplierPaymentMockService.postPayment(
      {
        supplierId: supp.id,
        amount: 30000,
        paymentAccountId: 'ACC-005',
        branchId: 'BR-001',
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const expAfter = expenseMockService.getTodayMetrics().totalPosted;
    const suppBal = supplierLedgerMockService.getSupplierBalance(supp.id, 'BR-001');

    assert(expAfter === expBefore, `Operating expenses must remain unchanged (before: ${expBefore}, after: ${expAfter})`);
    assert(suppBal === 20000, `Supplier payable must reduce by 30,000 to 20,000 (got ${suppBal})`);

    results.push({
      id: 52,
      name: 'Supplier Payment Is Not Operating Expense',
      passed: true,
      details: 'Supplier payment of 30,000 correctly debited payable and account without posting to operating expenses.',
    });
  } catch (err: any) {
    results.push({ id: 52, name: 'Supplier Payment Is Not Operating Expense', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Test 53: Purchase Is Not Expense
  // (Purchase 100,000 -> Inventory increases, Operating Expense unchanged)
  // -------------------------------------------------------------
  try {
    const supp = supplierMockService.addSupplier({
      name: 'Purchase Not Expense Vendor',
      contactPerson: 'Adnan',
      supplierCode: '',
      address: 'Market',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      phone: '03009999011',
      status: 'ACTIVE',
    }, 'Super Admin', 'BR-001');

    const expBefore = expenseMockService.getTodayMetrics().totalPosted;

    purchaseMockService.postPurchase(
      {
        supplierId: supp.id,
        supplierInvoiceNo: 'INV-NOEXP-01',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'item-t53',
            productId: 'prod-cbl-01',
            productName: 'USB-C Cable',
            sku: 'ACC-0001',
            quantity: 100,
            unitCost: 1000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 100000,
          },
        ],
      },
      { id: 'usr-superadmin', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );

    const expAfter = expenseMockService.getTodayMetrics().totalPosted;
    assert(expAfter === expBefore, `Operating expenses must remain unchanged (before: ${expBefore}, after: ${expAfter})`);

    results.push({
      id: 53,
      name: 'Inventory Purchase Is Not Operating Expense',
      passed: true,
      details: 'Purchase of 100,000 capitalized inventory without generating any operating expense.',
    });
  } catch (err: any) {
    results.push({ id: 53, name: 'Inventory Purchase Is Not Operating Expense', passed: false, details: err.message });
  }

  // -------------------------------------------------------------
  // Summary Report
  // -------------------------------------------------------------
  console.log('------------------------------------------------------------');
  console.log('TEST EXECUTION SUMMARY:');
  console.log('------------------------------------------------------------');
  let passCount = 0;
  for (const r of results) {
    const status = r.passed ? 'PASS [OK]' : 'FAIL [X]';
    if (r.passed) passCount++;
    console.log(`Test ${r.id.toString().padStart(2, '0')}: ${status} - ${r.name}`);
    console.log(`         ${r.details}`);
  }
  console.log('------------------------------------------------------------');
  console.log(`RESULTS: ${passCount} / ${results.length} PASSED`);
  console.log('============================================================\n');

  if (passCount !== results.length) {
    process.exit(1);
  }
}

runTestSuite();

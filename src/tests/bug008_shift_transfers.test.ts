import { shiftMockService } from '../services/shift/shiftMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

const branchId = 'BR-DEF';
const otherBranchId = 'BR-OTH';
const aliId = 'USR-ALI';
const ahmedId = 'USR-AHMED';

const shiftOpenedAt = '2026-12-14T09:00:00.000Z';

paymentAccountMockService._hydrateForTests([
  {
    id: 'CASH-002',
    name: 'Ali Khan Cash Till',
    type: 'PHYSICAL_CASH',
    provider: 'Till Cash',
    accountNumber: 'TILL-002',
    maskedNumber: '****',
    hasActivity: false,
    branchId,
    branchName: 'Defensive View',
    openingBalance: 0,
    currentBalance: 50000,
    status: 'ACTIVE',
    assignedUserIds: [aliId],
    custodyTier: 'SALES_CUSTODY',
    isManagementVault: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
  {
    id: 'CASH-003',
    name: 'Ali Khan Backup Till',
    type: 'PHYSICAL_CASH',
    provider: 'Till Cash',
    accountNumber: 'TILL-003',
    maskedNumber: '****',
    hasActivity: false,
    branchId,
    branchName: 'Defensive View',
    openingBalance: 0,
    currentBalance: 0,
    status: 'ACTIVE',
    assignedUserIds: [aliId],
    custodyTier: 'SALES_CUSTODY',
    isManagementVault: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
  {
    id: 'CASH-SAFE',
    name: 'Defensive View Cash Drawer',
    type: 'PHYSICAL_CASH',
    provider: 'Branch Safe',
    accountNumber: 'SAFE-001',
    maskedNumber: '****',
    hasActivity: false,
    branchId,
    branchName: 'Defensive View',
    openingBalance: 100000,
    currentBalance: 100000,
    status: 'ACTIVE',
    assignedUserIds: [ahmedId],
    custodyTier: 'MANAGEMENT_SAFE',
    isManagementVault: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
  {
    id: 'JC-001',
    name: 'JazzCash',
    type: 'JAZZCASH',
    provider: 'JazzCash',
    accountNumber: '0300-0000001',
    maskedNumber: '****',
    hasActivity: false,
    branchId,
    branchName: 'Defensive View',
    openingBalance: 100000,
    currentBalance: 100000,
    status: 'ACTIVE',
    assignedUserIds: [aliId],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
  {
    id: 'EP-001',
    name: 'Easypaisa',
    type: 'EASYPAISA',
    provider: 'Easypaisa',
    accountNumber: '0345-0000001',
    maskedNumber: '****',
    hasActivity: false,
    branchId,
    branchName: 'Defensive View',
    openingBalance: 50000,
    currentBalance: 50000,
    status: 'ACTIVE',
    assignedUserIds: [aliId],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
  {
    id: 'CASH-OTH',
    name: 'Other Branch Cash',
    type: 'PHYSICAL_CASH',
    provider: 'Till Cash',
    accountNumber: 'TILL-OTH',
    maskedNumber: '****',
    hasActivity: false,
    branchId: otherBranchId,
    branchName: 'Other Branch',
    openingBalance: 0,
    currentBalance: 25000,
    status: 'ACTIVE',
    assignedUserIds: [aliId],
    custodyTier: 'SALES_CUSTODY',
    isManagementVault: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
]);

shiftMockService._hydrateForTests([
  {
    id: 'SHF-001',
    userId: aliId,
    userName: 'Ali Khan',
    branchId,
    branchName: 'Defensive View',
    counterId: 'CTR-1',
    counterName: 'Counter 1',
    startedAt: shiftOpenedAt,
    openedAt: shiftOpenedAt,
    status: 'ACTIVE',
    openingBalances: { cash: 0, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
    expectedBalances: { cash: 0, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
  },
]);

accountTransferMockService._hydrateForTests([
  // 4 exact test transactions from BUG-008
  {
    id: 'TRF-752785',
    reference: 'TRF-752785',
    fromAccountId: 'JC-001',
    fromAccountName: 'JazzCash',
    toAccountId: 'CASH-002',
    toAccountName: 'Ali Khan Cash Till',
    amount: 50000,
    timestamp: '2026-12-14T10:00:00.000Z',
    userId: ahmedId,
    userName: 'Ahmed Khan',
    branchId,
    branchName: 'Defensive View',
    status: 'COMPLETED',
  },
  {
    id: 'TRF-879388',
    reference: 'TRF-879388',
    fromAccountId: 'CASH-002',
    fromAccountName: 'Ali Khan Cash Till',
    toAccountId: 'CASH-SAFE',
    toAccountName: 'Defensive View Cash Drawer',
    amount: 50000,
    timestamp: '2026-12-14T10:15:00.000Z',
    userId: aliId,
    userName: 'Ali Khan',
    branchId,
    branchName: 'Defensive View',
    status: 'COMPLETED',
  },
  {
    id: 'TRF-155393',
    reference: 'TRF-155393',
    fromAccountId: 'CASH-SAFE',
    fromAccountName: 'Defensive View Cash Drawer',
    toAccountId: 'JC-001',
    toAccountName: 'JazzCash',
    amount: 50000,
    timestamp: '2026-12-14T10:30:00.000Z',
    userId: ahmedId,
    userName: 'Ahmed Khan',
    branchId,
    branchName: 'Defensive View',
    status: 'COMPLETED',
  },
  {
    id: 'TRF-293728',
    reference: 'TRF-293728',
    fromAccountId: 'CASH-SAFE',
    fromAccountName: 'Defensive View Cash Drawer',
    toAccountId: 'CASH-002',
    toAccountName: 'Ali Khan Cash Till',
    amount: 50000,
    timestamp: '2026-12-14T10:45:00.000Z',
    userId: ahmedId,
    userName: 'Ahmed Khan',
    branchId,
    branchName: 'Defensive View',
    status: 'COMPLETED',
  },
  // Transfer before shift opening -> must be excluded
  {
    id: 'TRF-PRE',
    reference: 'TRF-PRE',
    fromAccountId: 'CASH-SAFE',
    fromAccountName: 'Defensive View Cash Drawer',
    toAccountId: 'CASH-002',
    toAccountName: 'Ali Khan Cash Till',
    amount: 10000,
    timestamp: '2026-12-14T08:30:00.000Z',
    userId: ahmedId,
    userName: 'Ahmed Khan',
    branchId,
    branchName: 'Defensive View',
    status: 'COMPLETED',
  },
  // Digital-only transfer -> must be excluded
  {
    id: 'TRF-DIG',
    reference: 'TRF-DIG',
    fromAccountId: 'JC-001',
    fromAccountName: 'JazzCash',
    toAccountId: 'EP-001',
    toAccountName: 'Easypaisa',
    amount: 20000,
    timestamp: '2026-12-14T11:00:00.000Z',
    userId: aliId,
    userName: 'Ali Khan',
    branchId,
    branchName: 'Defensive View',
    status: 'COMPLETED',
  },
  // Same-custodian transfer between CASH-002 and CASH-003 -> net 0, no double counting
  {
    id: 'TRF-SAME',
    reference: 'TRF-SAME',
    fromAccountId: 'CASH-002',
    fromAccountName: 'Ali Khan Cash Till',
    toAccountId: 'CASH-003',
    toAccountName: 'Ali Khan Backup Till',
    amount: 15000,
    timestamp: '2026-12-14T11:15:00.000Z',
    userId: aliId,
    userName: 'Ali Khan',
    branchId,
    branchName: 'Defensive View',
    status: 'COMPLETED',
  },
  // Other branch transfer -> must be excluded
  {
    id: 'TRF-OTH',
    reference: 'TRF-OTH',
    fromAccountId: 'JC-001',
    fromAccountName: 'JazzCash',
    toAccountId: 'CASH-OTH',
    toAccountName: 'Other Branch Cash',
    amount: 25000,
    timestamp: '2026-12-14T11:30:00.000Z',
    userId: aliId,
    userName: 'Ali Khan',
    branchId: otherBranchId,
    branchName: 'Other Branch',
    status: 'COMPLETED',
  },
]);

const b1 = shiftMockService.getShiftExpectedCashBreakdown('SHF-001');
assert(b1.openingCash === 0, `Expected openingCash 0, got ${b1.openingCash}`);
assert(b1.cashTransfersReceived === 100000, `Expected cashTransfersReceived 100000, got ${b1.cashTransfersReceived}`);
assert(b1.cashTransfersSent === 50000, `Expected cashTransfersSent 50000, got ${b1.cashTransfersSent}`);
assert(b1.netCashTransfers === 50000, `Expected netCashTransfers 50000, got ${b1.netCashTransfers}`);
assert(b1.expectedCash === 50000, `Expected expectedCash 50000, got ${b1.expectedCash}`);

// Cash sale +12,000 and cash expense -2,000
shiftMockService.recordShiftFinancialEffect('SHF-001', 12000, 'PHYSICAL_CASH', 0);
shiftMockService.recordShiftFinancialEffect('SHF-001', -2000, 'PHYSICAL_CASH', 0);
const b2 = shiftMockService.getShiftExpectedCashBreakdown('SHF-001');
assert(b2.expectedCash === 60000, `Expected expectedCash 60000 after sale/expense, got ${b2.expectedCash}`);

// Settlement -10,000 -> back to 50,000
shiftMockService.recordShiftSettlementEffect('SHF-001', 10000);
const b3 = shiftMockService.getShiftExpectedCashBreakdown('SHF-001');
assert(b3.expectedCash === 50000, `Expected expectedCash 50000 after settlement, got ${b3.expectedCash}`);

// Close shift with actualCash = 50,000 -> variance must be 0
const closeRes = shiftMockService.closeShift({
  shiftId: 'SHF-001',
  actualCash: 50000,
  actualJazzCash: 0,
  actualEasyPaisa: 0,
  actualLoadWallet: 0,
});
assert(closeRes.success, `Expected closeShift success, got ${closeRes.error}`);
assert(closeRes.shift?.variances?.cash === 0, `Expected cash variance 0, got ${closeRes.shift?.variances?.cash}`);

console.log('BUG-008 VERIFICATION PASSED: All assertions succeeded.');

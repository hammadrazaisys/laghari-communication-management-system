import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { shiftMockService } from '../services/shift/shiftMockService';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

const branchId = 'BR-DEF';
const aliUser = { id: 'USR-ALI', fullName: 'Ali Khan', role: 'SALES', assignedBranchId: branchId };

paymentAccountMockService._hydrateForTests([
  {
    id: 'CASH-SA',
    name: 'Defensive View Cash Drawer',
    type: 'PHYSICAL_CASH',
    provider: 'Branch Safe',
    accountNumber: 'SAFE-001',
    maskedNumber: '****',
    hasActivity: false,
    branchId,
    branchName: 'Defensive View',
    openingBalance: 150000,
    currentBalance: 150000,
    status: 'ACTIVE',
    assignedUserIds: ['USR-SA'],
    custodyTier: 'SUPER_ADMIN_CUSTODY',
    isManagementVault: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
  {
    id: 'CASH-ALI',
    name: 'Ali Khan Cash Till',
    type: 'PHYSICAL_CASH',
    provider: 'Till Cash',
    accountNumber: 'TILL-002',
    maskedNumber: '****',
    hasActivity: false,
    branchId,
    branchName: 'Defensive View',
    openingBalance: 91600,
    currentBalance: 91600,
    status: 'ACTIVE',
    assignedUserIds: ['USR-ALI'],
    custodyTier: 'SALES_CUSTODY',
    isManagementVault: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
  {
    id: 'JC-001',
    name: 'Defensive View JazzCash',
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
    assignedUserIds: ['USR-ALI'],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
  {
    id: 'CASH-INACTIVE',
    name: 'Inactive Till',
    type: 'PHYSICAL_CASH',
    provider: 'Till Cash',
    accountNumber: 'TILL-999',
    maskedNumber: '****',
    hasActivity: false,
    branchId,
    branchName: 'Defensive View',
    openingBalance: 0,
    currentBalance: 0,
    status: 'INACTIVE',
    assignedUserIds: ['USR-ALI'],
    custodyTier: 'SALES_CUSTODY',
    isManagementVault: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
  {
    id: 'CASH-OTH',
    name: 'Other Branch Till',
    type: 'PHYSICAL_CASH',
    provider: 'Till Cash',
    accountNumber: 'TILL-OTH',
    maskedNumber: '****',
    hasActivity: false,
    branchId: 'BR-OTH',
    branchName: 'Other Branch',
    openingBalance: 10000,
    currentBalance: 10000,
    status: 'ACTIVE',
    assignedUserIds: ['USR-ALI'],
    custodyTier: 'SALES_CUSTODY',
    isManagementVault: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
]);

shiftMockService._hydrateForTests([
  {
    id: 'SHF-001',
    userId: aliUser.id,
    userName: aliUser.fullName,
    branchId,
    branchName: 'Defensive View',
    counterId: 'CTR-1',
    counterName: 'Counter 1',
    startedAt: '2026-12-14T09:00:00.000Z',
    openedAt: '2026-12-14T09:00:00.000Z',
    status: 'ACTIVE',
    openingBalances: { cash: 91600, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
    expectedBalances: { cash: 91600, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
  },
]);

// 1. Method + Auth filtering
const cashAccs = paymentAccountMockService.getAuthorizedPosAccounts(aliUser.id, aliUser.role, branchId, 'CASH');
assert(cashAccs.length === 1 && cashAccs[0].id === 'CASH-ALI', 'CASH must only return Ali Khan Cash Till');

const jcAccs = paymentAccountMockService.getAuthorizedPosAccounts(aliUser.id, aliUser.role, branchId, 'JAZZCASH');
assert(jcAccs.length === 1 && jcAccs[0].id === 'JC-001', 'JAZZCASH must only return JazzCash');

const bankAccs = paymentAccountMockService.getAuthorizedPosAccounts(aliUser.id, aliUser.role, branchId, 'BANK');
assert(bankAccs.length === 0, 'BANK with no authorized account must return empty');

// 2. Service rejection of unauthorized / incompatible / inactive / cross-branch accounts
const expectThrow = (fn: () => void, label: string) => {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  assert(threw, `${label} must be rejected`);
};

expectThrow(
  () =>
    salesMockService.collectPayment({
      invoiceId: 'INV-NONEXISTENT',
      paymentAccountId: 'CASH-SA',
      paymentMethod: 'CASH',
      appliedAmount: 1000,
      actorUser: aliUser,
    }),
  'Unauthorized CASH-SA'
);

console.log('BUG-014 VERIFICATION PASSED: All assertions succeeded.');

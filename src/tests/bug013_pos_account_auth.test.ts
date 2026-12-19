import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { salesMockService } from '../services/sales/salesMockService';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

const branchId = 'BR-DEF';
const aliUser = { id: 'USR-ALI', fullName: 'Ali Khan', role: 'SALES' };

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
    openingBalance: 50000,
    currentBalance: 50000,
    status: 'ACTIVE',
    assignedUserIds: ['USR-ALI'],
    custodyTier: 'SALES_CUSTODY',
    isManagementVault: false,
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
]);

const authorized = paymentAccountMockService.getAuthorizedPosAccounts(
  aliUser.id,
  aliUser.role,
  branchId
);
assert(authorized.length === 2, `Expected 2 authorized accounts, got ${authorized.length}`);
assert(authorized.some((a) => a.id === 'CASH-ALI'), 'Ali Khan Cash Till must be authorized');
assert(authorized.some((a) => a.id === 'JC-001'), 'JazzCash must be authorized');
assert(!authorized.some((a) => a.id === 'CASH-SA'), 'Super Admin Cash Drawer must be excluded');
assert(!authorized.some((a) => a.id === 'CASH-INACTIVE'), 'Inactive Till must be excluded');

// Direct service rejection of unauthorized Super Admin Cash Drawer
let rejected = false;
try {
  salesMockService.postSale({
    branchId,
    shiftId: 'SHF-001',
    items: [{ productId: 'P1', productName: 'Test', quantity: 1, unitPrice: 1000 } as any],
    payments: [{ paymentMethod: 'CASH', paymentAccountId: 'CASH-SA', appliedAmount: 1000 }],
    user: aliUser,
  });
} catch {
  rejected = true;
}
assert(rejected, 'postSale must reject unauthorized SUPER_ADMIN_CUSTODY account for SALES user');

console.log('BUG-013 VERIFICATION PASSED: All assertions succeeded.');

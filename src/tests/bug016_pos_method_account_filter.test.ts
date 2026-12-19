import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { salesMockService } from '../services/sales/salesMockService';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

const branchId = 'BR-DEF';
const aliUser = { id: 'USR-ALI', fullName: 'Ali Khan', role: 'SALES' };

paymentAccountMockService._hydrateForTests([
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
    openingBalance: 134900,
    currentBalance: 134900,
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
    assignedUserIds: ['USR-SA'], // Not assigned to Ali Khan
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
  },
]);

// 1. Ali Khan has CASH-ALI for CASH, and [] for JAZZCASH (must NOT fall back to CASH-ALI)
const cashAccs = paymentAccountMockService.getAuthorizedPosAccounts(aliUser.id, aliUser.role, branchId, 'CASH');
assert(cashAccs.length === 1 && cashAccs[0].id === 'CASH-ALI', 'CASH must return Ali Khan Cash Till');

const jcAccs = paymentAccountMockService.getAuthorizedPosAccounts(aliUser.id, aliUser.role, branchId, 'JAZZCASH');
assert(jcAccs.length === 0, 'JAZZCASH must return empty when JazzCash is not assigned to Ali Khan');

// 2. Service-level postSale must reject incompatible CASH-ALI for JAZZCASH method
let rejectedIncompatible = false;
try {
  salesMockService.postSale({
    branchId,
    shiftId: 'SHF-001',
    items: [{ productId: 'P1', productName: 'Type-C Charger', quantity: 2, unitPrice: 800 } as any],
    payments: [{ paymentMethod: 'JAZZCASH', paymentAccountId: 'CASH-ALI', appliedAmount: 1600 }],
    user: aliUser,
  });
} catch {
  rejectedIncompatible = true;
}
assert(rejectedIncompatible, 'postSale must reject PHYSICAL_CASH account for JAZZCASH payment method');

// 3. Service-level postSale must reject unauthorized JC-001 for Ali Khan
let rejectedUnauthorized = false;
try {
  salesMockService.postSale({
    branchId,
    shiftId: 'SHF-001',
    items: [{ productId: 'P1', productName: 'Type-C Charger', quantity: 2, unitPrice: 800 } as any],
    payments: [{ paymentMethod: 'JAZZCASH', paymentAccountId: 'JC-001', appliedAmount: 1600 }],
    user: aliUser,
  });
} catch {
  rejectedUnauthorized = true;
}
assert(rejectedUnauthorized, 'postSale must reject unauthorized JC-001 for Ali Khan');

console.log('BUG-016 VERIFICATION PASSED: All assertions succeeded.');

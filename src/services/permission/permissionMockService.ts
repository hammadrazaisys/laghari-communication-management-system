import { Permission } from '../../types/auth';

export interface PermissionDefinition {
  id: string;
  code: Permission;
  label: string;
  description: string;
}

export interface PermissionGroup {
  id: string;
  title: string;
  permissions: PermissionDefinition[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'sales_pos',
    title: 'Sales & Counter POS',
    permissions: [
      { id: 'perm_process_sale', code: 'PROCESS_SALE', label: 'Create Sale', description: 'Can scan barcodes, build receipts, and charge customers' },
      { id: 'perm_operate_pos', code: 'OPERATE_POS', label: 'Apply Discount', description: 'Can apply promotional line discounts within threshold' },
      { id: 'perm_view_sales', code: 'VIEW_SALES', label: 'Refund Request', description: 'Can issue return vouchers and customer store credit' },
    ],
  },
  {
    id: 'money_services',
    title: 'Money Services',
    permissions: [
      { id: 'perm_send_money', code: 'PROCESS_MONEY_SERVICES', label: 'Send Money', description: 'Can execute CNIC-to-CNIC remittances and wallet transfers' },
      { id: 'perm_cash_out', code: 'CASH_OUT', label: 'Cash Out', description: 'Can perform OTC customer cash payouts' },
      { id: 'perm_manual_money_entry', code: 'MANUAL_MONEY_ENTRY', label: 'Manual Transaction Entry', description: 'Can input manual provider transactions and references' },
      { id: 'perm_manual_fee_override', code: 'MANUAL_FEE_OVERRIDE', label: 'Manual Fee Override', description: 'Can manually adjust service fee charges' },
      { id: 'perm_account_transfer', code: 'ACCOUNT_TRANSFER', label: 'Account Transfer', description: 'Can perform inter-account bank transfers and deposits' },
      { id: 'perm_easy_load', code: 'PROCESS_EASY_LOAD', label: 'Easy Load Top-Up', description: 'Can recharge mobile airtime and bundles' },
      { id: 'perm_view_wallet_balances', code: 'VIEW_BALANCE', label: 'View Wallet Balances', description: 'Can inspect JazzCash and Easypaisa agent floats' },
    ],
  },
  {
    id: 'expenses',
    title: 'Expenses & Petty Cash',
    permissions: [
      { id: 'perm_manage_accounts', code: 'MANAGE_ACCOUNTS', label: 'Create Expense', description: 'Can record operational branch expenses and vouchers' },
    ],
  },
  {
    id: 'shift_cash',
    title: 'Shift & Cash Control',
    permissions: [
      { id: 'perm_manage_shift', code: 'MANAGE_SHIFT', label: 'Start Shift', description: 'Can enter opening physical till cash and open register' },
      { id: 'perm_manage_cash_control', code: 'MANAGE_CASH_CONTROL', label: 'Close Shift', description: 'Can finalize register count and reconcile daily drawer' },
      { id: 'perm_view_history', code: 'VIEW_HISTORY', label: 'View Own Shift History', description: 'Can check physical custody cash and shift history' },
      { id: 'perm_settlement', code: 'SETTLEMENT', label: 'Submit Settlement', description: 'Can hand over cash and float to branch management' },
    ],
  },
  {
    id: 'inventory',
    title: 'Inventory & Stock',
    permissions: [
      { id: 'perm_manage_inventory', code: 'MANAGE_INVENTORY', label: 'View Inventory', description: 'Can check handset, SIM and accessory stock levels' },
      { id: 'perm_manage_purchases', code: 'MANAGE_PURCHASES', label: 'Create Stock In', description: 'Can acknowledge incoming stock deliveries' },
    ],
  },
  {
    id: 'reversals',
    title: 'Audits & Reversals',
    permissions: [
      { id: 'perm_request_reversal', code: 'REQUEST_MONEY_REVERSAL', label: 'Request Money Service Reversal', description: 'Can submit transaction reversal requests for manager approval' },
      { id: 'perm_approve_reversal', code: 'APPROVE_MONEY_REVERSAL', label: 'Approve & Execute Reversals', description: 'Can authorize and post inverted ledger reversal adjustments' },
      { id: 'perm_audit_logs', code: 'AUDIT_LOGS', label: 'View System Audit Logs', description: 'Can inspect system action trails and security logs' },
    ],
  },
];

class PermissionMockService {
  getPermissionGroups(): PermissionGroup[] {
    return PERMISSION_GROUPS;
  }

  getDefaultPermissionsForRole(role: 'ADMIN' | 'SALES'): Permission[] {
    if (role === 'ADMIN') {
      return [
        'MANAGE_SALES',
        'VIEW_SALES',
        'PROCESS_SALE',
        'PROCESS_MONEY_SERVICES',
        'CASH_OUT',
        'ACCOUNT_TRANSFER',
        'PROCESS_EASY_LOAD',
        'MANAGE_INVENTORY',
        'MANAGE_PURCHASES',
        'MANAGE_ACCOUNTS',
        'MANAGE_CASH_CONTROL',
        'VIEW_REPORTS',
        'OPERATE_POS',
        'SCAN_RECEIPT',
        'MANAGE_SHIFT',
        'VIEW_BALANCE',
        'SETTLEMENT',
        'VIEW_HISTORY',
        'AUDIT_LOGS',
      ];
    }

    // Default for Sales Staff
    return [
      'PROCESS_SALE',
      'OPERATE_POS',
      'VIEW_SALES',
      'PROCESS_MONEY_SERVICES',
      'CASH_OUT',
      'ACCOUNT_TRANSFER',
      'PROCESS_EASY_LOAD',
      'SCAN_RECEIPT',
      'MANAGE_SHIFT',
      'VIEW_BALANCE',
      'SETTLEMENT',
      'VIEW_HISTORY',
    ];
  }
}

export const permissionMockService = new PermissionMockService();

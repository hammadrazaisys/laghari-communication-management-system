/**
 * Centralized Route Constants, Consolidated 12-Module Contract & RBAC Route Guard
 * Laghari Communication Management System
 */

import { Permission, UserRole } from '../types/auth';

export const ROUTES = {
  LOGIN: '#/login',
  MANAGEMENT_HOME: '#/management/dashboard',
  SALES_HOME: '#/sales/home',
  ACCESS_DENIED: '#/access-denied',
} as const;

export const MANAGEMENT_MODULES = [
  'dashboard',
  'sales',
  'money-services',
  'easy-load',
  'inventory',
  'purchases',
  'accounts',
  'shifts',
  'expenses',
  'users',
  'reports',
  'settings',
] as const;

export const MANAGEMENT_LEGACY_ALIASES: Record<
  string,
  { module: (typeof MANAGEMENT_MODULES)[number]; initialSubTab?: string }
> = {
  customers: { module: 'sales', initialSubTab: 'customers' },
  'payment-accounts': { module: 'accounts', initialSubTab: 'accounts' },
  transfer: { module: 'accounts', initialSubTab: 'transfers' },
  'account-transfer': { module: 'accounts', initialSubTab: 'transfers' },
  'cash-control': { module: 'accounts', initialSubTab: 'custody' },
  'cash-transfers': { module: 'accounts', initialSubTab: 'cash-transfers' },
  counters: { module: 'shifts', initialSubTab: 'counters' },
  settlements: { module: 'shifts', initialSubTab: 'settlements' },
  branches: { module: 'settings', initialSubTab: 'branches' },
  'fee-rules': { module: 'settings', initialSubTab: 'fee-rules' },
  audit: { module: 'reports', initialSubTab: 'AUDIT' },
  'admin-management': { module: 'users' },
  'global-overview': { module: 'reports', initialSubTab: 'BRANCH_COMPARISON' },
};

export const SUPER_ADMIN_ONLY_MANAGEMENT_ROUTES = new Set<string>([
  'branches',
  'fee-rules',
  'admin-management',
  'global-overview',
]);

export const SALES_BOTTOM_ROUTES = [
  'home',
  'pos',
  'scan-receipt',
  'history',
  'more',
] as const;

export const SALES_SECONDARY_ROUTES = [
  'expenses',
  'my-shift',
  'my-balance',
  'settlement',
  'my-reports',
  'my-profile',
  'my-activity',
  'notifications',
] as const;

export const SALES_POS_MODE_ALIASES: Record<
  string,
  { module: 'pos' | 'home'; initialSubTab?: 'sale' | 'easy-load' | 'money' }
> = {
  'money-services': { module: 'pos', initialSubTab: 'money' },
  'send-money': { module: 'pos', initialSubTab: 'money' },
  'cash-out': { module: 'pos', initialSubTab: 'money' },
  'easy-load': { module: 'pos', initialSubTab: 'easy-load' },
  more: { module: 'home' },
};

export const ALL_SALES_ROUTES = new Set<string>([
  ...SALES_BOTTOM_ROUTES,
  ...SALES_SECONDARY_ROUTES,
]);

export type SalesPosMode = 'sale' | 'easy-load' | 'money';
export type SalesMoneyQuickAction = 'SEND_MONEY' | 'CASH_OUT' | 'OTHER_SERVICE';

export function parseSalesPosRoute(hashOrTab: string): {
  mode: SalesPosMode;
  moneyAction?: SalesMoneyQuickAction;
} {
  const clean = hashOrTab.replace(/^#\/sales\//, '');
  const [segment, query = ''] = clean.split('?');
  const base = segment.split(':')[0];

  // Compound navigation token support e.g. "pos:money:SEND_MONEY" or "pos:easy-load"
  if (segment.includes(':')) {
    const [, subMode, action] = segment.split(':');
    const normalizedMode: SalesPosMode =
      subMode === 'easy-load' ? 'easy-load' : subMode === 'money' ? 'money' : 'sale';
    const normalizedAction =
      action === 'SEND_MONEY' || action === 'CASH_OUT' || action === 'OTHER_SERVICE'
        ? action
        : undefined;
    return { mode: normalizedMode, moneyAction: normalizedAction };
  }

  const alias = SALES_POS_MODE_ALIASES[base];
  if (alias?.initialSubTab) {
    return {
      mode: alias.initialSubTab,
      moneyAction:
        base === 'send-money' ? 'SEND_MONEY' : base === 'cash-out' ? 'CASH_OUT' : undefined,
    };
  }

  const params = new URLSearchParams(query);
  const modeParam = params.get('mode');
  const actionParam = params.get('action');
  const mode: SalesPosMode =
    modeParam === 'easy-load' ? 'easy-load' : modeParam === 'money' ? 'money' : 'sale';
  const moneyAction: SalesMoneyQuickAction | undefined =
    actionParam === 'SEND_MONEY' || actionParam === 'CASH_OUT' || actionParam === 'OTHER_SERVICE'
      ? actionParam
      : undefined;

  return { mode, moneyAction };
}

export interface RouteUserParam {
  role?: UserRole | string;
  defaultPortal?: 'MANAGEMENT' | 'SALES' | string;
  permissions?: Permission[] | string[];
  assignedBranch?: string | null;
}

export interface RouteAccessDecision {
  allowed: boolean;
  resolvedModule: string;
  initialSubTab?: string;
  redirectHash?: string;
  reason?: string;
}

/**
 * Returns canonical starting route for a user based on role / defaultPortal.
 * SALES -> #/sales/home
 * ADMIN / SUPER_ADMIN -> #/management/dashboard
 */
export function getDefaultRouteForUser(user?: RouteUserParam | null): string {
  if (!user) return ROUTES.LOGIN;

  if (user.role === 'SALES' || user.defaultPortal === 'SALES') {
    return ROUTES.SALES_HOME;
  }

  if (
    user.role === 'ADMIN' ||
    user.role === 'SUPER_ADMIN' ||
    user.defaultPortal === 'MANAGEMENT'
  ) {
    return ROUTES.MANAGEMENT_HOME;
  }

  return ROUTES.ACCESS_DENIED;
}

/**
 * Pure deterministic RBAC & route resolver used by both AppRouter and V2 Batch 4 tests.
 */
export function resolveRouteAccess(
  user: RouteUserParam | null | undefined,
  targetHash: string
): RouteAccessDecision {
  if (!user || !user.role) {
    return {
      allowed: false,
      resolvedModule: 'login',
      redirectHash: ROUTES.LOGIN,
      reason: 'Authentication required.',
    };
  }

  const hash = (targetHash || '').trim();
  const isSales = user.role === 'SALES';
  const isAdmin = user.role === 'ADMIN';
  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const perms = new Set<string>((user.permissions || []) as string[]);

  if (hash.startsWith('#/management')) {
    if (isSales) {
      return {
        allowed: false,
        resolvedModule: 'home',
        redirectHash: ROUTES.SALES_HOME,
        reason: 'Sales personnel cannot access Management routes.',
      };
    }

    const parts = hash.split('?')[0].split('/');
    const rawTab = parts[2] || 'dashboard';
    const subRoute = parts[3] || '';
    const subAction = parts[4] || '';
    const subLeaf = parts[5] || '';

    if (
      rawTab === 'inventory' &&
      (subRoute === 'add-product' ||
        subRoute === 'bulk-import' ||
        subRoute === 'transfer' ||
        subRoute === 'physical-count' ||
        subRoute === 'adjustment' ||
        subRoute === 'ledger' ||
        subRoute === 'masters' ||
        (subRoute === 'product' && Boolean(subAction)))
    ) {
      const requiredPerms: string[] =
        subRoute === 'masters'
          ? ['MANAGE_PRODUCT_CATEGORIES', 'MANAGE_BRANDS', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY']
          : subRoute === 'add-product'
            ? ['MANAGE_PRODUCTS', 'MANAGE_INVENTORY']
            : subRoute === 'bulk-import'
              ? ['CREATE_OPENING_STOCK', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY']
              : subRoute === 'adjustment'
                ? ['CREATE_STOCK_ADJUSTMENT', 'APPROVE_STOCK_ADJUSTMENT', 'MANAGE_INVENTORY']
                : subRoute === 'physical-count'
                  ? ['CREATE_PHYSICAL_COUNT', 'APPROVE_PHYSICAL_COUNT', 'MANAGE_INVENTORY']
                  : subRoute === 'transfer'
                    ? ['CREATE_BRANCH_TRANSFER', 'DISPATCH_BRANCH_TRANSFER', 'RECEIVE_BRANCH_TRANSFER', 'MANAGE_INVENTORY']
                    : subRoute === 'ledger'
                      ? ['VIEW_STOCK_LEDGER', 'VIEW_INVENTORY', 'MANAGE_INVENTORY']
                      : ['VIEW_INVENTORY', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY'];
      const canAccess =
        isSuperAdmin ||
        perms.size === 0 ||
        perms.has('*') ||
        requiredPerms.some((p) => perms.has(p));
      if (!canAccess) {
        return {
          allowed: false,
          resolvedModule: 'inventory',
          redirectHash: ROUTES.MANAGEMENT_HOME,
          reason: 'Restricted to authorized Inventory Managers.',
        };
      }
      return {
        allowed: true,
        resolvedModule: 'inventory',
        initialSubTab: subRoute === 'product' ? 'product-detail' : subRoute,
      };
    }

    if (rawTab === 'purchases' && subRoute) {
      const requiredPurchasePerms: string[] =
        subRoute === 'new'
          ? ['CREATE_PURCHASE', 'MANAGE_PURCHASES']
          : subRoute === 'return'
            ? ['CREATE_PURCHASE_RETURN', 'MANAGE_PURCHASES']
            : subRoute === 'pay-supplier'
              ? ['PAY_SUPPLIER', 'MANAGE_PURCHASES']
              : subRoute === 'supplier' && (subAction === 'new' || subAction === 'edit')
                ? ['MANAGE_SUPPLIERS', 'MANAGE_PURCHASES']
                : subRoute === 'suppliers' && subAction
                  ? ['VIEW_SUPPLIER_LEDGER', 'VIEW_SUPPLIERS', 'MANAGE_SUPPLIERS', 'MANAGE_PURCHASES']
                  : ['VIEW_PURCHASES', 'CREATE_PURCHASE', 'MANAGE_PURCHASES', 'PAY_SUPPLIER', 'CREATE_PURCHASE_RETURN'];
      const canPurchase =
        isSuperAdmin ||
        perms.size === 0 ||
        perms.has('*') ||
        requiredPurchasePerms.some((p) => perms.has(p));
      if (!canPurchase) {
        return {
          allowed: false,
          resolvedModule: 'purchases',
          redirectHash: ROUTES.MANAGEMENT_HOME,
          reason: 'Restricted to authorized Procurement Managers.',
        };
      }
      if (subRoute === 'new' || subRoute === 'return' || subRoute === 'pay-supplier') {
        return { allowed: true, resolvedModule: 'purchases', initialSubTab: subRoute };
      }
      if (subRoute === 'supplier' && (subAction === 'new' || subAction === 'edit')) {
        return { allowed: true, resolvedModule: 'purchases', initialSubTab: `supplier-${subAction}` };
      }
      if (subRoute === 'suppliers' && subAction) {
        return {
          allowed: true,
          resolvedModule: 'purchases',
          initialSubTab: subLeaf === 'statement' ? 'supplier-statement' : 'supplier-detail',
        };
      }
      return {
        allowed: true,
        resolvedModule: 'purchases',
        initialSubTab: 'purchase-detail',
      };
    }

    if (
      rawTab === 'sales' &&
      (subRoute === 'return' ||
        subRoute === 'void' ||
        subRoute === 'collect' ||
        (subRoute === 'invoices' && Boolean(subAction)) ||
        (subRoute === 'customers' && Boolean(subAction)))
    ) {
      const canSalesOps =
        perms.size === 0 ||
        perms.has('MANAGE_SALES') ||
        perms.has('VIEW_SALES') ||
        perms.has('CREATE_SALES_RETURN') ||
        perms.has('CREATE_SALE');
      if (!canSalesOps) {
        return {
          allowed: false,
          resolvedModule: 'sales',
          redirectHash: ROUTES.MANAGEMENT_HOME,
          reason: 'Restricted to authorized Sales Managers.',
        };
      }
      return {
        allowed: true,
        resolvedModule: 'sales',
        initialSubTab:
          subRoute === 'invoices'
            ? 'invoice-detail'
            : subRoute === 'customers'
              ? 'customer-detail'
              : subRoute === 'void'
                ? 'return'
                : subRoute,
      };
    }

    if (rawTab === 'money-services' && subRoute) {
      const canMs =
        perms.size === 0 ||
        perms.has('PROCESS_MONEY_SERVICES') ||
        perms.has('CREATE_MONEY_SERVICE') ||
        perms.has('VIEW_MONEY_SERVICE');
      if (!canMs) {
        return {
          allowed: false,
          resolvedModule: 'money-services',
          redirectHash: ROUTES.MANAGEMENT_HOME,
          reason: 'Restricted to authorized Money Service Operators.',
        };
      }
      return {
        allowed: true,
        resolvedModule: 'money-services',
        initialSubTab: subRoute === 'new' ? 'new' : 'detail',
      };
    }

    if (rawTab === 'scanner' && subRoute === 'audit') {
      const canScan =
        perms.size === 0 ||
        perms.has('SCAN_RECEIPT') ||
        perms.has('PROCESS_MONEY_SERVICES') ||
        perms.has('VIEW_MONEY_SERVICE');
      if (!canScan) {
        return {
          allowed: false,
          resolvedModule: 'money-services',
          redirectHash: ROUTES.MANAGEMENT_HOME,
          reason: 'Restricted to authorized Scanner & Money Service Operators.',
        };
      }
      return {
        allowed: true,
        resolvedModule: 'scanner',
        initialSubTab: 'audit',
      };
    }

    if (rawTab === 'accounts' && (subRoute === 'cash-transfer' || subRoute === 'cash-breakdown')) {
      const canCashView =
        perms.size === 0 ||
        perms.has('MANAGE_ACCOUNTS') ||
        perms.has('MANAGE_CASH_CONTROL') ||
        (subRoute === 'cash-breakdown' && (perms.has('VIEW_DASHBOARD') || perms.has('VIEW_REPORTS')));
      if (!canCashView) {
        return {
          allowed: false,
          resolvedModule: 'accounts',
          redirectHash: ROUTES.MANAGEMENT_HOME,
          reason: 'Restricted to authorized Cash & Account Managers.',
        };
      }
      return {
        allowed: true,
        resolvedModule: 'accounts',
        initialSubTab: subRoute,
      };
    }

    if (isAdmin && SUPER_ADMIN_ONLY_MANAGEMENT_ROUTES.has(rawTab)) {
      return {
        allowed: false,
        resolvedModule: rawTab,
        redirectHash: ROUTES.MANAGEMENT_HOME,
        reason: 'Restricted to Super Administrators.',
      };
    }

    const alias = MANAGEMENT_LEGACY_ALIASES[rawTab];
    if (alias) {
      return {
        allowed: true,
        resolvedModule: alias.module,
        initialSubTab: alias.initialSubTab,
      };
    }

    if (
      (MANAGEMENT_MODULES as readonly string[]).includes(rawTab) ||
      rawTab === 'pos' ||
      rawTab === 'scan' ||
      rawTab === 'scan-receipt' ||
      rawTab === 'my-profile' ||
      rawTab === 'my-activity' ||
      rawTab === 'notifications'
    ) {
      return {
        allowed: true,
        resolvedModule: rawTab === 'scan-receipt' ? 'scan' : rawTab,
      };
    }

    return {
      allowed: true,
      resolvedModule: 'dashboard',
    };
  }

  if (hash.startsWith('#/sales')) {
    if (!isSales) {
      return {
        allowed: false,
        resolvedModule: 'dashboard',
        redirectHash: ROUTES.MANAGEMENT_HOME,
        reason: 'Management roles must use Management Portal.',
      };
    }

    const salesParts = hash.split('?')[0].split('/');
    const rawSegment = hash.split('/')[2] || 'home';
    const [rawTab, rawQuery = ''] = rawSegment.split('?');
    const salesSubRoute = salesParts[3] || '';

    if (rawTab === 'return' || rawTab === 'void') {
      const canReturn = perms.size === 0 || perms.has('CREATE_SALES_RETURN') || perms.has('VIEW_SALES');
      if (!canReturn) {
        return {
          allowed: false,
          resolvedModule: 'history',
          redirectHash: ROUTES.SALES_HOME,
          reason: 'CREATE_SALES_RETURN permission is required.',
        };
      }
      return { allowed: true, resolvedModule: 'sales-return' };
    }

    if (rawTab === 'collect') {
      const canCollect = perms.size === 0 || perms.has('OPERATE_POS') || perms.has('CREATE_SALE');
      if (!canCollect) {
        return {
          allowed: false,
          resolvedModule: 'history',
          redirectHash: ROUTES.SALES_HOME,
          reason: 'OPERATE_POS permission is required.',
        };
      }
      return { allowed: true, resolvedModule: 'sales-collect' };
    }

    if (rawTab === 'money-services' && salesSubRoute) {
      const canMs =
        perms.size === 0 ||
        perms.has('PROCESS_MONEY_SERVICES') ||
        perms.has('CREATE_MONEY_SERVICE') ||
        perms.has('VIEW_MONEY_SERVICE');
      if (!canMs) {
        return {
          allowed: false,
          resolvedModule: 'home',
          redirectHash: ROUTES.SALES_HOME,
          reason: 'PROCESS_MONEY_SERVICES permission is required.',
        };
      }
      return {
        allowed: true,
        resolvedModule: salesSubRoute === 'new' ? 'money-services-new' : 'money-services-detail',
      };
    }

    if (rawTab === 'invoices' && salesSubRoute) {
      const canView = perms.size === 0 || perms.has('VIEW_SALES') || perms.has('VIEW_HISTORY') || perms.has('OPERATE_POS');
      if (!canView) {
        return {
          allowed: false,
          resolvedModule: 'history',
          redirectHash: ROUTES.SALES_HOME,
          reason: 'VIEW_SALES permission is required.',
        };
      }
      return { allowed: true, resolvedModule: 'sales-invoice-detail' };
    }

    if (rawTab === 'customers' && salesSubRoute) {
      const canView = perms.size === 0 || perms.has('VIEW_SALES') || perms.has('VIEW_HISTORY') || perms.has('OPERATE_POS');
      if (!canView) {
        return {
          allowed: false,
          resolvedModule: 'history',
          redirectHash: ROUTES.SALES_HOME,
          reason: 'VIEW_SALES permission is required.',
        };
      }
      return { allowed: true, resolvedModule: 'sales-customer-detail' };
    }

    if (rawTab === 'shift' && salesSubRoute === 'close') {
      const canShift = perms.size === 0 || perms.has('MANAGE_SHIFT');
      if (!canShift) {
        return {
          allowed: false,
          resolvedModule: 'my-shift',
          redirectHash: ROUTES.SALES_HOME,
          reason: 'MANAGE_SHIFT permission is required.',
        };
      }
      return { allowed: true, resolvedModule: 'sales-shift-close' };
    }

    if (rawTab === 'settlement' && salesSubRoute === 'new') {
      const canSettle = perms.size === 0 || perms.has('SUBMIT_SETTLEMENT') || perms.has('SETTLEMENT');
      if (!canSettle) {
        return {
          allowed: false,
          resolvedModule: 'settlement',
          redirectHash: ROUTES.SALES_HOME,
          reason: 'SUBMIT_SETTLEMENT permission is required.',
        };
      }
      return { allowed: true, resolvedModule: 'settlement-new' };
    }

    if (rawTab === 'expenses') {
      const canExpense =
        isSuperAdmin || perms.has('CREATE_EXPENSE') || perms.has('VIEW_EXPENSES');
      if (!canExpense) {
        return {
          allowed: false,
          resolvedModule: 'expenses',
          redirectHash: ROUTES.SALES_HOME,
          reason: 'CREATE_EXPENSE or VIEW_EXPENSES permission is required.',
        };
      }
    }

    const posAlias = SALES_POS_MODE_ALIASES[rawTab];
    if (posAlias) {
      return {
        allowed: true,
        resolvedModule: posAlias.module,
        initialSubTab: posAlias.initialSubTab,
      };
    }

    if (rawTab === 'pos') {
      const parsed = parseSalesPosRoute(`${rawTab}${rawQuery ? `?${rawQuery}` : ''}`);
      return {
        allowed: true,
        resolvedModule: 'pos',
        initialSubTab: parsed.mode,
      };
    }

    if (ALL_SALES_ROUTES.has(rawTab)) {
      return {
        allowed: true,
        resolvedModule: rawTab,
      };
    }

    return {
      allowed: true,
      resolvedModule: 'home',
    };
  }

  return {
    allowed: isSales ? false : true,
    resolvedModule: isSales ? 'home' : 'dashboard',
    redirectHash: getDefaultRouteForUser(user),
  };
}

/**
 * Canonical Full Notifications Center Service
 * Derives BOTH Operational Alerts AND Transaction Notifications live from canonical
 * domain services (zero duplicate financial or alert stores).
 *
 * Strictly enforces:
 * - 3-view model: ALL | TRANSACTIONS | ALERTS (NO Promotions)
 * - Role & Branch isolation (SUPER_ADMIN ALL/Branch, ADMIN assigned branch, SALES counter/branch)
 * - Local business date grouping (Today / Yesterday / DD-MMM-YYYY)
 */

import { inventoryAlertService } from '../inventory/inventoryAlertService';
import { settlementMockService } from '../settlement/settlementMockService';
import { moneyServiceReversalRequestMockService } from '../moneyService/moneyServiceReversalRequestMockService';
import { salesReversalMockService } from '../sales/salesReversalMockService';
import { scannerDraftService } from '../scanner/scannerDraftService';
import { moneyServiceDraftService } from '../moneyService/moneyServiceDraftService';
import { shiftMockService } from '../shift/shiftMockService';
import { dailyReconciliationService } from '../reports/dailyReconciliationService';
import { reportDateRangeService } from '../reports/reportDateRangeService';
import { supplierMockService } from '../purchases/supplierMockService';
import { supplierLedgerMockService } from '../purchases/supplierLedgerMockService';
import { loadVendorLedgerMockService } from '../easyLoad/loadVendorLedgerMockService';
import { interBranchCashTransferMockService } from '../account/interBranchCashTransferMockService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { branchMockService } from '../branch/branchMockService';
import { salesMockService, getCanonicalInvoicePaymentMethod } from '../sales/salesMockService';
import { salesReturnMockService } from '../sales/salesReturnMockService';
import { moneyServiceMockService } from '../moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../easyLoad/easyLoadMockService';
import { purchaseMockService } from '../purchases/purchaseMockService';
import { purchaseReturnMockService } from '../purchases/purchaseReturnMockService';
import { supplierPaymentMockService } from '../purchases/supplierPaymentMockService';
import { expenseMockService } from '../expense/expenseMockService';
import { accountTransferMockService } from '../account/accountTransferMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { branchStockTransferMockService } from '../inventory/branchStockTransferMockService';
import { formatLocalDateKey } from '../../utils/dateRange';
import { roundMoney } from '../../utils/financial';
import { UserRole } from '../../types/auth';

export type NotificationSeverity = 'CRITICAL' | 'WARNING' | 'INFO';
export type NotificationKind = 'TRANSACTION' | 'ALERT';
export type NotificationTab = 'ALL' | 'TRANSACTIONS' | 'ALERTS';

export type NotificationCategory =
  | 'OUT_OF_STOCK'
  | 'LOW_STOCK'
  | 'PENDING_SETTLEMENT'
  | 'PENDING_REVERSAL'
  | 'SCANNER_DRAFT'
  | 'CASH_VARIANCE'
  | 'SUPPLIER_OUTSTANDING'
  | 'VENDOR_OUTSTANDING'
  | 'INBOUND_CASH_TRANSIT'
  | 'LOAD_WALLET_LOW'
  | 'SHIFT_STATUS';

export interface OperationalNotification {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  count: number;
  amount?: number;
  targetTab: string;
  actionLabel: string;
  moduleLabel: string;
  timeLabel: string;
  isActive: boolean;
}

export type NotificationDetailEntityType =
  | 'INVOICE'
  | 'MONEY_SERVICE'
  | 'PURCHASE'
  | 'EASY_LOAD'
  | 'SETTLEMENT'
  | 'CASH_TRANSFER'
  | 'STOCK_TRANSFER'
  | 'EXPENSE'
  | 'SUPPLIER_PAYMENT'
  | 'VENDOR_PAYMENT'
  | 'PURCHASE_RETURN'
  | 'INTERNAL_TRANSFER'
  | 'ACCOUNT_MOVEMENT'
  | 'REVERSAL';

export interface NotificationDetailRef {
  entityType: NotificationDetailEntityType;
  entityId: string;
  invoiceId?: string;
}

export interface InboxNotificationItem {
  id: string;
  kind: NotificationKind;
  category: string;
  severity?: NotificationSeverity;
  title: string;
  subtitle: string;
  metadata: string;
  amount?: number;
  amountDirection?: 'IN' | 'OUT' | 'NEUTRAL';
  timestamp: string;
  dateKey: string;
  dateLabel: string;
  timeLabel: string;
  targetTab: string;
  branchId: string;
  branchName: string;
  actorUserId?: string;
  searchText: string;
  isRead: boolean;
  detailRef?: NotificationDetailRef;
}

export interface NotificationDateGroup {
  dateKey: string;
  dateLabel: string;
  items: InboxNotificationItem[];
}

export interface NotificationInboxQuery {
  portalType: 'MANAGEMENT' | 'SALES';
  role: UserRole;
  userId: string;
  branchId: string | 'ALL';
  permissions?: readonly string[];
  tab?: NotificationTab;
  searchQuery?: string;
}

const SEVERITY_RANK: Record<NotificationSeverity, number> = {
  CRITICAL: 0,
  WARNING: 1,
  INFO: 2,
};

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function sortBySeverity(list: OperationalNotification[]): OperationalNotification[] {
  return [...list].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
}

function normalizeUserMatch(recordUserId?: string, targetUserId?: string): boolean {
  if (!targetUserId) return true;
  if (!recordUserId) return false;
  const a = recordUserId.trim().toLowerCase();
  const b = targetUserId.trim().toLowerCase();
  if (a === b) return true;
  if ((a.includes('sales-001') || a.includes('sl-001')) && (b.includes('sales-001') || b.includes('sl-001'))) {
    return true;
  }
  return false;
}

function safeIso(ts?: string): string {
  if (!ts) return new Date().toISOString();
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString();
}

function formatDateGroupLabel(dateKey: string): string {
  const today = new Date();
  const todayKey = formatLocalDateKey(today);
  if (dateKey === todayKey) return 'Today';

  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dateKey === formatLocalDateKey(yesterday)) return 'Yesterday';

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return dateKey;
  const year = m[1];
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  const day = m[3];
  return `${day}-${MONTHS_SHORT[monthIdx]}-${year}`;
}

function formatTimeLabel(isoTs: string): string {
  const d = new Date(isoTs);
  if (Number.isNaN(d.getTime())) return 'Now';
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

class NotificationService {
  private listeners: Set<() => void> = new Set();
  private readIds: Set<string> = new Set();

  constructor() {
    const sources = [
      inventoryAlertService,
      settlementMockService,
      moneyServiceReversalRequestMockService,
      salesReversalMockService,
      scannerDraftService,
      moneyServiceDraftService,
      shiftMockService,
      loadVendorLedgerMockService,
      interBranchCashTransferMockService,
      paymentAccountMockService,
      salesMockService,
      salesReturnMockService,
      moneyServiceMockService,
      easyLoadMockService,
      purchaseMockService,
      purchaseReturnMockService,
      supplierPaymentMockService,
      expenseMockService,
      accountTransferMockService,
      accountLedgerMockService,
      branchStockTransferMockService,
    ];
    for (const src of sources) {
      try {
        src.subscribe(() => this.notify());
      } catch {
        // ignore optional subscription failures
      }
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {
        // safe
      }
    });
  }

  markRead(id: string): void {
    if (!id || this.readIds.has(id)) return;
    this.readIds.add(id);
    this.notify();
  }

  markAllRead(ids: string[]): void {
    let changed = false;
    for (const id of ids) {
      if (id && !this.readIds.has(id)) {
        this.readIds.add(id);
        changed = true;
      }
    }
    if (changed) this.notify();
  }

  isRead(id: string): boolean {
    return this.readIds.has(id);
  }

  private getBranchName(branchId?: string): string {
    if (!branchId || branchId === 'ALL') return 'All Branches';
    return branchMockService.getBranchById(branchId)?.name || branchId;
  }

  private getScannerDraftCount(branchId: string | 'ALL', userId?: string): number {
    const accounts = paymentAccountMockService.getAccounts(branchId);
    const branchAccIds = new Set(accounts.map((a) => a.id));

    const elDrafts = scannerDraftService.getEasyLoadDrafts(false).filter((d) => {
      if (branchId !== 'ALL' && d.branchId && d.branchId !== branchId) return false;
      if (userId && d.createdByUserId !== userId) return false;
      return true;
    });

    const msDrafts = moneyServiceDraftService.getAllDrafts().filter((d) => {
      if (d.status === 'POSTED' || d.status === 'DISCARDED') return false;
      if (branchId !== 'ALL') {
        const matchesBranch =
          (!d.branchId || d.branchId === branchId) &&
          (!d.sourceAccountId || branchAccIds.has(d.sourceAccountId));
        if (!matchesBranch) return false;
      }
      if (userId && d.createdByUserId && d.createdByUserId !== userId) return false;
      return true;
    });

    return elDrafts.length + msDrafts.length;
  }

  /**
   * Canonical operational notifications for SUPER_ADMIN (ALL or selected concrete branch)
   * and ADMIN (assigned concrete branch), sorted CRITICAL -> WARNING -> INFO.
   */
  getManagementNotifications(
    branchId: string | 'ALL',
    permissions?: readonly string[]
  ): OperationalNotification[] {
    const scopeBranch = branchId || 'ALL';
    const isAll = scopeBranch === 'ALL';
    const branchIds = isAll
      ? branchMockService.getBranches().map((b) => b.id)
      : [scopeBranch];
    const todayRange = reportDateRangeService.getDateRange('TODAY');
    const permSet = permissions ? new Set(permissions) : null;
    const hasAnyPerm = (...keys: string[]) => !permSet || keys.some((k) => permSet.has(k));

    const outOfStockCount = inventoryAlertService.getOutOfStockItems(scopeBranch).length;
    const lowStockCount = inventoryAlertService.getLowStockItems(scopeBranch).length;

    const pendingSettlements = settlementMockService.getPendingSettlements(scopeBranch);
    const pendingSettlementAmount = roundMoney(
      pendingSettlements.reduce(
        (s, item) => s + (item.remainingAmount ?? item.submittedAmount ?? 0),
        0
      )
    );

    const pendingMsRev = moneyServiceReversalRequestMockService.getPendingRequests(scopeBranch).length;
    const pendingSalesRev = salesReversalMockService
      .getRequests(scopeBranch)
      .filter((r) => r.status === 'PENDING').length;
    const pendingReversals = pendingMsRev + pendingSalesRev;

    const scannerDraftsCount = this.getScannerDraftCount(scopeBranch);

    const totalCashVariance = roundMoney(
      branchIds.reduce(
        (sum, bId) =>
          sum + dailyReconciliationService.getReconciliation(bId, todayRange).cashReconciliation.cashVariance,
        0
      )
    );
    const hasVariance = Math.abs(totalCashVariance) > 0.01;

    const inboundTransit = interBranchCashTransferMockService
      .getTransfers(scopeBranch)
      .filter(
        (t) =>
          t.status === 'IN_TRANSIT' &&
          (isAll || t.destinationBranchId === scopeBranch)
      );
    const inboundTransitAmount = roundMoney(
      inboundTransit.reduce((sum, t) => sum + (t.amount || 0), 0)
    );

    const allSuppliers = supplierMockService.getSuppliers(false);
    let suppliersWithOpenPayable = 0;
    let totalSupplierPayable = 0;
    for (const sup of allSuppliers) {
      const bal = roundMoney(
        branchIds.reduce((s, bId) => s + supplierLedgerMockService.getSupplierBalance(sup.id, bId), 0)
      );
      if (bal > 0) {
        suppliersWithOpenPayable += 1;
        totalSupplierPayable = roundMoney(totalSupplierPayable + bal);
      }
    }

    const totalVendorPayable = roundMoney(
      branchIds.reduce((s, bId) => s + loadVendorLedgerMockService.getTotalVendorPayables(bId), 0)
    );

    const lowLoadWallets = paymentAccountMockService
      .getAccounts(scopeBranch)
      .filter((a) => a.status === 'ACTIVE' && a.type === 'LOAD_WALLET' && a.currentBalance < 5000);

    const allAlerts: OperationalNotification[] = [
      {
        id: 'notif-out-of-stock',
        category: 'OUT_OF_STOCK',
        severity: 'CRITICAL',
        title: 'Out of Stock',
        message: `${outOfStockCount} product SKU(s) are currently out of stock`,
        count: outOfStockCount,
        targetTab: 'inventory',
        actionLabel: 'Open Inventory',
        moduleLabel: 'Inventory',
        timeLabel: 'Now',
        isActive:
          outOfStockCount > 0 && hasAnyPerm('VIEW_INVENTORY', 'MANAGE_INVENTORY', 'MANAGE_PRODUCTS'),
      },
      {
        id: 'notif-cash-variance',
        category: 'CASH_VARIANCE',
        severity: 'CRITICAL',
        title: 'Cash Variance',
        message: `Unresolved variance of Rs ${totalCashVariance.toLocaleString()} detected today`,
        count: hasVariance ? 1 : 0,
        amount: totalCashVariance,
        targetTab: 'shifts',
        actionLabel: 'Inspect Shifts',
        moduleLabel: 'Shifts',
        timeLabel: 'Today',
        isActive:
          hasVariance && hasAnyPerm('VIEW_SHIFT_REPORTS', 'VIEW_ACCOUNT_REPORTS', 'ACCEPT_SETTLEMENT'),
      },
      {
        id: 'notif-low-stock',
        category: 'LOW_STOCK',
        severity: 'WARNING',
        title: 'Low Stock',
        message: `${lowStockCount} product(s) at or below reorder threshold`,
        count: lowStockCount,
        targetTab: 'inventory',
        actionLabel: 'Restock Inventory',
        moduleLabel: 'Inventory',
        timeLabel: 'Now',
        isActive:
          lowStockCount > 0 && hasAnyPerm('VIEW_INVENTORY', 'MANAGE_INVENTORY', 'MANAGE_PRODUCTS'),
      },
      {
        id: 'notif-pending-settlements',
        category: 'PENDING_SETTLEMENT',
        severity: 'WARNING',
        title: 'Pending Settlement',
        message: `${pendingSettlements.length} counter handover(s) awaiting acceptance (Rs ${pendingSettlementAmount.toLocaleString()})`,
        count: pendingSettlements.length,
        amount: pendingSettlementAmount,
        targetTab: 'settlements',
        actionLabel: 'Review Settlements',
        moduleLabel: 'Settlement',
        timeLabel: 'Pending',
        isActive:
          pendingSettlements.length > 0 &&
          hasAnyPerm('REVIEW_SETTLEMENT', 'ACCEPT_SETTLEMENT', 'RETURN_SETTLEMENT'),
      },
      {
        id: 'notif-pending-reversals',
        category: 'PENDING_REVERSAL',
        severity: 'WARNING',
        title: 'Pending Reversal',
        message: `${pendingReversals} reversal request(s) awaiting review`,
        count: pendingReversals,
        targetTab: 'audit',
        actionLabel: 'Review Audit Queue',
        moduleLabel: 'Reversals',
        timeLabel: 'Pending',
        isActive:
          pendingReversals > 0 &&
          hasAnyPerm('APPROVE_SALE_REVERSAL', 'APPROVE_MONEY_REVERSAL', 'AUDIT_LOGS', 'VIEW_AUDIT_REPORTS'),
      },
      {
        id: 'notif-scanner-drafts',
        category: 'SCANNER_DRAFT',
        severity: 'WARNING',
        title: 'Scanner Draft',
        message: `${scannerDraftsCount} scanned receipt draft(s) require verification`,
        count: scannerDraftsCount,
        targetTab: 'scan',
        actionLabel: 'Open Scanner',
        moduleLabel: 'Scanner',
        timeLabel: 'Draft',
        isActive: scannerDraftsCount > 0 && hasAnyPerm('SCAN_RECEIPT', 'OPERATE_POS'),
      },
      {
        id: 'notif-load-wallet-low',
        category: 'LOAD_WALLET_LOW',
        severity: 'WARNING',
        title: 'Load Wallet Low Balance',
        message: `${lowLoadWallets.length} telecom load wallet(s) below Rs 5,000 (${lowLoadWallets.map((w) => w.name).join(', ')})`,
        count: lowLoadWallets.length,
        targetTab: 'easy-load',
        actionLabel: 'Top Up Wallet',
        moduleLabel: 'Easy Load',
        timeLabel: 'Now',
        isActive:
          lowLoadWallets.length > 0 && hasAnyPerm('VIEW_EASY_LOAD', 'CREATE_EASY_LOAD', 'PROCESS_EASY_LOAD'),
      },
      {
        id: 'notif-inbound-transit',
        category: 'INBOUND_CASH_TRANSIT',
        severity: 'INFO',
        title: 'Incoming Cash Transfer',
        message: `${inboundTransit.length} cash transfer(s) in transit (Rs ${inboundTransitAmount.toLocaleString()})`,
        count: inboundTransit.length,
        amount: inboundTransitAmount,
        targetTab: 'cash-transfers',
        actionLabel: 'View Cash Transfers',
        moduleLabel: 'Transfers',
        timeLabel: 'In Transit',
        isActive:
          inboundTransit.length > 0 && hasAnyPerm('MANAGE_ACCOUNTS', 'MANAGE_CASH_CONTROL'),
      },
      {
        id: 'notif-supplier-outstanding',
        category: 'SUPPLIER_OUTSTANDING',
        severity: 'INFO',
        title: 'Supplier Payables',
        message: `${suppliersWithOpenPayable} supplier(s) with Rs ${totalSupplierPayable.toLocaleString()} payable`,
        count: suppliersWithOpenPayable,
        amount: totalSupplierPayable,
        targetTab: 'purchases',
        actionLabel: 'Supplier Ledger',
        moduleLabel: 'Suppliers',
        timeLabel: 'Open',
        isActive:
          totalSupplierPayable > 0 &&
          hasAnyPerm('VIEW_SUPPLIERS', 'PAY_SUPPLIER', 'VIEW_PURCHASES', 'MANAGE_PURCHASES'),
      },
      {
        id: 'notif-vendor-outstanding',
        category: 'VENDOR_OUTSTANDING',
        severity: 'INFO',
        title: 'Load Vendor Payables',
        message: `Open load vendor balance of Rs ${totalVendorPayable.toLocaleString()}`,
        count: totalVendorPayable > 0 ? 1 : 0,
        amount: totalVendorPayable,
        targetTab: 'easy-load',
        actionLabel: 'Easy Load Vendors',
        moduleLabel: 'Easy Load',
        timeLabel: 'Open',
        isActive:
          totalVendorPayable > 0 && hasAnyPerm('VIEW_EASY_LOAD', 'CREATE_EASY_LOAD', 'PROCESS_EASY_LOAD'),
      },
    ];

    return sortBySeverity(allAlerts);
  }

  /**
   * Canonical operational alerts strictly scoped to the logged-in Sales operator & branch.
   * Supplier/Vendor management alerts and company-wide treasury alerts are excluded.
   */
  getSalesNotifications(
    userId: string,
    branchId: string,
    permissions?: readonly string[]
  ): OperationalNotification[] {
    const permSet = permissions ? new Set(permissions) : null;
    const hasAnyPerm = (...keys: string[]) => !permSet || keys.some((k) => permSet.has(k));

    const activeShift = shiftMockService.getActiveShiftForUser(userId);
    const latestShift = shiftMockService.getLatestShiftForUser(userId, branchId);
    const shiftVariance = activeShift?.variances?.totalVariance ?? latestShift?.variances?.totalVariance ?? 0;

    const myPendingSettlements = settlementMockService
      .getSettlementsForUser(userId, branchId)
      .filter(
        (s) =>
          s.status === 'PENDING_APPROVAL' ||
          s.status === 'SUBMITTED' ||
          s.status === 'PARTIALLY_ACCEPTED'
      );
    const pendingSettlementAmt = roundMoney(
      myPendingSettlements.reduce(
        (sum, s) => sum + (s.remainingAmount ?? s.submittedAmount ?? 0),
        0
      )
    );

    const scannerDraftCount = this.getScannerDraftCount(branchId, userId);

    const msRev = moneyServiceReversalRequestMockService
      .getRequests(branchId)
      .filter((r) => r.status === 'PENDING').length;
    const salesRev = salesReversalMockService
      .getRequests(branchId)
      .filter((r) => r.status === 'PENDING').length;
    const pendingReversals = msRev + salesRev;

    return sortBySeverity([
      {
        id: 'sales-notif-variance',
        category: 'CASH_VARIANCE',
        severity: 'CRITICAL',
        title: 'Shift Cash Variance',
        message: `Shift variance of Rs ${shiftVariance.toLocaleString()} requires attention`,
        count: Math.abs(shiftVariance) > 0.01 ? 1 : 0,
        amount: shiftVariance,
        targetTab: 'my-shift',
        actionLabel: 'Check Shift',
        moduleLabel: 'My Shift',
        timeLabel: 'Now',
        isActive: Math.abs(shiftVariance) > 0.01,
      },
      {
        id: 'sales-notif-shift',
        category: 'SHIFT_STATUS',
        severity: 'WARNING',
        title: 'Shift Not Started',
        message: 'Start your register shift to post counter transactions',
        count: 0,
        targetTab: 'my-shift',
        actionLabel: 'Start Shift',
        moduleLabel: 'My Shift',
        timeLabel: 'Now',
        // Disabled: mock shiftMockService is unhydrated in live API mode (caused false "Shift Not Started" alerts)
        isActive: false,
      },
      {
        id: 'sales-notif-settlement',
        category: 'PENDING_SETTLEMENT',
        severity: 'WARNING',
        title: 'Pending Settlement',
        message: `${myPendingSettlements.length} submitted settlement(s) awaiting acceptance (Rs ${pendingSettlementAmt.toLocaleString()})`,
        count: myPendingSettlements.length,
        amount: pendingSettlementAmt,
        targetTab: 'settlement',
        actionLabel: 'Open Settlements',
        moduleLabel: 'Settlement',
        timeLabel: 'Pending',
        isActive: myPendingSettlements.length > 0 && hasAnyPerm('SUBMIT_SETTLEMENT', 'VIEW_OWN_BALANCE_SHEET'),
      },
      {
        id: 'sales-notif-scanner-drafts',
        category: 'SCANNER_DRAFT',
        severity: 'WARNING',
        title: 'Scanner Draft',
        message: `${scannerDraftCount} scanned receipt draft(s) awaiting your verification`,
        count: scannerDraftCount,
        targetTab: 'scan-receipt',
        actionLabel: 'Resume Scanner',
        moduleLabel: 'Scanner',
        timeLabel: 'Draft',
        isActive: scannerDraftCount > 0 && hasAnyPerm('SCAN_RECEIPT', 'OPERATE_POS'),
      },
      {
        id: 'sales-notif-reversals',
        category: 'PENDING_REVERSAL',
        severity: 'INFO',
        title: 'Pending Reversals',
        message: `${pendingReversals} reversal request(s) awaiting supervisor review`,
        count: pendingReversals,
        targetTab: 'history',
        actionLabel: 'View History',
        moduleLabel: 'History',
        timeLabel: 'Pending',
        isActive:
          pendingReversals > 0 &&
          hasAnyPerm('REQUEST_SALE_REVERSAL', 'REQUEST_MONEY_REVERSAL', 'VIEW_SALES', 'VIEW_MONEY_SERVICE'),
      },
    ]);
  }

  /**
   * Derives chronological Transaction Notifications directly from canonical domain stores
   * (POS Sales, Collections, Refunds, Money Services, Easy Load, Purchases, Payments,
   * Expenses, Transfers, Settlements, Stock Transfers, Reversals & Digital Account Movements).
   */
  getTransactionNotifications(params: {
    role: UserRole;
    userId: string;
    branchId: string | 'ALL';
    permissions?: readonly string[];
  }): InboxNotificationItem[] {
    const isSales = params.role === 'SALES';
    const isAdmin = params.role === 'ADMIN';
    const scopeBranch = isSales || isAdmin ? params.branchId : params.branchId || 'ALL';
    const permSet = params.permissions ? new Set(params.permissions) : null;
    const hasAnyPerm = (...keys: string[]) => !permSet || keys.some((k) => permSet.has(k));

    const items: InboxNotificationItem[] = [];
    const pushItem = (raw: Omit<InboxNotificationItem, 'dateKey' | 'dateLabel' | 'timeLabel' | 'isRead' | 'searchText'> & { extraSearch?: string }) => {
      const iso = safeIso(raw.timestamp);
      const dateKey = formatLocalDateKey(new Date(iso));
      items.push({
        ...raw,
        timestamp: iso,
        dateKey,
        dateLabel: formatDateGroupLabel(dateKey),
        timeLabel: formatTimeLabel(iso),
        isRead: this.readIds.has(raw.id),
        searchText: [
          raw.title,
          raw.subtitle,
          raw.metadata,
          raw.branchName,
          raw.category,
          raw.extraSearch || '',
        ]
          .join(' ')
          .toLowerCase(),
      });
    };

    // 1. POS Sales & Later Customer Collections & Approved Sales Reversals
    const invoices = salesMockService.getAllInvoices(scopeBranch);
    for (const inv of invoices) {
      if (isSales && !normalizeUserMatch(inv.createdBy, params.userId)) continue;
      const bName = inv.branchName || this.getBranchName(inv.branchId);
      const primaryPay = inv.payments[0];
      const canonicalMethod = getCanonicalInvoicePaymentMethod(inv);
      const payLabel =
        canonicalMethod === 'SPLIT'
          ? 'Split Payment'
          : primaryPay?.paymentAccountName || canonicalMethod || (inv.outstanding > 0 ? 'Credit' : 'Cash');

      pushItem({
        id: `txn-sale-${inv.id}`,
        kind: 'TRANSACTION',
        category: inv.status === 'REVERSED' ? 'APPROVED_REVERSAL' : 'POS_SALE',
        title: inv.status === 'REVERSED' ? 'Sale Voided' : 'Sale Completed',
        subtitle:
          inv.status === 'REVERSED'
            ? `Invoice ${inv.invoiceNo} · Voided (Rs ${inv.grandTotal.toLocaleString()})`
            : `Invoice ${inv.invoiceNo} · ${inv.customerName}${inv.outstanding > 0 ? ` · Bal Rs ${inv.outstanding.toLocaleString()}` : ''}`,
        metadata: `${payLabel} · ${bName} · ${inv.reversedBy || inv.createdByName || 'Staff'}`,
        amount: inv.grandTotal,
        amountDirection: inv.status === 'REVERSED' ? 'OUT' : 'IN',
        timestamp: inv.status === 'REVERSED' ? inv.reversedAt || inv.createdAt : inv.createdAt,
        targetTab: isSales ? 'history' : 'sales',
        branchId: inv.branchId,
        branchName: bName,
        actorUserId: inv.createdBy,
        extraSearch: `${inv.invoiceNo} ${inv.customerName} ${inv.customerMobile || ''} ${payLabel}`,
        detailRef: { entityType: 'INVOICE', entityId: inv.id, invoiceId: inv.id },
      });

      // Later Customer Collections (distinct from initial invoice payment)
      for (const pmt of inv.payments) {
        if (pmt.sourceType !== 'LATER_CUSTOMER_PAYMENT') continue;
        if (isSales && !normalizeUserMatch(pmt.actorUserId, params.userId)) continue;
        const amt = pmt.appliedAmount ?? pmt.amount;
        pushItem({
          id: `txn-col-${pmt.id}`,
          kind: 'TRANSACTION',
          category: 'CUSTOMER_PAYMENT',
          title: 'Payment Received',
          subtitle: `${inv.customerName} paid Rs ${amt.toLocaleString()} on ${inv.invoiceNo}`,
          metadata: `${pmt.paymentAccountName || pmt.paymentMethod} · ${bName} · Bal Rs ${(pmt.remainingOutstandingAfter ?? inv.outstanding).toLocaleString()}`,
          amount: amt,
          amountDirection: 'IN',
          timestamp: pmt.timestamp || pmt.collectedAt || inv.createdAt,
          targetTab: isSales ? 'history' : 'customers',
          branchId: inv.branchId,
          branchName: bName,
          actorUserId: pmt.actorUserId,
          extraSearch: `${inv.invoiceNo} ${pmt.receiptNo || ''} ${pmt.reference || ''} ${inv.customerName} ${pmt.paymentAccountName || ''}`,
          detailRef: { entityType: 'INVOICE', entityId: inv.id, invoiceId: inv.id },
        });
      }
    }

    // 2. Customer Void Sales (Full Void, Partial Void, Customer Product Return / Void, Refund Issued)
    for (const ret of salesReturnMockService.getAllReturns(scopeBranch)) {
      if (isSales && !normalizeUserMatch(ret.voidedByUserId || ret.userId, params.userId)) continue;
      const bName = this.getBranchName(ret.branchId);
      const invObj = salesMockService.getInvoiceById(ret.invoiceId);
      const isFull = Boolean(ret.isFullVoid || invObj?.returnStatus === 'FULLY_RETURNED');
      const voidTitle = !isFull
        ? ret.refundDue > 0
          ? 'Partial Sale Voided · Refund Issued'
          : 'Partial Sale Voided'
        : ret.voidReasonType === 'CUSTOMER_PRODUCT_RETURN'
          ? ret.refundDue > 0
            ? 'Customer Product Returned / Voided · Refund Issued'
            : 'Customer Product Returned / Voided'
          : ret.refundDue > 0
            ? 'Sale Voided · Refund Issued'
            : 'Sale Voided';
      pushItem({
        id: `txn-sret-${ret.id}`,
        kind: 'TRANSACTION',
        category: 'CUSTOMER_REFUND',
        title: voidTitle,
        subtitle: `${ret.voidRef || ret.returnNo} · Invoice ${ret.invoiceNo} · ${ret.customerName}`,
        metadata: `${ret.refundAccountName || ret.refundMethod} · ${bName} · By ${ret.voidedByName || ret.userName}`,
        amount: ret.refundDue > 0 ? ret.refundDue : ret.totalReturnValue,
        amountDirection: ret.refundDue > 0 ? 'OUT' : 'NEUTRAL',
        timestamp: ret.createdAt,
        targetTab: isSales ? 'history' : 'sales',
        branchId: ret.branchId,
        branchName: bName,
        actorUserId: ret.voidedByUserId || ret.userId,
        extraSearch: `${ret.voidRef || ret.returnNo} ${ret.invoiceNo} ${ret.customerName} ${ret.refundAccountName} ${ret.narration || ret.reason}`,
        detailRef: { entityType: 'INVOICE', entityId: ret.invoiceId, invoiceId: ret.invoiceId },
      });
    }

    // 3. Money Services (Send Money / Cash Out / Service Transfer / Reversals)
    for (const ms of moneyServiceMockService.getTransactions(scopeBranch)) {
      if (isSales && !normalizeUserMatch(ms.userId, params.userId)) continue;
      const bName = ms.branchName || this.getBranchName(ms.branchId);
      const isCashOut = ms.transactionType === 'CASH_OUT';
      const isSend = ms.transactionType === 'SEND_MONEY';
      const isRev = ms.status === 'REVERSED';

      const title = isRev
        ? 'Money Service Reversed'
        : isCashOut
        ? 'Cash Out Completed'
        : isSend
        ? 'Money Sent'
        : 'Money Transfer';

      const subtitle = isCashOut
        ? `Customer received Rs ${(ms.customerReceives || ms.serviceAmount).toLocaleString()} · Fee Rs ${ms.feeAmount.toLocaleString()}`
        : `${ms.providerName} Rs ${ms.serviceAmount.toLocaleString()} · Charge Rs ${ms.feeAmount.toLocaleString()}`;

      pushItem({
        id: `txn-ms-${ms.id}`,
        kind: 'TRANSACTION',
        category: isRev ? 'APPROVED_REVERSAL' : isCashOut ? 'CASH_OUT' : isSend ? 'MONEY_SEND' : 'MONEY_TRANSFER',
        title,
        subtitle,
        metadata: `Ref ${ms.officialReference} · ${ms.sourceAccountName || ms.providerName} · ${bName}`,
        amount: ms.serviceAmount,
        amountDirection: isRev ? 'NEUTRAL' : isCashOut ? 'IN' : 'OUT',
        timestamp: ms.postedAt || ms.createdAt,
        targetTab: isSales ? 'history' : 'money-services',
        branchId: ms.branchId,
        branchName: bName,
        actorUserId: ms.userId,
        extraSearch: `${ms.transactionNo} ${ms.officialReference} ${ms.providerName} ${ms.customerName} ${ms.customerMobile} ${ms.sourceAccountName || ''}`,
        detailRef: { entityType: 'MONEY_SERVICE', entityId: ms.id },
      });
    }

    // 4. Easy Load Sales & Package Sales (supports all configured providers dynamically)
    for (const el of easyLoadMockService.getTransactions(scopeBranch)) {
      if (isSales && !normalizeUserMatch(el.userId, params.userId)) continue;
      const bName = el.branchName || this.getBranchName(el.branchId);
      const isPkg = el.saleType === 'PACKAGE';
      const isRev = el.status === 'REVERSED';
      pushItem({
        id: `txn-el-${el.id}`,
        kind: 'TRANSACTION',
        category: isRev ? 'APPROVED_REVERSAL' : isPkg ? 'PACKAGE_SALE' : 'EASY_LOAD_SALE',
        title: isRev ? 'Easy Load Reversed' : isPkg ? `${el.providerName} Package Sold` : 'Easy Load Sale',
        subtitle: `${el.providerName}${el.packageName ? ` (${el.packageName})` : ''} Rs ${el.faceValue.toLocaleString()} · ${el.customerMobile}`,
        metadata: `${el.loadAccountName || el.providerName} · Margin Rs ${(el.marginProfit ?? el.serviceFee ?? 0).toLocaleString()} · ${bName}`,
        amount: el.customerCharged,
        amountDirection: isRev ? 'OUT' : 'IN',
        timestamp: el.postedAt || el.createdAt,
        targetTab: isSales ? 'history' : 'easy-load',
        branchId: el.branchId,
        branchName: bName,
        actorUserId: el.userId,
        extraSearch: `${el.transactionNo} ${el.officialReference || ''} ${el.providerName} ${el.packageName || ''} ${el.customerMobile} ${el.loadAccountName || ''}`,
        detailRef: { entityType: 'EASY_LOAD', entityId: el.id },
      });
    }

    // 5. Management-Only Supply Chain, Treasury & Inter-Branch Activity
    if (!isSales) {
      // Load Purchases / Wallet Top-Ups
      if (hasAnyPerm('VIEW_EASY_LOAD', 'CREATE_EASY_LOAD', 'PROCESS_EASY_LOAD')) {
        for (const lp of loadVendorLedgerMockService.getPurchases(scopeBranch)) {
          pushItem({
            id: `txn-lp-${lp.id}`,
            kind: 'TRANSACTION',
            category: 'LOAD_PURCHASE',
            title: `${lp.providerName} Load Balance Added`,
            subtitle: `${lp.loadAccountName} +Rs ${lp.faceValue.toLocaleString()} (Cost Rs ${lp.purchaseCost.toLocaleString()})`,
            metadata: `Vendor: ${lp.vendorName}${lp.paymentAccountName ? ` · Source: ${lp.paymentAccountName}` : ' · Credit'} · ${lp.branchName}`,
            amount: lp.faceValue,
            amountDirection: 'IN',
            timestamp: lp.timestamp,
            targetTab: 'easy-load',
            branchId: lp.branchId,
            branchName: lp.branchName,
            actorUserId: lp.actorUserId,
            extraSearch: `${lp.purchaseNo} ${lp.providerName} ${lp.vendorName} ${lp.loadAccountName} ${lp.paymentAccountName || ''}`,
            detailRef: { entityType: 'EASY_LOAD', entityId: lp.id },
          });
        }

        for (const vp of loadVendorLedgerMockService.getVendorPayments(scopeBranch)) {
          const bName = this.getBranchName(vp.branchId);
          pushItem({
            id: `txn-vp-${vp.id}`,
            kind: 'TRANSACTION',
            category: 'VENDOR_PAYMENT',
            title: 'Easy Load Vendor Payment',
            subtitle: `Rs ${vp.amount.toLocaleString()} paid to ${vp.vendorName}`,
            metadata: `Source: ${vp.paymentAccountName} · By ${vp.actorUserName} · ${bName}`,
            amount: vp.amount,
            amountDirection: 'OUT',
            timestamp: vp.timestamp,
            targetTab: 'easy-load',
            branchId: vp.branchId,
            branchName: bName,
            actorUserId: vp.actorUserId,
            extraSearch: `${vp.paymentNo} ${vp.reference || ''} ${vp.vendorName} ${vp.paymentAccountName}`,
            detailRef: { entityType: 'VENDOR_PAYMENT', entityId: vp.id },
          });
        }

        for (const vr of loadVendorLedgerMockService.getVendorReturns(scopeBranch)) {
          const bName = this.getBranchName(vr.branchId);
          pushItem({
            id: `txn-vr-${vr.id}`,
            kind: 'TRANSACTION',
            category: 'VENDOR_RETURN',
            title: `${vr.providerName} Load Vendor Return`,
            subtitle: `${vr.returnNo} · ${vr.vendorName} (Face Rs ${vr.returnedFaceValue.toLocaleString()})`,
            metadata: `By ${vr.actorUserName} · ${bName}`,
            amount: vr.returnCreditAmount,
            amountDirection: 'IN',
            timestamp: vr.timestamp,
            targetTab: 'easy-load',
            branchId: vr.branchId,
            branchName: bName,
            actorUserId: vr.actorUserId,
            extraSearch: `${vr.returnNo} ${vr.vendorName} ${vr.providerName}`,
            detailRef: { entityType: 'VENDOR_PAYMENT', entityId: vr.id },
          });
        }
      }

      // Inventory Purchases, Supplier Payments & Purchase Returns
      if (hasAnyPerm('VIEW_PURCHASES', 'CREATE_PURCHASE', 'VIEW_SUPPLIERS', 'PAY_SUPPLIER', 'MANAGE_PURCHASES')) {
        for (const pur of purchaseMockService.getPurchases(scopeBranch)) {
          const bName = this.getBranchName(pur.branchId);
          pushItem({
            id: `txn-pur-${pur.id}`,
            kind: 'TRANSACTION',
            category: 'PURCHASE',
            title: 'Inventory Purchase Posted',
            subtitle: `${pur.purchaseNo} · ${pur.supplierName} (${pur.items.length} line item(s))`,
            metadata: `Source: ${pur.paymentAccountName || 'Unpaid / Credit'} · By ${pur.enteredBy} · ${bName}`,
            amount: pur.grandTotal,
            amountDirection: 'OUT',
            timestamp: pur.purchaseDate || pur.createdAt,
            targetTab: 'purchases',
            branchId: pur.branchId,
            branchName: bName,
            actorUserId: pur.userId,
            extraSearch: `${pur.purchaseNo} ${pur.supplierInvoiceNo} ${pur.supplierName} ${pur.paymentAccountName || ''}`,
            detailRef: { entityType: 'PURCHASE', entityId: pur.id },
          });
        }

        for (const sp of supplierPaymentMockService.getPaymentsByBranch(scopeBranch)) {
          const bName = this.getBranchName(sp.branchId);
          pushItem({
            id: `txn-spay-${sp.id}`,
            kind: 'TRANSACTION',
            category: 'SUPPLIER_PAYMENT',
            title: 'Supplier Payment',
            subtitle: `Rs ${sp.amount.toLocaleString()} paid to ${sp.supplierName}`,
            metadata: `Source: ${sp.paymentAccountName} · By ${sp.userName} · ${bName}`,
            amount: sp.amount,
            amountDirection: 'OUT',
            timestamp: sp.paymentDate || sp.createdAt,
            targetTab: 'purchases',
            branchId: sp.branchId,
            branchName: bName,
            actorUserId: sp.userId,
            extraSearch: `${sp.paymentNo} ${sp.reference || ''} ${sp.supplierName} ${sp.paymentAccountName}`,
            detailRef: { entityType: 'SUPPLIER_PAYMENT', entityId: sp.id },
          });
        }

        for (const pr of purchaseReturnMockService.getReturnsByBranch(scopeBranch)) {
          const bName = this.getBranchName(pr.branchId);
          pushItem({
            id: `txn-pret-${pr.id}`,
            kind: 'TRANSACTION',
            category: 'PURCHASE_RETURN',
            title: 'Product Return (Supplier)',
            subtitle: `${pr.returnNo} · ${pr.supplierName} (${pr.purchaseNo})`,
            metadata: `${pr.resolutionMode} · By ${pr.userName} · ${bName}`,
            amount: pr.totalReturnValue,
            amountDirection: 'IN',
            timestamp: pr.createdAt,
            targetTab: 'purchases',
            branchId: pr.branchId,
            branchName: bName,
            actorUserId: pr.userId,
            extraSearch: `${pr.returnNo} ${pr.purchaseNo} ${pr.supplierName}`,
            detailRef: { entityType: 'PURCHASE_RETURN', entityId: pr.purchaseId },
          });
        }
      }

      // Internal Account Transfers
      if (hasAnyPerm('MANAGE_ACCOUNTS', 'VIEW_ACCOUNT_REPORTS', 'MANAGE_CASH_CONTROL')) {
        for (const trf of accountTransferMockService.getTransfers(scopeBranch)) {
          const bName = trf.branchName || this.getBranchName(trf.branchId);
          pushItem({
            id: `txn-it-${trf.id}`,
            kind: 'TRANSACTION',
            category: 'INTERNAL_TRANSFER',
            title: 'Internal Account Transfer',
            subtitle: `${trf.fromAccountName} → ${trf.toAccountName}`,
            metadata: `Ref ${trf.reference} · By ${trf.userName} · ${bName}`,
            amount: trf.amount,
            amountDirection: 'NEUTRAL',
            timestamp: trf.timestamp,
            targetTab: 'transfer',
            branchId: trf.branchId,
            branchName: bName,
            actorUserId: trf.userId,
            extraSearch: `${trf.reference} ${trf.fromAccountName} ${trf.toAccountName} ${trf.userName}`,
            detailRef: { entityType: 'INTERNAL_TRANSFER', entityId: trf.id },
          });
        }

        // Inter-Branch Cash Transfers
        for (const ctr of interBranchCashTransferMockService.getTransfers(scopeBranch)) {
          const title =
            ctr.status === 'RECEIVED'
              ? 'Cash Transfer Received'
              : ctr.status === 'CANCELLED'
              ? 'Cash Transfer Cancelled'
              : 'Cash Transfer Dispatched';
          pushItem({
            id: `txn-ibc-${ctr.id}`,
            kind: 'TRANSACTION',
            category: 'CASH_TRANSFER',
            title,
            subtitle: `${ctr.sourceBranchName} → ${ctr.destinationBranchName} (${ctr.transferNo})`,
            metadata: `${ctr.sourceAccountName} → ${ctr.destinationAccountName} · ${ctr.status}`,
            amount: ctr.amount,
            amountDirection: ctr.status === 'RECEIVED' ? 'IN' : 'OUT',
            timestamp: ctr.receivedAt || ctr.dispatchedAt || ctr.createdAt,
            targetTab: 'cash-transfers',
            branchId: scopeBranch !== 'ALL' ? scopeBranch : ctr.sourceBranchId,
            branchName: `${ctr.sourceBranchName} → ${ctr.destinationBranchName}`,
            actorUserId: ctr.dispatchedByUserId || ctr.initiatedByUserId,
            extraSearch: `${ctr.transferNo} ${ctr.reference || ''} ${ctr.sourceBranchName} ${ctr.destinationBranchName} ${ctr.sourceAccountName} ${ctr.destinationAccountName}`,
            detailRef: { entityType: 'CASH_TRANSFER', entityId: ctr.id },
          });
        }
      }

      // Stock Transfers
      if (hasAnyPerm('VIEW_INVENTORY', 'MANAGE_INVENTORY', 'DISPATCH_BRANCH_TRANSFER', 'RECEIVE_BRANCH_TRANSFER')) {
        for (const str of branchStockTransferMockService.getTransfers(scopeBranch)) {
          const fromName = this.getBranchName(str.fromBranchId);
          const toName = this.getBranchName(str.toBranchId);
          const totalUnits = str.items.reduce((s, i) => s + (i.quantity || 0), 0);
          pushItem({
            id: `txn-str-${str.id}`,
            kind: 'TRANSACTION',
            category: 'STOCK_TRANSFER',
            title: str.status === 'RECEIVED' ? 'Stock Transfer Received' : 'Stock Transfer Dispatched',
            subtitle: `${str.transferNo} · ${totalUnits} unit(s) (${fromName} → ${toName})`,
            metadata: `By ${str.dispatchedBy} · Status: ${str.status}`,
            amountDirection: 'NEUTRAL',
            timestamp: str.receivedDate || str.dispatchDate,
            targetTab: 'inventory',
            branchId: scopeBranch !== 'ALL' ? scopeBranch : str.fromBranchId,
            branchName: `${fromName} → ${toName}`,
            extraSearch: `${str.transferNo} ${fromName} ${toName} ${str.dispatchedBy}`,
            detailRef: { entityType: 'STOCK_TRANSFER', entityId: str.id },
          });
        }
      }
    }

    // 6. Operating Expenses (Management + permitted Sales own expenses)
    if (!isSales || hasAnyPerm('CREATE_EXPENSE', 'VIEW_EXPENSES')) {
      for (const exp of expenseMockService.getExpenses(scopeBranch)) {
        if (isSales && !normalizeUserMatch(exp.userId, params.userId)) continue;
        const bName = exp.branchName || this.getBranchName(exp.branchId);
        pushItem({
          id: `txn-exp-${exp.id}`,
          kind: 'TRANSACTION',
          category: 'EXPENSE',
          title: 'Operating Expense',
          subtitle: `${exp.categoryName} · ${exp.payeeVendor} (${exp.expenseNo})`,
          metadata: `Source: ${exp.paymentAccountName} · By ${exp.userName} · ${bName}`,
          amount: exp.amount,
          amountDirection: 'OUT',
          timestamp: exp.postedAt || exp.createdAt,
          targetTab: 'expenses',
          branchId: exp.branchId,
          branchName: bName,
          actorUserId: exp.userId,
          extraSearch: `${exp.expenseNo} ${exp.reference || ''} ${exp.categoryName} ${exp.payeeVendor} ${exp.paymentAccountName}`,
          detailRef: { entityType: 'EXPENSE', entityId: exp.id },
        });
      }
    }

    // 7. Settlements (Management sees branch; Sales sees own counter settlements)
    for (const stl of settlementMockService.getSettlements(scopeBranch)) {
      if (isSales && !normalizeUserMatch(stl.userId, params.userId)) continue;
      const bName = stl.branchName || this.getBranchName(stl.branchId);
      const settledAmt = stl.acceptedAmount ?? stl.submittedAmount;
      pushItem({
        id: `txn-stl-${stl.id}`,
        kind: 'TRANSACTION',
        category: 'SETTLEMENT',
        title:
          stl.status === 'ACCEPTED'
            ? 'Settlement Accepted'
            : stl.status === 'PARTIALLY_ACCEPTED'
            ? 'Partial Settlement Accepted'
            : 'Settlement Submitted',
        subtitle: `Rs ${settledAmt.toLocaleString()} (${stl.userName})${stl.remainingAmount ? ` · Remaining Rs ${stl.remainingAmount.toLocaleString()}` : ''}`,
        metadata: `${stl.sourceAccountName}${stl.destinationAccountName ? ` → ${stl.destinationAccountName}` : ''} · ${bName}`,
        amount: settledAmt,
        amountDirection: 'NEUTRAL',
        timestamp: stl.acknowledgedAt || stl.submittedAt,
        targetTab: isSales ? 'settlement' : 'settlements',
        branchId: stl.branchId,
        branchName: bName,
        actorUserId: stl.userId,
        extraSearch: `${stl.settlementNo} ${stl.userName} ${stl.sourceAccountName} ${stl.destinationAccountName || ''}`,
        detailRef: { entityType: 'SETTLEMENT', entityId: stl.id },
      });
    }

    // 8. Digital / Payment Account Movement Entries (Easypaisa, JazzCash, Bank, Online)
    // Provides clear account-level movement visibility with branch-allocated running balance.
    if (!isSales && hasAnyPerm('MANAGE_ACCOUNTS', 'VIEW_ACCOUNT_REPORTS', 'MANAGE_CASH_CONTROL')) {
      for (const entry of accountLedgerMockService.getAllEntries(scopeBranch)) {
        const acc = paymentAccountMockService.getAccountById(entry.accountId);
        if (!acc) continue;
        if (acc.type === 'PHYSICAL_CASH' || acc.type === 'LOAD_WALLET') continue;
        if (entry.type === 'OPENING_BALANCE') continue;
        const bName = this.getBranchName(entry.branchId);
        const isIn = entry.moneyIn > 0;
        const amt = isIn ? entry.moneyIn : entry.moneyOut;
        if (amt <= 0) continue;

        pushItem({
          id: `txn-acc-${entry.id}`,
          kind: 'TRANSACTION',
          category: 'ACCOUNT_MOVEMENT',
          title: `${acc.provider} ${isIn ? 'Money In' : 'Money Out'}`,
          subtitle: `${acc.name} · ${isIn ? 'Received' : 'Sent'} Rs ${amt.toLocaleString()} · Bal Rs ${entry.balanceAfter.toLocaleString()}`,
          metadata: `Ref ${entry.reference} · By ${entry.userName} · ${bName}`,
          amount: amt,
          amountDirection: isIn ? 'IN' : 'OUT',
          timestamp: entry.timestamp,
          targetTab: 'accounts',
          branchId: entry.branchId,
          branchName: bName,
          actorUserId: entry.actorUserId || entry.userId,
          extraSearch: `${acc.name} ${acc.provider} ${entry.reference} ${entry.type} ${entry.userName}`,
          detailRef: { entityType: 'ACCOUNT_MOVEMENT', entityId: entry.id },
        });
      }
    }

    // Sort newest first deterministically
    return items.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  }

  /**
   * Returns unified ALL / TRANSACTIONS / ALERTS feed filtered cleanly by role, branch & search.
   */
  getInboxNotifications(query: NotificationInboxQuery): InboxNotificationItem[] {
    const isSales = query.portalType === 'SALES' || query.role === 'SALES';
    const tab = query.tab || 'ALL';
    const rawAlerts = isSales
      ? this.getSalesNotifications(query.userId, String(query.branchId || ''), query.permissions)
      : this.getManagementNotifications(query.branchId, query.permissions);

    const activeAlerts = rawAlerts.filter((a) => a.isActive);
    const nowIso = new Date().toISOString();
    const todayKey = formatLocalDateKey(new Date(nowIso));
    const bName = this.getBranchName(String(query.branchId || 'ALL'));

    const alertItems: InboxNotificationItem[] = activeAlerts.map((a) => ({
      id: a.id,
      kind: 'ALERT',
      category: a.category,
      severity: a.severity,
      title: a.title,
      subtitle: a.message,
      metadata: `${a.moduleLabel} · ${bName}`,
      amount: a.amount,
      amountDirection: 'NEUTRAL',
      timestamp: nowIso,
      dateKey: todayKey,
      dateLabel: 'Today',
      timeLabel: a.timeLabel || 'Now',
      targetTab: a.targetTab,
      branchId: String(query.branchId || 'ALL'),
      branchName: bName,
      searchText: `${a.title} ${a.message} ${a.moduleLabel} ${a.category} ${bName}`.toLowerCase(),
      isRead: this.readIds.has(a.id),
    }));

    const txItems =
      tab === 'ALERTS'
        ? []
        : this.getTransactionNotifications({
            role: query.role,
            userId: query.userId,
            branchId: query.branchId,
            permissions: query.permissions,
          });

    let combined: InboxNotificationItem[] = [];
    if (tab === 'ALERTS') {
      combined = alertItems;
    } else if (tab === 'TRANSACTIONS') {
      combined = txItems;
    } else {
      combined = [...alertItems, ...txItems].sort((a, b) => {
        const diff = Date.parse(b.timestamp) - Date.parse(a.timestamp);
        if (diff !== 0) return diff;
        if (a.kind !== b.kind) return a.kind === 'ALERT' ? -1 : 1;
        return 0;
      });
    }

    const q = (query.searchQuery || '').trim().toLowerCase();
    if (!q) return combined;
    return combined.filter((item) => item.searchText.includes(q));
  }

  groupNotificationsByDate(items: InboxNotificationItem[]): NotificationDateGroup[] {
    const map = new Map<string, NotificationDateGroup>();
    for (const item of items) {
      let group = map.get(item.dateKey);
      if (!group) {
        group = {
          dateKey: item.dateKey,
          dateLabel: item.dateLabel,
          items: [],
        };
        map.set(item.dateKey, group);
      }
      group.items.push(item);
    }
    return Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }
}

export const notificationService = new NotificationService();

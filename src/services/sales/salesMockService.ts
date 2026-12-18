/**
 * Canonical Sales & POS Atomic Posting Service (Accounting & Reporting V2)
 * Laghari Communication Management System
 *
 * Rules:
 * 1. A posted sale atomically creates:
 *    - Immutable SalesInvoice & SalesInvoiceLine records
 *    - Payment records (0..N, allowing UNPAID, PARTIALLY_PAID, or PAID)
 *    - POS_SALE_OUT stock movements & device status SOLD
 *    - Account Ledger movement (POS_SALE)
 *    - Customer Ledger entries (SALE_INVOICE + PAYMENT_RECEIVED for registered customers)
 *    - COGS & Tax liability separation (Tax is NOT sales income)
 * 2. Active shift on branch is mandatory before posting POS sale.
 * 3. Unpaid / Partial sales require a registered customerId (Walk-in credit blocked).
 * 4. Overpayment is strictly blocked; cash change never credits drawer ledger.
 * 5. Later customer payments append new SalesPayment records, reduce receivable ONLY,
 *    and NEVER alter prior payment records or create new sales revenue.
 */

import {
  SalesInvoice,
  SalesInvoiceLine,
  SalesInvoiceStatus,
  SalesPayment,
  SalesPaymentMethod,
  PaymentAllocation,
  CartItem,
  DiscountType,
} from '../../types/sales';
import { salesCalculationService, roundMoney } from './salesCalculationService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const SALES_INVOICES_KEY = 'lc_store_sales_invoices';
import { invoiceNumberService } from './invoiceNumberService';
import { stockMovementMockService } from '../inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../inventory/inventoryDeviceMockService';
import { inventoryStockService } from '../inventory/inventoryStockService';
import { fifoLayerService } from '../inventory/fifoLayerService';
import { ConsumedFifoLayerBreakdown } from '../../types/inventory';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { moneyServiceMockService } from '../moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../easyLoad/easyLoadMockService';
import { expenseMockService } from '../expense/expenseMockService';
import {
  getLocalBusinessDayRange,
  isTodayInLocalBusinessDay,
  isWithinLocalDayRange,
  localDayTimestampIso,
} from '../../utils/dateRange';

export interface SalesCounterState {
  isShiftOpen: boolean;
  openingCash: number;
  todayActivity: {
    todaySales: number;
    salesInvoiceCount: number;
    moneyServicesAmount: number;
    moneyServicesCount: number;
    easyLoadAmount: number;
    easyLoadCount: number;
    expensesAmount: number;
    expensesCount: number;
  };
}

export interface PostSalePaymentInput {
  accountId?: string;
  paymentAccountId?: string;
  accountName?: string;
  paymentMethod?: SalesPaymentMethod | string;
  method?: string;
  appliedAmount?: number;
  amount?: number;
  tenderedAmount?: number;
  reference?: string;
  notes?: string;
}

export interface CollectPaymentParams {
  invoiceId: string;
  paymentAccountId: string;
  paymentMethod?: SalesPaymentMethod | string;
  appliedAmount: number;
  tenderedAmount?: number;
  reference?: string;
  notes?: string;
  shiftId?: string;
  branchId?: string;
  actorUser: { id: string; fullName: string; role: string; assignedBranchId?: string | null };
  idempotencyKey?: string;
  collectedAt?: string;
}

export interface CollectCustomerBalanceParams {
  customerId: string;
  branchId: string;
  paymentAccountId: string;
  paymentMethod?: SalesPaymentMethod | string;
  totalPaidAmount: number;
  tenderedAmount?: number;
  allowExcessAsAdvance?: boolean;
  reference?: string;
  notes?: string;
  shiftId?: string;
  actorUser: { id: string; fullName: string; role: string; assignedBranchId?: string | null };
  collectedAt?: string;
}

export interface CustomerBalanceAllocationPlanRow {
  invoiceId: string;
  invoiceNo: string;
  createdAt: string;
  outstandingBefore: number;
  allocatedAmount: number;
  remainingAfter: number;
}

const VALID_PAYMENT_METHODS: SalesPaymentMethod[] = [
  'CASH',
  'BANK',
  'JAZZCASH',
  'EASYPAISA',
  'ONLINE_ACCOUNT',
  'OTHER',
];

function isShiftUserMatch(shiftUserId: string, actorUserId: string, actorRole?: string): boolean {
  const role = (actorRole || '').toUpperCase();
  if (role === 'SUPER_ADMIN' || role === 'ADMIN') return true;
  const sClean = (shiftUserId || '').trim().toLowerCase();
  const aClean = (actorUserId || '').trim().toLowerCase();
  if (!sClean || !aClean) return false;
  if (sClean === aClean) return true;
  if (
    (aClean.includes('sl-001') && sClean.includes('sales-001')) ||
    (aClean.includes('sales-001') && sClean.includes('sl-001'))
  ) {
    return true;
  }
  return false;
}

function mapAccountTypeToPaymentMethod(type?: string): SalesPaymentMethod {
  const upper = (type || '').toUpperCase();
  if (upper === 'PHYSICAL_CASH' || upper === 'CASH_DRAWER' || upper === 'CASH') return 'CASH';
  if (upper.includes('JAZZ')) return 'JAZZCASH';
  if (upper.includes('EASY')) return 'EASYPAISA';
  if (upper.includes('BANK')) return 'BANK';
  if (upper.includes('ONLINE')) return 'ONLINE_ACCOUNT';
  return 'OTHER';
}

function normalizePaymentMethod(raw?: string, fallbackAccountType?: string): SalesPaymentMethod {
  const upper = (raw || '').trim().toUpperCase();
  if (upper === 'SPLIT') {
    throw new Error(
      'SPLIT is a checkout mode only and cannot be stored as an individual paymentMethod. Submit separate real PaymentAllocation rows (CASH, JAZZCASH, EASYPAISA, BANK, ONLINE_ACCOUNT, OTHER).'
    );
  }
  if (VALID_PAYMENT_METHODS.includes(upper as SalesPaymentMethod)) {
    return upper as SalesPaymentMethod;
  }
  if (fallbackAccountType) {
    return mapAccountTypeToPaymentMethod(fallbackAccountType);
  }
  return 'OTHER';
}

export function getCanonicalInvoicePaymentMethod(invoice: {
  payments?: Array<{ paymentMethod?: string; status?: string; isReversed?: boolean }>;
  status?: string;
}): string {
  const validPayments = (invoice.payments || []).filter(
    (p) =>
      !p.isReversed &&
      p.status !== 'REVERSED' &&
      p.status !== 'VOIDED' &&
      p.paymentMethod &&
      p.paymentMethod.toUpperCase() !== 'SPLIT'
  );
  if (validPayments.length === 0) {
    return 'CREDIT';
  }
  const distinctMethods = Array.from(
    new Set(validPayments.map((p) => (p.paymentMethod || '').toUpperCase()))
  );
  if (distinctMethods.length === 1) {
    return distinctMethods[0];
  }
  return 'SPLIT';
}

function validateAndNormalizeAllocation(
  pmt: PostSalePaymentInput | PaymentAllocation,
  targetBranchId: string,
  actorUser?: { id: string; role?: string }
) {
  const accountId = pmt.paymentAccountId || (pmt as PostSalePaymentInput).accountId || '';
  if (!accountId) {
    throw new Error('Payment account ID is required for every payment line.');
  }
  const acc = paymentAccountMockService.getAccountById(accountId);
  if (!acc) {
    throw new Error(`Payment account "${accountId}" not found.`);
  }
  if (acc.status !== 'ACTIVE') {
    throw new Error(`Payment account "${acc.name}" is INACTIVE and cannot receive payments.`);
  }
  if (acc.type === 'LOAD_WALLET') {
    throw new Error(
      `Account "${acc.name}" is a LOAD_WALLET service float and cannot receive retail customer payments.`
    );
  }
  if (acc.branchId !== targetBranchId) {
    throw new Error(
      `Cross-branch payment blocked: account "${acc.name}" belongs to branch ${acc.branchId}, not ${targetBranchId}.`
    );
  }
  if (actorUser?.id) {
    const authCheck = paymentAccountMockService.isUserAuthorizedForPosAccount(
      acc,
      actorUser.id,
      actorUser.role,
      targetBranchId
    );
    if (!authCheck.authorized) {
      throw new Error(authCheck.reason || `Not authorized to use payment account "${acc.name}".`);
    }
  }
  if (
    pmt.paymentMethod &&
    !paymentAccountMockService.isAccountCompatibleWithMethod(acc, pmt.paymentMethod)
  ) {
    throw new Error(
      `Incompatible payment account "${acc.name}" (${acc.type}) for payment method ${pmt.paymentMethod}.`
    );
  }

  const appliedAmount = roundMoney(
    Number(pmt.appliedAmount ?? (pmt as PostSalePaymentInput).amount ?? 0)
  );
  if (!Number.isFinite(appliedAmount) || appliedAmount <= 0) {
    throw new Error('Every payment line must have an applied amount greater than zero.');
  }

  const method = normalizePaymentMethod(
    pmt.paymentMethod ?? (pmt as PostSalePaymentInput).method,
    acc.type
  );

  let tenderedAmount = pmt.tenderedAmount;
  let changeAmount = 0;
  if (method === 'CASH' && tenderedAmount !== undefined) {
    tenderedAmount = roundMoney(Number(tenderedAmount));
    if (!Number.isFinite(tenderedAmount) || tenderedAmount < appliedAmount) {
      throw new Error(
        `Cash tendered (Rs ${tenderedAmount}) cannot be less than applied cash amount (Rs ${appliedAmount}).`
      );
    }
    changeAmount = roundMoney(tenderedAmount - appliedAmount);
  }

  return {
    acc,
    allocation: {
      paymentMethod: method,
      paymentAccountId: acc.id,
      appliedAmount,
      tenderedAmount,
      changeAmount,
      reference: pmt.reference?.trim() || undefined,
      notes: pmt.notes?.trim() || undefined,
    } as PaymentAllocation,
    method,
    appliedAmount,
    tenderedAmount,
    changeAmount,
    reference: pmt.reference?.trim() || undefined,
    notes: pmt.notes?.trim() || undefined,
  };
}

class SalesMockService {
  private isShiftOpen = false;
  private openingCash = 0;
  private processedIdempotencyKeys: Map<string, { payment: SalesPayment; invoice: SalesInvoice }> =
    new Map();
  private processedSaleIdempotencyKeys: Map<string, SalesInvoice> = new Map();

  private invoices: SalesInvoice[] = loadPersistedData<SalesInvoice[]>(
    SALES_INVOICES_KEY,
    []
  );

  private listeners: ((state?: SalesCounterState) => void)[] = [];

  constructor() {
    // Clean first-launch state; persisted invoices loaded above
  }

  _hydrateForTests(seedInvoices: SalesInvoice[]): void {
    this.processedIdempotencyKeys.clear();
    this.processedSaleIdempotencyKeys.clear();
    this.invoices = seedInvoices.map((inv) => ({ ...inv }));
    if (seedInvoices.length === 0) {
      this.notify();
      return;
    }
    try {
      inventoryDeviceMockService.updateDeviceStatus(
        'dev-sam-01',
        'SOLD',
        'POS_SALE',
        'INV-MAIN-000002',
        'Pre-loaded seed sale to Saad Khan',
        'System',
        'BR-001'
      );
    } catch {
      // safe fallback
    }
    this.listeners.forEach((l) => {
      try {
        l(this.getState());
      } catch {
        // safe
      }
    });
  }

  openShift(openingCashAmount: number): void {
    if (this.isShiftOpen) {
      throw new Error('Shift is already active');
    }
    if (openingCashAmount < 0 || Number.isNaN(openingCashAmount)) {
      throw new Error('Invalid opening cash balance');
    }

    this.isShiftOpen = true;
    this.openingCash = openingCashAmount;
    this.notify();
  }

  closeShift(): void {
    if (!this.isShiftOpen) {
      throw new Error('No active shift to close');
    }
    this.isShiftOpen = false;
    this.notify();
  }

  recordSale(amount: number): void {
    if (!this.isShiftOpen) {
      throw new Error('Cannot post sale without an active shift');
    }
    if (amount <= 0) {
      throw new Error('Sale amount must be greater than zero');
    }
    this.notify();
  }

  getState(branchId: string = 'BR-001'): SalesCounterState {
    const todayInvoices = this.invoices.filter(
      (inv) =>
        inv.status !== 'REVERSED' &&
        (branchId === 'ALL' || inv.branchId === branchId) &&
        isTodayInLocalBusinessDay(inv.createdAt)
    );
    const msSummary = moneyServiceMockService.getTodayMetrics(branchId);
    const elSummary = easyLoadMockService.getTodayMetrics(branchId);
    const expSummary = expenseMockService.getTodayMetrics(branchId);

    const totalSalesRevenue = todayInvoices.reduce((acc, inv) => acc + inv.salesRevenue, 0);

    return {
      isShiftOpen: this.isShiftOpen,
      openingCash: this.openingCash,
      todayActivity: {
        todaySales: totalSalesRevenue,
        salesInvoiceCount: todayInvoices.length,
        moneyServicesAmount: msSummary.totalServiceAmount,
        moneyServicesCount: msSummary.transactionCount,
        easyLoadAmount: elSummary.totalFaceValue,
        easyLoadCount: elSummary.transactionCount,
        expensesAmount: expSummary.totalPosted,
        expensesCount: expSummary.postedCount,
      },
    };
  }

  subscribe(listener: (state?: any) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(SALES_INVOICES_KEY, this.invoices);
    const state = this.getState();
    this.listeners.forEach((l) => {
      try {
        l(state);
      } catch {
        // safe
      }
    });
  }

  getAllInvoices(branchId = 'ALL'): SalesInvoice[] {
    if (branchId === 'ALL') {
      return [...this.invoices].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    return this.invoices
      .filter((inv) => inv.branchId === branchId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getInvoiceById(id: string): SalesInvoice | undefined {
    return this.invoices.find((inv) => inv.id === id || inv.invoiceNo === id);
  }

  getInvoicesByCustomer(customerId: string, branchId?: string): SalesInvoice[] {
    return this.invoices
      .filter(
        (inv) =>
          inv.customerId === customerId &&
          (!branchId || branchId === 'ALL' || inv.branchId === branchId)
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getPaymentById(paymentId: string): { payment: SalesPayment; invoice: SalesInvoice } | undefined {
    for (const inv of this.invoices) {
      const pmt = inv.payments.find((p) => p.paymentId === paymentId || p.id === paymentId);
      if (pmt) return { payment: pmt, invoice: inv };
    }
    return undefined;
  }

  getInvoiceOutstanding(invoiceId: string): number {
    const inv = this.getInvoiceById(invoiceId);
    if (!inv || inv.status === 'REVERSED') return 0;
    const paid = roundMoney(
      inv.payments.reduce((sum, p) => sum + (Number(p.appliedAmount ?? p.amount) || 0), 0)
    );
    const returnCreditsApplied = roundMoney(
      inv.returnCreditsApplied !== undefined
        ? inv.returnCreditsApplied
        : Math.max(0, (inv.totalReturnCredit || 0) - (inv.totalRefunded || 0))
    );
    return roundMoney(Math.max(0, inv.grandTotal - paid - returnCreditsApplied));
  }

  getInvoiceFinancialSummary(invoiceId: string) {
    const inv = this.getInvoiceById(invoiceId);
    if (!inv) return null;
    const totalPaid = roundMoney(
      inv.payments.reduce((sum, p) => sum + (Number(p.appliedAmount ?? p.amount) || 0), 0)
    );
    const totalReturnCredit = roundMoney(inv.totalReturnCredit || 0);
    const totalRefunded = roundMoney(inv.totalRefunded || 0);
    const returnCreditsApplied = roundMoney(
      inv.returnCreditsApplied !== undefined
        ? inv.returnCreditsApplied
        : Math.max(0, totalReturnCredit - totalRefunded)
    );
    const currentOutstanding = this.getInvoiceOutstanding(inv.id);
    return {
      originalGrandTotal: inv.grandTotal,
      totalPaid,
      totalReturnCredit,
      totalRefunded,
      returnCreditsApplied,
      currentOutstanding,
      currentPaymentStatus: inv.status,
    };
  }

  getCustomerOutstanding(customerId: string, branchId?: string): number {
    return customerLedgerMockService.getCustomerBalance(customerId, branchId);
  }

  getBranchCustomerReceivables(branchId: string): number {
    return customerLedgerMockService.getBranchCustomerReceivables(branchId);
  }

  getCompanyCustomerReceivables(): number {
    return customerLedgerMockService.getCompanyCustomerReceivables();
  }

  getTodayNetSales(branchId = 'ALL', referenceDate: Date | string = new Date()): number {
    const range = getLocalBusinessDayRange(referenceDate);
    return roundMoney(
      this.invoices
        .filter((inv) => {
          const matchBranch = branchId === 'ALL' || inv.branchId === branchId;
          const matchDate = isWithinLocalDayRange(inv.createdAt, range);
          const notReversed = inv.status !== 'REVERSED';
          return matchBranch && matchDate && notReversed;
        })
        .reduce((sum, inv) => sum + inv.salesRevenue, 0)
    );
  }

  /**
   * Cash/Digital Collections by payment date (initial POS payments + later Collect Payments).
   * Strictly distinct from getTodayNetSales (sale recognition date).
   */
  getTodayCollections(branchId = 'ALL', referenceDate: Date | string = new Date()): number {
    const range = getLocalBusinessDayRange(referenceDate);
    let total = 0;
    for (const inv of this.invoices) {
      if (inv.status === 'REVERSED') continue;
      for (const pmt of inv.payments) {
        const pBranch = pmt.branchId || inv.branchId;
        if (branchId !== 'ALL' && pBranch !== branchId) continue;
        const ts = pmt.collectedAt || pmt.timestamp || '';
        if (isWithinLocalDayRange(ts, range)) {
          total = roundMoney(total + (Number(pmt.appliedAmount ?? pmt.amount) || 0));
        }
      }
    }
    return total;
  }

  /**
   * Reporting-ready method collections computed strictly from individual SalesPayment rows.
   * Never inspects UI checkout mode labels (SPLIT never exists on financial payment rows).
   */
  getCollectionsByMethod(
    branchId = 'ALL',
    targetDate?: Date | string
  ): Record<SalesPaymentMethod | 'total', number> {
    const range = targetDate ? getLocalBusinessDayRange(targetDate) : null;
    const totals: Record<SalesPaymentMethod | 'total', number> = {
      CASH: 0,
      JAZZCASH: 0,
      EASYPAISA: 0,
      BANK: 0,
      ONLINE_ACCOUNT: 0,
      OTHER: 0,
      total: 0,
    };
    for (const inv of this.invoices) {
      if (inv.status === 'REVERSED') continue;
      for (const pmt of inv.payments) {
        const pBranch = pmt.branchId || inv.branchId;
        if (branchId !== 'ALL' && pBranch !== branchId) continue;
        if (range) {
          const ts = pmt.collectedAt || pmt.timestamp || '';
          if (!isWithinLocalDayRange(ts, range)) continue;
        }
        const amt = Number(pmt.appliedAmount ?? pmt.amount) || 0;
        const m = VALID_PAYMENT_METHODS.includes(pmt.paymentMethod) ? pmt.paymentMethod : 'OTHER';
        totals[m] = roundMoney(totals[m] + amt);
        totals.total = roundMoney(totals.total + amt);
      }
    }
    return totals;
  }

  getTodayInvoiceCount(branchId = 'ALL', referenceDate: Date | string = new Date()): number {
    const range = getLocalBusinessDayRange(referenceDate);
    return this.invoices.filter((inv) => {
      const matchBranch = branchId === 'ALL' || inv.branchId === branchId;
      const matchDate = isWithinLocalDayRange(inv.createdAt, range);
      return matchBranch && matchDate;
    }).length;
  }

  getTodayRetailStats(
    branchId = 'ALL',
    referenceDate: Date | string = new Date()
  ): {
    netSales: number;
    taxCollected: number;
    cogs: number;
    grossProfit: number;
    collectionsToday: number;
    invoiceCount: number;
  } {
    const range = getLocalBusinessDayRange(referenceDate);
    const validInvoices = this.invoices.filter((inv) => {
      const matchBranch = branchId === 'ALL' || inv.branchId === branchId;
      const matchDate = isWithinLocalDayRange(inv.createdAt, range);
      const notReversed = inv.status !== 'REVERSED';
      return matchBranch && matchDate && notReversed;
    });

    const netSales = roundMoney(validInvoices.reduce((sum, inv) => sum + inv.salesRevenue, 0));
    const taxCollected = 0; // Tax Management is OUT OF SCOPE (zero active sales tax)
    const cogs = roundMoney(validInvoices.reduce((sum, inv) => sum + inv.totalCOGS, 0));
    const grossProfit = roundMoney(netSales - cogs);
    const collectionsToday = this.getTodayCollections(branchId, referenceDate);

    return {
      netSales,
      taxCollected,
      cogs,
      grossProfit,
      collectionsToday,
      invoiceCount: validInvoices.length,
    };
  }

  /**
   * ATOMIC POS SALE POSTING (Supports FULL PAID, PARTIALLY_PAID, and UNPAID credit sales)
   */
  postSale(
    params: {
      branchId: string;
      branchName?: string;
      shiftId: string;
      items: CartItem[];
      customer?: { id?: string; name: string; mobile?: string };
      invoiceDiscountType?: DiscountType;
      invoiceDiscountValue?: number;
      payments?: PostSalePaymentInput[];
      notes?: string;
      user?: { id: string; fullName: string; role: string };
      createdAt?: string;
      idempotencyKey?: string;
    },
    authorUser?: { id: string; fullName: string; role: string }
  ): SalesInvoice {
    if (params.idempotencyKey) {
      const existingSale = this.processedSaleIdempotencyKeys.get(params.idempotencyKey);
      if (existingSale) {
        return existingSale;
      }
    }

    const { branchId, shiftId, items, customer, notes } = params;
    const rawPayments = params.payments || [];
    const user = params.user ||
      authorUser || { id: 'USR-SL-001', fullName: 'Counter Sales User', role: 'SALES' };

    // 0. Strict Concrete Branch & Cross-Branch Role Enforcement (branchId="ALL" prohibited)
    if (!branchId || branchId === 'ALL') {
      throw new Error(
        'A concrete branch must be resolved before posting a sale (branchId "ALL" is prohibited).'
      );
    }
    const actorRoleUpper = (user.role || '').toUpperCase();
    const actorAssignedBranch = (user as { assignedBranchId?: string | null }).assignedBranchId;
    if (
      (actorRoleUpper === 'ADMIN' || actorRoleUpper === 'SALES') &&
      actorAssignedBranch &&
      actorAssignedBranch !== branchId
    ) {
      throw new Error(
        `Cross-branch sale posting blocked: ${actorRoleUpper} assigned to ${actorAssignedBranch} cannot post in ${branchId}.`
      );
    }

    // 1. Validate Shift State (must exist, ACTIVE, same branch, assigned to actor or admin)
    if (!shiftId) {
      throw new Error('An active register shift is mandatory to post a POS sale.');
    }
    const shift = shiftMockService.getShiftById(shiftId);
    if (!shift) {
      throw new Error(`Register shift "${shiftId}" was not found.`);
    }
    if (shift.status !== 'ACTIVE') {
      throw new Error(
        `Register shift "${shift.id}" is ${shift.status}. An ACTIVE shift is required to post a sale.`
      );
    }
    if (shift.branchId !== branchId) {
      throw new Error(
        `Shift "${shift.id}" belongs to branch ${shift.branchId}, not ${branchId}.`
      );
    }
    if (!isShiftUserMatch(shift.userId, user.id, user.role)) {
      throw new Error(
        `Shift "${shift.id}" belongs to user ${shift.userName} (${shift.userId}) and cannot be posted under ${user.fullName}.`
      );
    }

    // 2. Validate Cart
    if (!items || items.length === 0) {
      throw new Error('Cart cannot be empty.');
    }

    // 3. Pre-validate all Payment allocations & Payment Accounts (before any state mutation)
    const normalizedPayments = rawPayments.map((pmt) =>
      validateAndNormalizeAllocation(pmt, branchId, params.user || authorUser)
    );

    // 4. Pre-validate cumulative stock per SKU and unique devices BEFORE previewing FIFO or mutating state
    const requestedQtyByProduct = new Map<string, number>();
    const seenDeviceIds = new Set<string>();

    for (const it of items) {
      if (it.quantity <= 0) {
        throw new Error(`Invalid quantity (${it.quantity}) for "${it.productName}".`);
      }

      if (it.selectedDeviceIds && it.selectedDeviceIds.length > 0) {
        if (it.selectedDeviceIds.length !== it.quantity) {
          throw new Error(
            `Device selection mismatch on "${it.productName}". Quantity: ${it.quantity}, Selected Devices: ${it.selectedDeviceIds.length}.`
          );
        }

        for (const devId of it.selectedDeviceIds) {
          if (seenDeviceIds.has(devId)) {
            throw new Error(`Duplicate IMEI device (${devId}) selected across cart lines.`);
          }
          seenDeviceIds.add(devId);
          const dev = inventoryDeviceMockService.getDeviceById(devId);
          if (!dev) throw new Error(`Handset device ${devId} not found.`);
          if (dev.stockStatus !== 'AVAILABLE') {
            throw new Error(`Device IMEI "${dev.imei1}" is already ${dev.stockStatus}.`);
          }
          if (dev.branchId !== branchId) {
            throw new Error(`Device IMEI "${dev.imei1}" belongs to branch ${dev.branchId}.`);
          }
        }
      }

      const nextCumulativeQty = (requestedQtyByProduct.get(it.productId) || 0) + it.quantity;
      requestedQtyByProduct.set(it.productId, nextCumulativeQty);

      const available = inventoryStockService.getAvailableQuantity(it.productId, branchId);
      if (available < nextCumulativeQty) {
        throw new Error(
          `Insufficient branch stock for "${it.productName}". Available: ${available}, Requested total: ${nextCumulativeQty}.`
        );
      }
    }

    // 5. Prepare items with exact per-device acquisition costs or FIFO layer preview
    const preparedItems: CartItem[] = items.map((it) => {
      if (it.selectedDeviceIds && it.selectedDeviceIds.length > 0) {
        const devCosts = it.selectedDeviceIds.map((devId) => {
          const dev = inventoryDeviceMockService.getDeviceById(devId);
          return dev ? dev.purchaseCostSnapshot : it.costBasisSnapshot;
        });
        const avgCost = devCosts.reduce((a, b) => a + b, 0) / (devCosts.length || 1);
        return {
          ...it,
          deviceCostSnapshots: devCosts,
          costBasisSnapshot: avgCost,
        };
      } else {
        const fifoPreview = fifoLayerService.previewConsumeFifo(
          it.productId,
          branchId,
          it.quantity
        );
        return {
          ...it,
          costBasisSnapshot: fifoPreview.unitCostWeighted,
        };
      }
    });

    // Centralized Calculation (Decision A: proportional invoice discount before tax)
    const calculatedTotals = salesCalculationService.calculateCartTotals(
      preparedItems,
      params.invoiceDiscountType || 'FIXED',
      params.invoiceDiscountValue || 0,
      normalizedPayments.map((p) => ({
        appliedAmount: p.appliedAmount,
        paymentMethod: p.method,
        tenderedAmount: p.tenderedAmount,
      }))
    );

    // 6. Validate Overpayment & Customer Receivable Rule
    if (calculatedTotals.amountPaid > calculatedTotals.grandTotal) {
      throw new Error(
        `Overpayment is not allowed. Invoice Grand Total is Rs ${calculatedTotals.grandTotal.toLocaleString()}, but applied payments total Rs ${calculatedTotals.amountPaid.toLocaleString()}.`
      );
    }

    if (calculatedTotals.outstanding > 0 && (!customer || !customer.id)) {
      throw new Error(
        `A registered customer is required for partial or unpaid credit sales. Walk-in customers must pay the full amount (Rs ${calculatedTotals.grandTotal.toLocaleString()}).`
      );
    }

    // 7. Generate Invoice Number
    const invoiceNo = invoiceNumberService.generateInvoiceNumber(branchId);
    const invoiceId = invoiceNo;
    const createdAt = params.createdAt || new Date().toISOString();

    // 8. ATOMIC SIDE-EFFECTS EXECUTION
    const lineRecords: SalesInvoiceLine[] = [];
    const paymentRecords: SalesPayment[] = [];

    // Step A: Stock movements (FIFO consumption for non-serialized, exact device cost for IMEI) and device status updates
    preparedItems.forEach((it, idx) => {
      const calcLine = calculatedTotals.calculatedLines[idx];
      const lineId = `line-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`;

      let lineConsumedLayers: ConsumedFifoLayerBreakdown[] | undefined;
      let committedUnitCost = it.costBasisSnapshot;
      let committedLineCOGS = calcLine.lineCOGS;

      if (it.selectedDeviceIds && it.selectedDeviceIds.length > 0) {
        for (const devId of it.selectedDeviceIds) {
          const dev = inventoryDeviceMockService.getDeviceById(devId)!;

          inventoryDeviceMockService.updateDeviceStatus(
            devId,
            'SOLD',
            'POS_SALE',
            invoiceNo,
            `Sold on retail invoice ${invoiceNo} to ${customer?.name || 'Walk-in'}`,
            user.fullName
          );

          stockMovementMockService.postMovement({
            productId: it.productId,
            deviceId: devId,
            branchId,
            movementType: 'POS_SALE_OUT',
            quantity: 1,
            unitCostSnapshot: dev.purchaseCostSnapshot,
            totalCostSnapshot: dev.purchaseCostSnapshot,
            salePriceSnapshot: it.unitSalePrice,
            sourceType: 'POS_SALE',
            sourceReference: invoiceNo,
            reasonCode: 'RETAIL_SALE',
            notes: `Invoice ${invoiceNo} (IMEI: ${dev.imei1})`,
            userId: user.id,
            shiftId,
          });
        }
        lineConsumedLayers = undefined;
      } else {
        const saleMov = stockMovementMockService.postMovement({
          productId: it.productId,
          branchId,
          movementType: 'POS_SALE_OUT',
          quantity: it.quantity,
          unitCostSnapshot: it.costBasisSnapshot,
          salePriceSnapshot: it.unitSalePrice,
          sourceType: 'POS_SALE',
          sourceReference: invoiceNo,
          reasonCode: 'RETAIL_SALE',
          notes: `Invoice ${invoiceNo} (${it.quantity} units)`,
          userId: user.id,
          shiftId,
        });
        lineConsumedLayers = saleMov.consumedLayers;
        committedUnitCost = saleMov.unitCostSnapshot;
        committedLineCOGS =
          saleMov.totalCostSnapshot !== undefined
            ? saleMov.totalCostSnapshot
            : calcLine.lineCOGS;
      }

      lineRecords.push({
        id: lineId,
        invoiceId,
        productId: it.productId,
        productName: it.productName,
        sku: it.sku,
        barcode: it.barcode,
        quantity: it.quantity,
        unitSalePrice: it.unitSalePrice,
        lineGross: calcLine.lineGross,
        discount: {
          discountType: it.discountType,
          discountValue: it.discountValue,
          discountAmount: calcLine.discountAmount,
        },
        lineDiscountAmount: calcLine.discountAmount,
        invoiceDiscountAllocated: calcLine.invoiceDiscountAllocated,
        lineNetBeforeTax: calcLine.lineNetBeforeTax,
        tax: {
          taxName: 'None',
          taxRate: 0,
          taxMode: 'NO_TAX',
          taxAmount: 0,
        },
        lineTax: 0,
        lineTotal: calcLine.lineTotal,
        unitCostSnapshot: committedUnitCost,
        lineCOGS: committedLineCOGS,
        consumedLayers: lineConsumedLayers,
        selectedDeviceIds: it.selectedDeviceIds,
        deviceCostSnapshots: it.deviceCostSnapshots,
        imeis: it.imeis,
        returnedQuantity: 0,
      });
    });

    const exactTotalCOGS = roundMoney(
      lineRecords.reduce((sum, l) => sum + l.lineCOGS, 0)
    );
    const exactGrossRetailProfit = roundMoney(calculatedTotals.salesRevenue - exactTotalCOGS);

    // Step B: Payment processing, Account Ledger, and Shift Balance updates
    let runningPaid = 0;
    normalizedPayments.forEach((pmt, idx) => {
      const paymentId = `PMT-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
      const receiptNo = invoiceNumberService.generateReceiptNumber(branchId);

      // Credit account balance strictly by appliedAmount (NOT tenderedAmount)
      paymentAccountMockService.updateBalance(pmt.acc.id, pmt.appliedAmount);
      const updatedAcc = paymentAccountMockService.getAccountById(pmt.acc.id)!;

      runningPaid = roundMoney(runningPaid + pmt.appliedAmount);
      const remainingAfter = roundMoney(Math.max(0, calculatedTotals.grandTotal - runningPaid));

      accountLedgerMockService.addEntry({
        accountId: pmt.acc.id,
        accountName: pmt.acc.name,
        branchId,
        timestamp: createdAt,
        type: 'POS_SALE',
        reference: invoiceNo,
        sourceType: 'POS_SALE_PAYMENT',
        sourceId: paymentId,
        moneyIn: pmt.appliedAmount,
        moneyOut: 0,
        runningBalance: updatedAcc.currentBalance,
        userId: user.id,
        userName: user.fullName,
        notes: `POS Retail Sale ${invoiceNo} (${pmt.method})${pmt.reference ? ` Ref: ${pmt.reference}` : ''}`,
      });

      // Update active shift drawer / wallet expected balances
      if (pmt.method === 'CASH') {
        shiftMockService.recordShiftFinancialEffect(shiftId, pmt.appliedAmount, 'CASH', 0);
      } else if (pmt.method === 'JAZZCASH') {
        shiftMockService.recordShiftFinancialEffect(shiftId, 0, 'JAZZCASH', pmt.appliedAmount);
      } else if (pmt.method === 'EASYPAISA') {
        shiftMockService.recordShiftFinancialEffect(shiftId, 0, 'EASYPAISA', pmt.appliedAmount);
      }

      paymentRecords.push({
        id: paymentId,
        paymentId,
        receiptNo,
        paymentSource: 'INITIAL_CHECKOUT',
        invoiceId,
        invoiceNo,
        customerId: customer?.id,
        customerName: customer?.name?.trim() || 'Walk-in Customer',
        branchId,
        shiftId,
        paymentAccountId: pmt.acc.id,
        paymentAccountName: pmt.acc.name,
        paymentMethod: pmt.method,
        appliedAmount: pmt.appliedAmount,
        amount: pmt.appliedAmount,
        tenderedAmount: pmt.tenderedAmount,
        changeAmount: pmt.changeAmount,
        reference: pmt.reference,
        notes: pmt.notes,
        actorUserId: user.id,
        actorUserName: user.fullName,
        sourceType: 'POS_SALE_PAYMENT',
        remainingOutstandingAfter: remainingAfter,
        timestamp: createdAt,
        collectedAt: createdAt,
      });
    });

    // Step C: Canonical Invoice Status (PAID | PARTIALLY_PAID | UNPAID)
    const invoiceStatus: SalesInvoiceStatus =
      calculatedTotals.outstanding === 0
        ? 'PAID'
        : calculatedTotals.amountPaid > 0
          ? 'PARTIALLY_PAID'
          : 'UNPAID';

    const newInvoice: SalesInvoice = {
      id: invoiceId,
      invoiceNo,
      branchId,
      branchName: params.branchName || shift.branchName || branchId,
      shiftId,
      customerId: customer?.id,
      customerName: customer?.name?.trim() || 'Walk-in Customer',
      customerMobile: customer?.mobile?.trim() || undefined,
      status: invoiceStatus,
      returnStatus: 'NOT_RETURNED',
      subtotal: calculatedTotals.subtotal,
      discountTotal: calculatedTotals.discountTotal,
      taxTotal: calculatedTotals.taxTotal,
      grandTotal: calculatedTotals.grandTotal,
      salesRevenue: calculatedTotals.salesRevenue,
      taxLiability: calculatedTotals.taxLiability,
      totalCOGS: exactTotalCOGS,
      grossRetailProfit: exactGrossRetailProfit,
      amountPaid: calculatedTotals.amountPaid,
      outstanding: calculatedTotals.outstanding,
      invoiceDiscountType: params.invoiceDiscountType || 'FIXED',
      invoiceDiscountValue: params.invoiceDiscountValue || 0,
      invoiceDiscountAmount: calculatedTotals.invoiceDiscountAmount,
      lines: lineRecords,
      payments: paymentRecords,
      notes: notes?.trim() || undefined,
      createdBy: user.id,
      createdByName: user.fullName,
      createdAt,
    };

    this.invoices.unshift(newInvoice);

    // Step D: Customer Ledger Posting for registered customers
    if (customer?.id) {
      customerLedgerMockService.addEntry({
        customerId: customer.id,
        customerName: customer.name?.trim() || 'Customer',
        branchId,
        entryType: 'SALE_INVOICE',
        referenceId: invoiceId,
        referenceNo: invoiceNo,
        description: `Invoice ${invoiceNo}`,
        debit: calculatedTotals.grandTotal,
        credit: 0,
        actorUserId: user.id,
        actorUserName: user.fullName,
        timestamp: createdAt,
      });

      paymentRecords.forEach((pmt) => {
        customerLedgerMockService.addEntry({
          customerId: customer.id!,
          customerName: customer.name?.trim() || 'Customer',
          branchId,
          entryType: 'PAYMENT_RECEIVED',
          referenceId: pmt.paymentId,
          referenceNo: pmt.receiptNo || invoiceNo,
          description: `POS payment (${pmt.paymentMethod}) against ${invoiceNo}`,
          debit: 0,
          credit: pmt.appliedAmount,
          actorUserId: user.id,
          actorUserName: user.fullName,
          timestamp: pmt.collectedAt,
          notes: pmt.reference,
        });
      });
    }

    if (params.idempotencyKey) {
      this.processedSaleIdempotencyKeys.set(params.idempotencyKey, newInvoice);
    }

    this.notify();
    return newInvoice;
  }

  /**
   * COLLECT LATER CUSTOMER PAYMENT AGAINST EXISTING PARTIALLY_PAID OR UNPAID INVOICE
   * - Appends an immutable SalesPayment record (sourceType: LATER_CUSTOMER_PAYMENT)
   * - Updates payment account + account ledger + shift cash/wallet (when active shift present)
   * - Posts PAYMENT_RECEIVED credit to Customer Ledger
   * - Updates invoice amountPaid, outstanding, and status WITHOUT mutating salesRevenue or prior payments
   */
  collectPayment(params: CollectPaymentParams): { payment: SalesPayment; invoice: SalesInvoice } {
    // 0. Idempotency Guard
    if (params.idempotencyKey) {
      const existing = this.processedIdempotencyKeys.get(params.idempotencyKey);
      if (existing) {
        return existing;
      }
    }

    const { invoiceId, paymentAccountId, actorUser } = params;

    // 1. Validate Invoice
    const invoice = this.invoices.find(
      (inv) => inv.id === invoiceId || inv.invoiceNo === invoiceId
    );
    if (!invoice) {
      throw new Error(`Sales invoice "${invoiceId}" was not found.`);
    }
    if (invoice.status === 'REVERSED') {
      throw new Error(`Cannot collect payment on reversed invoice "${invoice.invoiceNo}".`);
    }
    if (!invoice.customerId) {
      throw new Error(
        `Invoice "${invoice.invoiceNo}" belongs to a Walk-in Customer and does not carry receivable terms.`
      );
    }
    if (params.branchId === 'ALL') {
      throw new Error(
        'A concrete branch must be selected to collect customer payments (branchId "ALL" is prohibited).'
      );
    }
    const collectorRoleUpper = (actorUser.role || '').toUpperCase();
    if (
      (collectorRoleUpper === 'ADMIN' || collectorRoleUpper === 'SALES') &&
      actorUser.assignedBranchId &&
      invoice.branchId !== actorUser.assignedBranchId
    ) {
      throw new Error(
        `Cross-branch collection blocked: ${collectorRoleUpper} assigned to ${actorUser.assignedBranchId} cannot collect for ${invoice.branchId}.`
      );
    }
    if (params.branchId && params.branchId !== 'ALL' && invoice.branchId !== params.branchId) {
      throw new Error(
        `Cross-branch collection blocked: invoice "${invoice.invoiceNo}" belongs to branch ${invoice.branchId}.`
      );
    }

    const currentOutstanding = this.getInvoiceOutstanding(invoice.id);
    if (currentOutstanding <= 0) {
      throw new Error(`Invoice "${invoice.invoiceNo}" is already fully paid (Rs 0 outstanding).`);
    }

    // 3. Validate Payment Account, Allocation & Overpayment Block
    const normalizedAlloc = validateAndNormalizeAllocation(
      {
        paymentAccountId,
        paymentMethod: params.paymentMethod,
        appliedAmount: params.appliedAmount,
        tenderedAmount: params.tenderedAmount,
        reference: params.reference,
        notes: params.notes,
      },
      invoice.branchId,
      actorUser
    );
    const { acc, method, appliedAmount, tenderedAmount, changeAmount } = normalizedAlloc;
    if (appliedAmount > currentOutstanding) {
      throw new Error(
        `Overpayment blocked: received amount (Rs ${appliedAmount.toLocaleString()}) exceeds remaining invoice balance (Rs ${currentOutstanding.toLocaleString()}).`
      );
    }

    // 5. Validate Active Shift when CASH or SALES counter user collects payment
    let activeShift = params.shiftId
      ? shiftMockService.getShiftById(params.shiftId)
      : shiftMockService.getActiveShiftForUser(actorUser.id);

    if (activeShift && (activeShift.status !== 'ACTIVE' || activeShift.branchId !== invoice.branchId)) {
      activeShift = undefined;
    }

    const isSalesActor = (actorUser.role || '').toUpperCase() === 'SALES';
    if ((method === 'CASH' || isSalesActor) && !activeShift) {
      throw new Error(
        `An ACTIVE shift in branch ${invoice.branchId} is required to collect ${method === 'CASH' ? 'cash' : 'counter'} payments.`
      );
    }

    // 6. Execute Immutable Payment Posting
    const timestamp = params.collectedAt || new Date().toISOString();
    const paymentId = `PMT-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const receiptNo = invoiceNumberService.generateReceiptNumber(invoice.branchId);
    const remainingOutstandingAfter = roundMoney(Math.max(0, currentOutstanding - appliedAmount));

    // A. Credit Payment Account Balance strictly by appliedAmount
    paymentAccountMockService.updateBalance(acc.id, appliedAmount);
    const updatedAcc = paymentAccountMockService.getAccountById(acc.id)!;

    // B. Account Ledger Entry (type: CUSTOMER_PAYMENT)
    accountLedgerMockService.addEntry({
      accountId: acc.id,
      accountName: acc.name,
      branchId: invoice.branchId,
      timestamp,
      type: 'CUSTOMER_PAYMENT',
      reference: receiptNo,
      sourceType: 'LATER_CUSTOMER_PAYMENT',
      sourceId: paymentId,
      moneyIn: appliedAmount,
      moneyOut: 0,
      runningBalance: updatedAcc.currentBalance,
      userId: actorUser.id,
      userName: actorUser.fullName,
      notes: `Customer payment received for ${invoice.invoiceNo} (${method})${params.reference ? ` Ref: ${params.reference}` : ''}`,
    });

    // C. Update Shift Balance if collected into Cash Drawer or Active Shift Wallet
    if (activeShift) {
      if (method === 'CASH') {
        shiftMockService.recordShiftFinancialEffect(activeShift.id, appliedAmount, 'CASH', 0);
      } else if (method === 'JAZZCASH') {
        shiftMockService.recordShiftFinancialEffect(activeShift.id, 0, 'JAZZCASH', appliedAmount);
      } else if (method === 'EASYPAISA') {
        shiftMockService.recordShiftFinancialEffect(activeShift.id, 0, 'EASYPAISA', appliedAmount);
      }
    }

    // D. Append immutable SalesPayment record (DO NOT mutate salesRevenue, taxLiability, or prior payments)
    const newPayment: SalesPayment = {
      id: paymentId,
      paymentId,
      receiptNo,
      paymentSource: 'LATER_COLLECTION',
      invoiceId: invoice.id,
      invoiceNo: invoice.invoiceNo,
      customerId: invoice.customerId,
      customerName: invoice.customerName,
      branchId: invoice.branchId,
      shiftId: activeShift?.id,
      paymentAccountId: acc.id,
      paymentAccountName: acc.name,
      paymentMethod: method,
      appliedAmount,
      amount: appliedAmount,
      tenderedAmount,
      changeAmount,
      reference: params.reference?.trim() || undefined,
      notes: params.notes?.trim() || undefined,
      actorUserId: actorUser.id,
      actorUserName: actorUser.fullName,
      sourceType: 'LATER_CUSTOMER_PAYMENT',
      remainingOutstandingAfter,
      timestamp,
      collectedAt: timestamp,
      idempotencyKey: params.idempotencyKey,
    };

    invoice.payments = [...invoice.payments, newPayment];
    invoice.amountPaid = roundMoney(invoice.amountPaid + appliedAmount);
    invoice.outstanding = remainingOutstandingAfter;
    invoice.status = remainingOutstandingAfter === 0 ? 'PAID' : 'PARTIALLY_PAID';
    invoice.updatedAt = timestamp;

    // E. Post PAYMENT_RECEIVED Credit to Customer Ledger
    customerLedgerMockService.addEntry({
      customerId: invoice.customerId,
      customerName: invoice.customerName,
      branchId: invoice.branchId,
      entryType: 'PAYMENT_RECEIVED',
      referenceId: paymentId,
      referenceNo: receiptNo,
      description: `Later payment (${method}) for ${invoice.invoiceNo}`,
      debit: 0,
      credit: appliedAmount,
      actorUserId: actorUser.id,
      actorUserName: actorUser.fullName,
      timestamp,
      notes: params.notes?.trim() || params.reference?.trim() || undefined,
    });

    const result = { payment: newPayment, invoice };
    if (params.idempotencyKey) {
      this.processedIdempotencyKeys.set(params.idempotencyKey, result);
    }

    this.notify();
    return result;
  }

  /**
   * Preview Mode B — Pay Total Customer Balance (Oldest Outstanding Invoice Allocation).
   * Strictly allocates oldest open invoice first (`createdAt ASC`), never newest-first.
   */
  previewTotalBalanceAllocation(
    customerId: string,
    branchId: string,
    totalPaidAmount: number
  ): {
    allocations: CustomerBalanceAllocationPlanRow[];
    totalOpenOutstanding: number;
    totalAllocated: number;
    excessAdvance: number;
  } {
    const openInvoices = this.invoices
      .filter(
        (inv) =>
          inv.status !== 'REVERSED' &&
          inv.customerId === customerId &&
          (!branchId || branchId === 'ALL' || inv.branchId === branchId) &&
          this.getInvoiceOutstanding(inv.id) > 0
      )
      .sort((a, b) => {
        const tDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        return tDiff !== 0 ? tDiff : a.id.localeCompare(b.id);
      });

    let remainingPayment = Math.max(0, roundMoney(totalPaidAmount));
    let totalOpenOutstanding = 0;
    let totalAllocated = 0;

    const allocations: CustomerBalanceAllocationPlanRow[] = openInvoices.map((inv) => {
      const openBal = this.getInvoiceOutstanding(inv.id);
      totalOpenOutstanding = roundMoney(totalOpenOutstanding + openBal);
      const alloc = roundMoney(Math.min(openBal, remainingPayment));
      remainingPayment = roundMoney(remainingPayment - alloc);
      totalAllocated = roundMoney(totalAllocated + alloc);
      return {
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNo,
        createdAt: inv.createdAt,
        outstandingBefore: openBal,
        allocatedAmount: alloc,
        remainingAfter: roundMoney(Math.max(0, openBal - alloc)),
      };
    });

    return {
      allocations,
      totalOpenOutstanding,
      totalAllocated,
      excessAdvance: roundMoney(Math.max(0, remainingPayment)),
    };
  }

  /**
   * Mode B Collection — Pay Total Customer Balance (Oldest Outstanding Invoice Allocation).
   * - Creates separate immutable SalesPayment transactions per allocated invoice.
   * - Excess over total outstanding: blocked unless `allowExcessAsAdvance = true`, in which
   *   case confirmed excess posts explicitly as CUSTOMER_ADVANCE in Customer Ledger.
   * - Generates ZERO new sales revenue, COGS, or retail profit.
   */
  collectCustomerBalance(params: CollectCustomerBalanceParams): {
    allocations: { payment: SalesPayment; invoice: SalesInvoice }[];
    advanceRecorded: number;
    totalCollected: number;
    remainingCustomerBalance: number;
  } {
    const { customerId, branchId, paymentAccountId, actorUser } = params;

    if (!customerId) {
      throw new Error('A registered customer is required for customer balance collection.');
    }
    if (!branchId || branchId === 'ALL') {
      throw new Error(
        'A concrete branch must be selected for customer balance collection (branchId "ALL" is prohibited).'
      );
    }
    const actorRoleUpper = (actorUser.role || '').toUpperCase();
    if (
      (actorRoleUpper === 'ADMIN' || actorRoleUpper === 'SALES') &&
      actorUser.assignedBranchId &&
      actorUser.assignedBranchId !== branchId
    ) {
      throw new Error(
        `Cross-branch collection blocked: ${actorRoleUpper} assigned to ${actorUser.assignedBranchId} cannot collect for ${branchId}.`
      );
    }

    const totalPaid = roundMoney(params.totalPaidAmount);
    if (!Number.isFinite(totalPaid) || totalPaid <= 0) {
      throw new Error('Total customer payment amount must be greater than zero.');
    }

    const normalizedAcc = validateAndNormalizeAllocation(
      {
        paymentAccountId,
        paymentMethod: params.paymentMethod,
        appliedAmount: totalPaid,
        tenderedAmount: params.tenderedAmount,
        reference: params.reference,
        notes: params.notes,
      },
      branchId,
      actorUser
    );

    const plan = this.previewTotalBalanceAllocation(customerId, branchId, totalPaid);

    if (plan.excessAdvance > 0 && !params.allowExcessAsAdvance) {
      throw new Error(
        `Excess payment blocked: amount Rs ${totalPaid.toLocaleString()} exceeds total open invoice balance (Rs ${plan.totalOpenOutstanding.toLocaleString()}). Confirm recording excess as Customer Advance or reduce payment.`
      );
    }

    const timestamp = params.collectedAt || new Date().toISOString();
    const allocations: { payment: SalesPayment; invoice: SalesInvoice }[] = [];

    for (const row of plan.allocations) {
      if (row.allocatedAmount <= 0) continue;
      const res = this.collectPayment({
        invoiceId: row.invoiceId,
        paymentAccountId: normalizedAcc.acc.id,
        paymentMethod: normalizedAcc.method,
        appliedAmount: row.allocatedAmount,
        reference: params.reference,
        notes: params.notes,
        shiftId: params.shiftId,
        branchId,
        actorUser,
        collectedAt: timestamp,
      });
      allocations.push(res);
    }

    if (plan.excessAdvance > 0 && params.allowExcessAsAdvance) {
      const advId = `ADV-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
      const advReceiptNo = invoiceNumberService.generateReceiptNumber(branchId);
      const sampleInv = this.invoices.find(
        (i) => i.customerId === customerId && i.branchId === branchId
      );
      const resolvedCustomerName = sampleInv?.customerName || 'Registered Customer';

      paymentAccountMockService.updateBalance(normalizedAcc.acc.id, plan.excessAdvance);
      const updatedAcc = paymentAccountMockService.getAccountById(normalizedAcc.acc.id)!;

      accountLedgerMockService.addEntry({
        accountId: normalizedAcc.acc.id,
        accountName: normalizedAcc.acc.name,
        branchId,
        timestamp,
        type: 'CUSTOMER_PAYMENT',
        reference: advReceiptNo,
        sourceType: 'CUSTOMER_ADVANCE',
        sourceId: advId,
        moneyIn: plan.excessAdvance,
        moneyOut: 0,
        runningBalance: updatedAcc.currentBalance,
        userId: actorUser.id,
        userName: actorUser.fullName,
        notes: `Confirmed customer advance (${normalizedAcc.method})${params.reference ? ` Ref: ${params.reference}` : ''}`,
      });

      let activeShift = params.shiftId
        ? shiftMockService.getShiftById(params.shiftId)
        : shiftMockService.getActiveShiftForUser(actorUser.id);
      if (activeShift && (activeShift.status !== 'ACTIVE' || activeShift.branchId !== branchId)) {
        activeShift = undefined;
      }
      if (activeShift) {
        if (normalizedAcc.method === 'CASH') {
          shiftMockService.recordShiftFinancialEffect(activeShift.id, plan.excessAdvance, 'CASH', 0);
        } else if (normalizedAcc.method === 'JAZZCASH') {
          shiftMockService.recordShiftFinancialEffect(activeShift.id, 0, 'JAZZCASH', plan.excessAdvance);
        } else if (normalizedAcc.method === 'EASYPAISA') {
          shiftMockService.recordShiftFinancialEffect(activeShift.id, 0, 'EASYPAISA', plan.excessAdvance);
        }
      }

      customerLedgerMockService.recordCustomerAdvance({
        customerId,
        customerName: resolvedCustomerName,
        branchId,
        amount: plan.excessAdvance,
        referenceId: advId,
        referenceNo: advReceiptNo,
        actorUserId: actorUser.id,
        actorUserName: actorUser.fullName,
        timestamp,
        notes: params.notes || 'Confirmed excess payment held as Customer Advance',
      });
    }

    const remainingCustomerBalance = customerLedgerMockService.getCustomerBalance(customerId, branchId);
    this.notify();

    return {
      allocations,
      advanceRecorded: plan.excessAdvance,
      totalCollected: totalPaid,
      remainingCustomerBalance,
    };
  }

  updateInvoiceReturnStatus(
    invoiceId: string,
    returnStatus: 'NOT_RETURNED' | 'PARTIALLY_RETURNED' | 'FULLY_RETURNED',
    returnedLines: {
      invoiceLineId?: string;
      productId: string;
      quantity: number;
      deviceIds?: string[];
    }[],
    financialUpdate?: {
      returnCredit: number;
      outstandingReduction: number;
      refundDue: number;
    }
  ) {
    const inv = this.invoices.find((i) => i.id === invoiceId);
    if (!inv) return;

    returnedLines.forEach((retLine) => {
      const line = retLine.invoiceLineId
        ? inv.lines.find((l) => l.id === retLine.invoiceLineId)
        : inv.lines.find((l) => l.productId === retLine.productId);
      if (line) {
        line.returnedQuantity = (line.returnedQuantity || 0) + retLine.quantity;
        if (retLine.deviceIds && retLine.deviceIds.length > 0) {
          const prevSet = new Set(line.returnedDeviceIds || []);
          retLine.deviceIds.forEach((id) => prevSet.add(id));
          line.returnedDeviceIds = Array.from(prevSet);
        }
      }
    });

    const allFullyReturned = inv.lines.every(
      (l) => (l.returnedQuantity || 0) + (l.reversedQuantity || 0) >= l.quantity
    );
    inv.returnStatus = allFullyReturned ? 'FULLY_RETURNED' : returnStatus;

    if (financialUpdate) {
      inv.totalReturnCredit = roundMoney(
        (inv.totalReturnCredit || 0) + financialUpdate.returnCredit
      );
      inv.totalRefunded = roundMoney((inv.totalRefunded || 0) + financialUpdate.refundDue);
      inv.returnCreditsApplied = roundMoney(
        (inv.returnCreditsApplied || 0) + financialUpdate.outstandingReduction
      );
    }

    const updatedOutstanding = this.getInvoiceOutstanding(inv.id);
    inv.outstanding = updatedOutstanding;
    if (inv.status !== 'REVERSED') {
      const paid = roundMoney(
        inv.payments.reduce((sum, p) => sum + (Number(p.appliedAmount ?? p.amount) || 0), 0)
      );
      inv.status =
        updatedOutstanding === 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
    }
    inv.updatedAt = new Date().toISOString();

    this.notify();
  }

  markInvoiceReversed(
    invoiceId: string,
    reason: string,
    authorName: string,
    reversalDetails?: {
      remainingReversibleValue?: number;
      reversibleNetSales?: number;
      reversibleTax?: number;
      reversibleCOGS?: number;
      refundDue?: number;
      reversedLines?: { invoiceLineId: string; quantity: number; deviceIds?: string[] }[];
    }
  ) {
    const inv = this.invoices.find((i) => i.id === invoiceId);
    if (!inv) return;

    if (reversalDetails?.reversedLines) {
      reversalDetails.reversedLines.forEach((rl) => {
        const line = inv.lines.find((l) => l.id === rl.invoiceLineId);
        if (line) {
          line.reversedQuantity = (line.reversedQuantity || 0) + rl.quantity;
          if (rl.deviceIds && rl.deviceIds.length > 0) {
            const prevSet = new Set(line.reversedDeviceIds || []);
            rl.deviceIds.forEach((id) => prevSet.add(id));
            line.reversedDeviceIds = Array.from(prevSet);
          }
        }
      });
    } else {
      inv.lines.forEach((l) => {
        const remaining = Math.max(0, l.quantity - (l.returnedQuantity || 0));
        l.reversedQuantity = remaining;
      });
    }

    if (reversalDetails) {
      inv.reversedAmount = roundMoney(
        (inv.reversedAmount || 0) + (reversalDetails.remainingReversibleValue || 0)
      );
      inv.reversedNetSales = roundMoney(
        (inv.reversedNetSales || 0) + (reversalDetails.reversibleNetSales || 0)
      );
      inv.reversedTax = roundMoney(
        (inv.reversedTax || 0) + (reversalDetails.reversibleTax || 0)
      );
      inv.reversedCOGS = roundMoney(
        (inv.reversedCOGS || 0) + (reversalDetails.reversibleCOGS || 0)
      );
      if (reversalDetails.refundDue) {
        inv.totalRefunded = roundMoney((inv.totalRefunded || 0) + reversalDetails.refundDue);
      }
    }

    inv.status = 'REVERSED';
    inv.outstanding = 0;
    inv.reversalReason = reason;
    inv.reversedAt = new Date().toISOString();
    inv.reversedBy = authorName;
    inv.updatedAt = new Date().toISOString();

    this.notify();
  }
}

export const salesMockService = new SalesMockService();

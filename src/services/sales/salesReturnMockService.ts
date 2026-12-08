/**
 * Sales Return & Refund Mock Service (Accounting & Reporting V2 Batch 2C)
 * Laghari Communication Management System
 *
 * Rules:
 * 1. Line Identity: Returns resolve exact invoiceLineId (+ productId fallback when unambiguous).
 * 2. Returnable Qty = Sold Qty - Previously Returned Qty - Previously Reversed Qty.
 * 3. Serialized IMEIs: exact sold device from that line, not already returned/reversed, restored only once.
 * 4. Customer Outstanding-First Rule:
 *    Outstanding Reduction = min(O, RV); Refund Due = RV - Outstanding Reduction; New Outstanding = O - Outstanding Reduction.
 * 5. Customer Ledger: RETURN_CREDIT (credit RV) + REFUND_PAID (debit Refund Due if > 0).
 * 6. Stock & Costing:
 *    - RETURN_TO_STOCK restores historical consumed FIFO layers / exact IMEI purchaseCostSnapshot.
 *    - DAMAGED_RETURN marks IMEI DAMAGED & records historical damagedWriteOffCost without restoring sellable FIFO.
 * 7. Atomic Validation & Idempotency: zero partial mutations on validation failure; duplicate idempotencyKey blocked.
 */

import {
  SalesReturn,
  SalesReturnCondition,
  SalesRefundMethod,
  SalesReturnItem,
  SalesPaymentMethod,
  SalesRefundAllocation,
  VoidReasonType,
  VoidStockDispositionSummary,
} from '../../types/sales';
import { salesMockService } from './salesMockService';
import {
  salesReturnCalculationService,
  resolveInvoiceLine,
} from './salesReturnCalculationService';
import { invoiceNumberService } from './invoiceNumberService';
import { fifoLayerService } from '../inventory/fifoLayerService';
import type { ConsumedFifoLayerBreakdown } from '../../types/inventory';
import { stockMovementMockService } from '../inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../inventory/inventoryDeviceMockService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { productMockService } from '../inventory/productMockService';
import { userMockService } from '../user/userMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const SALES_RETURNS_STORAGE_KEY = 'lc_store_sales_returns';
export const MIN_VOID_NARRATION_LENGTH = 8;

function inferVoidReasonType(reason: string, explicitType?: VoidReasonType): VoidReasonType {
  if (explicitType) return explicitType;
  const r = reason.toLowerCase();
  if (r.includes('duplicate')) return 'DUPLICATE_SALE';
  if (r.includes('wrong') || r.includes('mistake') || r.includes('error')) return 'WRONG_ENTRY';
  return 'CUSTOMER_PRODUCT_RETURN';
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function mapAccountTypeToPaymentMethod(accType: string): SalesPaymentMethod {
  switch (accType) {
    case 'PHYSICAL_CASH':
      return 'CASH';
    case 'BANK':
      return 'BANK';
    case 'JAZZCASH':
      return 'JAZZCASH';
    case 'EASYPAISA':
      return 'EASYPAISA';
    case 'ONLINE':
      return 'ONLINE_ACCOUNT';
    default:
      return 'OTHER';
  }
}

export interface SalesReturnLineInput {
  invoiceLineId?: string;
  productId: string;
  quantity: number;
  condition: SalesReturnCondition;
  deviceIds?: string[];
}

export interface RefundPayoutInput {
  paymentAccountId: string;
  amount: number;
}

class SalesReturnMockService {
  private returns: SalesReturn[] = loadPersistedData<SalesReturn[]>(
    SALES_RETURNS_STORAGE_KEY,
    []
  );
  private processedIdempotencyKeys: Map<string, SalesReturn> = new Map();
  private listeners: (() => void)[] = [];

  _hydrateForTests(seedReturns: SalesReturn[] = []): void {
    this.processedIdempotencyKeys.clear();
    this.returns = seedReturns.map((r) => ({ ...r }));
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(SALES_RETURNS_STORAGE_KEY, this.returns);
    this.listeners.forEach((l) => l());
  }

  getAllReturns(branchId = 'ALL'): SalesReturn[] {
    if (branchId === 'ALL') {
      return [...this.returns].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    return this.returns
      .filter((r) => r.branchId === branchId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getReturnsByInvoice(invoiceId: string): SalesReturn[] {
    return this.returns
      .filter((r) => r.invoiceId === invoiceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getReturnById(id: string): SalesReturn | undefined {
    return this.returns.find((r) => r.id === id || r.returnNo === id);
  }

  /**
   * ATOMIC CUSTOMER VOID SALE & REFUND POSTING (Unified Sale Void / Return Workflow)
   */
  postReturn(params: {
    invoiceId: string;
    items: SalesReturnLineInput[];
    refundMethod?: SalesRefundMethod;
    refundAccountId?: string;
    refundAllocations?: RefundPayoutInput[];
    reason: string;
    voidReasonType?: VoidReasonType;
    operationalBranchId?: string;
    notes?: string;
    idempotencyKey?: string;
    user: { id: string; fullName: string; role: string; branchId?: string };
  }): SalesReturn {
    const {
      invoiceId,
      items,
      refundMethod = 'CASH',
      refundAccountId,
      refundAllocations,
      reason,
      voidReasonType: explicitVoidReasonType,
      operationalBranchId,
      notes,
      idempotencyKey,
      user,
    } = params;

    // 0. Idempotency / duplicate guard
    if (idempotencyKey && this.processedIdempotencyKeys.has(idempotencyKey)) {
      throw new Error(
        `Duplicate void submission blocked for idempotency key "${idempotencyKey}".`
      );
    }

    if (!user || !user.id || !user.fullName) {
      throw new Error('Authorized logged-in actor identity is required to void a sale.');
    }

    const invoice = salesMockService.getInvoiceById(invoiceId);
    if (!invoice) throw new Error('Original sales invoice not found.');
    if (invoice.status === 'REVERSED') {
      throw new Error('Cannot void an invoice that has already been reversed.');
    }

    // Role & Branch Scope Enforcement
    const roleUpper = (user.role || '').toUpperCase();
    const userRecord = userMockService.getUserById(user.id);
    const assignedBranch =
      user.branchId && user.branchId !== 'ALL'
        ? user.branchId
        : userRecord?.assignedBranchId || undefined;

    if (roleUpper === 'SUPER_ADMIN') {
      if (operationalBranchId === 'ALL') {
        throw new Error(
          'Super Admin must select a concrete branch before posting an operational Void Sale (ALL scope is read-only).'
        );
      }
      if (operationalBranchId && operationalBranchId !== invoice.branchId) {
        throw new Error(
          `Branch mismatch: selected operational branch "${operationalBranchId}" does not match invoice branch "${invoice.branchId}".`
        );
      }
    } else if (assignedBranch && assignedBranch !== 'ALL' && assignedBranch !== invoice.branchId) {
      throw new Error(
        `Cross-branch Void blocked: ${roleUpper || 'User'} assigned to branch ${assignedBranch} cannot void invoice in branch ${invoice.branchId}.`
      );
    }

    const trimmedReason = (reason || '').trim();
    if (!trimmedReason) {
      throw new Error('Mandatory Void narration / reason is required.');
    }
    if (trimmedReason.length < MIN_VOID_NARRATION_LENGTH) {
      throw new Error(
        `Narration must be at least ${MIN_VOID_NARRATION_LENGTH} characters to explain the void clearly.`
      );
    }
    if (!items || items.length === 0) {
      throw new Error('At least one eligible item must be selected to void.');
    }
    const resolvedVoidReasonType = inferVoidReasonType(trimmedReason, explicitVoidReasonType);

    // Never allow SPLIT as refund method
    if ((refundMethod as string).toUpperCase() === 'SPLIT') {
      throw new Error(
        'SPLIT is not allowed as a stored paymentMethod; provide individual refundAllocations per account.'
      );
    }

    // 1. Validate every requested line, quantity, and IMEI BEFORE ANY mutation
    const seenLineIds = new Set<string>();
    const seenDeviceIds = new Set<string>();

    const resolvedItems = items.map((it) => {
      if (!it.invoiceLineId) {
        const productLines = invoice.lines.filter((l) => l.productId === it.productId);
        if (productLines.length > 1) {
          throw new Error(
            `Invoice ${invoice.invoiceNo} contains multiple lines for product ${it.productId}. Exact invoiceLineId is required.`
          );
        }
      }
      const line = resolveInvoiceLine(invoice, it);
      if (!line) {
        throw new Error(
          `Invoice line not found on ${invoice.invoiceNo} for product "${it.productId}".`
        );
      }
      if (seenLineIds.has(line.id)) {
        throw new Error(`Duplicate invoiceLineId "${line.id}" in return request.`);
      }
      seenLineIds.add(line.id);

      if (!Number.isFinite(it.quantity) || it.quantity <= 0) {
        throw new Error(`Return quantity for "${line.productName}" must be greater than zero.`);
      }

      const maxEligible =
        line.quantity - (line.returnedQuantity || 0) - (line.reversedQuantity || 0);
      if (it.quantity > maxEligible) {
        throw new Error(
          `Return quantity (${it.quantity}) exceeds remaining returnable quantity (${maxEligible}) for "${line.productName}".`
        );
      }

      const prod = productMockService.getProductById(line.productId);
      const isSerialized =
        Boolean(prod?.imeiTracking) ||
        Boolean(line.selectedDeviceIds && line.selectedDeviceIds.length > 0);

      if (isSerialized) {
        if (!it.deviceIds || it.deviceIds.length !== it.quantity) {
          throw new Error(
            `Exact IMEI device selection (${it.quantity} required) is mandatory for "${line.productName}".`
          );
        }
        for (const devId of it.deviceIds) {
          if (seenDeviceIds.has(devId)) {
            throw new Error(`Duplicate IMEI device "${devId}" selected in return.`);
          }
          seenDeviceIds.add(devId);

          const dev = inventoryDeviceMockService.getDeviceById(devId);
          if (!dev) {
            throw new Error(`Device "${devId}" was not found.`);
          }
          if (!line.selectedDeviceIds?.includes(devId)) {
            throw new Error(
              `Device IMEI ${dev.imei1} does not belong to invoice line "${line.id}" on ${invoice.invoiceNo}.`
            );
          }
          if (line.returnedDeviceIds?.includes(devId) || line.reversedDeviceIds?.includes(devId)) {
            throw new Error(`Device IMEI ${dev.imei1} was already returned or reversed.`);
          }
          if (dev.stockStatus !== 'SOLD') {
            throw new Error(
              `Device IMEI ${dev.imei1} cannot be returned because its status is ${dev.stockStatus} (must be SOLD).`
            );
          }
          if (dev.branchId !== invoice.branchId) {
            throw new Error(
              `Branch mismatch: Device IMEI ${dev.imei1} belongs to branch ${dev.branchId}, not ${invoice.branchId}.`
            );
          }
        }
      }

      return { input: it, line, isSerialized };
    });

    // 2. Calculate Historical Snapshots & Customer Outstanding-First Rule
    const totals = salesReturnCalculationService.calculateReturnTotals(
      invoice,
      resolvedItems.map((r) => ({
        invoiceLineId: r.line.id,
        productId: r.line.productId,
        returnQuantity: r.input.quantity,
        deviceIds: r.input.deviceIds,
      }))
    );

    if (totals.totalReturnValue <= 0) {
      throw new Error('Total return value must be greater than zero.');
    }

    const { totalReturnValue, outstandingBefore, outstandingReduction, refundDue, outstandingAfter } =
      totals;

    // 3. Validate Refund Account(s) ONLY & STRICTLY if Refund Due > 0
    const validatedAllocations: {
      acc: NonNullable<ReturnType<typeof paymentAccountMockService.getAccountById>>;
      amount: number;
      method: SalesPaymentMethod;
    }[] = [];

    if (refundDue > 0) {
      const requestedPayouts: RefundPayoutInput[] =
        refundAllocations && refundAllocations.length > 0
          ? refundAllocations
          : refundAccountId
            ? [{ paymentAccountId: refundAccountId, amount: refundDue }]
            : [];

      if (requestedPayouts.length === 0) {
        throw new Error(
          `Refund payout of Rs ${refundDue.toLocaleString()} requires an explicit active refund account in branch ${invoice.branchId}.`
        );
      }

      let payoutSum = 0;
      const seenAccs = new Map<string, number>();
      for (const p of requestedPayouts) {
        const amt = roundMoney(p.amount);
        if (amt <= 0) {
          throw new Error('Refund payout allocation amount must be greater than zero.');
        }
        const acc = paymentAccountMockService.getAccountById(p.paymentAccountId);
        if (!acc) {
          throw new Error(`Refund payment account "${p.paymentAccountId}" not found.`);
        }
        if (acc.status !== 'ACTIVE') {
          throw new Error(`Selected refund account "${acc.name}" is inactive.`);
        }
        if (acc.branchId !== invoice.branchId) {
          throw new Error(
            `Cross-branch refund blocked: account "${acc.name}" belongs to branch ${acc.branchId}, not invoice branch ${invoice.branchId}.`
          );
        }
        if (acc.type === 'LOAD_WALLET') {
          throw new Error(
            `LOAD_WALLET float account "${acc.name}" cannot be used for retail customer refunds.`
          );
        }
        const combinedForAcc = roundMoney((seenAccs.get(acc.id) || 0) + amt);
        seenAccs.set(acc.id, combinedForAcc);
        if (acc.currentBalance < combinedForAcc && !acc.allowNegativeBalance) {
          throw new Error(
            `Insufficient funds in ${acc.name}. Available: Rs ${acc.currentBalance.toLocaleString()}, refund requires: Rs ${combinedForAcc.toLocaleString()}.`
          );
        }
        payoutSum = roundMoney(payoutSum + amt);
        validatedAllocations.push({
          acc,
          amount: amt,
          method: mapAccountTypeToPaymentMethod(acc.type),
        });
      }

      if (Math.abs(payoutSum - refundDue) > 0.01) {
        throw new Error(
          `Refund allocation sum (Rs ${payoutSum.toLocaleString()}) must equal exact Refund Due (Rs ${refundDue.toLocaleString()}).`
        );
      }
    }

    // Generate unique deterministic returnNo
    let returnNo = invoiceNumberService.generateReturnNumber(invoice.branchId);
    let collisionGuard = 0;
    while (this.returns.some((r) => r.returnNo === returnNo || r.id === returnNo)) {
      collisionGuard += 1;
      returnNo = `${invoiceNumberService.generateReturnNumber(invoice.branchId)}-${collisionGuard}`;
    }
    const createdAt = new Date().toISOString();

    const returnItemsRecord: SalesReturnItem[] = [];
    let totalDamagedWriteOffCost = 0;

    // 4. ATOMIC EXECUTION (after 100% validation passed):
    // A. Stock movements, FIFO historical restoration, and serialized device status updates
    for (const resolved of resolvedItems) {
      const { input: it, line } = resolved;
      const calc = totals.itemCalculations.find((c) => c.invoiceLineId === line.id)!;
      const deviceImeis: string[] = [];
      let returnAllocatedLayers: ConsumedFifoLayerBreakdown[] | undefined;
      let damagedWriteOffCost = 0;

      if (it.deviceIds && it.deviceIds.length > 0) {
        for (const devId of it.deviceIds) {
          const dev = inventoryDeviceMockService.getDeviceById(devId)!;
          deviceImeis.push(dev.imei1);

          const nextStatus = it.condition === 'RETURN_TO_STOCK' ? 'AVAILABLE' : 'DAMAGED';
          inventoryDeviceMockService.updateDeviceStatus(
            devId,
            nextStatus,
            'CUSTOMER_RETURN_IN',
            returnNo,
            `Customer return on ${returnNo} (${reason.trim()})`,
            user.fullName,
            invoice.branchId
          );

          if (it.condition === 'RETURN_TO_STOCK') {
            stockMovementMockService.postMovement({
              productId: line.productId,
              deviceId: devId,
              branchId: invoice.branchId,
              movementType: 'CUSTOMER_RETURN_IN',
              quantity: 1,
              unitCostSnapshot: dev.purchaseCostSnapshot,
              totalCostSnapshot: dev.purchaseCostSnapshot,
              salePriceSnapshot: line.unitSalePrice,
              sourceType: 'CUSTOMER_RETURN',
              sourceReference: returnNo,
              reasonCode: 'CUSTOMER_RETURN',
              notes: `Return ${returnNo} (IMEI: ${dev.imei1}) - ${reason.trim()}`,
              userId: user.id,
              createdAt,
            });
          } else {
            damagedWriteOffCost = roundMoney(damagedWriteOffCost + dev.purchaseCostSnapshot);
          }
        }
      } else {
        // Non-serialized item: preserve historical sale FIFO layers
        returnAllocatedLayers =
          line.consumedLayers && line.consumedLayers.length > 0
            ? fifoLayerService.allocateReturnLayers(
                line.consumedLayers,
                it.quantity,
                line.returnedQuantity || 0
              )
            : undefined;
        const historicalReturnTotalCost = returnAllocatedLayers
          ? roundMoney(returnAllocatedLayers.reduce((sum, l) => sum + l.totalCost, 0))
          : calc.cogsReversal;
        const historicalUnitCost =
          it.quantity > 0
            ? roundMoney(historicalReturnTotalCost / it.quantity)
            : line.unitCostSnapshot;

        if (it.condition === 'RETURN_TO_STOCK') {
          stockMovementMockService.postMovement({
            productId: line.productId,
            branchId: invoice.branchId,
            movementType: 'CUSTOMER_RETURN_IN',
            quantity: it.quantity,
            unitCostSnapshot: historicalUnitCost,
            totalCostSnapshot: historicalReturnTotalCost,
            consumedLayers: returnAllocatedLayers,
            salePriceSnapshot: line.unitSalePrice,
            sourceType: 'CUSTOMER_RETURN',
            sourceReference: returnNo,
            reasonCode: 'CUSTOMER_RETURN',
            notes: `Return ${returnNo} (${it.quantity} units on ${line.id}) - ${reason.trim()}`,
            userId: user.id,
            createdAt,
          });
        } else {
          // DAMAGED_RETURN: do NOT re-enter sellable FIFO layers; recognize historical write-off cost
          damagedWriteOffCost = historicalReturnTotalCost;
        }
      }

      if (damagedWriteOffCost > 0) {
        totalDamagedWriteOffCost = roundMoney(totalDamagedWriteOffCost + damagedWriteOffCost);
      }

      returnItemsRecord.push({
        invoiceLineId: line.id,
        productId: line.productId,
        productName: line.productName,
        quantity: it.quantity,
        unitSalePrice: line.unitSalePrice,
        lineReturnValue: calc.lineReturnValue,
        refundAmount: calc.lineReturnValue,
        netSalesReduction: calc.netSalesReduction,
        returnStockCondition: it.condition,
        deviceIds: it.deviceIds,
        imeis: deviceImeis.length > 0 ? deviceImeis : undefined,
        unitCostSnapshot:
          it.quantity > 0 ? roundMoney(calc.cogsReversal / it.quantity) : line.unitCostSnapshot,
        cogsReversal: calc.cogsReversal,
        taxReversal: calc.taxReversal,
        damagedWriteOffCost: damagedWriteOffCost > 0 ? damagedWriteOffCost : undefined,
        consumedLayers: returnAllocatedLayers,
      });
    }

    // B. Account Payout & Account Ledger (ONLY for actual Refund Due > 0)
    const persistedAllocations: SalesRefundAllocation[] = [];
    for (const alloc of validatedAllocations) {
      const nextRefundBal = paymentAccountMockService.updateBalance(alloc.acc.id, -alloc.amount);

      accountLedgerMockService.addEntry({
        branchId: invoice.branchId,
        accountId: alloc.acc.id,
        accountName: alloc.acc.name,
        timestamp: createdAt,
        type: 'POS_SALE',
        sourceType: 'CUSTOMER_REFUND',
        sourceId: returnNo,
        direction: 'MONEY_OUT',
        amount: alloc.amount,
        reference: returnNo,
        moneyIn: 0,
        moneyOut: alloc.amount,
        runningBalance: nextRefundBal,
        balanceAfter: nextRefundBal,
        userId: user.id,
        actorUserId: user.id,
        userName: user.fullName,
        notes: `Customer refund on ${returnNo} for ${invoice.invoiceNo} (${alloc.method}) - ${reason.trim()}`,
      });

      persistedAllocations.push({
        paymentAccountId: alloc.acc.id,
        paymentAccountName: alloc.acc.name,
        paymentMethod: alloc.method,
        amount: alloc.amount,
      });
    }

    // C. Customer Ledger Entries (append-only: RETURN_CREDIT = RV, REFUND_PAID = refundDue if > 0)
    if (invoice.customerId) {
      customerLedgerMockService.addEntry({
        customerId: invoice.customerId,
        customerName: invoice.customerName,
        branchId: invoice.branchId,
        entryType: 'RETURN_CREDIT',
        sourceType: 'CUSTOMER_RETURN',
        sourceId: returnNo,
        referenceId: returnNo,
        referenceNo: returnNo,
        description: `Customer return credit (${returnNo}) against ${invoice.invoiceNo}`,
        debit: 0,
        credit: totalReturnValue,
        actorUserId: user.id,
        actorUserName: user.fullName,
        timestamp: createdAt,
        notes: reason.trim(),
      });

      if (refundDue > 0) {
        customerLedgerMockService.addEntry({
          customerId: invoice.customerId,
          customerName: invoice.customerName,
          branchId: invoice.branchId,
          entryType: 'REFUND_PAID',
          sourceType: 'CUSTOMER_REFUND',
          sourceId: returnNo,
          referenceId: returnNo,
          referenceNo: returnNo,
          description: `Refund paid (${persistedAllocations.map((a) => a.paymentMethod).join('+')}) for ${returnNo}`,
          debit: refundDue,
          credit: 0,
          actorUserId: user.id,
          actorUserName: user.fullName,
          timestamp: createdAt,
          notes: reason.trim(),
        });
      }
    }

    // D. Update Sales Invoice Return Quantities, Return Credit, Refunded & Outstanding (non-destructive)
    salesMockService.updateInvoiceReturnStatus(
      invoice.id,
      'PARTIALLY_RETURNED',
      resolvedItems.map((r) => ({
        invoiceLineId: r.line.id,
        productId: r.line.productId,
        quantity: r.input.quantity,
        deviceIds: r.input.deviceIds,
      })),
      {
        returnCredit: totalReturnValue,
        outstandingReduction,
        refundDue,
      }
    );

    const updatedInvoice = salesMockService.getInvoiceById(invoice.id);
    const isFullVoid = updatedInvoice?.returnStatus === 'FULLY_RETURNED';

    const hasSellable = returnItemsRecord.some((i) => i.returnStockCondition === 'RETURN_TO_STOCK');
    const hasDamaged = returnItemsRecord.some((i) => i.returnStockCondition === 'DAMAGED_RETURN');
    const stockDispositionSummary: VoidStockDispositionSummary =
      hasSellable && hasDamaged
        ? 'MIXED'
        : hasDamaged
          ? 'DAMAGED'
          : resolvedVoidReasonType === 'WRONG_ENTRY' || resolvedVoidReasonType === 'DUPLICATE_SALE'
            ? 'WRONG_ENTRY_RESTORE'
            : 'RESTOCK_SELLABLE';

    const primaryAlloc = persistedAllocations[0];
    const effectiveRefundMethod: SalesRefundMethod =
      refundDue <= 0
        ? 'NONE'
        : primaryAlloc
          ? primaryAlloc.paymentMethod
          : refundMethod;

    const newReturn: SalesReturn = {
      id: returnNo,
      returnNo,
      voidRef: returnNo,
      invoiceId: invoice.id,
      invoiceNo: invoice.invoiceNo,
      branchId: invoice.branchId,
      customerId: invoice.customerId,
      customerName: invoice.customerName,
      items: returnItemsRecord,
      totalReturnValue,
      outstandingBefore,
      outstandingReduction,
      refundDue,
      outstandingAfter,
      totalRefundAmount: refundDue,
      totalCOGSReversal: totals.totalCOGSReversal,
      totalTaxReversal: totals.totalTaxReversal,
      totalNetSalesReduction: totals.totalNetSalesReduction,
      totalDamagedWriteOffCost:
        totalDamagedWriteOffCost > 0 ? totalDamagedWriteOffCost : undefined,
      refundMethod: effectiveRefundMethod,
      refundAccountId: primaryAlloc?.paymentAccountId || '',
      refundAccountName:
        persistedAllocations.length > 1
          ? persistedAllocations.map((a) => `${a.paymentAccountName} (${a.amount})`).join(', ')
          : primaryAlloc?.paymentAccountName || 'Outstanding Credit Only',
      refundAllocations: persistedAllocations.length > 0 ? persistedAllocations : undefined,
      reason: trimmedReason,
      narration: trimmedReason,
      voidReasonType: resolvedVoidReasonType,
      stockDispositionSummary,
      isFullVoid,
      notes: notes?.trim() || undefined,
      userId: user.id,
      userName: user.fullName,
      voidedByUserId: user.id,
      voidedByName: user.fullName,
      voidedByRole: user.role,
      refundedByUserId: refundDue > 0 ? user.id : undefined,
      refundedByName: refundDue > 0 ? user.fullName : undefined,
      createdAt,
      idempotencyKey,
    };

    this.returns.unshift(newReturn);
    if (idempotencyKey) {
      this.processedIdempotencyKeys.set(idempotencyKey, newReturn);
    }
    this.notify();
    return newReturn;
  }

  /**
   * Canonical Customer Void Sale alias delegating cleanly to postReturn.
   */
  postVoidSale(params: Parameters<SalesReturnMockService['postReturn']>[0]): SalesReturn {
    return this.postReturn(params);
  }
}

export const salesReturnMockService = new SalesReturnMockService();

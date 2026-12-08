/**
 * Sales Invoice Reversal Mock Service (Supervised Approval & Prior-Return-Safe Inversion)
 * Accounting & Reporting V2 Batch 2C
 *
 * Rules:
 * 1. Controlled workflow: PENDING -> APPROVED -> POSTED (no auto-approve on request).
 * 2. Request creates ZERO financial/stock/ledger effect.
 * 3. Authorization checks:
 *    - No self-approval (approver cannot be requester).
 *    - SALES role cannot approve/reject reversals.
 *    - ADMIN can only approve/reject reversals for their own branch.
 *    - SUPER_ADMIN has company-wide approval authority.
 * 4. Prior-return safe:
 *    - Remaining Reversible Qty = Sold Qty - Returned Qty - Previously Reversed Qty.
 *    - Restores ONLY unreturned historical FIFO layer slices & unreturned IMEIs.
 *    - Uses Customer Outstanding-First rule (min(O, RV)) so prior refunds are never paid twice
 *      and Customer Ledger net change equals -Outstanding Reduction (closing to 0, no advance).
 */

import {
  SalesInvoice,
  SalesPaymentMethod,
  SalesReversalRequest,
} from '../../types/sales';
import { ConsumedFifoLayerBreakdown } from '../../types/inventory';
import { salesMockService } from './salesMockService';
import { salesReturnCalculationService } from './salesReturnCalculationService';
import { fifoLayerService } from '../inventory/fifoLayerService';
import { stockMovementMockService } from '../inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../inventory/inventoryDeviceMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const SALES_REVERSALS_KEY = 'lc_store_sales_reversals';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { productMockService } from '../inventory/productMockService';
import { userMockService } from '../user/userMockService';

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

export interface ReversalActor {
  id: string;
  fullName: string;
  role: string;
  branchId?: string;
}

export interface ComputedReversalPlan {
  invoice: SalesInvoice;
  lines: {
    invoiceLineId: string;
    productId: string;
    productName: string;
    remainingQty: number;
    remainingDeviceIds: string[];
    lineValue: number;
    lineNetSales: number;
    lineTax: number;
    lineCOGS: number;
    consumedLayers?: ConsumedFifoLayerBreakdown[];
  }[];
  remainingReversibleValue: number;
  reversibleNetSales: number;
  reversibleTax: number;
  reversibleCOGS: number;
  outstandingBefore: number;
  outstandingReduction: number;
  refundDue: number;
  outstandingAfter: number;
}

class SalesReversalMockService {
  private requests: SalesReversalRequest[] = loadPersistedData<SalesReversalRequest[]>(
    SALES_REVERSALS_KEY,
    []
  );
  private sequence = this.requests.length;
  private listeners: (() => void)[] = [];

  _hydrateForTests(seedRequests: SalesReversalRequest[] = []): void {
    this.requests = seedRequests.map((r) => ({ ...r }));
    this.sequence = this.requests.length;
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(SALES_REVERSALS_KEY, this.requests);
    this.listeners.forEach((l) => l());
  }

  getRequests(branchId = 'ALL'): SalesReversalRequest[] {
    return this.requests
      .filter((r) => branchId === 'ALL' || r.branchId === branchId)
      .sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
  }

  getRequestById(requestId: string): SalesReversalRequest | undefined {
    return this.requests.find((r) => r.id === requestId);
  }

  /**
   * Computes remaining reversible quantities, historical value, FIFO slices,
   * and customer outstanding-first refund breakdown for an invoice.
   */
  computeReversalPlan(invoice: SalesInvoice): ComputedReversalPlan {
    const planLines: ComputedReversalPlan['lines'] = [];
    let totalRV = 0;
    let totalNetSales = 0;
    let totalTax = 0;
    let totalCOGS = 0;

    for (const line of invoice.lines) {
      const priorReturned = line.returnedQuantity || 0;
      const priorReversed = line.reversedQuantity || 0;
      const remainingQty = Math.max(0, line.quantity - priorReturned - priorReversed);
      if (remainingQty <= 0) continue;

      const prod = productMockService.getProductById(line.productId);
      const isSerialized =
        Boolean(prod?.imeiTracking) ||
        Boolean(line.selectedDeviceIds && line.selectedDeviceIds.length > 0);

      let remainingDeviceIds: string[] = [];
      if (isSerialized && line.selectedDeviceIds) {
        remainingDeviceIds = line.selectedDeviceIds.filter((devId) => {
          if (line.returnedDeviceIds?.includes(devId)) return false;
          if (line.reversedDeviceIds?.includes(devId)) return false;
          const dev = inventoryDeviceMockService.getDeviceById(devId);
          return dev ? dev.stockStatus === 'SOLD' : false;
        });
      }

      const calc = salesReturnCalculationService.calculateReturnLine(
        line,
        remainingQty,
        remainingDeviceIds
      );

      let remainingFifoSlices: ConsumedFifoLayerBreakdown[] | undefined;
      if (!isSerialized && line.consumedLayers && line.consumedLayers.length > 0) {
        remainingFifoSlices = fifoLayerService.allocateReturnLayers(
          line.consumedLayers,
          remainingQty,
          priorReturned + priorReversed
        );
      }

      totalRV = roundMoney(totalRV + calc.lineReturnValue);
      totalNetSales = roundMoney(totalNetSales + calc.netSalesReduction);
      totalTax = roundMoney(totalTax + calc.taxReversal);
      totalCOGS = roundMoney(totalCOGS + calc.cogsReversal);

      planLines.push({
        invoiceLineId: line.id,
        productId: line.productId,
        productName: line.productName,
        remainingQty,
        remainingDeviceIds,
        lineValue: calc.lineReturnValue,
        lineNetSales: calc.netSalesReduction,
        lineTax: calc.taxReversal,
        lineCOGS: calc.cogsReversal,
        consumedLayers: remainingFifoSlices,
      });
    }

    const outstandingBefore = salesMockService.getInvoiceOutstanding(invoice.id);
    const outstandingReduction = roundMoney(Math.min(outstandingBefore, totalRV));
    const refundDue = roundMoney(totalRV - outstandingReduction);
    const outstandingAfter = roundMoney(outstandingBefore - outstandingReduction);

    return {
      invoice,
      lines: planLines,
      remainingReversibleValue: totalRV,
      reversibleNetSales: totalNetSales,
      reversibleTax: totalTax,
      reversibleCOGS: totalCOGS,
      outstandingBefore,
      outstandingReduction,
      refundDue,
      outstandingAfter,
    };
  }

  private assertReviewerAuthorized(
    req: SalesReversalRequest,
    invoice: SalesInvoice,
    reviewer: ReversalActor
  ) {
    if (!reviewer || !reviewer.id || !reviewer.fullName) {
      throw new Error('Authorized reviewer identity is required.');
    }

    const roleUpper = (reviewer.role || '').toUpperCase();
    if (roleUpper === 'SALES') {
      throw new Error(
        'Access denied: Sales role cannot approve or reject sales invoice reversals.'
      );
    }

    const sameActorId = req.requestedById && reviewer.id === req.requestedById;
    const sameActorName =
      reviewer.fullName.trim().toLowerCase() === req.requestedBy.trim().toLowerCase();
    if (sameActorId || sameActorName) {
      throw new Error(
        'Self-approval is strictly blocked: the reversal requester cannot approve or reject their own request.'
      );
    }

    const userRecord = userMockService.getUserById(reviewer.id);
    const effectiveBranchId =
      reviewer.branchId && reviewer.branchId !== 'ALL'
        ? reviewer.branchId
        : userRecord?.assignedBranchId || reviewer.branchId;

    if (
      roleUpper === 'ADMIN' &&
      effectiveBranchId &&
      effectiveBranchId !== 'ALL' &&
      effectiveBranchId !== invoice.branchId
    ) {
      throw new Error(
        `Cross-branch approval blocked: Admin assigned to branch ${effectiveBranchId} cannot review reversal for branch ${invoice.branchId}.`
      );
    }

    if (roleUpper !== 'ADMIN' && roleUpper !== 'SUPER_ADMIN') {
      throw new Error(
        `Role "${reviewer.role}" is not authorized to review sales reversals.`
      );
    }
  }

  /**
   * Step 1: Request Sales Reversal (PENDING).
   * Strictly produces ZERO stock, account, ledger, or invoice financial mutation.
   */
  requestReversal(
    invoiceId: string,
    reason: string,
    actor: ReversalActor | string
  ): SalesReversalRequest {
    const resolvedActor: ReversalActor =
      typeof actor === 'string'
        ? { id: actor, fullName: actor, role: 'SALES' }
        : actor;

    if (!resolvedActor.id || !resolvedActor.fullName) {
      throw new Error('Logged-in requester identity is required.');
    }

    const invoice = salesMockService.getInvoiceById(invoiceId);
    if (!invoice) throw new Error('Invoice not found.');
    if (invoice.status === 'REVERSED') {
      throw new Error('Invoice is already reversed.');
    }
    const trimmedReason = (reason || '').trim();
    if (!trimmedReason) {
      throw new Error('Mandatory void narration / reason is required.');
    }
    if (trimmedReason.length < 8) {
      throw new Error('Void narration must be at least 8 characters.');
    }

    const existingOpen = this.requests.find(
      (r) =>
        r.invoiceId === invoice.id &&
        (r.status === 'PENDING' || r.status === 'REQUESTED' || r.status === 'APPROVED')
    );
    if (existingOpen) {
      throw new Error(
        `A reversal request (${existingOpen.id}) is already ${existingOpen.status} for invoice ${invoice.invoiceNo}.`
      );
    }

    const plan = this.computeReversalPlan(invoice);
    if (plan.lines.length === 0 || plan.remainingReversibleValue <= 0) {
      throw new Error(
        `Invoice ${invoice.invoiceNo} has zero remaining reversible quantity/value.`
      );
    }

    this.sequence += 1;
    const req: SalesReversalRequest = {
      id: `SREV-${Date.now().toString(36).toUpperCase()}-${this.sequence}`,
      invoiceId: invoice.id,
      invoiceNo: invoice.invoiceNo,
      branchId: invoice.branchId,
      reason: reason.trim(),
      requestedBy: resolvedActor.fullName,
      requestedById: resolvedActor.id,
      requestedByRole: resolvedActor.role,
      requestedAt: new Date().toISOString(),
      status: 'PENDING',
      remainingReversibleValue: plan.remainingReversibleValue,
      outstandingBefore: plan.outstandingBefore,
      outstandingReduction: plan.outstandingReduction,
      refundDue: plan.refundDue,
      outstandingAfter: plan.outstandingAfter,
      reversibleNetSales: plan.reversibleNetSales,
      reversibleTax: plan.reversibleTax,
      reversibleCOGS: plan.reversibleCOGS,
    };

    this.requests.unshift(req);
    this.notify();
    return req;
  }

  /**
   * Step 2 (& 3): Supervisor Approval + Atomic Posting (PENDING -> APPROVED -> POSTED).
   * Validates ALL authority, stock, device, and refund account balance constraints BEFORE mutating anything.
   */
  approveAndPostReversal(
    requestId: string,
    approver: ReversalActor,
    options?: {
      refundAccountId?: string;
      refundAllocations?: { paymentAccountId: string; amount: number }[];
      approveOnly?: boolean;
    }
  ): SalesReversalRequest {
    const req = this.requests.find((r) => r.id === requestId);
    if (!req) throw new Error(`Sales reversal request "${requestId}" not found.`);
    if (req.status === 'POSTED' || req.status === 'REVERSED') {
      throw new Error(`Reversal request "${requestId}" is already posted.`);
    }
    if (req.status === 'REJECTED') {
      throw new Error(`Reversal request "${requestId}" was previously rejected.`);
    }

    const invoice = salesMockService.getInvoiceById(req.invoiceId);
    if (!invoice) throw new Error('Original invoice not found.');
    if (invoice.status === 'REVERSED') {
      throw new Error(`Invoice ${invoice.invoiceNo} is already reversed.`);
    }

    // 1. Authorization & Self-Approval Guards
    this.assertReviewerAuthorized(req, invoice, approver);

    // 2. Recompute exact remaining reversible portion (prior-return safe)
    const plan = this.computeReversalPlan(invoice);
    if (plan.lines.length === 0 || plan.remainingReversibleValue <= 0) {
      throw new Error(
        `Invoice ${invoice.invoiceNo} no longer has any unreturned/unreversed quantity.`
      );
    }

    // Validate serialized devices can actually be restored
    for (const pl of plan.lines) {
      const origLine = invoice.lines.find((l) => l.id === pl.invoiceLineId)!;
      if (origLine.selectedDeviceIds && origLine.selectedDeviceIds.length > 0) {
        if (pl.remainingDeviceIds.length !== pl.remainingQty) {
          throw new Error(
            `Device restoration mismatch on "${pl.productName}": ${pl.remainingQty} remaining unit(s) expected, found ${pl.remainingDeviceIds.length} restorable IMEI(s).`
          );
        }
      }
    }

    // 3. Validate Refund Account(s) BEFORE any state mutation if refundDue > 0
    const payouts: {
      acc: NonNullable<ReturnType<typeof paymentAccountMockService.getAccountById>>;
      amount: number;
      method: SalesPaymentMethod;
    }[] = [];

    if (plan.refundDue > 0) {
      let requestedPayouts: { paymentAccountId: string; amount: number }[] = [];

      if (options?.refundAllocations && options.refundAllocations.length > 0) {
        requestedPayouts = options.refundAllocations;
      } else if (options?.refundAccountId) {
        requestedPayouts = [{ paymentAccountId: options.refundAccountId, amount: plan.refundDue }];
      } else if (invoice.payments.length > 0) {
        // Default safely to original payment account if single-account or first valid active account
        const uniqueAccountIds = Array.from(
          new Set(invoice.payments.map((p) => p.paymentAccountId))
        );
        if (uniqueAccountIds.length === 1) {
          requestedPayouts = [{ paymentAccountId: uniqueAccountIds[0], amount: plan.refundDue }];
        } else {
          // Allocate proportionally across original paid accounts up to refundDue
          let remainingToAllocate = plan.refundDue;
          for (const pmt of invoice.payments) {
            if (remainingToAllocate <= 0) break;
            const take = roundMoney(Math.min(remainingToAllocate, pmt.appliedAmount || pmt.amount));
            if (take > 0) {
              requestedPayouts.push({ paymentAccountId: pmt.paymentAccountId, amount: take });
              remainingToAllocate = roundMoney(remainingToAllocate - take);
            }
          }
        }
      }

      if (requestedPayouts.length === 0) {
        throw new Error(
          `Refund payout of Rs ${plan.refundDue.toLocaleString()} requires a valid active refund account in branch ${invoice.branchId}.`
        );
      }

      let payoutSum = 0;
      const perAccTotal = new Map<string, number>();
      for (const p of requestedPayouts) {
        const amt = roundMoney(p.amount);
        if (amt <= 0) {
          throw new Error('Reversal refund allocation amount must be greater than zero.');
        }
        const acc = paymentAccountMockService.getAccountById(p.paymentAccountId);
        if (!acc) {
          throw new Error(`Refund account "${p.paymentAccountId}" not found.`);
        }
        if (acc.status !== 'ACTIVE') {
          throw new Error(`Refund account "${acc.name}" is inactive.`);
        }
        if (acc.branchId !== invoice.branchId) {
          throw new Error(
            `Cross-branch reversal refund blocked: account "${acc.name}" belongs to branch ${acc.branchId}, not ${invoice.branchId}.`
          );
        }
        if (acc.type === 'LOAD_WALLET') {
          throw new Error(`LOAD_WALLET float account "${acc.name}" cannot refund retail sales.`);
        }
        const aggForAcc = roundMoney((perAccTotal.get(acc.id) || 0) + amt);
        perAccTotal.set(acc.id, aggForAcc);
        if (acc.currentBalance < aggForAcc && !acc.allowNegativeBalance) {
          throw new Error(
            `Insufficient balance in "${acc.name}" to process reversal refund. Available: Rs ${acc.currentBalance.toLocaleString()}, required: Rs ${aggForAcc.toLocaleString()}.`
          );
        }
        payoutSum = roundMoney(payoutSum + amt);
        payouts.push({
          acc,
          amount: amt,
          method: mapAccountTypeToPaymentMethod(acc.type),
        });
      }

      if (Math.abs(payoutSum - plan.refundDue) > 0.01) {
        throw new Error(
          `Reversal refund allocations (Rs ${payoutSum.toLocaleString()}) must equal exact Refund Due (Rs ${plan.refundDue.toLocaleString()}).`
        );
      }
    }

    // 4. Mark APPROVED first (audit trail)
    const nowIso = new Date().toISOString();
    req.approvedBy = approver.fullName;
    req.approvedById = approver.id;
    req.approvedAt = nowIso;
    req.remainingReversibleValue = plan.remainingReversibleValue;
    req.outstandingBefore = plan.outstandingBefore;
    req.outstandingReduction = plan.outstandingReduction;
    req.refundDue = plan.refundDue;
    req.outstandingAfter = plan.outstandingAfter;
    req.reversibleNetSales = plan.reversibleNetSales;
    req.reversibleTax = plan.reversibleTax;
    req.reversibleCOGS = plan.reversibleCOGS;

    if (options?.approveOnly) {
      req.status = 'APPROVED';
      this.notify();
      return req;
    }

    // 5. EXECUTE ATOMIC REVERSAL (Restores ONLY remaining unreturned quantities/IMEIs/FIFO slices)
    this.executePlanPosting(req, plan, payouts, approver, nowIso);
    this.notify();
    return req;
  }

  /**
   * Optional explicit Step 3 when approveAndPostReversal(..., { approveOnly: true }) was used.
   */
  postApprovedReversal(
    requestId: string,
    poster: ReversalActor,
    options?: {
      refundAccountId?: string;
      refundAllocations?: { paymentAccountId: string; amount: number }[];
    }
  ): SalesReversalRequest {
    return this.approveAndPostReversal(requestId, poster, {
      ...options,
      approveOnly: false,
    });
  }

  rejectReversal(
    requestId: string,
    reviewer: ReversalActor,
    rejectionReason: string
  ): SalesReversalRequest {
    const req = this.requests.find((r) => r.id === requestId);
    if (!req) throw new Error(`Sales reversal request "${requestId}" not found.`);
    if (req.status === 'POSTED' || req.status === 'REVERSED') {
      throw new Error('Cannot reject an already posted reversal.');
    }
    if (!rejectionReason || !rejectionReason.trim()) {
      throw new Error('Rejection reason is required.');
    }
    const invoice = salesMockService.getInvoiceById(req.invoiceId);
    if (!invoice) throw new Error('Original invoice not found.');

    this.assertReviewerAuthorized(req, invoice, reviewer);

    req.status = 'REJECTED';
    req.rejectedBy = reviewer.fullName;
    req.rejectedById = reviewer.id;
    req.rejectedAt = new Date().toISOString();
    req.rejectionReason = rejectionReason.trim();
    this.notify();
    return req;
  }

  private executePlanPosting(
    req: SalesReversalRequest,
    plan: ComputedReversalPlan,
    payouts: {
      acc: NonNullable<ReturnType<typeof paymentAccountMockService.getAccountById>>;
      amount: number;
      method: SalesPaymentMethod;
    }[],
    poster: ReversalActor,
    timestamp: string
  ) {
    const { invoice } = plan;

    // A. Restore Remaining Stock & Serialized Devices
    for (const pl of plan.lines) {
      if (pl.remainingDeviceIds.length > 0) {
        for (const devId of pl.remainingDeviceIds) {
          const dev = inventoryDeviceMockService.getDeviceById(devId)!;
          inventoryDeviceMockService.updateDeviceStatus(
            devId,
            'AVAILABLE',
            'SALE_REVERSAL',
            invoice.invoiceNo,
            `Restored due to approved reversal ${req.id}: ${req.reason}`,
            poster.fullName,
            invoice.branchId
          );

          stockMovementMockService.postMovement({
            productId: pl.productId,
            deviceId: devId,
            branchId: invoice.branchId,
            movementType: 'REVERSAL_IN',
            quantity: 1,
            unitCostSnapshot: dev.purchaseCostSnapshot,
            totalCostSnapshot: dev.purchaseCostSnapshot,
            sourceType: 'REVERSAL',
            sourceReference: invoice.invoiceNo,
            reasonCode: 'SALE_REVERSAL',
            notes: `Reversal ${req.id} of ${invoice.invoiceNo} (IMEI: ${dev.imei1})`,
            userId: poster.id,
            createdAt: timestamp,
          });
        }
      } else {
        const totalCost = pl.consumedLayers
          ? roundMoney(pl.consumedLayers.reduce((s, l) => s + l.totalCost, 0))
          : pl.lineCOGS;
        const unitCost = pl.remainingQty > 0 ? roundMoney(totalCost / pl.remainingQty) : 0;

        stockMovementMockService.postMovement({
          productId: pl.productId,
          branchId: invoice.branchId,
          movementType: 'REVERSAL_IN',
          quantity: pl.remainingQty,
          unitCostSnapshot: unitCost,
          totalCostSnapshot: totalCost,
          consumedLayers: pl.consumedLayers,
          sourceType: 'REVERSAL',
          sourceReference: invoice.invoiceNo,
          reasonCode: 'SALE_REVERSAL',
          notes: `Reversal ${req.id} of ${invoice.invoiceNo} (${pl.remainingQty} remaining units)`,
          userId: poster.id,
          createdAt: timestamp,
        });
      }
    }

    // B. Refund ONLY actual net refundable amount (never double-refunding prior returns)
    for (const p of payouts) {
      const nextBal = paymentAccountMockService.updateBalance(p.acc.id, -p.amount);

      accountLedgerMockService.addEntry({
        branchId: invoice.branchId,
        accountId: p.acc.id,
        accountName: p.acc.name,
        timestamp,
        type: 'REVERSAL',
        sourceType: 'POS_SALE_REVERSAL',
        sourceId: invoice.id,
        direction: 'MONEY_OUT',
        amount: p.amount,
        reference: invoice.invoiceNo,
        moneyIn: 0,
        moneyOut: p.amount,
        runningBalance: nextBal,
        balanceAfter: nextBal,
        userId: poster.id,
        actorUserId: poster.id,
        userName: poster.fullName,
        reversalLinkage: req.id,
        notes: `Reversal ${req.id} of POS Sale ${invoice.invoiceNo} (${p.method}) - ${req.reason}`,
      });
    }

    // C. Customer Ledger Append-Only Reversal Entries (net delta = -outstandingReduction, zero false advance)
    if (invoice.customerId) {
      customerLedgerMockService.addEntry({
        customerId: invoice.customerId,
        customerName: invoice.customerName,
        branchId: invoice.branchId,
        entryType: 'RETURN_CREDIT',
        sourceType: 'SALE_REVERSAL',
        sourceId: req.id,
        referenceId: invoice.id,
        referenceNo: `REV-${invoice.invoiceNo}`,
        description: `Reversal credit (${req.id}) for remaining ${invoice.invoiceNo}`,
        debit: 0,
        credit: plan.remainingReversibleValue,
        actorUserId: poster.id,
        actorUserName: poster.fullName,
        timestamp,
        notes: req.reason,
      });

      if (plan.refundDue > 0) {
        customerLedgerMockService.addEntry({
          customerId: invoice.customerId,
          customerName: invoice.customerName,
          branchId: invoice.branchId,
          entryType: 'REFUND_PAID',
          sourceType: 'SALE_REVERSAL_REFUND',
          sourceId: req.id,
          referenceId: invoice.id,
          referenceNo: `REV-${invoice.invoiceNo}`,
          description: `Reversal refund paid (${payouts.map((x) => x.method).join('+')}) for ${invoice.invoiceNo}`,
          debit: plan.refundDue,
          credit: 0,
          actorUserId: poster.id,
          actorUserName: poster.fullName,
          timestamp,
          notes: req.reason,
        });
      }
    }

    // D. Update Invoice Status & Reversal Totals (original snapshots remain immutable)
    salesMockService.markInvoiceReversed(invoice.id, req.reason, poster.fullName, {
      remainingReversibleValue: plan.remainingReversibleValue,
      reversibleNetSales: plan.reversibleNetSales,
      reversibleTax: plan.reversibleTax,
      reversibleCOGS: plan.reversibleCOGS,
      refundDue: plan.refundDue,
      reversedLines: plan.lines.map((l) => ({
        invoiceLineId: l.invoiceLineId,
        quantity: l.remainingQty,
        deviceIds: l.remainingDeviceIds.length > 0 ? l.remainingDeviceIds : undefined,
      })),
    });

    req.status = 'POSTED';
    req.postedBy = poster.fullName;
    req.postedById = poster.id;
    req.postedAt = timestamp;
    if (payouts.length > 0) {
      req.refundAccountId = payouts[0].acc.id;
      req.refundAccountName =
        payouts.length > 1
          ? payouts.map((x) => `${x.acc.name} (${x.amount})`).join(', ')
          : payouts[0].acc.name;
    }
  }
}

export const salesReversalMockService = new SalesReversalMockService();

/**
 * Accounting Projection Layer (Deterministic Double-Entry Journal Derivation)
 * Laghari Communication Management System
 *
 * Strictly derives balanced double-entry journals (Total Debits === Total Credits)
 * from canonical posted domain records with ZERO duplicated state:
 * - Payment account openings & internal transfers & inter-branch cash transfers & settlements
 * - POS Sales (Cash/Digital/Credit), Later Customer Collections & Advances
 * - Customer Sales Returns (`min(O, RV)` outstanding reduction + refund due + FIFO/IMEI restore/damage)
 * - Sales Reversals
 * - Purchases, Supplier Payments & Purchase Returns (`min(O_pur, RV)` payable split)
 * - Operating Expenses & Expense Reversals
 * - Money Services (Principal excluded from fee income; reversals & collections included)
 * - Easy Load Purchases (Load Cost Asset vs Face Value), Sales (`P_sell - CB` + `C`), Vendor Payments/Returns, Reversals
 * - Inventory Damage, Loss & Physical Count Adjustments
 */

import {
  JournalEntry,
  JournalLine,
  JournalSourceType,
} from '../../types/accounting';
import { DateRangeFilter } from '../../types/reports';
import { accountingAccountService } from './accountingAccountService';
import { paymentAccountMockService, PaymentAccountType } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { accountTransferMockService } from '../account/accountTransferMockService';
import { interBranchCashTransferMockService } from '../account/interBranchCashTransferMockService';
import { settlementMockService } from '../settlement/settlementMockService';
import { salesMockService } from '../sales/salesMockService';
import { salesReturnMockService } from '../sales/salesReturnMockService';
import { salesReversalMockService } from '../sales/salesReversalMockService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { purchaseMockService } from '../purchases/purchaseMockService';
import { purchaseReturnMockService } from '../purchases/purchaseReturnMockService';
import { supplierPaymentMockService } from '../purchases/supplierPaymentMockService';
import { supplierLedgerMockService } from '../purchases/supplierLedgerMockService';
import { expenseMockService } from '../expense/expenseMockService';
import { moneyServiceMockService } from '../moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../easyLoad/easyLoadMockService';
import { loadVendorLedgerMockService } from '../easyLoad/loadVendorLedgerMockService';
import { stockMovementMockService } from '../inventory/stockMovementMockService';
import { branchStockTransferMockService } from '../inventory/branchStockTransferMockService';
import { reportDateRangeService } from '../reports/reportDateRangeService';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

interface RawJournalLineSpec {
  accountId?: string;
  paymentAccountType?: PaymentAccountType | string;
  coaCode?: string;
  debit?: number;
  credit?: number;
  branchId: string;
  subledgerAccountId?: string;
  memo?: string;
}

class AccountingProjectionService {
  private mapPaymentTypeToCoaCode(type?: PaymentAccountType | string): string {
    const t = String(type || '').toUpperCase();
    if (t === 'PHYSICAL_CASH' || t === 'CASH') return '1010';
    if (t === 'JAZZCASH' || t === 'EASYPAISA') return '1030';
    if (t === 'LOAD_WALLET') return '1040';
    return '1020'; // BANK, ONLINE_ACCOUNT, OTHER
  }

  private resolveCoaAccount(spec: RawJournalLineSpec) {
    if (spec.coaCode) {
      const exact = accountingAccountService.getAccountByCode(spec.coaCode);
      if (exact) return exact;
    }
    if (spec.accountId) {
      const payAcc = paymentAccountMockService.getAccountById(spec.accountId);
      if (payAcc) {
        const code = this.mapPaymentTypeToCoaCode(payAcc.type);
        const found = accountingAccountService.getAccountByCode(code);
        if (found) return found;
      }
    }
    const code = this.mapPaymentTypeToCoaCode(spec.paymentAccountType);
    return (
      accountingAccountService.getAccountByCode(code) ||
      accountingAccountService.getByLinkedDomain('PHYSICAL_CASH')
    );
  }

  private buildEntry(params: {
    id: string;
    entryNo: string;
    timestamp: string;
    branchId: string;
    sourceType: JournalSourceType;
    sourceId: string;
    reference: string;
    description: string;
    actorUserId: string;
    actorUserName: string;
    rawLines: RawJournalLineSpec[];
  }): JournalEntry | null {
    const lines: JournalLine[] = [];
    let idx = 0;

    for (const raw of params.rawLines) {
      const dr = roundMoney(raw.debit || 0);
      const cr = roundMoney(raw.credit || 0);
      if (dr <= 0 && cr <= 0) continue;

      const coa = this.resolveCoaAccount(raw);
      idx += 1;
      lines.push({
        id: `${params.id}-L${idx}`,
        accountId: coa.id,
        accountCode: coa.code,
        accountName: coa.name,
        category: coa.category,
        debit: dr,
        credit: cr,
        branchId: raw.branchId,
        subledgerAccountId: raw.subledgerAccountId || raw.accountId,
        memo: raw.memo,
      });
    }

    if (lines.length === 0) return null;

    const totalDebit = roundMoney(lines.reduce((s, l) => s + l.debit, 0));
    const totalCredit = roundMoney(lines.reduce((s, l) => s + l.credit, 0));
    const isBalanced = Math.abs(totalDebit - totalCredit) < 0.02;

    return {
      id: params.id,
      entryNo: params.entryNo,
      timestamp: params.timestamp,
      branchId: params.branchId,
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      reference: params.reference,
      description: params.description,
      actorUserId: params.actorUserId || 'SYSTEM',
      actorUserName: params.actorUserName || 'System',
      lines,
      totalDebit,
      totalCredit,
      isBalanced,
    };
  }

  /**
   * Projects all posted canonical transactions into double-entry Journal Vouchers.
   */
  getJournalEntries(
    branchId: string | 'ALL' = 'ALL',
    range?: DateRangeFilter,
    options?: { includeOpeningBaselines?: boolean; userId?: string }
  ): JournalEntry[] {
    const includeOpenings = options?.includeOpeningBaselines !== false;
    const entries: JournalEntry[] = [];
    const branchScope = branchId || 'ALL';
    const matchesBranch = (bId: string) => branchScope === 'ALL' || bId === branchScope;
    const matchesUser = (uId?: string) =>
      !options?.userId || (uId || '').toLowerCase() === options.userId.toLowerCase();

    const pushIfValid = (entry: JournalEntry | null) => {
      if (!entry) return;
      if (!matchesBranch(entry.branchId)) return;
      if (options?.userId && !matchesUser(entry.actorUserId)) return;
      if (range && !reportDateRangeService.isWithinRange(entry.timestamp, range)) return;
      entries.push(entry);
    };

    // 1. Opening Baselines
    if (includeOpenings) {
      const openingLedger = accountLedgerMockService
        .getAllEntries(branchScope)
        .filter((e) => e.type === 'OPENING_BALANCE');
      for (const e of openingLedger) {
        const amt = roundMoney(e.moneyIn - e.moneyOut);
        if (amt === 0) continue;
        pushIfValid(
          this.buildEntry({
            id: `JV-OPEN-ACC-${e.id}`,
            entryNo: `JV-OPN-${e.accountId}`,
            timestamp: e.timestamp,
            branchId: e.branchId,
            sourceType: 'OPENING_BASELINE',
            sourceId: e.accountId,
            reference: e.reference,
            description: `Opening account balance: ${e.accountName}`,
            actorUserId: e.actorUserId,
            actorUserName: e.userName,
            rawLines:
              amt > 0
                ? [
                    { accountId: e.accountId, debit: amt, branchId: e.branchId, memo: e.accountName },
                    { coaCode: '3010', credit: amt, branchId: e.branchId, memo: 'Opening Equity' },
                  ]
                : [
                    { coaCode: '3010', debit: Math.abs(amt), branchId: e.branchId },
                    { accountId: e.accountId, credit: Math.abs(amt), branchId: e.branchId },
                  ],
          })
        );
      }

      const openingStocks = stockMovementMockService
        .getAllMovements()
        .filter((m) => m.status === 'POSTED' && m.movementType === 'OPENING_STOCK_IN' && matchesBranch(m.branchId));
      for (const m of openingStocks) {
        const val = roundMoney(m.totalCostSnapshot ?? Math.abs(m.quantity) * m.unitCostSnapshot);
        if (val <= 0) continue;
        pushIfValid(
          this.buildEntry({
            id: `JV-OPEN-STK-${m.id}`,
            entryNo: m.movementNo,
            timestamp: m.createdAt,
            branchId: m.branchId,
            sourceType: 'OPENING_BASELINE',
            sourceId: m.id,
            reference: m.sourceReference || m.movementNo,
            description: `Opening stock baseline (${m.quantity} units)`,
            actorUserId: m.userId,
            actorUserName: 'System Setup',
            rawLines: [
              { coaCode: '1050', debit: val, branchId: m.branchId, memo: m.notes },
              { coaCode: '3010', credit: val, branchId: m.branchId, memo: 'Opening Stock Equity' },
            ],
          })
        );
      }

      const supOpenings = supplierLedgerMockService
        .getAllEntries()
        .filter((e) => e.entryType === 'OPENING_BALANCE' && matchesBranch(e.branchId));
      for (const s of supOpenings) {
        if (s.credit > 0) {
          pushIfValid(
            this.buildEntry({
              id: `JV-OPEN-SUP-${s.id}`,
              entryNo: s.reference,
              timestamp: s.createdAt,
              branchId: s.branchId,
              sourceType: 'OPENING_BASELINE',
              sourceId: s.supplierId,
              reference: s.reference,
              description: `Opening supplier payable (${s.supplierId})`,
              actorUserId: s.userId,
              actorUserName: s.userName || 'System',
              rawLines: [
                { coaCode: '3010', debit: s.credit, branchId: s.branchId },
                { coaCode: '2010', credit: s.credit, branchId: s.branchId, subledgerAccountId: s.supplierId },
              ],
            })
          );
        } else if (s.debit > 0) {
          pushIfValid(
            this.buildEntry({
              id: `JV-OPEN-SUPA-${s.id}`,
              entryNo: s.reference,
              timestamp: s.createdAt,
              branchId: s.branchId,
              sourceType: 'OPENING_BASELINE',
              sourceId: s.supplierId,
              reference: s.reference,
              description: `Opening supplier advance (${s.supplierId})`,
              actorUserId: s.userId,
              actorUserName: s.userName || 'System',
              rawLines: [
                { coaCode: '1070', debit: s.debit, branchId: s.branchId, subledgerAccountId: s.supplierId },
                { coaCode: '3010', credit: s.debit, branchId: s.branchId },
              ],
            })
          );
        }
      }

      const custOpenings = customerLedgerMockService
        .getAllEntries()
        .filter((e) => e.entryType === 'OPENING_RECEIVABLE' && matchesBranch(e.branchId));
      for (const c of custOpenings) {
        if (c.debit > 0) {
          pushIfValid(
            this.buildEntry({
              id: `JV-OPEN-CUS-${c.id}`,
              entryNo: c.referenceNo,
              timestamp: c.timestamp,
              branchId: c.branchId,
              sourceType: 'OPENING_BASELINE',
              sourceId: c.customerId,
              reference: c.referenceNo,
              description: `Opening customer receivable (${c.customerName})`,
              actorUserId: c.actorUserId,
              actorUserName: c.actorUserName,
              rawLines: [
                { coaCode: '1060', debit: c.debit, branchId: c.branchId, subledgerAccountId: c.customerId },
                { coaCode: '3010', credit: c.debit, branchId: c.branchId },
              ],
            })
          );
        } else if (c.credit > 0) {
          pushIfValid(
            this.buildEntry({
              id: `JV-OPEN-CUSA-${c.id}`,
              entryNo: c.referenceNo,
              timestamp: c.timestamp,
              branchId: c.branchId,
              sourceType: 'OPENING_BASELINE',
              sourceId: c.customerId,
              reference: c.referenceNo,
              description: `Opening customer advance (${c.customerName})`,
              actorUserId: c.actorUserId,
              actorUserName: c.actorUserName,
              rawLines: [
                { coaCode: '3010', debit: c.credit, branchId: c.branchId },
                { coaCode: '2030', credit: c.credit, branchId: c.branchId, subledgerAccountId: c.customerId },
              ],
            })
          );
        }
      }

      const lvOpenings = loadVendorLedgerMockService
        .getEntries(branchScope)
        .filter((e) => e.entryType === 'OPENING_BALANCE');
      for (const lv of lvOpenings) {
        if (lv.credit > 0) {
          pushIfValid(
            this.buildEntry({
              id: `JV-OPEN-LV-${lv.id}`,
              entryNo: lv.reference,
              timestamp: lv.timestamp,
              branchId: lv.branchId,
              sourceType: 'OPENING_BASELINE',
              sourceId: lv.vendorId,
              reference: lv.reference,
              description: `Opening load vendor payable (${lv.vendorName})`,
              actorUserId: lv.actorUserId,
              actorUserName: lv.actorUserName,
              rawLines: [
                { coaCode: '3010', debit: lv.credit, branchId: lv.branchId },
                { coaCode: '2020', credit: lv.credit, branchId: lv.branchId, subledgerAccountId: lv.vendorId },
              ],
            })
          );
        } else if (lv.debit > 0) {
          pushIfValid(
            this.buildEntry({
              id: `JV-OPEN-LVA-${lv.id}`,
              entryNo: lv.reference,
              timestamp: lv.timestamp,
              branchId: lv.branchId,
              sourceType: 'OPENING_BASELINE',
              sourceId: lv.vendorId,
              reference: lv.reference,
              description: `Opening load vendor advance (${lv.vendorName})`,
              actorUserId: lv.actorUserId,
              actorUserName: lv.actorUserName,
              rawLines: [
                { coaCode: '1080', debit: lv.debit, branchId: lv.branchId, subledgerAccountId: lv.vendorId },
                { coaCode: '3010', credit: lv.debit, branchId: lv.branchId },
              ],
            })
          );
        }
      }
    }

    // 2. POS Sales & Later Collections
    const invoices = salesMockService.getAllInvoices(branchScope);
    for (const inv of invoices) {
      const initialPayments = (inv.payments || []).filter(
        (p) => p.sourceType !== 'LATER_CUSTOMER_PAYMENT'
      );
      const laterPayments = (inv.payments || []).filter(
        (p) => p.sourceType === 'LATER_CUSTOMER_PAYMENT'
      );
      const initialPaid = roundMoney(initialPayments.reduce((s, p) => s + p.appliedAmount, 0));
      const creditReceivable = Math.max(0, roundMoney(inv.grandTotal - initialPaid));

      const rawLines: RawJournalLineSpec[] = [];
      for (const p of initialPayments) {
        rawLines.push({
          accountId: p.paymentAccountId,
          paymentAccountType: p.paymentMethod === 'CASH' ? 'PHYSICAL_CASH' : p.paymentMethod,
          debit: p.appliedAmount,
          branchId: inv.branchId,
          memo: `POS receipt (${p.paymentMethod})`,
        });
      }
      if (creditReceivable > 0) {
        rawLines.push({
          coaCode: '1060',
          debit: creditReceivable,
          branchId: inv.branchId,
          subledgerAccountId: inv.customerId,
          memo: `Credit receivable (${inv.customerName})`,
        });
      }
      rawLines.push({
        coaCode: '4010',
        credit: inv.grandTotal,
        branchId: inv.branchId,
        memo: `Retail sales ${inv.invoiceNo}`,
      });
      if (inv.totalCOGS > 0) {
        rawLines.push(
          { coaCode: '5010', debit: inv.totalCOGS, branchId: inv.branchId, memo: `COGS ${inv.invoiceNo}` },
          { coaCode: '1050', credit: inv.totalCOGS, branchId: inv.branchId, memo: `Stock Out ${inv.invoiceNo}` }
        );
      }

      pushIfValid(
        this.buildEntry({
          id: `JV-SALE-${inv.id}`,
          entryNo: inv.invoiceNo,
          timestamp: inv.createdAt,
          branchId: inv.branchId,
          sourceType: 'POS_SALE',
          sourceId: inv.id,
          reference: inv.invoiceNo,
          description: `POS Sale ${inv.invoiceNo} (${inv.customerName})`,
          actorUserId: inv.createdBy,
          actorUserName: inv.createdByName,
          rawLines,
        })
      );

      for (const lp of laterPayments) {
        pushIfValid(
          this.buildEntry({
            id: `JV-CPMT-${lp.id}`,
            entryNo: lp.receiptNo || lp.paymentId,
            timestamp: lp.collectedAt || lp.timestamp,
            branchId: lp.branchId || inv.branchId,
            sourceType: 'CUSTOMER_PAYMENT',
            sourceId: lp.id,
            reference: `${inv.invoiceNo} / ${lp.receiptNo || lp.paymentId}`,
            description: `Customer receivable collection for ${inv.invoiceNo} (Zero revenue)`,
            actorUserId: lp.actorUserId,
            actorUserName: lp.actorUserName,
            rawLines: [
              {
                accountId: lp.paymentAccountId,
                paymentAccountType: lp.paymentMethod === 'CASH' ? 'PHYSICAL_CASH' : lp.paymentMethod,
                debit: lp.appliedAmount,
                branchId: lp.branchId || inv.branchId,
              },
              {
                coaCode: '1060',
                credit: lp.appliedAmount,
                branchId: lp.branchId || inv.branchId,
                subledgerAccountId: lp.customerId || inv.customerId,
              },
            ],
          })
        );
      }
    }

    // 2B. Confirmed Customer Advances / Overpayments
    const customerAdvances = customerLedgerMockService
      .getAllEntries()
      .filter((e) => e.entryType === 'CUSTOMER_ADVANCE' && e.credit > 0 && matchesBranch(e.branchId));
    const ledgerByRef = accountLedgerMockService.getAllEntries(branchScope);
    for (const adv of customerAdvances) {
      const matchedAcctRow = ledgerByRef.find(
        (l) =>
          (l.type === 'CUSTOMER_PAYMENT' || l.sourceId === adv.sourceId) &&
          l.branchId === adv.branchId &&
          Math.abs(new Date(l.timestamp).getTime() - new Date(adv.timestamp).getTime()) < 5000
      );
      pushIfValid(
        this.buildEntry({
          id: `JV-CADV-${adv.id}`,
          entryNo: adv.referenceNo,
          timestamp: adv.timestamp,
          branchId: adv.branchId,
          sourceType: 'CUSTOMER_ADVANCE',
          sourceId: adv.id,
          reference: adv.referenceNo,
          description: `Customer advance deposit (${adv.customerName})`,
          actorUserId: adv.actorUserId,
          actorUserName: adv.actorUserName,
          rawLines: [
            {
              accountId: matchedAcctRow?.accountId,
              paymentAccountType: matchedAcctRow ? undefined : 'PHYSICAL_CASH',
              debit: adv.credit,
              branchId: adv.branchId,
            },
            {
              coaCode: '2030',
              credit: adv.credit,
              branchId: adv.branchId,
              subledgerAccountId: adv.customerId,
            },
          ],
        })
      );
    }

    // 3. Sales Returns (`min(O, RV)` split)
    const returns = salesReturnMockService.getAllReturns(branchScope);
    for (const ret of returns) {
      const rawLines: RawJournalLineSpec[] = [
        {
          coaCode: '4010',
          debit: ret.totalReturnValue,
          branchId: ret.branchId,
          memo: `Sales return ${ret.returnNo}`,
        },
      ];
      if ((ret.outstandingReduction || 0) > 0) {
        rawLines.push({
          coaCode: '1060',
          credit: ret.outstandingReduction,
          branchId: ret.branchId,
          subledgerAccountId: ret.customerId,
          memo: `Receivable reduction min(O, RV)`,
        });
      }
      if ((ret.refundDue || 0) > 0) {
        if (ret.refundAllocations && ret.refundAllocations.length > 0) {
          for (const alloc of ret.refundAllocations) {
            rawLines.push({
              accountId: alloc.paymentAccountId,
              paymentAccountType: alloc.paymentMethod === 'CASH' ? 'PHYSICAL_CASH' : alloc.paymentMethod,
              credit: alloc.amount,
              branchId: ret.branchId,
              memo: `Customer refund payout`,
            });
          }
        } else {
          rawLines.push({
            accountId: ret.refundAccountId,
            paymentAccountType: ret.refundMethod === 'CASH' ? 'PHYSICAL_CASH' : ret.refundMethod || 'PHYSICAL_CASH',
            credit: ret.refundDue,
            branchId: ret.branchId,
          });
        }
      }

      const restockCost = roundMoney(
        ret.items
          .filter((i) => i.returnStockCondition === 'RETURN_TO_STOCK')
          .reduce((s, i) => s + (i.cogsReversal || 0), 0)
      );
      const damagedCost = roundMoney(
        ret.items
          .filter((i) => i.returnStockCondition === 'DAMAGED_RETURN')
          .reduce((s, i) => s + (i.damagedWriteOffCost ?? i.cogsReversal ?? 0), 0)
      );
      const totalReturnCogs = roundMoney(restockCost + damagedCost);
      if (restockCost > 0) {
        rawLines.push({ coaCode: '1050', debit: restockCost, branchId: ret.branchId, memo: 'Restocked return cost' });
      }
      if (damagedCost > 0) {
        rawLines.push({ coaCode: '5030', debit: damagedCost, branchId: ret.branchId, memo: 'Damaged return write-off' });
      }
      if (totalReturnCogs > 0) {
        rawLines.push({ coaCode: '5010', credit: totalReturnCogs, branchId: ret.branchId, memo: 'COGS reversal' });
      }

      pushIfValid(
        this.buildEntry({
          id: `JV-SRET-${ret.id}`,
          entryNo: ret.returnNo,
          timestamp: ret.createdAt,
          branchId: ret.branchId,
          sourceType: 'SALES_RETURN',
          sourceId: ret.id,
          reference: `${ret.returnNo} (${ret.invoiceNo})`,
          description: `Sales return ${ret.returnNo} — ${ret.reason}`,
          actorUserId: ret.userId,
          actorUserName: ret.userName,
          rawLines,
        })
      );
    }

    // 4. Sales Reversals
    const reversals = salesReversalMockService
      .getRequests(branchScope)
      .filter((r) => r.status === 'POSTED' || r.status === 'REVERSED');
    for (const rev of reversals) {
      const rawLines: RawJournalLineSpec[] = [];
      const revNet = roundMoney(rev.reversibleNetSales || 0);
      const outRed = roundMoney(rev.outstandingReduction || 0);
      const refDue = roundMoney(rev.refundDue || 0);
      const revCogs = roundMoney(rev.reversibleCOGS || 0);
      if (revNet > 0) {
        rawLines.push({ coaCode: '4010', debit: revNet, branchId: rev.branchId });
      }
      if (outRed > 0) {
        rawLines.push({ coaCode: '1060', credit: outRed, branchId: rev.branchId });
      }
      if (refDue > 0) {
        rawLines.push({
          accountId: rev.refundAccountId,
          paymentAccountType: 'PHYSICAL_CASH',
          credit: refDue,
          branchId: rev.branchId,
        });
      }
      if (revCogs > 0) {
        rawLines.push(
          { coaCode: '1050', debit: revCogs, branchId: rev.branchId },
          { coaCode: '5010', credit: revCogs, branchId: rev.branchId }
        );
      }

      pushIfValid(
        this.buildEntry({
          id: `JV-SREV-${rev.id}`,
          entryNo: rev.id,
          timestamp: rev.postedAt || rev.requestedAt,
          branchId: rev.branchId,
          sourceType: 'SALES_REVERSAL',
          sourceId: rev.id,
          reference: rev.invoiceNo,
          description: `Sales reversal for ${rev.invoiceNo}: ${rev.reason}`,
          actorUserId: rev.postedById || rev.requestedById || 'SYSTEM',
          actorUserName: rev.postedBy || rev.requestedBy,
          rawLines,
        })
      );
    }

    // 5. Purchases, Supplier Payments & Purchase Returns
    const purchases = purchaseMockService
      .getPurchases(branchScope)
      .filter((p) => p.status !== 'DRAFT' && p.status !== 'REVERSED');
    for (const pur of purchases) {
      const rawLines: RawJournalLineSpec[] = [
        { coaCode: '1050', debit: pur.grandTotal, branchId: pur.branchId, memo: `Inventory purchase ${pur.purchaseNo}` },
      ];
      if (pur.paidAmount > 0) {
        rawLines.push({
          accountId: pur.paymentAccountId,
          paymentAccountType: pur.paymentMode === 'ONLINE' ? 'BANK' : 'PHYSICAL_CASH',
          credit: pur.paidAmount,
          branchId: pur.branchId,
        });
      }
      const originalCreditPayable = Math.max(0, roundMoney(pur.grandTotal - pur.paidAmount));
      if (originalCreditPayable > 0) {
        rawLines.push({
          coaCode: '2010',
          credit: originalCreditPayable,
          branchId: pur.branchId,
          subledgerAccountId: pur.supplierId,
        });
      }
      pushIfValid(
        this.buildEntry({
          id: `JV-PUR-${pur.id}`,
          entryNo: pur.purchaseNo,
          timestamp: pur.purchaseDate || pur.createdAt,
          branchId: pur.branchId,
          sourceType: 'PURCHASE',
          sourceId: pur.id,
          reference: pur.purchaseNo,
          description: `Stock purchase from ${pur.supplierName}`,
          actorUserId: pur.userId,
          actorUserName: pur.enteredBy,
          rawLines,
        })
      );
    }

    const supPayments = supplierPaymentMockService.getPaymentsByBranch(branchScope);
    for (const sp of supPayments) {
      pushIfValid(
        this.buildEntry({
          id: `JV-SPAY-${sp.id}`,
          entryNo: sp.paymentNo,
          timestamp: sp.paymentDate || sp.createdAt,
          branchId: sp.branchId,
          sourceType: 'SUPPLIER_PAYMENT',
          sourceId: sp.id,
          reference: sp.paymentNo,
          description: `Supplier payment to ${sp.supplierName} (Zero expense)`,
          actorUserId: sp.userId,
          actorUserName: sp.userName,
          rawLines: [
            { coaCode: '2010', debit: sp.amount, branchId: sp.branchId, subledgerAccountId: sp.supplierId },
            { accountId: sp.paymentAccountId, credit: sp.amount, branchId: sp.branchId },
          ],
        })
      );
    }

    const purReturns = purchaseReturnMockService.getReturnsByBranch(branchScope);
    for (const pr of purReturns) {
      const payRed = roundMoney(pr.payableReduction ?? pr.totalReturnValue);
      const cashRef = roundMoney(pr.cashRefundReceived || 0);
      const supAdv = roundMoney(pr.supplierAdvanceCreated || 0);
      // Guard balance in case historical mock objects omitted explicit split fields
      const crTotal = roundMoney(payRed + cashRef + supAdv);
      const rawLines: RawJournalLineSpec[] = [];
      if (payRed > 0) rawLines.push({ coaCode: '2010', debit: payRed, branchId: pr.branchId, subledgerAccountId: pr.supplierId });
      if (cashRef > 0) rawLines.push({ accountId: pr.receivingAccountId, paymentAccountType: 'PHYSICAL_CASH', debit: cashRef, branchId: pr.branchId });
      if (supAdv > 0) rawLines.push({ coaCode: '1070', debit: supAdv, branchId: pr.branchId, subledgerAccountId: pr.supplierId });
      rawLines.push({ coaCode: '1050', credit: crTotal > 0 ? crTotal : pr.totalReturnValue, branchId: pr.branchId });

      pushIfValid(
        this.buildEntry({
          id: `JV-PRET-${pr.id}`,
          entryNo: pr.returnNo,
          timestamp: pr.createdAt,
          branchId: pr.branchId,
          sourceType: 'PURCHASE_RETURN',
          sourceId: pr.id,
          reference: `${pr.returnNo} (${pr.purchaseNo})`,
          description: `Purchase return to ${pr.supplierName}`,
          actorUserId: pr.userId,
          actorUserName: pr.userName,
          rawLines,
        })
      );
    }

    // 6. Operating Expenses & Reversals
    const expenses = expenseMockService
      .getExpenses(branchScope)
      .filter((e) => e.status === 'POSTED' || e.status === 'REVERSED');
    for (const exp of expenses) {
      pushIfValid(
        this.buildEntry({
          id: `JV-EXP-${exp.id}`,
          entryNo: exp.expenseNo,
          timestamp: exp.postedAt || exp.createdAt,
          branchId: exp.branchId,
          sourceType: 'EXPENSE',
          sourceId: exp.id,
          reference: exp.expenseNo,
          description: `${exp.categoryName}: ${exp.payeeVendor}`,
          actorUserId: exp.userId,
          actorUserName: exp.userName,
          rawLines: [
            { coaCode: '5020', debit: exp.amount, branchId: exp.branchId, memo: exp.categoryName },
            { accountId: exp.paymentAccountId, paymentAccountType: exp.paymentAccountType, credit: exp.amount, branchId: exp.branchId },
          ],
        })
      );

      if (exp.status === 'REVERSED') {
        pushIfValid(
          this.buildEntry({
            id: `JV-EXPREV-${exp.id}`,
            entryNo: `REV-${exp.expenseNo}`,
            timestamp: exp.reversedAt || exp.createdAt,
            branchId: exp.branchId,
            sourceType: 'EXPENSE_REVERSAL',
            sourceId: exp.id,
            reference: exp.expenseNo,
            description: `Expense reversal: ${exp.categoryName}`,
            actorUserId: exp.reversedBy || exp.userId,
            actorUserName: exp.reversedBy || exp.userName,
            rawLines: [
              { accountId: exp.paymentAccountId, paymentAccountType: exp.paymentAccountType, debit: exp.amount, branchId: exp.branchId },
              { coaCode: '5020', credit: exp.amount, branchId: exp.branchId },
            ],
          })
        );
      }
    }

    // 7. Money Services & Reversals
    const msTxns = moneyServiceMockService
      .getTransactions(branchScope)
      .filter((t) => t.status === 'POSTED' || t.status === 'REVERSED');
    for (const t of msTxns) {
      const forwardLines: RawJournalLineSpec[] = [];
      if (t.cashEffect > 0) {
        forwardLines.push({ accountId: t.cashAccountId, paymentAccountType: 'PHYSICAL_CASH', debit: t.cashEffect, branchId: t.branchId });
      } else if (t.cashEffect < 0) {
        forwardLines.push({ accountId: t.cashAccountId, paymentAccountType: 'PHYSICAL_CASH', credit: Math.abs(t.cashEffect), branchId: t.branchId });
      }

      if (t.walletEffect > 0) {
        forwardLines.push({ accountId: t.sourceAccountId, paymentAccountType: 'JAZZCASH', debit: t.walletEffect, branchId: t.branchId });
      } else if (t.walletEffect < 0) {
        forwardLines.push({ accountId: t.sourceAccountId, paymentAccountType: 'JAZZCASH', credit: Math.abs(t.walletEffect), branchId: t.branchId });
      }

      if (t.destinationAccountId && t.destinationWalletEffect) {
        if (t.destinationWalletEffect > 0) {
          forwardLines.push({ accountId: t.destinationAccountId, paymentAccountType: 'JAZZCASH', debit: t.destinationWalletEffect, branchId: t.branchId });
        } else if (t.destinationWalletEffect < 0) {
          forwardLines.push({ accountId: t.destinationAccountId, paymentAccountType: 'JAZZCASH', credit: Math.abs(t.destinationWalletEffect), branchId: t.branchId });
        }
      }

      if ((t.outstandingAmount || 0) > 0) {
        forwardLines.push({ coaCode: '1060', debit: t.outstandingAmount, branchId: t.branchId, subledgerAccountId: t.customerId });
      }

      const fee = roundMoney(t.feeIncome ?? t.feeAmount ?? 0);
      if (fee > 0) {
        forwardLines.push({ coaCode: '4020', credit: fee, branchId: t.branchId, memo: `Fee ${t.providerName}` });
      }

      pushIfValid(
        this.buildEntry({
          id: `JV-MS-${t.id}`,
          entryNo: t.transactionNo,
          timestamp: t.postedAt || t.createdAt,
          branchId: t.branchId,
          sourceType: 'MONEY_SERVICE',
          sourceId: t.id,
          reference: t.transactionNo,
          description: `${t.transactionType} (${t.providerName}) — Principal Rs ${t.serviceAmount.toLocaleString()}`,
          actorUserId: t.userId,
          actorUserName: t.userName,
          rawLines: forwardLines,
        })
      );

      if (t.status === 'REVERSED') {
        const invLines = forwardLines.map((l) => ({
          ...l,
          debit: l.credit || 0,
          credit: l.debit || 0,
        }));
        pushIfValid(
          this.buildEntry({
            id: `JV-MSREV-${t.id}`,
            entryNo: `REV-${t.transactionNo}`,
            timestamp: t.reversedAt || t.postedAt || t.createdAt,
            branchId: t.branchId,
            sourceType: 'MONEY_SERVICE_REVERSAL',
            sourceId: t.id,
            reference: t.transactionNo,
            description: `Reversal of ${t.transactionNo}: ${t.reversalReason || 'Reversed'}`,
            actorUserId: t.reversedBy || t.userId,
            actorUserName: t.reversedBy || t.userName,
            rawLines: invLines,
          })
        );
      }
    }

    // 7B. Money Service & Easy Load Later Receivable Collections
    const serviceCollections = ledgerByRef.filter(
      (e) =>
        e.type === 'CUSTOMER_PAYMENT' &&
        (e.sourceType === 'MONEY_SERVICE_RECEIVABLE_COLLECTION' ||
          e.sourceType === 'EASY_LOAD_RECEIVABLE_COLLECTION')
    );
    for (const sc of serviceCollections) {
      const isEl = sc.sourceType === 'EASY_LOAD_RECEIVABLE_COLLECTION';
      pushIfValid(
        this.buildEntry({
          id: `JV-SCOL-${sc.id}`,
          entryNo: sc.reference,
          timestamp: sc.timestamp,
          branchId: sc.branchId,
          sourceType: isEl ? 'EASY_LOAD_COLLECTION' : 'MONEY_SERVICE_COLLECTION',
          sourceId: sc.sourceId,
          reference: sc.reference,
          description: `${isEl ? 'Easy Load' : 'Money Service'} receivable collection`,
          actorUserId: sc.actorUserId,
          actorUserName: sc.userName,
          rawLines: [
            { accountId: sc.accountId, debit: sc.moneyIn, branchId: sc.branchId },
            { coaCode: '1060', credit: sc.moneyIn, branchId: sc.branchId },
          ],
        })
      );
    }

    // 8. Easy Load Purchases, Vendor Payments, Vendor Returns & Sales
    const loadPurchases = loadVendorLedgerMockService.getPurchases(branchScope);
    for (const lp of loadPurchases) {
      const rawLines: RawJournalLineSpec[] = [
        { coaCode: '1040', debit: lp.purchaseCost, branchId: lp.branchId, subledgerAccountId: lp.loadAccountId, memo: `Load float cost (Face ${lp.faceValue})` },
      ];
      if (lp.paidAmount > 0) {
        rawLines.push({ accountId: lp.paymentAccountId, paymentAccountType: 'PHYSICAL_CASH', credit: lp.paidAmount, branchId: lp.branchId });
      }
      if (lp.creditPayable > 0) {
        rawLines.push({ coaCode: '2020', credit: lp.creditPayable, branchId: lp.branchId, subledgerAccountId: lp.vendorId });
      }
      pushIfValid(
        this.buildEntry({
          id: `JV-ELPUR-${lp.id}`,
          entryNo: lp.purchaseNo,
          timestamp: lp.timestamp,
          branchId: lp.branchId,
          sourceType: 'EASY_LOAD_PURCHASE',
          sourceId: lp.id,
          reference: lp.purchaseNo,
          description: `Easy Load purchase ${lp.providerName} (Face Rs ${lp.faceValue}, Cost Rs ${lp.purchaseCost})`,
          actorUserId: lp.actorUserId,
          actorUserName: lp.actorUserName,
          rawLines,
        })
      );
    }

    const lvPayments = loadVendorLedgerMockService.getVendorPayments(branchScope);
    for (const lvp of lvPayments) {
      pushIfValid(
        this.buildEntry({
          id: `JV-ELVP-${lvp.id}`,
          entryNo: lvp.paymentNo,
          timestamp: lvp.timestamp,
          branchId: lvp.branchId,
          sourceType: 'EASY_LOAD_VENDOR_PAYMENT',
          sourceId: lvp.id,
          reference: lvp.paymentNo,
          description: `Easy Load vendor payment to ${lvp.vendorName}`,
          actorUserId: lvp.actorUserId,
          actorUserName: lvp.actorUserName,
          rawLines: [
            { coaCode: '2020', debit: lvp.amount, branchId: lvp.branchId, subledgerAccountId: lvp.vendorId },
            { accountId: lvp.paymentAccountId, credit: lvp.amount, branchId: lvp.branchId },
          ],
        })
      );
    }

    const lvReturns = loadVendorLedgerMockService.getVendorReturns(branchScope);
    for (const lvr of lvReturns) {
      const rawLines: RawJournalLineSpec[] = [];
      if (lvr.payableReduced > 0) rawLines.push({ coaCode: '2020', debit: lvr.payableReduced, branchId: lvr.branchId, subledgerAccountId: lvr.vendorId });
      if (lvr.cashRefundReceived > 0) rawLines.push({ accountId: lvr.refundAccountId, paymentAccountType: 'PHYSICAL_CASH', debit: lvr.cashRefundReceived, branchId: lvr.branchId });
      if (lvr.advanceCreated > 0) rawLines.push({ coaCode: '1080', debit: lvr.advanceCreated, branchId: lvr.branchId, subledgerAccountId: lvr.vendorId });
      rawLines.push({ coaCode: '1040', credit: lvr.returnCreditAmount, branchId: lvr.branchId, subledgerAccountId: lvr.loadAccountId });

      pushIfValid(
        this.buildEntry({
          id: `JV-ELVR-${lvr.id}`,
          entryNo: lvr.returnNo,
          timestamp: lvr.timestamp,
          branchId: lvr.branchId,
          sourceType: 'EASY_LOAD_VENDOR_RETURN',
          sourceId: lvr.id,
          reference: lvr.returnNo,
          description: `Easy Load vendor return to ${lvr.vendorName}`,
          actorUserId: lvr.actorUserId,
          actorUserName: lvr.actorUserName,
          rawLines,
        })
      );
    }

    const elTxns = easyLoadMockService
      .getTransactions(branchScope)
      .filter((t) => t.status === 'SUCCESS' || t.status === 'REVERSED');
    for (const el of elTxns) {
      const costBasis = roundMoney(el.costBasisSnapshot ?? el.faceValue);
      const margin = roundMoney(el.marginProfit ?? roundMoney(el.customerCharged - costBasis));
      const comm = roundMoney(el.providerCommission || 0);
      const paid = roundMoney(el.paidAmount ?? el.customerCharged);
      const out = roundMoney(el.outstandingAmount || 0);

      const forwardLines: RawJournalLineSpec[] = [];
      if (paid > 0) {
        forwardLines.push({
          accountId: el.collectionAccountId,
          paymentAccountType: 'PHYSICAL_CASH',
          debit: paid,
          branchId: el.branchId,
        });
      }
      if (out > 0) {
        forwardLines.push({
          coaCode: '1060',
          debit: out,
          branchId: el.branchId,
          subledgerAccountId: el.customerId,
        });
      }
      if (costBasis > 0) {
        forwardLines.push({
          coaCode: '1040',
          credit: costBasis,
          branchId: el.branchId,
          subledgerAccountId: el.loadAccountId,
        });
      }
      if (margin > 0) {
        forwardLines.push({
          coaCode: '4030',
          credit: margin,
          branchId: el.branchId,
          memo: `Easy Load margin (${el.providerName})`,
        });
      } else if (margin < 0) {
        forwardLines.push({
          coaCode: '4030',
          debit: Math.abs(margin),
          branchId: el.branchId,
        });
      }
      if (comm > 0) {
        forwardLines.push(
          { coaCode: '1085', debit: comm, branchId: el.branchId, memo: `Commission ${el.providerName}` },
          { coaCode: '4030', credit: comm, branchId: el.branchId, memo: `Provider commission ${el.providerName}` }
        );
      }

      pushIfValid(
        this.buildEntry({
          id: `JV-EL-${el.id}`,
          entryNo: el.transactionNo,
          timestamp: el.postedAt || el.createdAt,
          branchId: el.branchId,
          sourceType: 'EASY_LOAD_SALE',
          sourceId: el.id,
          reference: el.transactionNo,
          description: `${el.saleType === 'PACKAGE' ? 'Package' : 'Easy Load'} (${el.providerName}) Face Rs ${el.faceValue}`,
          actorUserId: el.userId,
          actorUserName: el.userName,
          rawLines: forwardLines,
        })
      );

      if (el.status === 'REVERSED') {
        const invLines = forwardLines.map((l) => ({
          ...l,
          debit: l.credit || 0,
          credit: l.debit || 0,
        }));
        pushIfValid(
          this.buildEntry({
            id: `JV-ELREV-${el.id}`,
            entryNo: `REV-${el.transactionNo}`,
            timestamp: el.reversedAt || el.postedAt || el.createdAt,
            branchId: el.branchId,
            sourceType: 'EASY_LOAD_REVERSAL',
            sourceId: el.id,
            reference: el.transactionNo,
            description: `Easy Load reversal: ${el.reversalReason || 'Reversed'}`,
            actorUserId: el.reversedById || el.userId,
            actorUserName: el.reversedBy || el.userName,
            rawLines: invLines,
          })
        );
      }
    }

    // 9. Internal Transfers, Inter-Branch Cash Transfers & Physical Settlements
    const transfers = accountTransferMockService
      .getTransfers(branchScope)
      .filter((t) => t.status === 'COMPLETED');
    for (const t of transfers) {
      pushIfValid(
        this.buildEntry({
          id: `JV-ITRF-${t.id}`,
          entryNo: t.reference,
          timestamp: t.timestamp,
          branchId: t.branchId,
          sourceType: 'INTERNAL_TRANSFER',
          sourceId: t.id,
          reference: t.reference,
          description: `Internal transfer: ${t.fromAccountName} -> ${t.toAccountName}`,
          actorUserId: t.userId,
          actorUserName: t.userName,
          rawLines: [
            { accountId: t.toAccountId, debit: t.amount, branchId: t.branchId },
            { accountId: t.fromAccountId, credit: t.amount, branchId: t.branchId },
          ],
        })
      );
    }

    const cashTransfers = interBranchCashTransferMockService.getTransfers('ALL');
    for (const ct of cashTransfers) {
      if (ct.status === 'IN_TRANSIT' || ct.status === 'RECEIVED') {
        if (matchesBranch(ct.sourceBranchId)) {
          pushIfValid(
            this.buildEntry({
              id: `JV-IBCD-${ct.id}`,
              entryNo: ct.transferNo,
              timestamp: ct.dispatchedAt || ct.createdAt,
              branchId: ct.sourceBranchId,
              sourceType: 'INTER_BRANCH_CASH_DISPATCH',
              sourceId: ct.id,
              reference: ct.transferNo,
              description: `Inter-branch cash dispatch ${ct.sourceBranchName} -> ${ct.destinationBranchName}`,
              actorUserId: ct.dispatchedByUserId || ct.initiatedByUserId,
              actorUserName: ct.dispatchedByName || ct.initiatedByName,
              rawLines: [
                { coaCode: '1015', debit: ct.amount, branchId: ct.sourceBranchId, memo: 'Cash In Transit' },
                { coaCode: '1010', credit: ct.amount, branchId: ct.sourceBranchId, subledgerAccountId: ct.sourceAccountId },
              ],
            })
          );
        }
        if (ct.status === 'RECEIVED' && matchesBranch(ct.destinationBranchId)) {
          const received = roundMoney(ct.actualReceivedAmount ?? ct.amount);
          const diff = roundMoney(ct.amount - received);
          const rawLines: RawJournalLineSpec[] = [
            { coaCode: '1010', debit: received, branchId: ct.destinationBranchId, subledgerAccountId: ct.destinationAccountId },
            { coaCode: '1015', credit: ct.amount, branchId: ct.destinationBranchId, memo: 'Cleared Cash In Transit' },
          ];
          if (diff > 0) {
            rawLines.push({ coaCode: '5040', debit: diff, branchId: ct.destinationBranchId, memo: 'Transit shortage' });
          } else if (diff < 0) {
            rawLines.push({ coaCode: '5040', credit: Math.abs(diff), branchId: ct.destinationBranchId, memo: 'Transit overage' });
          }
          pushIfValid(
            this.buildEntry({
              id: `JV-IBCR-${ct.id}`,
              entryNo: `${ct.transferNo}-RCV`,
              timestamp: ct.receivedAt || ct.dispatchedAt || ct.createdAt,
              branchId: ct.destinationBranchId,
              sourceType: 'INTER_BRANCH_CASH_RECEIVE',
              sourceId: ct.id,
              reference: ct.transferNo,
              description: `Inter-branch cash receipt at ${ct.destinationBranchName}`,
              actorUserId: ct.receivedByUserId || ct.initiatedByUserId,
              actorUserName: ct.receivedByName || ct.initiatedByName,
              rawLines,
            })
          );
        }
      }
    }

    const settlements = settlementMockService
      .getSettlements(branchScope)
      .filter((s) => (s.acceptedAmount || 0) > 0 && s.status !== 'RETURNED' && s.status !== 'REJECTED');
    for (const s of settlements) {
      const amt = roundMoney(s.acceptedAmount || 0);
      pushIfValid(
        this.buildEntry({
          id: `JV-SET-${s.id}`,
          entryNo: s.settlementNo,
          timestamp: s.acknowledgedAt || s.submittedAt,
          branchId: s.branchId,
          sourceType: 'SETTLEMENT',
          sourceId: s.id,
          reference: s.settlementNo,
          description: `Custody settlement: ${s.userName} -> ${s.destinationAccountName || 'Safe'} (Revenue = 0)`,
          actorUserId: s.acknowledgedById || s.userId,
          actorUserName: s.acknowledgedBy || s.userName,
          rawLines: [
            { coaCode: '1010', debit: amt, branchId: s.branchId, subledgerAccountId: s.destinationAccountId },
            { coaCode: '1010', credit: amt, branchId: s.branchId, subledgerAccountId: s.sourceAccountId },
          ],
        })
      );
    }

    // 10. Inventory Damage, Loss & Non-Retail Adjustments + Branch Stock Transfers
    const allMovs = stockMovementMockService.getAllMovements();
    const movById = new Map(allMovs.map((m) => [m.id, m]));
    const stockTransfers = branchStockTransferMockService.getTransfers();
    for (const st of stockTransfers) {
      if (st.status !== 'IN_TRANSIT' && st.status !== 'RECEIVED' && st.status !== 'PARTIALLY_RECEIVED') {
        continue;
      }
      const dispatchCost = roundMoney(
        (st.outMovementIds || []).reduce((sum, mId) => {
          const m = movById.get(mId);
          return sum + (m ? roundMoney(m.totalCostSnapshot ?? Math.abs(m.quantity) * m.unitCostSnapshot) : 0);
        }, 0)
      );
      if (dispatchCost <= 0) continue;

      if (matchesBranch(st.fromBranchId)) {
        pushIfValid(
          this.buildEntry({
            id: `JV-BST-OUT-${st.id}`,
            entryNo: st.transferNo,
            timestamp: st.dispatchDate,
            branchId: st.fromBranchId,
            sourceType: 'INVENTORY_ADJUSTMENT',
            sourceId: st.id,
            reference: st.transferNo,
            description: `Branch stock dispatch ${st.fromBranchId} -> ${st.toBranchId}`,
            actorUserId: st.dispatchedBy,
            actorUserName: st.dispatchedBy,
            rawLines: [
              { coaCode: '1055', debit: dispatchCost, branchId: st.fromBranchId, memo: 'Stock In Transit' },
              { coaCode: '1050', credit: dispatchCost, branchId: st.fromBranchId, memo: 'Inventory Out' },
            ],
          })
        );
      }

      if ((st.status === 'RECEIVED' || st.status === 'PARTIALLY_RECEIVED') && matchesBranch(st.toBranchId)) {
        const receivedCost = roundMoney(
          (st.inMovementIds || []).reduce((sum, mId) => {
            const m = movById.get(mId);
            return sum + (m ? roundMoney(m.totalCostSnapshot ?? Math.abs(m.quantity) * m.unitCostSnapshot) : 0);
          }, 0)
        );
        const shortfall = roundMoney(dispatchCost - receivedCost);
        const rawLines: RawJournalLineSpec[] = [];
        if (receivedCost > 0) {
          rawLines.push({ coaCode: '1050', debit: receivedCost, branchId: st.toBranchId, memo: 'Received transferred stock' });
        }
        if (shortfall > 0) {
          rawLines.push({ coaCode: '5030', debit: shortfall, branchId: st.toBranchId, memo: 'Stock transit shortage' });
        }
        rawLines.push({ coaCode: '1055', credit: dispatchCost, branchId: st.toBranchId, memo: 'Cleared Stock In Transit' });

        pushIfValid(
          this.buildEntry({
            id: `JV-BST-IN-${st.id}`,
            entryNo: `${st.transferNo}-RCV`,
            timestamp: st.receivedDate || st.dispatchDate,
            branchId: st.toBranchId,
            sourceType: 'INVENTORY_ADJUSTMENT',
            sourceId: st.id,
            reference: st.transferNo,
            description: `Branch stock receipt ${st.fromBranchId} -> ${st.toBranchId}`,
            actorUserId: st.receivedBy || st.dispatchedBy,
            actorUserName: st.receivedBy || st.dispatchedBy,
            rawLines,
          })
        );
      }
    }

    const invAdjustments = allMovs
      .filter(
        (m) =>
          m.status === 'POSTED' &&
          matchesBranch(m.branchId) &&
          (m.movementType === 'DAMAGE_OUT' ||
            m.movementType === 'LOSS_OUT' ||
            m.movementType === 'ADJUSTMENT_OUT' ||
            m.movementType === 'RECONCILIATION_OUT' ||
            m.movementType === 'ADJUSTMENT_IN' ||
            m.movementType === 'RECONCILIATION_IN')
      );
    for (const m of invAdjustments) {
      const val = roundMoney(m.totalCostSnapshot ?? Math.abs(m.quantity) * m.unitCostSnapshot);
      if (val <= 0) continue;
      const isOut =
        m.movementType === 'DAMAGE_OUT' ||
        m.movementType === 'LOSS_OUT' ||
        m.movementType === 'ADJUSTMENT_OUT' ||
        m.movementType === 'RECONCILIATION_OUT';
      pushIfValid(
        this.buildEntry({
          id: `JV-INV-${m.id}`,
          entryNo: m.movementNo,
          timestamp: m.createdAt,
          branchId: m.branchId,
          sourceType: 'INVENTORY_ADJUSTMENT',
          sourceId: m.id,
          reference: m.sourceReference || m.movementNo,
          description: `${m.movementType} (${Math.abs(m.quantity)} units) — ${m.reasonCode || 'Stock Control'}`,
          actorUserId: m.userId,
          actorUserName: m.userId,
          rawLines: isOut
            ? [
                { coaCode: '5030', debit: val, branchId: m.branchId },
                { coaCode: '1050', credit: val, branchId: m.branchId },
              ]
            : [
                { coaCode: '1050', debit: val, branchId: m.branchId },
                { coaCode: '5030', credit: val, branchId: m.branchId },
              ],
        })
      );
    }

    return entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }
}

export const accountingProjectionService = new AccountingProjectionService();

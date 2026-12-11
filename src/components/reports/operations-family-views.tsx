/**
 * Operational Families Views (`Money Services`, `Easy Load`, `Cash & Settlements`)
 * Laghari Communication Management System
 */

import React from 'react';
import {
  AccountReconciliationItem,
  DailyReconciliationData,
  EasyLoadNetworkRow,
  MoneyServiceProviderRow,
} from '../../types/reports';
import { PhysicalCashCustodyBreakdown } from '../../services/account/paymentAccountMockService';
import { AccountTransferRecord } from '../../services/account/accountTransferMockService';
import { InterBranchCashTransfer } from '../../services/account/interBranchCashTransferMockService';
import { AccountLedgerEntry } from '../../services/account/accountLedgerMockService';
import { SettlementRecord } from '../../services/settlement/settlementMockService';
import { UserCashOverviewRow } from '../../types/accounting';
import { MoneyServiceTransaction } from '../../types/moneyService';
import { EasyLoadTransaction } from '../../services/easyLoad/easyLoadMockService';
import {
  LoadPurchaseRecord,
  LoadVendorReturnRecord,
} from '../../services/easyLoad/loadVendorLedgerMockService';
import { ReportKpiCard } from './report-kpi-card';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { cn } from '../../utils/cn';
import { ChevronRight, Users, ArrowRight, Send, Zap, Wallet } from 'lucide-react';

export interface MoneyServicesFamilyProps {
  subTab: 'transactions' | 'accounts';
  onSubTabChange: (t: 'transactions' | 'accounts') => void;
  summary: {
    principalVolume: number;
    feeIncome: number;
    postedCount: number;
    outstandingReceivables: number;
  };
  transactions: MoneyServiceTransaction[];
  providers: MoneyServiceProviderRow[];
  onOpenTxnDetail: (txnId: string) => void;
}

export const MoneyServicesFamilyView: React.FC<MoneyServicesFamilyProps> = ({
  subTab,
  onSubTabChange,
  summary,
  transactions,
  providers,
  onOpenTxnDetail,
}) => (
  <div className="space-y-3">
    <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
      {[
        { id: 'transactions', label: `Transactions (${transactions.length})` },
        { id: 'accounts', label: `Providers / Accounts (${providers.length})` },
      ].map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onSubTabChange(t.id as 'transactions' | 'accounts')}
          className={cn(
            'flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors',
            subTab === t.id ? 'bg-white text-slate-900 font-semibold shadow-2xs' : 'text-slate-600'
          )}
        >
          {t.label}
        </button>
      ))}
    </div>

    <div className="grid grid-cols-2 gap-2">
      <ReportKpiCard title="Principal Volume" amount={summary.principalVolume} variant="blue" icon={<Send className="h-4 w-4" />} subtitle="Excluded from revenue" />
      <ReportKpiCard title="Fee Income" amount={summary.feeIncome} variant="success" icon={<Send className="h-4 w-4" />} subtitle={`${summary.postedCount} posted`} />
    </div>

    {subTab === 'transactions' ? (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {transactions.length > 0 ? (
          transactions.map((txn) => (
            <button
              key={txn.id}
              type="button"
              onClick={() => onOpenTxnDetail(txn.id)}
              className="w-full p-3 text-left flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-900">{txn.transactionNo}</span>
                  <Badge variant={txn.status === 'POSTED' ? 'success' : 'error'} className="text-[9.5px]">
                    {txn.status}
                  </Badge>
                </div>
                <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                  {txn.transactionType} · {txn.providerName} · {txn.customerName || txn.customerMobile}
                </p>
                <p className="text-[10px] text-slate-400">
                  {txn.userName} · {txn.branchName} · {new Date(txn.postedAt || txn.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="text-right shrink-0 flex items-center gap-1.5">
                <div>
                  <CurrencyText amount={txn.serviceAmount} size="sm" className="font-semibold text-slate-900 block" />
                  <span className="text-[10px] text-emerald-700 font-medium">
                    Fee: Rs {txn.feeIncome.toLocaleString()}
                  </span>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              </div>
            </button>
          ))
        ) : (
          <div className="p-6 text-center text-xs text-slate-400">No Money Service transactions match filters.</div>
        )}
      </div>
    ) : (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {providers.map((p) => (
          <div key={p.providerId} className="p-3 flex items-center justify-between text-xs">
            <div>
              <span className="font-semibold text-slate-900 block">{p.providerName}</span>
              <span className="text-[10.5px] text-slate-500">
                Send Rs {p.sendVolume.toLocaleString()} · Cash Out Rs {p.cashOutVolume.toLocaleString()} · {p.transactionCount} txns
              </span>
            </div>
            <div className="text-right">
              <CurrencyText amount={p.feeIncome} size="sm" className="font-semibold text-emerald-700 block" />
              <span className="text-[10px] text-slate-400">Fee Income</span>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

export interface EasyLoadFamilyProps {
  subTab: 'providers' | 'purchases' | 'transactions' | 'packages' | 'vendors';
  onSubTabChange: (t: 'providers' | 'purchases' | 'transactions' | 'packages' | 'vendors') => void;
  summary: {
    faceValue: number;
    totalIncome: number;
    marginProfit: number;
    providerCommission: number;
    totalVendorPayables: number;
  };
  providers: EasyLoadNetworkRow[];
  loadBalances: Array<{
    accountId: string;
    accountName: string;
    providerName: string;
    branchName: string;
    currentBalance: number;
    estimatedCostValue: number;
  }>;
  purchases?: LoadPurchaseRecord[];
  packages?: Array<{
    packageId: string;
    packageName: string;
    packageCode: string;
    providerName: string;
    faceValue: number;
    purchaseCost?: number;
    defaultSellingPrice: number;
    tracksQuantity: boolean;
    availableQuantity?: number;
    soldUnitsInPeriod: number;
    totalCharged: number;
    totalMargin: number;
    status: string;
  }>;
  transactions: EasyLoadTransaction[];
  vendorRows: Array<{
    vendorId: string;
    vendorName: string;
    providerName: string;
    payableBalance: number;
    advanceBalance: number;
  }>;
  vendorReturns: LoadVendorReturnRecord[];
  onOpenCustomerDetail: (custId: string) => void;
}

export const EasyLoadFamilyView: React.FC<EasyLoadFamilyProps> = ({
  subTab,
  onSubTabChange,
  summary,
  providers,
  loadBalances,
  purchases = [],
  packages = [],
  transactions,
  vendorRows,
  vendorReturns,
  onOpenCustomerDetail,
}) => (
  <div className="space-y-3">
    <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 overflow-x-auto no-scrollbar">
      {[
        { id: 'providers', label: `Providers (${providers.length})` },
        { id: 'purchases', label: `Purchases (${purchases.length})` },
        { id: 'packages', label: `Packages (${packages.length})` },
        { id: 'transactions', label: `Transactions (${transactions.length})` },
        { id: 'vendors', label: `Vendors (${vendorRows.length})` },
      ].map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onSubTabChange(t.id as EasyLoadFamilyProps['subTab'])}
          className={cn(
            'flex-1 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors',
            subTab === t.id ? 'bg-white text-slate-900 font-semibold shadow-2xs' : 'text-slate-600'
          )}
        >
          {t.label}
        </button>
      ))}
    </div>

    <div className="grid grid-cols-2 gap-2">
      <ReportKpiCard title="Load Face Value" amount={summary.faceValue} variant="blue" icon={<Zap className="h-4 w-4" />} subtitle="Float volume (not revenue)" />
      <ReportKpiCard title="Easy Load Income" amount={summary.totalIncome} variant="success" icon={<Zap className="h-4 w-4" />} subtitle="Margin + Commission" />
    </div>

    {subTab === 'providers' && (
      <div className="space-y-2.5">
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {providers.map((p) => (
            <div key={p.providerId} className="p-3 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-900 block">{p.providerName}</span>
                <span className="text-[10.5px] text-slate-500">
                  {p.count} txns · Rate {p.successRate}% · Comm Rs {p.providerCommission.toLocaleString()}
                </span>
              </div>
              <div className="text-right">
                <CurrencyText amount={p.faceValue} size="sm" className="font-semibold text-slate-900 block" />
                <span className="text-[10px] text-emerald-700 font-medium">
                  Margin: Rs {p.feeIncome.toLocaleString()}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs space-y-1.5">
          <span className="text-[11px] font-semibold text-slate-700 block">
            Branch Load Wallets (Face Value vs Cost Basis)
          </span>
          {loadBalances.map((lb) => (
            <div key={lb.accountId} className="flex justify-between text-xs py-1 border-t border-slate-100">
              <span className="text-slate-700 truncate pr-2">
                {lb.accountName} ({lb.branchName})
              </span>
              <span className="font-mono tabular-nums text-right shrink-0">
                Rs {lb.currentBalance.toLocaleString()}
                <span className="text-[10px] text-slate-400 block">Cost Rs {lb.estimatedCostValue.toLocaleString()}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    )}

    {subTab === 'purchases' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {purchases.length > 0 ? (
          purchases.map((p) => (
            <div key={p.id} className="p-3 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-slate-900 block">
                  {p.purchaseNo} · {p.providerName}
                  {p.purchaseType === 'PACKAGE' && p.packageName
                    ? ` (${p.packageName} ×${p.packageQuantity || 1})`
                    : ''}
                </span>
                <p className="text-[10.5px] text-slate-500">
                  Vendor: {p.vendorName} · {p.branchName} · Paid Rs {p.paidAmount.toLocaleString()}
                </p>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <CurrencyText amount={p.purchaseCost} size="sm" className="font-semibold text-slate-900 block" />
                <span className="text-[10px] text-amber-700 font-medium">
                  {p.creditPayable > 0 ? `Payable Rs ${p.creditPayable.toLocaleString()}` : `Face Rs ${p.faceValue.toLocaleString()}`}
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="p-6 text-center text-xs text-slate-400">No Easy Load purchases in selected range.</div>
        )}
      </div>
    )}

    {subTab === 'packages' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {packages.length > 0 ? (
          packages.map((pkg) => (
            <div key={pkg.packageId} className="p-3 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-900 truncate">{pkg.packageName}</span>
                  <Badge variant={pkg.status === 'ACTIVE' ? 'success' : 'default'} className="text-[9.5px]">
                    {pkg.tracksQuantity ? `Avail: ${pkg.availableQuantity ?? 0}` : pkg.status}
                  </Badge>
                </div>
                <p className="text-[10.5px] text-slate-500 mt-0.5">
                  {pkg.providerName} · {pkg.packageCode} · Cost Rs {(pkg.purchaseCost ?? pkg.faceValue).toLocaleString()} · Sale Rs{' '}
                  {pkg.defaultSellingPrice.toLocaleString()}
                </p>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <span className="font-semibold text-slate-900 block">
                  {pkg.soldUnitsInPeriod} sold
                </span>
                <span className="text-[10px] text-emerald-700 font-medium">
                  Margin Rs {pkg.totalMargin.toLocaleString()}
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="p-6 text-center text-xs text-slate-400">No Easy Load packages configured yet.</div>
        )}
      </div>
    )}

    {subTab === 'transactions' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {transactions.length > 0 ? (
          transactions.map((el) => (
            <div
              key={el.id}
              onClick={() => el.customerId && onOpenCustomerDetail(el.customerId)}
              className={cn(
                'p-3 flex items-center justify-between gap-2 text-xs',
                el.customerId && 'hover:bg-slate-50 cursor-pointer'
              )}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-900">{el.transactionNo}</span>
                  <Badge variant={el.status === 'SUCCESS' ? 'success' : 'error'} className="text-[9.5px]">
                    {el.status}
                  </Badge>
                </div>
                <p className="text-[10.5px] text-slate-500 truncate mt-0.5">
                  {el.providerName} · {el.saleType} · {el.customerName} ({el.customerMobile})
                </p>
                <p className="text-[10px] text-slate-400">
                  {el.userName} · {el.branchName} · Cost Rs {el.costBasisSnapshot.toLocaleString()}
                </p>
              </div>
              <div className="text-right shrink-0">
                <CurrencyText amount={el.customerCharged} size="sm" className="font-semibold text-slate-900 block" />
                <span className="text-[10px] text-emerald-700 font-medium">
                  Margin Rs {(el.marginProfit ?? el.serviceFee).toLocaleString()}
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="p-6 text-center text-xs text-slate-400">No Easy Load transactions match filters.</div>
        )}
      </div>
    )}

    {subTab === 'vendors' && (
      <div className="space-y-2.5">
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {vendorRows.map((v) => (
            <div key={v.vendorId} className="p-3 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-900 block">{v.vendorName}</span>
                <span className="text-[10.5px] text-slate-500">{v.providerName}</span>
              </div>
              <div className="text-right">
                {v.payableBalance > 0 && (
                  <span className="text-rose-700 font-semibold block">
                    Payable: Rs {v.payableBalance.toLocaleString()}
                  </span>
                )}
                {v.advanceBalance > 0 && (
                  <span className="text-emerald-700 font-semibold block">
                    Advance: Rs {v.advanceBalance.toLocaleString()}
                  </span>
                )}
                {v.payableBalance === 0 && v.advanceBalance === 0 && (
                  <span className="text-slate-400">Settled (Rs 0)</span>
                )}
              </div>
            </div>
          ))}
        </div>

        {vendorReturns.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 text-[11px] font-semibold text-slate-600">
              Vendor Load Returns &amp; Credits ({vendorReturns.length})
            </div>
            {vendorReturns.map((r) => (
              <div key={r.id} className="p-3 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-slate-900 block">{r.returnNo} · {r.vendorName}</span>
                  <span className="text-[10.5px] text-slate-500">{r.providerName} · {r.reason}</span>
                  <span className="text-[10px] text-slate-400 block">{r.actorUserName}</span>
                </div>
                <div className="text-right">
                  <CurrencyText amount={r.returnCreditAmount} size="sm" className="font-semibold block" />
                  <span className="text-[10px] text-slate-500">Face {r.returnedFaceValue.toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    )}
  </div>
);

export interface CashSettlementsFamilyProps {
  subTab: 'cash-position' | 'accounts' | 'transfers' | 'settlements' | 'user-cash';
  onSubTabChange: (t: CashSettlementsFamilyProps['subTab']) => void;
  custodyBreakdown: PhysicalCashCustodyBreakdown;
  reconciliation: DailyReconciliationData;
  accountItems: AccountReconciliationItem[];
  ledgerEntries: AccountLedgerEntry[];
  transfers: AccountTransferRecord[];
  cashTransfers: InterBranchCashTransfer[];
  settlements: SettlementRecord[];
  userCashRows: UserCashOverviewRow[];
}

export const CashSettlementsFamilyView: React.FC<CashSettlementsFamilyProps> = ({
  subTab,
  onSubTabChange,
  custodyBreakdown,
  reconciliation,
  accountItems,
  transfers,
  cashTransfers,
  settlements,
  userCashRows,
}) => (
  <div className="space-y-3">
    <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 overflow-x-auto no-scrollbar">
      {[
        { id: 'cash-position', label: 'Cash Position' },
        { id: 'accounts', label: `Accounts (${accountItems.length})` },
        { id: 'transfers', label: `Transfers (${transfers.length + cashTransfers.length})` },
        { id: 'settlements', label: `Settlements (${settlements.length})` },
        { id: 'user-cash', label: `User Cash (${userCashRows.length})` },
      ].map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onSubTabChange(t.id as CashSettlementsFamilyProps['subTab'])}
          className={cn(
            'px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors',
            subTab === t.id ? 'bg-white text-slate-900 font-semibold shadow-2xs' : 'text-slate-600'
          )}
        >
          {t.label}
        </button>
      ))}
    </div>

    {subTab === 'cash-position' && (
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <ReportKpiCard title="Total Physical Cash" amount={custodyBreakdown.totalPhysicalCash} variant="default" icon={<Wallet className="h-4 w-4" />} />
          <ReportKpiCard title="Management Safe" amount={custodyBreakdown.managementSafeCash} variant="success" icon={<Wallet className="h-4 w-4" />} />
          <ReportKpiCard title="Expected Cash" amount={reconciliation.cashReconciliation.expectedClosingCash} variant="blue" icon={<Wallet className="h-4 w-4" />} />
          <ReportKpiCard
            title="Cash Variance"
            amount={reconciliation.cashReconciliation.cashVariance}
            variant={reconciliation.cashReconciliation.cashVariance === 0 ? 'success' : 'rose'}
            icon={<Wallet className="h-4 w-4" />}
          />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Super Admin Custody</span>
            <CurrencyText amount={custodyBreakdown.superAdminCustodyCash} size="sm" />
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Admin Custody</span>
            <CurrencyText amount={custodyBreakdown.adminCustodyCash} size="sm" />
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Sales User Tills</span>
            <CurrencyText amount={custodyBreakdown.salesCustodyCash} size="sm" />
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Cash In Transit</span>
            <CurrencyText amount={custodyBreakdown.cashInTransit} size="sm" />
          </div>
        </div>
      </div>
    )}

    {subTab === 'accounts' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {accountItems.map((acc) => (
          <div key={acc.accountId} className="p-3 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-900 truncate">{acc.accountName}</span>
                <Badge variant="outline" className="text-[9px]">{acc.accountType}</Badge>
              </div>
              <span className="text-[10px] text-slate-500">
                Open Rs {acc.openingBalance.toLocaleString()} · In Rs {acc.moneyIn.toLocaleString()} · Out Rs {acc.moneyOut.toLocaleString()}
              </span>
            </div>
            <div className="text-right shrink-0">
              <CurrencyText amount={acc.expectedClosing} size="sm" className="font-semibold block" />
              <span className="text-[9.5px] text-slate-400">{acc.reconciliationStatus}</span>
            </div>
          </div>
        ))}
      </div>
    )}

    {subTab === 'transfers' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {transfers.map((t) => (
          <div key={t.id} className="p-3 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="font-semibold text-slate-900 block truncate">
                {t.fromAccountName} <ArrowRight className="inline h-3 w-3" /> {t.toAccountName}
              </span>
              <span className="text-[10px] text-slate-400">{t.reference} · {t.userName}</span>
            </div>
            <CurrencyText amount={t.amount} size="sm" className="font-semibold shrink-0" />
          </div>
        ))}
        {cashTransfers.map((ct) => (
          <div key={ct.id} className="p-3 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="font-semibold text-slate-900 block truncate">
                {ct.sourceBranchName} <ArrowRight className="inline h-3 w-3" /> {ct.destinationBranchName}
              </span>
              <span className="text-[10px] text-slate-400">{ct.transferNo} · {ct.status}</span>
            </div>
            <CurrencyText amount={ct.amount} size="sm" className="font-semibold shrink-0" />
          </div>
        ))}
        {transfers.length === 0 && cashTransfers.length === 0 && (
          <div className="p-6 text-center text-xs text-slate-400">No internal or inter-branch transfers in range.</div>
        )}
      </div>
    )}

    {subTab === 'settlements' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {settlements.length > 0 ? (
          settlements.map((s) => (
            <div key={s.id} className="p-3 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-slate-900 block">{s.settlementNo} · {s.userName}</span>
                <span className="text-[10.5px] text-slate-500">
                  To {s.destinationAccountName || s.recipientSupervisorName} · {s.status}
                </span>
              </div>
              <div className="text-right shrink-0">
                <CurrencyText amount={s.acceptedAmount ?? s.submittedAmount} size="sm" className="font-semibold block" />
                {(s.remainingAmount || 0) > 0 && (
                  <span className="text-[10px] text-amber-700">Carry Rs {s.remainingAmount?.toLocaleString()}</span>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="p-6 text-center text-xs text-slate-400">No settlements recorded in selected period.</div>
        )}
      </div>
    )}

    {subTab === 'user-cash' && (
      <div className="space-y-2">
        <div className="bg-orange-50/70 border border-orange-200/80 rounded-xl p-2.5 flex items-center gap-2 text-xs text-orange-900">
          <Users className="h-4 w-4 shrink-0" />
          <span>Live cash held per user right now across authorized custody tills &amp; safes</span>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {userCashRows.map((u) => (
            <div key={`${u.accountId}-${u.userId}`} className="p-3 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-slate-900 block truncate">{u.userName}</span>
                <span className="text-[10.5px] text-slate-500 block truncate">
                  {u.role} · {u.branchName} · {u.accountName}
                </span>
                <span className="text-[10px] text-slate-400 tabular-nums">
                  In Rs {u.cashIn.toLocaleString()} · Out Rs {u.cashOut.toLocaleString()}
                </span>
              </div>
              <div className="text-right shrink-0">
                <CurrencyText amount={u.currentCashHeld} size="md" className="font-semibold text-slate-900 block" />
                {u.pendingSettlement > 0 && (
                  <span className="text-[10px] text-amber-700 font-medium">
                    Pending Set Rs {u.pendingSettlement.toLocaleString()}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    )}
  </div>
);

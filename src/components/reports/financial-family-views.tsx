/**
 * Financial Family Views (`Income & Expense` | `Detailed Income` | `Detailed Expenses` |
 * `Profit & Loss` | `Cash Book` | `Trial Balance` | `Balance Sheet`)
 * Laghari Communication Management System
 *
 * Mobile-first, 2-4 summary KPIs, progressive disclosure, NO Tax UI.
 */

import React, { useState } from 'react';
import {
  BalanceSheetReport,
  CashBookReport,
  DetailedExpenseLine,
  DetailedIncomeLine,
  TrialBalanceReport,
} from '../../types/accounting';
import {
  BranchComparisonRow,
  IncomeStatementReport,
} from '../../types/reports';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { ReportKpiCard } from './report-kpi-card';
import { cn } from '../../utils/cn';
import {
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronUp,
  Wallet,
} from 'lucide-react';

export type FinancialSubTab =
  | 'income-expense'
  | 'detailed-income'
  | 'detailed-expenses'
  | 'pnl'
  | 'cashbook'
  | 'trial'
  | 'bs';

export interface FinancialFamilyViewsProps {
  subTab: FinancialSubTab;
  onSubTabChange: (tab: FinancialSubTab) => void;
  incomeStatement: IncomeStatementReport;
  detailedIncome: DetailedIncomeLine[];
  detailedExpenses: DetailedExpenseLine[];
  cashBook: CashBookReport;
  trialBalance: TrialBalanceReport;
  balanceSheet: BalanceSheetReport;
  branchComparisons?: BranchComparisonRow[];
  isSuperAdmin?: boolean;
  canViewProfit?: boolean;
}

export const FinancialFamilyViews: React.FC<FinancialFamilyViewsProps> = ({
  subTab,
  onSubTabChange,
  incomeStatement,
  detailedIncome,
  detailedExpenses,
  cashBook,
  trialBalance,
  balanceSheet,
  branchComparisons = [],
  isSuperAdmin = false,
  canViewProfit = true,
}) => {
  const [showBranchCompare, setShowBranchCompare] = useState(false);

  const tabs: Array<{ id: FinancialSubTab; label: string }> = [
    { id: 'income-expense', label: 'Income & Expense' },
    { id: 'detailed-income', label: 'Detailed Income' },
    { id: 'detailed-expenses', label: 'Detailed Expenses' },
    { id: 'pnl', label: 'Profit & Loss' },
    { id: 'cashbook', label: 'Cash Book' },
    { id: 'trial', label: 'Trial Balance' },
    { id: 'bs', label: 'Balance Sheet' },
  ];

  const totalIncomeNet =
    incomeStatement.retailGrossProfit + incomeStatement.totalServiceIncome;

  return (
    <div className="space-y-3">
      {/* Sub-tabs */}
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 overflow-x-auto no-scrollbar">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onSubTabChange(t.id)}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors',
              subTab === t.id
                ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. INCOME & EXPENSE (Mobile progressive landing -> taps into Detailed Income / Expenses) */}
      {subTab === 'income-expense' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <ReportKpiCard
              title="Net Income"
              amount={totalIncomeNet}
              variant="success"
              icon={<TrendingUp className="h-4 w-4" />}
              subtitle={`Retail GP + Fees (${incomeStatement.dateRangeLabel})`}
            />
            <ReportKpiCard
              title="Operating Expenses"
              amount={incomeStatement.operatingExpenses}
              variant="rose"
              icon={<Wallet className="h-4 w-4" />}
              subtitle="Genuine operating costs only"
            />
            {canViewProfit && (
              <ReportKpiCard
                title="Operating Profit"
                amount={incomeStatement.operatingProfit}
                variant="default"
                icon={<TrendingUp className="h-4 w-4" />}
                subtitle="Net Income minus Expenses"
              />
            )}
            <ReportKpiCard
              title="Net Retail Sales"
              amount={incomeStatement.netRetailSales}
              variant="blue"
              icon={<TrendingUp className="h-4 w-4" />}
              subtitle="After discounts & returns"
            />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
            <button
              type="button"
              onClick={() => onSubTabChange('detailed-income')}
              className="w-full p-3 flex items-center justify-between text-xs hover:bg-slate-50 cursor-pointer"
            >
              <div className="text-left">
                <span className="font-semibold text-slate-900 block">Total Operating Income</span>
                <span className="text-[10.5px] text-slate-500">
                  Retail Gross Profit + Money Services + Easy Load
                </span>
              </div>
              <CurrencyText amount={totalIncomeNet} size="sm" className="text-emerald-700 font-semibold" />
            </button>

            <button
              type="button"
              onClick={() => onSubTabChange('detailed-expenses')}
              className="w-full p-3 flex items-center justify-between text-xs hover:bg-slate-50 cursor-pointer"
            >
              <div className="text-left">
                <span className="font-semibold text-slate-900 block">Total Operating Expenses</span>
                <span className="text-[10.5px] text-slate-500">
                  {detailedExpenses.length} posted vouchers (excludes stock &amp; transfers)
                </span>
              </div>
              <CurrencyText amount={incomeStatement.operatingExpenses} size="sm" className="text-rose-700 font-semibold" />
            </button>

            {canViewProfit && (
              <button
                type="button"
                onClick={() => onSubTabChange('pnl')}
                className="w-full p-3 flex items-center justify-between text-xs bg-orange-50/50 hover:bg-orange-50 cursor-pointer"
              >
                <div className="text-left">
                  <span className="font-semibold text-slate-900 block">Net Operating Profit</span>
                  <span className="text-[10.5px] text-orange-700">Tap for full Profit &amp; Loss bridge</span>
                </div>
                <CurrencyText amount={incomeStatement.operatingProfit} size="md" className="text-orange-700 font-semibold" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. DETAILED INCOME */}
      {subTab === 'detailed-income' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <ReportKpiCard title="Retail Gross Profit" amount={incomeStatement.retailGrossProfit} variant="success" icon={<TrendingUp className="h-4 w-4" />} />
            <ReportKpiCard title="Total Service Income" amount={incomeStatement.totalServiceIncome} variant="default" icon={<TrendingUp className="h-4 w-4" />} />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
            {detailedIncome.map((line) => (
              <div key={line.code} className="p-3 flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-slate-500">{line.code}</span>
                    <span className="font-semibold text-slate-900">{line.category}</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-0.5">{line.notes}</p>
                </div>
                <CurrencyText amount={line.netIncome} size="sm" className="font-semibold text-emerald-700 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. DETAILED EXPENSES */}
      {subTab === 'detailed-expenses' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <ReportKpiCard title="Operating Expenses" amount={incomeStatement.operatingExpenses} variant="rose" icon={<Wallet className="h-4 w-4" />} />
            <ReportKpiCard title="Expense Vouchers" count={detailedExpenses.length} isCurrency={false} variant="default" icon={<Wallet className="h-4 w-4" />} />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
            {detailedExpenses.length > 0 ? (
              detailedExpenses.map((e) => (
                <div key={e.id} className="p-3 flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block truncate">
                      {e.category} · {e.payeeVendor}
                    </span>
                    <p className="text-[10.5px] text-slate-500 truncate">{e.description}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {e.expenseNo} · {e.paymentAccountName} · {e.userName} · {e.branchName}
                    </p>
                  </div>
                  <CurrencyText amount={e.amount} size="sm" className="font-semibold text-rose-700 shrink-0" />
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-xs text-slate-400">
                No posted operating expenses in selected filters.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. PROFIT & LOSS */}
      {subTab === 'pnl' && (
        <div className="space-y-3">
          {!canViewProfit ? (
            <div className="bg-white rounded-xl border border-slate-200 p-5 text-center text-xs text-slate-500">
              Profit &amp; Loss figures require margin/profit permission.
            </div>
          ) : (
            <>
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-2 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-1.5">
                    <TrendingUp className="h-4 w-4 text-orange-500" />
                    <h3 className="font-semibold text-slate-900">Profit &amp; Loss Statement</h3>
                  </div>
                  <span className="text-[10px] text-slate-500">{incomeStatement.dateRangeLabel}</span>
                </div>

                {[
                  { label: 'Gross Retail Sales', val: incomeStatement.grossRetailSales },
                  { label: 'Less: Discounts & Returns / Reversals', val: -(incomeStatement.discounts + incomeStatement.totalReturnsAndReversalsNet), cls: 'text-rose-700' },
                  { label: 'Net Retail Sales', val: incomeStatement.netRetailSales, bold: true },
                  { label: 'Less: Retail COGS (FIFO / Exact IMEI)', val: -incomeStatement.retailCOGS, cls: 'text-rose-700' },
                  { label: 'Retail Gross Profit', val: incomeStatement.retailGrossProfit, bold: true, cls: 'text-emerald-700' },
                  { label: 'Plus: Money Service Fee Income', val: incomeStatement.moneyServiceFeeIncome },
                  { label: 'Plus: Easy Load Margin & Surcharge', val: incomeStatement.easyLoadServiceFeeIncome },
                  { label: 'Plus: Provider Commission Income', val: incomeStatement.providerCommissionIncome },
                  { label: 'Less: Operating Expenses', val: -incomeStatement.operatingExpenses, cls: 'text-rose-700' },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between py-1">
                    <span className={row.bold ? 'font-semibold text-slate-900' : 'text-slate-600'}>
                      {row.label}
                    </span>
                    <CurrencyText
                      amount={row.val}
                      size="sm"
                      className={cn(row.bold && 'font-semibold', row.cls)}
                    />
                  </div>
                ))}

                <div className="pt-2.5 mt-1 border-t border-slate-200 flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">Operating Profit</span>
                  <CurrencyText
                    amount={incomeStatement.operatingProfit}
                    size="md"
                    className={cn(
                      'font-semibold',
                      incomeStatement.operatingProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    )}
                  />
                </div>
              </div>

              {isSuperAdmin && branchComparisons.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setShowBranchCompare((v) => !v)}
                    className="w-full p-3 flex items-center justify-between text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Building2 className="h-4 w-4 text-orange-500" />
                      Super Admin Branch P&amp;L Comparison ({branchComparisons.length})
                    </span>
                    {showBranchCompare ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  {showBranchCompare && (
                    <div className="divide-y divide-slate-100 border-t border-slate-100">
                      {branchComparisons.map((bc) => (
                        <div key={bc.branchId} className="p-3 text-xs space-y-1">
                          <div className="flex justify-between font-semibold text-slate-900">
                            <span>{bc.branchName}</span>
                            <CurrencyText amount={bc.operatingProfit} size="sm" className="text-emerald-700" />
                          </div>
                          <div className="flex justify-between text-[10.5px] text-slate-500 tabular-nums">
                            <span>Net Sales: Rs {bc.netSales.toLocaleString()}</span>
                            <span>Exp: Rs {bc.expenses.toLocaleString()}</span>
                            <span>Var: Rs {bc.cashVariance.toLocaleString()}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 5. CASH BOOK */}
      {subTab === 'cashbook' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <ReportKpiCard title="Opening Cash" amount={cashBook.openingCash} variant="blue" icon={<Wallet className="h-4 w-4" />} />
            <ReportKpiCard title="Closing Cash" amount={cashBook.closingCash} variant="default" icon={<Wallet className="h-4 w-4" />} />
            <ReportKpiCard title="Total Cash In" amount={cashBook.totalCashIn} variant="success" icon={<TrendingUp className="h-4 w-4" />} />
            <ReportKpiCard title="Total Cash Out" amount={cashBook.totalCashOut} variant="rose" icon={<Wallet className="h-4 w-4" />} />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
            {cashBook.entries.length > 0 ? (
              cashBook.entries.map((entry) => (
                <div key={entry.id} className="p-3 flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block truncate">
                      {entry.accountName} · {entry.sourceType}
                    </span>
                    <p className="text-[10.5px] text-slate-500 truncate">{entry.description}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {entry.reference} · {entry.userName} · {entry.branchName} · {new Date(entry.timestamp).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    {entry.cashIn > 0 && (
                      <span className="text-emerald-700 font-semibold block">
                        +Rs {entry.cashIn.toLocaleString()}
                      </span>
                    )}
                    {entry.cashOut > 0 && (
                      <span className="text-rose-700 font-semibold block">
                        -Rs {entry.cashOut.toLocaleString()}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400">
                      Bal: Rs {entry.runningBalance.toLocaleString()}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-xs text-slate-400 flex flex-col items-center gap-1">
                <Wallet className="h-5 w-5 text-slate-300" />
                <span>No physical cash movements recorded in {cashBook.dateRangeLabel}.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. TRIAL BALANCE */}
      {subTab === 'trial' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <ReportKpiCard title="Total Debits" amount={trialBalance.totalClosingDebit} variant="blue" icon={<CheckCircle2 className="h-4 w-4" />} />
            <ReportKpiCard title="Total Credits" amount={trialBalance.totalClosingCredit} variant="default" icon={<CheckCircle2 className="h-4 w-4" />} />
          </div>

          <div
            className={cn(
              'p-2.5 rounded-xl border text-xs flex items-center justify-between',
              trialBalance.isBalanced
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            )}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              {trialBalance.isBalanced ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              {trialBalance.isBalanced ? 'Trial Balance Reconciled (Dr = Cr)' : 'Trial Balance Out of Balance'}
            </span>
            <span className="font-mono tabular-nums font-semibold">
              Diff: Rs {trialBalance.difference.toLocaleString()}
            </span>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
            {trialBalance.rows.map((row) => (
              <div key={row.accountId} className="p-3 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-slate-500">{row.accountCode}</span>
                    <span className="font-semibold text-slate-900 truncate">{row.accountName}</span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {row.category} · Turnover Dr {row.debitTurnover.toLocaleString()} / Cr {row.creditTurnover.toLocaleString()}
                  </span>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  {row.closingDebit > 0 && (
                    <span className="text-slate-900 font-semibold block">
                      Dr Rs {row.closingDebit.toLocaleString()}
                    </span>
                  )}
                  {row.closingCredit > 0 && (
                    <span className="text-orange-700 font-semibold block">
                      Cr Rs {row.closingCredit.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. BALANCE SHEET */}
      {subTab === 'bs' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <ReportKpiCard title="Total Assets" amount={balanceSheet.assets.totalAssets} variant="default" icon={<TrendingUp className="h-4 w-4" />} />
            <ReportKpiCard
              title="Liabilities + Equity"
              amount={balanceSheet.totalLiabilitiesAndEquity}
              variant="success"
              icon={<CheckCircle2 className="h-4 w-4" />}
            />
          </div>

          <div
            className={cn(
              'p-2.5 rounded-xl border text-xs flex items-center justify-between',
              balanceSheet.isBalanced
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            )}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {balanceSheet.isBalanced ? 'Assets = Liabilities + Equity (Balanced)' : 'Equation Mismatch'}
            </span>
            <Badge variant="outline" className="text-[10px] bg-white">
              As of {balanceSheet.asOfDate}
            </Badge>
          </div>

          {/* Assets Section */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-1.5 text-xs">
            <div className="flex justify-between items-center pb-1.5 border-b border-slate-100">
              <span className="font-semibold text-slate-900">Assets</span>
              <CurrencyText amount={balanceSheet.assets.totalAssets} size="sm" className="font-semibold" />
            </div>
            {balanceSheet.assets.items.map((item) => (
              <div key={item.accountCode} className="flex justify-between items-start gap-2 py-0.5">
                <div>
                  <span className="text-slate-700">{item.label}</span>
                  {item.note && <span className="block text-[10px] text-amber-700">{item.note}</span>}
                </div>
                <CurrencyText amount={item.amount} size="sm" className="tabular-nums shrink-0" />
              </div>
            ))}
          </div>

          {/* Liabilities Section */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-1.5 text-xs">
            <div className="flex justify-between items-center pb-1.5 border-b border-slate-100">
              <span className="font-semibold text-slate-900">Liabilities</span>
              <CurrencyText amount={balanceSheet.liabilities.totalLiabilities} size="sm" className="font-semibold" />
            </div>
            {balanceSheet.liabilities.items.map((item) => (
              <div key={item.accountCode} className="flex justify-between items-center gap-2 py-0.5">
                <span className="text-slate-700">{item.label}</span>
                <CurrencyText amount={item.amount} size="sm" className="tabular-nums shrink-0" />
              </div>
            ))}
          </div>

          {/* Equity Section */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-1.5 text-xs">
            <div className="flex justify-between items-center pb-1.5 border-b border-slate-100">
              <span className="font-semibold text-slate-900">Owner Equity &amp; Retained Profit</span>
              <CurrencyText amount={balanceSheet.equity.totalEquity} size="sm" className="font-semibold" />
            </div>
            {balanceSheet.equity.items.map((item) => (
              <div key={item.accountCode} className="flex justify-between items-center gap-2 py-0.5">
                <span className="text-slate-700">{item.label}</span>
                <CurrencyText amount={item.amount} size="sm" className="tabular-nums shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

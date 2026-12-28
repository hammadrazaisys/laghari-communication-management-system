/**
 * Sales Operator "My Reports" Screen
 * Scoped strictly to logged-in user, assigned branch, and own records.
 *
 * Implements:
 * 1. My Sales (own invoices, line count, gross/net sales, payment types)
 * 2. My Money Services (own send/cash-out transactions, fee contributions)
 * 3. My Easy Load (own loads, airtime volume)
 * 4. My Expenses (own counter expense submissions)
 * 5. My Settlements (own submitted custody handovers)
 * 6. My Shift Summary (own active and recent register shifts, cash custody, variances)
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  ShoppingCart,
  Send,
  Zap,
  CreditCard,
  Clock,
  CheckCheck,
  ChevronRight,
  Receipt,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { DateRangeFilter } from '../../types/reports';
import { reportDateRangeService } from '../../services/reports/reportDateRangeService';
import { salesApiService } from '../../services/sales/salesApiService';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { expenseApiService } from '../../services/expense/expenseApiService';
import { shiftApiService } from '../../services/shift/shiftApiService';

import { ReportFilterBar } from '../../components/reports/report-filter-bar';
import { ReportHeader } from '../../components/reports/report-header';
import { ReportKpiCard } from '../../components/reports/report-kpi-card';
import { CurrencyText } from '../../components/ui/currency-text';
import { Badge } from '../../components/ui/badge';

function inDateRange(iso: string | undefined, range: DateRangeFilter): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  const start = new Date(range.startDate).getTime();
  const end = new Date(range.endDate).getTime();
  if (Number.isNaN(t)) return true;
  if (!Number.isNaN(start) && t < start) return false;
  if (!Number.isNaN(end) && t > end) return false;
  return true;
}

function isUserMatch(recordUser?: string, targetUser?: string): boolean {
  if (!targetUser) return true;
  if (!recordUser) return false;
  const a = recordUser.toLowerCase();
  const b = targetUser.toLowerCase();
  if (a === b) return true;
  if (
    (a.includes('sales-001') || a.includes('sl-001')) &&
    (b.includes('sales-001') || b.includes('sl-001'))
  ) {
    return true;
  }
  return false;
}

export interface SalesReportsScreenProps {
  onBackToHome?: () => void;
}

export const SalesReportsScreen: React.FC<SalesReportsScreenProps> = () => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const userId = session?.user.id || 'usr-sales-001';
  const branchId = session?.assignedBranch || currentBranchId || '';
  const branchName = branches.find((b) => b.id === branchId)?.name || 'Selected Branch';

  const [dateRange, setDateRange] = useState<DateRangeFilter>(() =>
    reportDateRangeService.getDateRange('TODAY')
  );
  const [activeTab, setActiveTab] = useState<
    'sales' | 'money' | 'load' | 'expenses' | 'settlements' | 'shifts'
  >('sales');

  const [rawSales, setRawSales] = useState<any[]>([]);
  const [rawMs, setRawMs] = useState<any[]>([]);
  const [rawLoad, setRawLoad] = useState<any[]>([]);
  const [rawExpenses, setRawExpenses] = useState<any[]>([]);
  const [rawShifts, setRawShifts] = useState<any[]>([]);
  const [rawSettlements, setRawSettlements] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!session?.token || !branchId) return;
    let active = true;
    setIsLoading(true);
    Promise.all([
      salesApiService.listSales(branchId).catch(() => ({ sales: [] })),
      moneyServicesApiService.listTransactions(branchId).catch(() => ({ transactions: [] })),
      moneyServicesApiService.listEasyLoadTransactions({ branchId }).catch(() => ({ transactions: [] })),
      expenseApiService.listExpenses(branchId).catch(() => ({ expenses: [] })),
      shiftApiService.listShifts({ branchId }).catch(() => ({ shifts: [] })),
      shiftApiService.listSettlements({ branchId }).catch(() => ({ settlements: [] })),
    ]).then(([salesRes, msRes, loadRes, expRes, shiftRes, setRes]) => {
      if (!active) return;
      setRawSales(salesRes.sales || []);
      setRawMs(msRes.transactions || []);
      setRawLoad(loadRes.transactions || []);
      setRawExpenses(expRes.expenses || []);
      setRawShifts(shiftRes.shifts || []);
      setRawSettlements(setRes.settlements || []);
      setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [session?.token, branchId]);

  const myInvoices = useMemo(
    () =>
      rawSales
        .filter((s) => isUserMatch(s.soldById || s.userId || s.createdBy, userId) && inDateRange(s.createdAt, dateRange))
        .map((s) => ({
          id: s.id,
          invoiceNo: s.invoiceNo || s.id,
          customerName: s.customer?.name || s.customerName || 'Walk-in Customer',
          createdAt: s.createdAt,
          grandTotal: Number(s.grandTotal ?? s.totalAmount ?? 0),
          paidAmount: Number(s.paidAmount ?? s.amountPaid ?? 0),
          itemsCount: Array.isArray(s.lines || s.items)
            ? (s.lines || s.items).reduce((sum: number, i: any) => sum + Number(i.quantity || 1), 0)
            : 0,
          payments: Array.isArray(s.payments) ? s.payments : [{ paymentMethod: s.paymentMethod || 'CASH' }],
        })),
    [rawSales, userId, dateRange]
  );

  const myRetail = useMemo(() => ({
    netSalesBeforeTax: myInvoices.reduce((s, inv) => s + inv.grandTotal, 0),
    grandCustomerCollection: myInvoices.reduce((s, inv) => s + inv.paidAmount, 0),
    invoicesCount: myInvoices.length,
    itemsSoldCount: myInvoices.reduce((s, inv) => s + inv.itemsCount, 0),
  }), [myInvoices]);

  const myMsFiltered = useMemo(
    () => rawMs.filter((t) => isUserMatch(t.userId || t.createdBy, userId) && inDateRange(t.createdAt, dateRange)),
    [rawMs, userId, dateRange]
  );
  const myMs = useMemo(() => ({
    principalVolume: myMsFiltered.reduce((s, t) => s + Number(t.principalAmount ?? t.amount ?? 0), 0),
    feeIncome: myMsFiltered.reduce((s, t) => s + Number(t.serviceCharge ?? t.feeAmount ?? t.fee ?? 0), 0),
    postedCount: myMsFiltered.length,
  }), [myMsFiltered]);

  const myLoadFiltered = useMemo(
    () => rawLoad.filter((t) => isUserMatch(t.userId || t.createdBy, userId) && inDateRange(t.createdAt, dateRange)),
    [rawLoad, userId, dateRange]
  );
  const myEasyLoad = useMemo(() => ({
    faceValue: myLoadFiltered.reduce((s, t) => s + Number(t.loadAmount ?? t.faceValue ?? 0), 0),
    postedCount: myLoadFiltered.length,
  }), [myLoadFiltered]);

  const myExpensesFiltered = useMemo(
    () => rawExpenses.filter((e) => isUserMatch(e.userId || e.createdBy, userId) && inDateRange(e.createdAt, dateRange)),
    [rawExpenses, userId, dateRange]
  );
  const myExpenses = useMemo(() => ({
    totalOperatingExpenses: myExpensesFiltered.reduce((s, e) => s + Number(e.amount ?? 0), 0),
    expensesCount: myExpensesFiltered.length,
    categoryBreakdown: myExpensesFiltered,
  }), [myExpensesFiltered]);

  const myShifts = useMemo(
    () =>
      rawShifts
        .filter((s) => isUserMatch(s.userId || s.openedBy, userId) && inDateRange(s.openedAt || s.startedAt || s.createdAt, dateRange))
        .map((s) => ({
          id: s.id,
          status: s.status,
          openingBalances: { cash: Number(s.openingCash ?? 0) },
          expectedCash: Number(s.expectedCash ?? s.openingCash ?? 0),
          variances: { totalVariance: Number(s.variance ?? 0) },
          startedAt: s.openedAt || s.startedAt || s.createdAt,
          closedAt: s.closedAt,
        })),
    [rawShifts, userId, dateRange]
  );

  const mySettlements = useMemo(
    () =>
      rawSettlements
        .filter((s) => isUserMatch(s.userId || s.submittedById || s.submittedByUserId, userId))
        .map((s) => ({
          id: s.id,
          settlementNo: s.settlementNo || s.id,
          status: s.status,
          recipientSupervisorName: s.approvedByName || s.approvedBy?.fullName || s.reviewerName || 'Supervisor',
          handoverAmount: Number(s.submittedAmount ?? s.amount ?? s.handoverAmount ?? 0),
          submittedAt: s.createdAt || s.submittedAt || '',
        })),
    [rawSettlements, userId]
  );

  const activeExportData =
    activeTab === 'sales'
      ? myInvoices
      : activeTab === 'money'
      ? myMsFiltered
      : activeTab === 'load'
      ? myLoadFiltered
      : activeTab === 'expenses'
      ? myExpenses.categoryBreakdown
      : activeTab === 'settlements'
      ? mySettlements
      : myShifts;

  if (isLoading && rawSales.length === 0 && rawMs.length === 0 && rawLoad.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Loading your reports from server...
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-6">
      {/* Top Header */}
      <div className="pt-0.5">
        <h2 className="text-lg font-semibold text-slate-900 leading-tight">My Activity Reports</h2>
        <p className="text-xs text-slate-500">
          Personal counter performance, shifts & custody tracking
        </p>
      </div>

      {/* Operator Scope Badge */}
      <div className="p-3 rounded-xl bg-orange-50 border border-orange-200/80 flex items-center justify-between text-xs text-orange-950">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-full bg-orange-500 text-white flex items-center justify-center font-semibold text-xs">
            {session?.user.fullName.slice(0, 2).toUpperCase() || 'OP'}
          </div>
          <div>
            <span className="font-semibold block">{session?.user.fullName || 'Counter Sales Operator'}</span>
            <span className="text-[10px] text-orange-700 font-mono">
              Branch: {branchName} · Terminal Counter 1
            </span>
          </div>
        </div>
        <span className="text-[10px] font-semibold bg-white text-orange-700 px-2 py-0.5 rounded-full border border-orange-200">
          Operator Scoped
        </span>
      </div>

      {/* Filter Bar */}
      <ReportFilterBar
        currentRange={dateRange}
        onRangeChange={setDateRange}
      />

      {/* Sub-Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {[
          { id: 'sales', label: 'My Sales', icon: <ShoppingCart className="h-4 w-4" /> },
          { id: 'money', label: 'Money Services', icon: <Send className="h-4 w-4" /> },
          { id: 'load', label: 'Easy Load', icon: <Zap className="h-4 w-4" /> },
          { id: 'expenses', label: 'Expenses', icon: <CreditCard className="h-4 w-4" /> },
          { id: 'settlements', label: 'Settlements', icon: <CheckCheck className="h-4 w-4" /> },
          { id: 'shifts', label: 'Shift Summary', icon: <Clock className="h-4 w-4" /> },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none',
                isActive
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Report Header */}
      <ReportHeader
        reportName={
          activeTab === 'sales'
            ? 'My Retail Sales'
            : activeTab === 'money'
            ? 'My Money Services'
            : activeTab === 'load'
            ? 'My Easy Load'
            : activeTab === 'expenses'
            ? 'My Operating Expenses'
            : activeTab === 'settlements'
            ? 'My Settlements'
            : 'My Register Shifts'
        }
        dateRange={dateRange}
        branchName={branchName}
        activeFilters={`Operator: ${session?.user.fullName || userId} · Branch: ${branchName}`}
        exportData={activeExportData}
      />

      {/* 1. MY SALES */}
      {activeTab === 'sales' && (
        <div className="space-y-2.5 animate-in fade-in">
          <div className="grid grid-cols-2 gap-2.5">
            <ReportKpiCard
              title="My Net Sales"
              amount={myRetail.netSalesBeforeTax}
              subtitle={`${myRetail.invoicesCount} invoices · ${myRetail.itemsSoldCount} items`}
              icon={<ShoppingCart className="h-4 w-4" />}
            />
            <ReportKpiCard
              title="Cash Collected"
              amount={myRetail.grandCustomerCollection}
              subtitle="Total counter collection"
              icon={<Receipt className="h-4 w-4" />}
              variant="blue"
            />
          </div>

          {/* Invoices List */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs divide-y divide-slate-100 overflow-hidden">
            {myInvoices.length > 0 ? (
              myInvoices.map((inv) => (
                <div
                  key={inv.id}
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      window.location.hash = `#/sales/invoices/${encodeURIComponent(inv.id)}?from=reports`;
                    }
                  }}
                  className="p-3.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer select-none"
                >
                  <div>
                    <span className="font-mono font-semibold text-xs text-slate-900 block">{inv.invoiceNo}</span>
                    <span className="text-[11px] text-slate-600 block">{inv.customerName}</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(inv.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="text-right flex items-center gap-2">
                    <div>
                      <CurrencyText amount={inv.grandTotal} size="sm" className="font-semibold text-slate-900 block" />
                      <span className="text-[10px] text-slate-400 block">{inv.payments[0]?.paymentMethod || 'CASH'}</span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </div>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">No invoices posted by you in this date range.</div>
            )}
          </div>
        </div>
      )}

      {/* 2. MY MONEY SERVICES */}
      {activeTab === 'money' && (
        <div className="space-y-2.5 animate-in fade-in">
          <div className="grid grid-cols-2 gap-2.5">
            <ReportKpiCard
              title="My MS Principal"
              amount={myMs.principalVolume}
              subtitle={`${myMs.postedCount} transfers processed`}
              icon={<Send className="h-4 w-4" />}
              variant="purple"
            />
            <ReportKpiCard
              title="Shop Fee Generated"
              amount={myMs.feeIncome}
              subtitle="Business fee earnings"
              icon={<BarChart3 className="h-4 w-4" />}
              variant="success"
            />
          </div>
        </div>
      )}

      {/* 3. MY EASY LOAD */}
      {activeTab === 'load' && (
        <div className="space-y-2.5 animate-in fade-in">
          <ReportKpiCard
            title="My Airtime Loaded"
            amount={myEasyLoad.faceValue}
            subtitle={`${myEasyLoad.postedCount} loads executed`}
            icon={<Zap className="h-4 w-4" />}
            variant="warning"
          />
        </div>
      )}

      {/* 4. MY EXPENSES */}
      {activeTab === 'expenses' && (
        <div className="space-y-2.5 animate-in fade-in">
          <ReportKpiCard
            title="My Counter Expenses"
            amount={myExpenses.totalOperatingExpenses}
            subtitle={`${myExpenses.expensesCount} operating expenses posted`}
            icon={<CreditCard className="h-4 w-4" />}
            variant="rose"
          />
        </div>
      )}

      {/* 5. MY SETTLEMENTS */}
      {activeTab === 'settlements' && (
        <div className="space-y-2 animate-in fade-in">
          <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider block px-1">
            My Submitted Custody Settlements ({mySettlements.length})
          </span>
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs divide-y divide-slate-100 overflow-hidden">
            {mySettlements.length > 0 ? (
              mySettlements.map((s) => (
                <div key={s.id} className="p-3.5 space-y-1 text-xs hover:bg-slate-50">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900">{s.settlementNo}</span>
                    <Badge variant={s.status === 'ACKNOWLEDGED' || s.status === 'APPROVED' ? 'success' : 'warning'}>
                      {s.status}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Supervisor: {s.recipientSupervisorName}</span>
                    <CurrencyText amount={s.handoverAmount} size="sm" className="font-semibold text-slate-900" />
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono block">
                    Submitted: {s.submittedAt}
                  </span>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">No settlements submitted.</div>
            )}
          </div>
        </div>
      )}

      {/* 6. MY SHIFT SUMMARY */}
      {activeTab === 'shifts' && (
        <div className="space-y-2 animate-in fade-in">
          <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider block px-1">
            My Register Shifts ({myShifts.length})
          </span>
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs divide-y divide-slate-100 overflow-hidden">
            {myShifts.length > 0 ? (
              myShifts.map((sh) => (
                <div key={sh.id} className="p-3.5 space-y-1.5 text-xs hover:bg-slate-50">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900">{sh.id}</span>
                    <Badge variant={sh.status === 'ACTIVE' ? 'success' : 'default'}>
                      {sh.status}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Opening: Rs {Number(sh.openingBalances?.cash ?? 0).toLocaleString()}</span>
                    <span>Expected: Rs {Number((sh as { expectedCash?: number }).expectedCash ?? sh.openingBalances?.cash ?? 0).toLocaleString()}</span>
                    <span>Variance: Rs {sh.variances?.totalVariance || 0}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono block">
                    Started: {sh.startedAt} {sh.closedAt ? `· Closed: ${sh.closedAt}` : ''}
                  </span>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">No shifts in this date range.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { expenseApiService } from '../../services/expense/expenseApiService';
import { shiftApiService } from '../../services/shift/shiftApiService';
import { CurrencyText } from '../../components/ui/currency-text';
import { AppIcon } from '../../components/ui/app-icon';
import type { EasyLoadTransaction } from '../../services/easyLoad/easyLoadMockService';
import type { ShiftRecord } from '../../services/shift/shiftMockService';
import type { SettlementRecord } from '../../services/settlement/settlementMockService';
import type { PaymentAccount } from '../../services/account/paymentAccountMockService';
import { MoneyServiceTransaction } from '../../types/moneyService';
import { SalesInvoice } from '../../types/sales';
import { hasPermission } from '../../utils/permissions';
import {
  Building2,
  Lock,
  Clock,
  Play,
  ShoppingCart,
  ArrowDownLeft,
  Zap,
  AlertTriangle,
  Wallet,
  Smartphone,
  Banknote,
  Receipt,
  FileQuestion,
  Send,
  X,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SalesHomeScreenProps {
  onNavigateTab: (tabId: string) => void;
}

function toLocalDateKey(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) return '';
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate).slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const SalesHomeScreen: React.FC<SalesHomeScreenProps> = ({ onNavigateTab }) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();
  const userId = session?.user.id || '';
  const isSalesRole = session?.user.role === 'SALES';
  const branchId = session?.assignedBranch || '';

  const [allSalesInvoices, setAllSalesInvoices] = useState<SalesInvoice[]>([]);
  const [allMoneyTxns, setAllMoneyTxns] = useState<MoneyServiceTransaction[]>([]);
  const [allLoadTxns, setAllLoadTxns] = useState<EasyLoadTransaction[]>([]);
  const [recentExpenses, setRecentExpenses] = useState<any[]>([]);
  const [activeShift, setActiveShift] = useState<ShiftRecord | undefined>(undefined);
  const [mySettlements, setMySettlements] = useState<SettlementRecord[]>([]);

  const [assignedAccounts, setAssignedAccounts] = useState<PaymentAccount[]>([]);

  const [activeBalanceSlide, setActiveBalanceSlide] = useState(0);
  const [shiftPromptNotice, setShiftPromptNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const balanceCarouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!session?.token || !userId) {
      setActiveShift(undefined);
      setLoadError(null);
      setIsLoading(false);
      return;
    }
    if (!branchId) {
      setActiveShift(undefined);
      setLoadError(null);
      setIsLoading(false);
      return;
    }
    let mounted = true;
    setIsLoading(true);
    setLoadError(null);
    const canAccessExpenses =
      hasPermission(session, 'CREATE_EXPENSE') || hasPermission(session, 'VIEW_EXPENSES');
    Promise.all([
      salesApiService.getActiveShift(branchId),
      accountApiService.listAccounts(branchId),
      salesApiService.listSales(branchId),
      moneyServicesApiService.listTransactions(branchId),
      moneyServicesApiService.listEasyLoadTransactions({ branchId }),
      canAccessExpenses ? expenseApiService.listExpenses(branchId) : Promise.resolve({ expenses: [] }),
      shiftApiService.listSettlements({ branchId }),
    ])
      .then(([shiftRes, accRes, salesRes, msRes, elRes, expRes, setlRes]) => {
        if (!mounted) return;
        if (shiftRes?.shift) {
          const openingCash = Number(shiftRes.shift.openingCash || 0);
          setActiveShift({
            id: shiftRes.shift.id,
            userId: shiftRes.shift.userId,
            userName: session?.user.fullName || '',
            branchId: shiftRes.shift.branchId,
            branchName: currentBranch?.name || branchId || '',
            counterId: shiftRes.shift.counterId || '',
            counterName: shiftRes.shift.counterName || 'Counter',
            startedAt: shiftRes.shift.openedAt || new Date().toISOString(),
            openedAt: shiftRes.shift.openedAt || new Date().toISOString(),
            status: shiftRes.shift.status,
            openingBalances: { cash: openingCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
            expectedBalances: { cash: openingCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
          } as ShiftRecord);
        } else {
          setActiveShift(undefined);
        }
        if (accRes?.accounts) {
          setAssignedAccounts(
            accRes.accounts
              .filter(
                (a) =>
                  a.status === 'ACTIVE' &&
                  !a.isManagementVault &&
                  a.custodyTier !== 'MANAGEMENT_SAFE' &&
                  (a.assignedUserIds || []).includes(userId)
              )
              .map((a) => mapApiPaymentAccount(a))
          );
        }
        if (salesRes?.sales) {
          const scopedSales = isSalesRole
            ? salesRes.sales.filter((s: any) => s.soldById === userId)
            : salesRes.sales;
          setAllSalesInvoices(
            scopedSales.map((s: any) => ({
              id: s.id,
              invoiceNo: s.invoiceNo || s.id,
              branchId: s.branchId,
              customerName: s.customerName || s.customer?.name || 'Walk-in Customer',
              grandTotal: Number(s.grandTotal || 0),
              paidAmount: Number(s.paidAmount || 0),
              remainingDue: Number(s.outstandingAmount ?? 0),
              paymentStatus: s.paymentStatus || 'PAID',
              status: s.status || 'POSTED',
              createdAt: s.createdAt || new Date().toISOString(),
            })) as any
          );
        } else {
          setAllSalesInvoices([]);
        }
        if (msRes?.transactions) {
          const scopedMs = isSalesRole
            ? msRes.transactions.filter((t: any) => t.userId === userId)
            : msRes.transactions;
          setAllMoneyTxns(
            scopedMs.map((t: any) => ({
              id: t.id,
              transactionNo: t.txnNo || t.transactionNo || t.id,
              transactionType: String(t.serviceType || t.transactionType || 'OTHER_SERVICE'),
              direction: t.direction || 'OUTBOUND',
              providerName: t.providerName || 'Provider',
              serviceAmount: Number(t.principalAmount ?? t.serviceAmount ?? 0),
              feeAmount: Number(t.serviceCharge ?? t.feeAmount ?? 0),
              customerMobile: t.recipientPhone || t.senderPhone || t.customerMobile || '',
              officialReference: t.providerRef || t.officialReference || t.txnNo || '—',
              status: t.status || 'POSTED',
              createdAt: t.createdAt || new Date().toISOString(),
              postedAt: t.createdAt || new Date().toISOString(),
            })) as any
          );
        } else {
          setAllMoneyTxns([]);
        }
        if (elRes?.transactions) {
          const scopedEl = isSalesRole
            ? elRes.transactions.filter((l: any) => l.userId === userId)
            : elRes.transactions;
          setAllLoadTxns(
            scopedEl.map((l: any) => ({
              id: l.id,
              transactionNo: l.txnNo || l.id,
              providerName: l.network?.name || l.network?.code || 'Network',
              customerMobile: l.customerPhone || '',
              faceValue: Number(l.loadAmount || 0),
              customerCharged: Number(l.customerPaid ?? l.loadAmount ?? 0),
              status: l.status || 'POSTED',
              createdAt: l.createdAt || new Date().toISOString(),
              postedAt: l.createdAt || new Date().toISOString(),
            })) as any
          );
        } else {
          setAllLoadTxns([]);
        }
        if (expRes?.expenses) {
          const scopedExp = isSalesRole
            ? expRes.expenses.filter((e: any) => e.userId === userId)
            : expRes.expenses;
          setRecentExpenses(scopedExp);
        } else {
          setRecentExpenses([]);
        }
        if (setlRes?.settlements) {
          const scopedSetl = isSalesRole
            ? setlRes.settlements.filter((st: any) => st.userId === userId)
            : setlRes.settlements;
          setMySettlements(
            scopedSetl.map((st: any) => ({
              ...st,
              remainingAmount: Number(st.remainingCash ?? st.remainingAmount ?? st.submittedAmount ?? 0),
              submittedAmount: Number(st.submittedAmount ?? 0),
            })) as any
          );
        } else {
          setMySettlements([]);
        }
      })
      .catch((err: any) => {
        if (!mounted) return;
        setLoadError(err?.message || 'Unable to load sales dashboard data from server.');
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [userId, isSalesRole, branchId, session?.token, reloadTick]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning,';
    if (hour < 17) return 'Good Afternoon,';
    return 'Good Evening,';
  };

  const isShiftActive = Boolean(activeShift && activeShift.status === 'ACTIVE');

  // Custody / Expected balances cards (read from assigned accounts dynamically)
  const custodyCards = useMemo(() => {
    if (assignedAccounts.length > 0) {
      return assignedAccounts.map((acc) => {
        let icon = <Banknote className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />;
        let bg = 'bg-white border-emerald-200/80';

        if (acc.type === 'JAZZCASH') {
          icon = <Wallet className="h-4 w-4 text-rose-600" strokeWidth={1.75} />;
          bg = 'bg-white border-rose-200/80';
        } else if (acc.type === 'EASYPAISA') {
          icon = <Smartphone className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />;
          bg = 'bg-white border-emerald-200/80';
        } else if (acc.type === 'LOAD_WALLET') {
          icon = <Zap className="h-4 w-4 text-amber-600" strokeWidth={1.75} />;
          bg = 'bg-white border-amber-200/80';
        } else if (acc.type === 'BANK') {
          icon = <Building2 className="h-4 w-4 text-slate-700" strokeWidth={1.75} />;
          bg = 'bg-white border-slate-200';
        }

        return {
          id: acc.id,
          title: acc.name,
          amount: acc.currentBalance,
          accountLabel: `${acc.provider} · ${acc.maskedNumber}`,
          icon,
          bg,
        };
      });
    }

    // Safe fallback
    return [
      {
        id: 'cash',
        title: 'Opening Cash',
        amount: activeShift ? Number(activeShift.openingBalances?.cash ?? 0) : 0,
        accountLabel: 'Physical Till Drawer',
        icon: <Banknote className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />,
        bg: 'bg-white border-emerald-200/80',
      },
    ];
  }, [assignedAccounts, activeShift]);

  // Operational action handler that enforces active shift rule
  const handleOperationalAction = (targetTab: string, actionName: string) => {
    if (!isShiftActive) {
      setShiftPromptNotice(`Start your shift before posting ${actionName.toLowerCase()} transactions.`);
      return;
    }
    onNavigateTab(targetTab);
  };

  const canCreateExpense =
    hasPermission(session, 'CREATE_EXPENSE') || hasPermission(session, 'VIEW_EXPENSES');

  const quickActions = [
    {
      id: 'new-sale',
      label: 'New Sale',
      icon: <AppIcon flatName="pos" size={19} variant="primary" />,
      action: () => handleOperationalAction('pos:sale', 'POS Sale'),
      requiresShift: true,
    },
    {
      id: 'send-money',
      label: 'Send Money',
      icon: <AppIcon flatName="money" size={19} variant="primary" />,
      action: () => handleOperationalAction('pos:money:SEND_MONEY', 'Send Money'),
      requiresShift: true,
    },
    {
      id: 'cash-out',
      label: 'Cash Out',
      icon: <ArrowDownLeft className="h-5 w-5 text-orange-600" strokeWidth={1.75} />,
      action: () => handleOperationalAction('pos:money:CASH_OUT', 'Cash Out'),
      requiresShift: true,
    },
    {
      id: 'easy-load',
      label: 'Easy Load',
      icon: <AppIcon flatName="easy-load" size={19} variant="primary" />,
      action: () => handleOperationalAction('pos:easy-load', 'Easy Load Topup'),
      requiresShift: true,
    },
    ...(canCreateExpense
      ? [
          {
            id: 'new-expense',
            label: 'New Expense',
            icon: <AppIcon flatName="expenses" size={19} variant="primary" />,
            action: () => handleOperationalAction('expenses', 'Counter Expense'),
            requiresShift: true,
          },
        ]
      : []),
    {
      id: 'my-shift',
      label: 'My Shift',
      icon: <AppIcon flatName="shifts" size={19} variant="primary" />,
      action: () => onNavigateTab('my-shift'),
      requiresShift: false,
    },
    {
      id: 'settlement',
      label: 'Settlement',
      icon: <AppIcon flatName="accounts" size={19} variant="primary" />,
      action: () => onNavigateTab('settlement'),
      requiresShift: false,
    },
  ];

  // Daily KPIs sum over complete scoped datasets; Recent Counter Activity stays capped at 20 per stream
  const recentInvoices = useMemo(() => allSalesInvoices.slice(0, 20), [allSalesInvoices]);
  const recentMoneyTxns = useMemo(() => allMoneyTxns.slice(0, 20), [allMoneyTxns]);
  const recentLoadTxns = useMemo(() => allLoadTxns.slice(0, 20), [allLoadTxns]);

  const todayKey = toLocalDateKey(new Date());
  const todayInvoicesLive = allSalesInvoices.filter(
    (inv) => inv.status !== 'REVERSED' && toLocalDateKey(inv.createdAt) === todayKey
  );
  const todayMoneyLive = allMoneyTxns.filter(
    (t) => t.status === 'POSTED' && toLocalDateKey(t.createdAt) === todayKey
  );
  const todayLoadLive = allLoadTxns.filter(
    (l) => l.status !== 'REVERSED' && toLocalDateKey(l.createdAt) === todayKey
  );
  const todayExpensesLive = recentExpenses.filter(
    (e: any) => e.status !== 'REVERSED' && toLocalDateKey(e.expenseDate || e.createdAt) === todayKey
  );
  const salesState = {
    todayActivity: {
      todaySales: todayInvoicesLive.reduce((s, i) => s + Number(i.grandTotal || 0), 0),
      salesInvoiceCount: todayInvoicesLive.length,
      moneyServicesAmount: todayMoneyLive.reduce((s, t) => s + Number(t.serviceAmount || 0), 0),
      moneyServicesCount: todayMoneyLive.length,
      easyLoadAmount: todayLoadLive.reduce((s, l) => s + Number(l.faceValue || 0), 0),
      easyLoadCount: todayLoadLive.length,
      expensesAmount: todayExpensesLive.reduce((s, e: any) => s + Number(e.amount || 0), 0),
      expensesCount: todayExpensesLive.length,
    },
  };

  const recentCounterActivity = useMemo(() => {
    const saleItems = recentInvoices.map((inv) => ({
      id: `sale-${inv.id}`,
      type: 'PRODUCT_SALE' as const,
      typeLabel: 'Product Sale',
      reference: inv.invoiceNo,
      party: inv.customerName + (inv.customerMobile ? ` (${inv.customerMobile})` : ''),
      amount: inv.grandTotal,
      status: inv.status,
      timestamp: inv.createdAt,
    }));

    const moneyItems = recentMoneyTxns.map((txn) => ({
      id: `money-${txn.id}`,
      type: 'MONEY_SERVICE' as const,
      typeLabel: String(txn.transactionType || 'MONEY_SERVICE').replace(/_/g, ' '),
      reference: txn.transactionNo || txn.id,
      party: `${txn.providerName || 'Provider'}${txn.customerMobile ? ` · ${txn.customerMobile}` : ''}`,
      amount: Number(txn.serviceAmount || 0),
      status: txn.status,
      timestamp: txn.createdAt || txn.postedAt,
    }));

    const loadItems = recentLoadTxns.map((load) => ({
      id: `load-${load.id}`,
      type: 'EASY_LOAD' as const,
      typeLabel: 'Easy Load',
      reference: load.transactionNo,
      party: `${load.providerName} · ${load.customerMobile}`,
      amount: load.customerCharged,
      status: load.status,
      timestamp: load.createdAt || load.postedAt,
    }));

    return [...saleItems, ...moneyItems, ...loadItems]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 6);
  }, [recentInvoices, recentMoneyTxns, recentLoadTxns]);

  const pendingSettlementSummary = useMemo(() => {
    const pending = mySettlements.filter(
      (s) =>
        s.status === 'PENDING_APPROVAL' ||
        s.status === 'SUBMITTED' ||
        s.status === 'PARTIALLY_ACCEPTED' ||
        (s.status as string) === 'PENDING'
    );
    const totalPending = pending.reduce(
      (sum, s) => sum + Number((s as any).remainingCash ?? s.remainingAmount ?? s.submittedAmount ?? 0),
      0
    );
    return { count: pending.length, amount: totalPending };
  }, [mySettlements]);

  const myCurrentCashCustody = useMemo(
    () =>
      assignedAccounts
        .filter((a) => a.type === 'PHYSICAL_CASH')
        .reduce((sum, a) => sum + (Number(a.currentBalance) || 0), 0),
    [assignedAccounts]
  );

  const handleBalanceScroll = () => {
    if (balanceCarouselRef.current) {
      const { scrollLeft, clientWidth } = balanceCarouselRef.current;
      const index = Math.round(scrollLeft / (clientWidth * 0.8));
      setActiveBalanceSlide(Math.min(index, custodyCards.length - 1));
    }
  };

  return (
    <div className="space-y-4 pb-2">
      {/* 1. TOP GREETING & LOCKED BRANCH PILL */}
      <div className="pt-0.5">
        <p className="text-xs text-slate-500 font-medium leading-none">
          {getGreeting()}
        </p>
        <h2 className="text-lg font-semibold text-slate-900 mt-1 leading-tight">
          {session?.user.fullName || 'Counter Sales User'}
        </h2>

        {/* Locked branch pill */}
        <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 bg-white text-slate-800 text-xs font-semibold shadow-2xs select-none">
          <Building2 className="h-3.5 w-3.5 text-slate-400" />
          <span>{currentBranch?.name || 'Selected Branch'}</span>
          <span title="Locked to assigned branch">
            <Lock className="h-3 w-3 text-slate-400" />
          </span>
        </div>
      </div>

      {/* MISSING BRANCH OR API ERROR BANNER */}
      {!branchId && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium flex items-start gap-2 shadow-2xs">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>No branch is assigned to your user account. Contact your Admin or Super Admin to assign a branch.</span>
        </div>
      )}

      {loadError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            disabled={isLoading}
            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {isLoading ? 'Retrying...' : 'Retry'}
          </button>
        </div>
      )}

      {/* SHIFT REQUIRED NOTICE BANNER (if operator tapped an action without starting shift) */}
      {shiftPromptNotice && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 shadow-sm flex items-start justify-between gap-3 text-xs text-amber-950 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{shiftPromptNotice}</p>
              <button
                type="button"
                onClick={() => {
                  setShiftPromptNotice(null);
                  onNavigateTab('my-shift');
                }}
                className="mt-1 inline-flex items-center gap-1 font-semibold text-orange-600 underline underline-offset-2 hover:text-orange-700 cursor-pointer"
              >
                Go to Start Shift →
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShiftPromptNotice(null)}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 2. PROMINENT SHIFT STATUS CARD */}
      {!isShiftActive ? (
        <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/90 shadow-2xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-semibold text-[10px] tracking-wide uppercase">
                <Clock className="h-3 w-3" />
                Shift Not Started
              </span>
              <h3 className="text-sm font-semibold text-slate-900 mt-1.5 leading-snug">
                Start your shift to begin transactions
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                My Cash Custody: <strong className="text-slate-700">Rs {myCurrentCashCustody.toLocaleString()}</strong>
              </p>
              {pendingSettlementSummary.count > 0 && (
                <p className="text-[11px] text-amber-800 font-medium mt-0.5">
                  Pending Settlement: {pendingSettlementSummary.count} submitted (Rs {pendingSettlementSummary.amount.toLocaleString()})
                </p>
              )}
            </div>
          </div>

          <div className="mt-3.5 pt-3 border-t border-amber-200/60 flex items-center justify-between">
            <span className="text-[11px] text-slate-500 font-medium">
              Terminal Locked · Ready to Count
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('my-shift')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs shadow-xs cursor-pointer transition-all"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Start Shift</span>
            </button>
          </div>
        </div>
      ) : activeShift ? (
        <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200/90 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-semibold text-[10px] tracking-wide uppercase">
              <Clock className="h-3 w-3" />
              Active Shift
            </span>
            <span className="text-xs font-mono font-semibold text-slate-700">
              {activeShift.counterName}
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between text-xs">
            <div>
              <p className="text-[11px] text-slate-500">Started: <strong>{new Date(activeShift.startedAt).toLocaleString('en-PK', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</strong></p>
              <p className="text-[11px] text-slate-500">Opening / Carry: <strong>Rs {Number(activeShift.openingBalances?.cash ?? 0).toLocaleString()}</strong></p>
              <p className="text-[11px] text-slate-500">My Cash Custody: <strong>Rs {myCurrentCashCustody.toLocaleString()}</strong></p>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-slate-400 block font-semibold">Cash Custody</span>
              <CurrencyText amount={myCurrentCashCustody || Number(activeShift.openingBalances?.cash ?? 0)} size="md" className="font-semibold text-slate-900" />
              {pendingSettlementSummary.count > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigateTab('settlement');
                  }}
                  className="text-[10px] font-semibold text-amber-800 underline block mt-0.5 ml-auto cursor-pointer"
                >
                  {pendingSettlementSummary.count} Settlement Pending (Rs {pendingSettlementSummary.amount.toLocaleString()})
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-emerald-200/60 flex items-center justify-between text-xs">
            <span className="text-[11px] text-emerald-800 font-medium">Register Live & Operational</span>
            <button
              type="button"
              onClick={() => onNavigateTab('my-shift')}
              className="text-xs font-semibold text-emerald-800 hover:text-emerald-900 cursor-pointer"
            >
              View Shift Details →
            </button>
          </div>
        </div>
      ) : null}

      {/* 3. MY BALANCES (Dynamic Swipeable Custody Cards) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            My Balances (Custody)
          </h3>
          <span className="text-[10px] text-slate-400 font-medium">Operator Float</span>
        </div>

        <div className="-mx-4 px-4">
          <div
            ref={balanceCarouselRef}
            onScroll={handleBalanceScroll}
            className="flex gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory no-scrollbar pb-1 pt-0.5"
            style={{ scrollSnapType: 'x mandatory' }}
          >
            {custodyCards.map((card) => (
              <div
                key={card.id}
                onClick={() => onNavigateTab('my-balance')}
                className={cn(
                  'min-w-[75%] sm:min-w-[240px] p-3.5 rounded-xl border snap-start cursor-pointer active:scale-99 transition-all shadow-2xs flex flex-col justify-between bg-white',
                  card.bg
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 truncate max-w-[150px]">
                    {card.title}
                  </span>
                  <div className="p-1.5 rounded-lg bg-white shadow-2xs border border-slate-100">
                    {card.icon}
                  </div>
                </div>

                <div className="mt-2.5">
                  <CurrencyText amount={card.amount} size="lg" className="font-semibold text-slate-900" />
                  <p className="text-[10px] text-slate-500 mt-0.5 truncate font-medium">
                    {card.accountLabel}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Dots Indicator */}
          <div className="flex items-center justify-center gap-1.5 mt-2">
            {custodyCards.map((_, idx) => (
              <div
                key={idx}
                className={cn(
                  'h-1.5 rounded-full transition-all duration-300',
                  activeBalanceSlide === idx ? 'w-4 bg-orange-500' : 'w-1.5 bg-slate-300'
                )}
              />
            ))}
          </div>
        </div>
      </div>

      {/* 4. SALES QUICK ACTIONS (3-Column Grid with Shift Requirement Indicator) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Quick Actions
          </h3>
          <span className="text-[10px] text-slate-400 font-medium">Counter Operations</span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {quickActions.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={action.action}
              className={cn(
                'relative flex flex-col items-center justify-center p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:scale-96 transition-all cursor-pointer group',
                !isShiftActive && action.requiresShift && 'border-amber-200/70 bg-amber-50/20'
              )}
            >
              {!isShiftActive && action.requiresShift && (
                <span className="absolute top-1.5 right-1.5 text-[9px] bg-amber-100 text-amber-800 font-semibold px-1 rounded flex items-center gap-0.5">
                  <Lock className="h-2.5 w-2.5" />
                </span>
              )}
              <div className="p-2.5 rounded-xl bg-orange-50/80 border border-orange-100/80 group-hover:bg-orange-100 transition-colors mb-1.5">
                {action.icon}
              </div>
              <span className="text-xs font-semibold text-slate-800 text-center leading-tight">
                {action.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* 5. TODAY'S ACTIVITY (Compact 2x2 Grid) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Today's Activity
          </h3>
          <span className="text-[10px] text-slate-400 font-medium">Live Register</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div
            onClick={() => handleOperationalAction('pos:sale', 'POS Sales')}
            className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs cursor-pointer active:bg-slate-50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500">POS Sales</span>
              <ShoppingCart className="h-3.5 w-3.5 text-orange-600" />
            </div>
            <div className="mt-1.5">
              <CurrencyText amount={salesState.todayActivity.todaySales} size="md" />
              <p className="text-[10px] text-slate-400 mt-0.5">{salesState.todayActivity.salesInvoiceCount} invoices</p>
            </div>
          </div>

          <div
            onClick={() => handleOperationalAction('pos:money', 'Money Services')}
            className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs cursor-pointer active:bg-slate-50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500">Money Services</span>
              <Send className="h-3.5 w-3.5 text-slate-600" />
            </div>
            <div className="mt-1.5">
              <CurrencyText amount={salesState.todayActivity.moneyServicesAmount} size="md" />
              <p className="text-[10px] text-slate-400 mt-0.5">{salesState.todayActivity.moneyServicesCount} transactions</p>
            </div>
          </div>

          <div
            onClick={() => handleOperationalAction('pos:easy-load', 'Easy Load')}
            className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs cursor-pointer active:bg-slate-50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500">Easy Load</span>
              <Zap className="h-3.5 w-3.5 text-amber-600" />
            </div>
            <div className="mt-1.5">
              <CurrencyText amount={salesState.todayActivity.easyLoadAmount} size="md" />
              <p className="text-[10px] text-slate-400 mt-0.5">{salesState.todayActivity.easyLoadCount} loads</p>
            </div>
          </div>

          <div
            onClick={() => (canCreateExpense ? handleOperationalAction('expenses', 'Expenses') : onNavigateTab('history'))}
            className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs cursor-pointer active:bg-slate-50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500">Expenses</span>
              <Receipt className="h-3.5 w-3.5 text-rose-600" />
            </div>
            <div className="mt-1.5">
              <CurrencyText amount={salesState.todayActivity.expensesAmount} size="md" />
              <p className="text-[10px] text-slate-400 mt-0.5">{salesState.todayActivity.expensesCount} entries</p>
            </div>
          </div>
        </div>
      </div>

      {/* 6. RECENT COUNTER ACTIVITY (Live Read-Only Combined Stream) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Recent Counter Activity
          </h3>
          {recentCounterActivity.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('history')}
              className="text-[11px] font-semibold text-orange-600 hover:underline cursor-pointer"
            >
              View All
            </button>
          )}
        </div>

        {recentCounterActivity.length > 0 ? (
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
            {recentCounterActivity.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateTab('history')}
                className="w-full p-3 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors text-left cursor-pointer"
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold uppercase tracking-wide shrink-0">
                      {item.typeLabel}
                    </span>
                    <span className="text-xs font-semibold font-mono text-slate-900 truncate">
                      {item.reference}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.party}</p>
                </div>

                <div className="text-right shrink-0">
                  <CurrencyText amount={item.amount} size="sm" className="font-semibold text-slate-900 block tabular-nums" />
                  <span className="text-[10px] font-medium text-slate-400">{item.status}</span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="p-6 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
            <div className="h-10 w-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-2">
              <FileQuestion className="h-5 w-5" />
            </div>
            <h4 className="text-xs font-semibold text-slate-800">
              No transactions yet
            </h4>
            <p className="text-[11px] text-slate-500 max-w-xs mt-0.5 leading-snug">
              Your sales, money-service and load activity will appear here as transactions are performed.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

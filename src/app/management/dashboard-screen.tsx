import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../../components/ui/currency-text';
import { AppIcon } from '../../components/ui/app-icon';
import { reportApiService } from '../../services/reports/reportApiService';
import { hasPermission } from '../../utils/permissions';
import {
  ArrowDownLeft,
  TrendingUp,
  ArrowUpRight,
  ShieldCheck,
  Building2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface DashboardScreenProps {
  onNavigateTab: (tabId: string) => void;
}

interface DashboardMetricCard {
  id: string;
  title: string;
  amount: number;
  isCount?: boolean;
  countLabel?: string;
  label: string;
  pill: string;
  tab: string;
}

interface TodayActivityItem {
  id: string;
  title: string;
  amount: number;
  count: number;
  unit: string;
  isCount?: boolean;
  tab: string;
}

interface CustodianEntry {
  key: string;
  userName: string;
  roleLabel: string;
  branchName: string;
  amount: number;
}

interface RoleCustodyGroup {
  total: number;
  custodians: CustodianEntry[];
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({ onNavigateTab }) => {
  const { session } = useAuth();
  const { currentBranch, currentBranchId, branches } = useBranch();

  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const effectiveBranchId = isSuperAdmin
    ? currentBranchId
    : session?.assignedBranch || currentBranchId || '';

  const [activeSlide, setActiveSlide] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  const [apiDashboard, setApiDashboard] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchDashboard = useCallback(() => {
    if (!session?.token) return;
    setIsLoading(true);
    setLoadError(null);
    reportApiService
      .getDashboard({ branchId: effectiveBranchId })
      .then((res) => {
        if (res?.success) {
          setApiDashboard(res);
        } else {
          setLoadError('Unable to load live dashboard metrics from server.');
        }
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : 'Unable to load live dashboard metrics.');
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [effectiveBranchId, session?.token]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const dashboardData = useMemo(() => {
    const isAll = effectiveBranchId === 'ALL';
    const d = apiDashboard;
    const today = d?.today || {};
    const wallets = d?.walletBalances || {};

    const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

    const summaryCards: DashboardMetricCard[] = [
      {
        id: 'today-sales',
        title: 'Today Net Retail Sales',
        amount: num(today.netRetailSales),
        label: isAll ? 'Consolidated all branches (excl. tax)' : 'Branch net sales today',
        pill: 'Net Sales',
        tab: 'reports',
      },
      {
        id: 'today-gross-profit',
        title: 'Today Retail Gross Profit',
        amount: num(today.retailGrossProfit),
        label: 'Net retail sales minus FIFO/IMEI COGS',
        pill: 'Retail Margin',
        tab: 'reports',
      },
      {
        id: 'today-operating-profit',
        title: 'Today Operating Profit',
        amount: num(today.operatingProfit),
        label: 'Retail GP + fees, commission & pkg margin - exp',
        pill: 'Net Operating',
        tab: 'reports',
      },
      {
        id: 'expected-cash',
        title: isAll ? 'Total Physical Cash' : 'Branch Available Cash',
        amount: num(d?.cashBalance),
        label: `Safe Rs ${num(d?.roleCustody?.managementSafeCash).toLocaleString()} | Sales Rs ${num(d?.roleCustody?.sales?.total).toLocaleString()}`,
        pill: isAll ? 'Company Cash' : 'Branch Cash',
        tab: 'accounts',
      },
      {
        id: 'jazzcash-balance',
        title: 'JazzCash Balance',
        amount: num(wallets.jazzCash),
        label: isAll ? 'Consolidated JazzCash wallets' : 'Branch JazzCash wallets',
        pill: 'Wallet',
        tab: 'money-services',
      },
      {
        id: 'easypaisa-balance',
        title: 'Easypaisa Balance',
        amount: num(wallets.easypaisa),
        label: isAll ? 'Consolidated Easypaisa wallets' : 'Branch Easypaisa wallets',
        pill: 'Wallet',
        tab: 'money-services',
      },
      {
        id: 'load-balance',
        title: 'Load Wallet Float',
        amount: num(wallets.loadWallet),
        label: isAll ? 'All branches telecom float' : 'Branch telco float',
        pill: 'Float',
        tab: 'easy-load',
      },
      {
        id: 'bank-online-balance',
        title: 'Bank / Online Balances',
        amount: num(wallets.bankOnline),
        label: 'Non-cash treasury & bank deposits',
        pill: 'Treasury',
        tab: 'accounts',
      },
      {
        id: 'expenses',
        title: 'Today Operating Expenses',
        amount: num(today.operatingExpenses),
        label: `${num(today.expensesCount)} posted vouchers today`,
        pill: 'Vouchers',
        tab: 'expenses',
      },
      {
        id: 'customer-receivables',
        title: 'Customer Receivables',
        amount: num(d?.customerReceivables),
        label: 'Canonical customer ledger net balance',
        pill: 'Debtors',
        tab: 'customers',
      },
      {
        id: 'supplier-payable',
        title: 'Supplier Payables',
        amount: num(d?.supplierPayables),
        label: 'Canonical supplier ledger net payable',
        pill: 'Creditors',
        tab: 'purchases',
      },
      {
        id: 'easy-load-vendor-payable',
        title: 'Easy Load Vendor Payable',
        amount: num(d?.easyLoadVendorPayables),
        label: `Today Load Comm + Pkg Margin: Rs ${num(today.easyLoadIncome).toLocaleString()}`,
        pill: 'Load Vendors',
        tab: 'easy-load',
      },
      {
        id: 'inventory-value',
        title: 'FIFO Inventory Cost',
        amount: num(d?.inventoryCostValue),
        label: `${num(d?.lowStockCount)} low stock · ${num(d?.outOfStockCount)} out of stock`,
        pill: 'Stock Cost',
        tab: 'inventory',
      },
      {
        id: 'active-shifts',
        title: 'Active Shifts',
        amount: num(d?.activeShiftsCount),
        isCount: true,
        countLabel: 'Counters',
        label: isAll ? 'Open across branches' : 'Active in selected branch',
        pill: num(d?.activeShiftsCount) > 0 ? 'Online' : 'Closed',
        tab: 'shifts',
      },
    ];

    const todayActivity: TodayActivityItem[] = [
      {
        id: 'sales',
        title: 'Net Retail Sales',
        amount: num(today.netRetailSales),
        count: num(today.salesCount),
        unit: 'invoices',
        tab: 'sales',
      },
      {
        id: 'money-services',
        title: 'Money Services (Fee / Vol)',
        amount: num(today.moneyServiceFeeIncome),
        count: num(today.moneyServicesCount),
        unit: `txns (Vol Rs ${num(today.moneyServicesPrincipal).toLocaleString()})`,
        tab: 'money-services',
      },
      {
        id: 'easy-load',
        title: 'Easy Load (Income / Face)',
        amount: num(today.easyLoadIncome),
        count: num(today.easyLoadCount),
        unit: `loads (Face Rs ${num(today.easyLoadFaceValue).toLocaleString()})`,
        tab: 'easy-load',
      },
      {
        id: 'purchases',
        title: 'Purchases',
        amount: num(today.purchasesAmount),
        count: num(today.purchasesCount),
        unit: 'vouchers',
        tab: 'purchases',
      },
      {
        id: 'expenses',
        title: 'Operating Expenses',
        amount: num(today.operatingExpenses),
        count: num(today.expensesCount),
        unit: 'vouchers',
        tab: 'expenses',
      },
      {
        id: 'reversals',
        title: 'Pending Reversals',
        amount: num(d?.pendingReversalsCount),
        count: num(d?.pendingReversalsCount),
        unit: 'pending',
        isCount: true,
        tab: 'easy-load',
      },
    ];

    const emptyGroup: RoleCustodyGroup = { total: 0, custodians: [] };
    const roleCustody = {
      totalPhysicalCash: num(d?.roleCustody?.totalPhysicalCash),
      managementSafeCash: num(d?.roleCustody?.managementSafeCash),
      cashInTransit: num(d?.roleCustody?.cashInTransit),
      superAdmin: (d?.roleCustody?.superAdmin as RoleCustodyGroup) || emptyGroup,
      admins: (d?.roleCustody?.admins as RoleCustodyGroup) || emptyGroup,
      sales: (d?.roleCustody?.sales as RoleCustodyGroup) || emptyGroup,
    };

    return { summaryCards, todayActivity, roleCustody };
  }, [effectiveBranchId, apiDashboard]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning,';
    if (hour < 17) return 'Good Afternoon,';
    return 'Good Evening,';
  };

  const branchDisplayLabel =
    effectiveBranchId === 'ALL'
      ? 'All Branches'
      : currentBranch?.name || effectiveBranchId || 'No Branch';

  const getCardIcon = (id: string) => {
    switch (id) {
      case 'today-sales':
      case 'today-collections':
        return {
          icon: <AppIcon flatName="sales" size={18} variant="primary" />,
          bg: 'bg-[#FCFBF9] border-orange-200/90',
          pillBg: 'bg-orange-50 text-orange-800 border border-orange-200/70',
        };
      case 'today-gross-profit':
      case 'today-operating-profit':
        return {
          icon: <TrendingUp className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />,
          bg: 'bg-white border-emerald-200/80',
          pillBg: 'bg-emerald-50 text-emerald-800 border border-emerald-200/70',
        };
      case 'expected-cash':
        return {
          icon: <AppIcon flatName="wallet" size={18} variant="success" />,
          bg: 'bg-white border-emerald-200/80',
          pillBg: 'bg-emerald-50 text-emerald-800 border border-emerald-200/70',
        };
      case 'jazzcash-balance':
        return {
          icon: <AppIcon flatName="money" size={18} variant="error" />,
          bg: 'bg-white border-slate-200',
          pillBg: 'bg-rose-50 text-rose-800 border border-rose-200/70',
        };
      case 'easypaisa-balance':
        return {
          icon: <AppIcon flatName="money" size={18} variant="success" />,
          bg: 'bg-white border-slate-200',
          pillBg: 'bg-emerald-50 text-emerald-800 border border-emerald-200/70',
        };
      case 'load-balance':
        return {
          icon: <AppIcon flatName="easy-load" size={18} variant="warning" />,
          bg: 'bg-white border-amber-200/80',
          pillBg: 'bg-amber-50 text-amber-800 border border-amber-200/70',
        };
      case 'bank-online-balance':
      case 'customer-receivables':
        return {
          icon: <AppIcon flatName="accounts" size={18} variant="dark" />,
          bg: 'bg-white border-slate-200',
          pillBg: 'bg-slate-100 text-slate-700 border border-slate-200',
        };
      case 'inventory-value':
        return {
          icon: <AppIcon flatName="inventory" size={18} variant="primary" />,
          bg: 'bg-white border-slate-200',
          pillBg: 'bg-orange-50 text-orange-800 border border-orange-200/70',
        };
      case 'expenses':
        return {
          icon: <AppIcon flatName="expenses" size={18} variant="muted" />,
          bg: 'bg-white border-slate-200',
          pillBg: 'bg-slate-100 text-slate-700 border border-slate-200',
        };
      case 'supplier-payable':
      case 'easy-load-vendor-payable':
        return {
          icon: <AppIcon flatName="purchases" size={18} variant="warning" />,
          bg: 'bg-white border-slate-200',
          pillBg: 'bg-amber-50 text-amber-800 border border-amber-200/70',
        };
      case 'active-shifts':
      default:
        return {
          icon: <AppIcon flatName="shifts" size={18} variant="muted" />,
          bg: 'bg-white border-slate-200',
          pillBg: 'bg-slate-100 text-slate-700 border border-slate-200',
        };
    }
  };

  const quickActions = useMemo(() => {
    const items = [
      {
        id: 'new-sale',
        label: 'New Sale',
        icon: <AppIcon flatName="sales" size={19} variant="primary" />,
        tab: 'pos',
        allowed: !session || hasPermission(session, 'OPERATE_POS') || hasPermission(session, 'PROCESS_SALE'),
      },
      {
        id: 'send-money',
        label: 'Send Money',
        icon: <AppIcon flatName="money" size={19} variant="primary" />,
        tab: 'money-services',
        allowed: !session || hasPermission(session, 'SEND_MONEY') || hasPermission(session, 'PROCESS_MONEY_SERVICES'),
      },
      {
        id: 'cash-out',
        label: 'Cash Out',
        icon: <ArrowDownLeft className="h-5 w-5 text-orange-600" strokeWidth={1.75} />,
        tab: 'money-services',
        allowed: !session || hasPermission(session, 'CASH_OUT') || hasPermission(session, 'PROCESS_MONEY_SERVICES'),
      },
      {
        id: 'scan-receipt',
        label: 'Scan Receipt',
        icon: <AppIcon flatName="scan" size={19} variant="primary" />,
        tab: 'scan',
        allowed: !session || hasPermission(session, 'SCAN_RECEIPT'),
      },
      {
        id: 'stock-in',
        label: 'Stock In',
        icon: <AppIcon flatName="inventory" size={19} variant="primary" />,
        tab: 'inventory',
        allowed: !session || hasPermission(session, 'MANAGE_INVENTORY') || hasPermission(session, 'VIEW_INVENTORY'),
      },
      {
        id: 'new-expense',
        label: 'New Expense',
        icon: <AppIcon flatName="expenses" size={19} variant="primary" />,
        tab: 'expenses',
        allowed: !session || hasPermission(session, 'CREATE_EXPENSE') || hasPermission(session, 'VIEW_EXPENSES'),
      },
    ];
    return items.filter((a) => a.allowed);
  }, [session]);

  const handleScroll = () => {
    if (carouselRef.current) {
      const { scrollLeft, clientWidth } = carouselRef.current;
      const index = Math.round(scrollLeft / (clientWidth * 0.8));
      setActiveSlide(Math.min(index, dashboardData.summaryCards.length - 1));
    }
  };

  const { roleCustody } = dashboardData;

  return (
    <div className="space-y-4">
      {/* 1. DASHBOARD HEADER / GREETING (Canonical Branch Selector lives in ManagementLayout Header) */}
      <section aria-label="Dashboard Header" className="pt-0.5 flex items-end justify-between gap-2">
        <div>
          <p className="text-xs text-slate-500 font-medium leading-none">
            {getGreeting()}
          </p>
          <h2 className="text-lg font-semibold text-slate-900 mt-1 leading-tight">
            {session?.user.fullName || 'Management User'}
          </h2>
        </div>
        <button
          type="button"
          onClick={fetchDashboard}
          disabled={isLoading}
          className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={cn('h-3 w-3', isLoading && 'animate-spin')} />
          <span>{isSuperAdmin ? 'Executive View' : 'Branch Manager'}</span>
        </button>
      </section>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={fetchDashboard}
            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold text-[11px] cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {!apiDashboard && isLoading && !loadError && (
        <div className="p-6 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-500">
          Loading live PostgreSQL dashboard metrics...
        </div>
      )}

      {apiDashboard && (
      <>

      {/* FIRST-RUN NO-BRANCH ONBOARDING BANNER */}
      {branches.length === 0 && (
        <section className="rounded-xl border border-orange-200 bg-orange-50/70 p-4 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-lg bg-orange-100 text-orange-600 shrink-0">
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Create your first branch to continue
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                This installation starts completely clean. Set up your first shop branch before adding cash/digital accounts, counters, products, or staff.
              </p>
            </div>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => onNavigateTab('branches')}
              className="w-full h-10 rounded-lg bg-orange-500 hover:bg-orange-600 active:scale-[0.99] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Create First Branch</span>
            </button>
          )}
        </section>
      )}

      {/* 2. PRIMARY KPI CAROUSEL (Compact Swipeable Cards, Hidden Scrollbar) */}
      <section aria-label="Primary KPI Carousel" className="-mx-4 px-4">
        <div
          ref={carouselRef}
          onScroll={handleScroll}
          className="flex gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1 pt-1"
          style={{ scrollSnapType: 'x mandatory' }}
        >
          {dashboardData.summaryCards.map((card) => {
            const style = getCardIcon(card.id);
            return (
              <div
                key={card.id}
                onClick={() => onNavigateTab(card.tab)}
                className={cn(
                  'min-w-[80%] sm:min-w-[270px] p-4 rounded-xl border snap-start cursor-pointer active:scale-99 transition-all shadow-xs flex flex-col justify-between',
                  style.bg
                )}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-xs font-semibold text-slate-600">
                      {card.title}
                    </span>
                    <div className="mt-1">
                      {card.isCount ? (
                        <div className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums">
                          {card.amount}{' '}
                          <span className="text-xs font-semibold text-slate-500 font-sans">
                            {card.countLabel}
                          </span>
                        </div>
                      ) : (
                        <CurrencyText amount={card.amount} size="kpi" />
                      )}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-white shadow-2xs border border-slate-100">
                    {style.icon}
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/50 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 font-medium truncate max-w-[170px]">
                    {card.label}
                  </span>
                  <span className={cn('px-2 py-0.5 rounded-md font-semibold text-[10px]', style.pillBg)}>
                    {card.pill}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Carousel Page Indicator Dots */}
        <div className="flex items-center justify-center gap-1.5 mt-2.5">
          {dashboardData.summaryCards.map((_, idx) => (
            <div
              key={idx}
              className={cn(
                'h-1.5 rounded-full transition-all duration-300',
                activeSlide === idx ? 'w-5 bg-orange-500' : 'w-1.5 bg-slate-300'
              )}
            />
          ))}
        </div>
      </section>

      {/* 3. QUICK ACTIONS */}
      <section aria-label="Quick Actions" className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Quick Actions
          </h3>
          <span className="text-[10px] text-slate-400 font-medium">1-Tap Tasks</span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {quickActions.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={() => onNavigateTab(action.tab)}
              className="flex flex-col items-center justify-center p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:scale-96 transition-all cursor-pointer group"
            >
              <div className="p-2.5 rounded-xl bg-orange-50/80 border border-orange-100/80 group-hover:bg-orange-100 transition-colors mb-1.5">
                {action.icon}
              </div>
              <span className="text-xs font-semibold text-slate-800 text-center leading-tight">
                {action.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 4. TODAY ACTIVITY */}
      <section aria-label="Today Activity" className="space-y-2 pt-1">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Today Activity
          </h3>
          <span className="text-[10px] text-slate-400 font-medium">Canonical Today</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {dashboardData.todayActivity.map((activity) => (
            <div
              key={activity.id}
              onClick={() => onNavigateTab(activity.tab)}
              className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs cursor-pointer active:bg-slate-50 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-slate-500 truncate">
                  {activity.title}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </div>

              <div className="mt-2">
                {activity.isCount ? (
                  <p className="text-base font-semibold text-slate-900 tabular-nums leading-tight">
                    {activity.count} {activity.unit === 'pending' ? 'Pending' : activity.unit}
                  </p>
                ) : (
                  <CurrencyText amount={activity.amount} size="md" className="font-semibold text-slate-900" />
                )}
                <p className="text-[10px] text-slate-400 mt-0.5 font-medium">
                  {activity.isCount ? 'Awaiting supervisor action' : `${activity.count} ${activity.unit}`}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. PHYSICAL CASH & CUSTODY (People / Role Custody Only) */}
      <section aria-label="Physical Cash and Custody" className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-2xs space-y-3">
        <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
              {effectiveBranchId === 'ALL'
                ? 'Total Physical Cash'
                : `${branchDisplayLabel} Physical Cash`}
            </span>
            <CurrencyText
              amount={roleCustody.totalPhysicalCash}
              size="lg"
              className="text-slate-900 mt-0.5"
            />
            <span className="text-[10px] text-slate-500 block mt-0.5">
              How much physical cash exists, and who currently holds it
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('accounts/cash-breakdown')}
            className="text-[11px] font-semibold text-orange-600 hover:underline cursor-pointer shrink-0 pt-0.5"
          >
            Full Breakdown →
          </button>
        </div>

        {/* Role Group 1: SUPER ADMIN */}
        <div className="rounded-xl bg-[#FCFBF9] border border-slate-200/80 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-orange-600" strokeWidth={1.75} />
              <span className="font-semibold text-slate-900 uppercase text-[11px] tracking-wide">
                Super Admin Custody
              </span>
            </div>
            <span className="font-semibold text-slate-900 tabular-nums">
              Rs {roleCustody.superAdmin.total.toLocaleString()}
            </span>
          </div>

          {roleCustody.superAdmin.custodians.length > 0 ? (
            <div className="divide-y divide-slate-200/60">
              {roleCustody.superAdmin.custodians.map((entry) => (
                <div
                  key={entry.key}
                  className="py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 block truncate">
                      {entry.userName}
                    </span>
                    <span className="text-[10px] text-slate-500 flex items-center gap-1 truncate">
                      <span>{entry.roleLabel}</span>
                      <span>·</span>
                      <Building2 className="h-2.5 w-2.5 inline shrink-0" />
                      <span>{entry.branchName}</span>
                    </span>
                  </div>
                  <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                    Rs {entry.amount.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">No Super Admin custody held in scope.</p>
          )}
        </div>

        {/* Role Group 2: ADMINS (Dynamic User-Level List) */}
        <div className="rounded-xl bg-[#FCFBF9] border border-slate-200/80 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 uppercase text-[11px] tracking-wide">
              Admin Custody
            </span>
            <span className="font-semibold text-slate-900 tabular-nums">
              Rs {roleCustody.admins.total.toLocaleString()}
            </span>
          </div>

          {roleCustody.admins.custodians.length > 0 ? (
            <div className="divide-y divide-slate-200/60">
              {roleCustody.admins.custodians.map((entry) => (
                <div
                  key={entry.key}
                  className="py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 block truncate">
                      {entry.userName}
                    </span>
                    <span className="text-[10px] text-slate-500 block truncate">
                      {entry.roleLabel} · {entry.branchName}
                    </span>
                  </div>
                  <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                    Rs {entry.amount.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">No Admin custody accounts in scope.</p>
          )}
        </div>

        {/* Role Group 3: SALES / CASHIERS (Dynamic User-Level List) */}
        <div className="rounded-xl bg-[#FCFBF9] border border-slate-200/80 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 uppercase text-[11px] tracking-wide">
              Sales / Cashiers Custody
            </span>
            <span className="font-semibold text-slate-900 tabular-nums">
              Rs {roleCustody.sales.total.toLocaleString()}
            </span>
          </div>

          {roleCustody.sales.custodians.length > 0 ? (
            <div className="divide-y divide-slate-200/60">
              {roleCustody.sales.custodians.map((entry) => (
                <div
                  key={entry.key}
                  className="py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 block truncate">
                      {entry.userName}
                    </span>
                    <span className="text-[10px] text-slate-500 block truncate">
                      {entry.roleLabel} · {entry.branchName}
                    </span>
                  </div>
                  <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                    Rs {entry.amount.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">No Sales custody accounts in scope.</p>
          )}
        </div>

        {/* Canonical Safe & In-Transit Continuity Footer */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
          <span>
            Management Safe: <strong className="text-slate-900">Rs {roleCustody.managementSafeCash.toLocaleString()}</strong>
            {effectiveBranchId === 'ALL' && (
              <>
                {' · '}Cash In Transit:{' '}
                <strong className="text-amber-800">Rs {roleCustody.cashInTransit.toLocaleString()}</strong>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={() => onNavigateTab('accounts/cash-breakdown')}
            className="font-semibold text-orange-600 hover:underline cursor-pointer"
          >
            Reconcile in Full Breakdown →
          </button>
        </div>
      </section>
      </>
      )}
    </div>
  );
};

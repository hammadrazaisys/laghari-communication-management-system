import React, { useEffect, useState, useMemo } from 'react';
import {
  Activity,
  ShoppingCart,
  Send,
  Zap,
  CreditCard,
  Clock,
  CheckCheck,
  ArrowLeft,
  Building2,
  Calendar,
  Filter,
} from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { salesApiService } from '../../services/sales/salesApiService';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { expenseApiService } from '../../services/expense/expenseApiService';
import { shiftApiService } from '../../services/shift/shiftApiService';
import { CurrencyText } from '../../components/ui/currency-text';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../utils/cn';

export interface MyActivityScreenProps {
  onBack: () => void;
  portalType: 'MANAGEMENT' | 'SALES';
}

export type ActivityCategory =
  | 'ALL'
  | 'SALES'
  | 'MONEY_SERVICES'
  | 'EASY_LOAD'
  | 'EXPENSES'
  | 'SHIFTS';

interface ActivityItem {
  id: string;
  category: ActivityCategory;
  title: string;
  reference: string;
  branchName: string;
  timestamp: string;
  amount?: number;
  status?: string;
  statusVariant?: 'success' | 'warning' | 'default' | 'error';
  icon: React.ReactNode;
}

export const MyActivityScreen: React.FC<MyActivityScreenProps> = ({ onBack }) => {
  const { session } = useAuth();
  const { branches } = useBranch();
  const [selectedCategory, setSelectedCategory] = useState<ActivityCategory>('ALL');

  const userId = session?.user.id || 'USR-SL-001';

  const [rawActivities, setRawActivities] = useState<ActivityItem[]>([]);

  useEffect(() => {
    let active = true;
    const scope = session?.user.role === 'SUPER_ADMIN' ? undefined : session?.assignedBranch || undefined;
    Promise.all([
      salesApiService.listSales(scope).catch(() => ({ sales: [] })),
      moneyServicesApiService.listTransactions(scope).catch(() => ({ transactions: [] })),
      moneyServicesApiService.listEasyLoadTransactions({ branchId: scope }).catch(() => ({ transactions: [] })),
      expenseApiService.listExpenses(scope).catch(() => ({ expenses: [] })),
      shiftApiService.listShifts({ branchId: scope }).catch(() => ({ shifts: [] })),
      shiftApiService.listSettlements({ branchId: scope }).catch(() => ({ settlements: [] })),
    ]).then(([salesRes, msRes, elRes, expRes, shRes, stlRes]) => {
      if (!active) return;
      const list: ActivityItem[] = [];
      const branchNameFor = (rawId?: string | null, objName?: string | null) => {
        if (objName) return objName;
        const found = branches.find((b) => b.id === rawId || b.code === rawId);
        return found ? `${found.name} (${found.code})` : rawId || 'Branch';
      };
      (salesRes.sales || [])
        .filter((inv) => session?.user.role === 'SUPER_ADMIN' || inv.soldById === userId)
        .forEach((inv) => {
          list.push({
            id: `ACT-INV-${inv.id}`,
            category: 'SALES',
            title: 'Retail POS Sale',
            reference: inv.invoiceNo || inv.id,
            branchName: branchNameFor(inv.branchId, inv.branch?.name),
            timestamp: inv.createdAt,
            amount: Number(inv.grandTotal || 0),
            status: inv.paymentStatus || inv.status,
            statusVariant: inv.paymentStatus === 'PAID' ? 'success' : 'default',
            icon: <ShoppingCart className="h-4 w-4" />,
          });
        });
      (msRes.transactions || [])
        .filter((t) => session?.user.role === 'SUPER_ADMIN' || t.userId === userId)
        .forEach((t) => {
          list.push({
            id: `ACT-MS-${t.id}`,
            category: 'MONEY_SERVICES',
            title: t.serviceType === 'SEND_MONEY' ? 'Money Transfer (Send)' : t.serviceType === 'CASH_OUT' ? 'Customer Cash Out' : 'Other Money Service',
            reference: t.providerRef || t.txnNo || t.id,
            branchName: branchNameFor(t.branchId, t.branchName || t.branch?.name),
            timestamp: t.createdAt,
            amount: Number(t.principalAmount || 0),
            status: t.status,
            statusVariant: t.status === 'POSTED' ? 'success' : 'warning',
            icon: <Send className="h-4 w-4" />,
          });
        });
      (elRes.transactions || [])
        .filter((l) => session?.user.role === 'SUPER_ADMIN' || l.userId === userId)
        .forEach((l) => {
          list.push({
            id: `ACT-LOAD-${l.id}`,
            category: 'EASY_LOAD',
            title: `Easy Load (${l.network?.name || 'Network'})`,
            reference: l.providerRef || l.txnNo || l.id,
            branchName: branchNameFor(l.branchId, l.branchName),
            timestamp: l.createdAt,
            amount: Number(l.loadAmount || 0),
            status: l.status,
            statusVariant: l.status === 'POSTED' ? 'success' : 'warning',
            icon: <Zap className="h-4 w-4" />,
          });
        });
      (expRes.expenses || [])
        .filter((e) => session?.user.role === 'SUPER_ADMIN' || e.userId === userId)
        .forEach((e) => {
          list.push({
            id: `ACT-EXP-${e.id}`,
            category: 'EXPENSES',
            title: `Expense: ${e.category?.name || 'Expense'}`,
            reference: e.expenseNo || e.id,
            branchName: branchNameFor(e.branchId, e.branchName || e.branch?.name),
            timestamp: e.createdAt,
            amount: Number(e.amount || 0),
            status: e.status,
            statusVariant: e.status === 'POSTED' ? 'default' : 'warning',
            icon: <CreditCard className="h-4 w-4" />,
          });
        });
      (shRes.shifts || [])
        .filter((s) => session?.user.role === 'SUPER_ADMIN' || s.userId === userId)
        .forEach((s) => {
          list.push({
            id: `ACT-SHF-${s.id}`,
            category: 'SHIFTS',
            title: s.status === 'ACTIVE' ? 'Register Shift In Progress' : 'Register Shift Closed',
            reference: s.shiftNo || s.id,
            branchName: branchNameFor(s.branchId, s.branch?.name),
            timestamp: s.openedAt,
            amount: Number(s.openingCash || 0),
            status: s.status,
            statusVariant: s.status === 'ACTIVE' ? 'success' : 'default',
            icon: <Clock className="h-4 w-4" />,
          });
        });
      (stlRes.settlements || [])
        .filter((s) => session?.user.role === 'SUPER_ADMIN' || s.userId === userId)
        .forEach((s) => {
          list.push({
            id: `ACT-SET-${s.id}`,
            category: 'SHIFTS',
            title: 'Custody Till Settlement',
            reference: s.settlementNo || s.id,
            branchName: branchNameFor(s.branchId),
            timestamp: s.createdAt,
            amount: Number(s.submittedAmount || 0),
            status: s.status,
            statusVariant: s.status === 'APPROVED' ? 'success' : 'warning',
            icon: <CheckCheck className="h-4 w-4" />,
          });
        });
      setRawActivities(list.sort((a, b) => b.timestamp.localeCompare(a.timestamp)));
    });
    return () => {
      active = false;
    };
  }, [userId, session?.user.role, session?.assignedBranch, branches]);

  const activities = useMemo<ActivityItem[]>(() => rawActivities, [rawActivities]);

  const filteredActivities = useMemo(() => {
    if (selectedCategory === 'ALL') return activities;
    return activities.filter((a) => a.category === selectedCategory);
  }, [activities, selectedCategory]);

  const categories: { id: ActivityCategory; label: string }[] = [
    { id: 'ALL', label: `All (${activities.length})` },
    { id: 'SALES', label: 'Sales' },
    { id: 'MONEY_SERVICES', label: 'Money' },
    { id: 'EASY_LOAD', label: 'Easy Load' },
    { id: 'EXPENSES', label: 'Expenses' },
    { id: 'SHIFTS', label: 'Shifts' },
  ];

  return (
    <div className="space-y-3 pb-12 select-none">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 -ml-1 text-slate-600 hover:text-slate-900 active:bg-slate-100 rounded-lg cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 leading-tight">My Activity</h1>
            <p className="text-[11px] text-slate-500 font-medium">
              Actions, postings & operational log
            </p>
          </div>
        </div>

        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200">
          User Log
        </span>
      </div>

      {/* Category Chips */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {categories.map((cat) => {
          const isActive = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer',
                isActive
                  ? 'bg-orange-500 text-white shadow-2xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              )}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Activities List */}
      <div className="space-y-2">
        {filteredActivities.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs space-y-2">
            <Activity className="h-8 w-8 mx-auto text-slate-300" />
            <p>No operational actions recorded for this category.</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
            {filteredActivities.map((act) => (
              <div
                key={act.id}
                className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 pr-2">
                  {/* Uniform Soft Orange Icon Container */}
                  <div className="h-9 w-9 rounded-xl bg-orange-50 border border-orange-100/80 text-orange-600 flex items-center justify-center shrink-0">
                    {act.icon}
                  </div>

                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block truncate leading-tight">
                      {act.title}
                    </span>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-mono mt-0.5">
                      <span className="font-semibold text-slate-700">{act.reference}</span>
                      <span>·</span>
                      <span className="truncate">{act.branchName}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium block">
                      {(() => {
                        const d = new Date(act.timestamp);
                        return Number.isNaN(d.getTime())
                          ? act.timestamp
                          : d.toLocaleString('en-PK', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                      })()}
                    </span>
                  </div>
                </div>

                <div className="text-right shrink-0 space-y-1">
                  {act.amount !== undefined && (
                    <CurrencyText
                      amount={act.amount}
                      size="sm"
                      className="font-semibold text-slate-900 block font-mono"
                    />
                  )}
                  {act.status && (
                    <Badge variant={act.statusVariant || 'default'}>
                      {act.status}
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

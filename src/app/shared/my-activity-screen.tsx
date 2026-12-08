import React, { useState, useMemo } from 'react';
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
import { salesMockService } from '../../services/sales/salesMockService';
import { moneyServiceMockService } from '../../services/moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../../services/easyLoad/easyLoadMockService';
import { expenseMockService } from '../../services/expense/expenseMockService';
import { shiftMockService } from '../../services/shift/shiftMockService';
import { settlementMockService } from '../../services/settlement/settlementMockService';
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

  // Helper to match user IDs robustly across seed formats
  const isUserMatch = (id?: string) => {
    if (!id) return false;
    const cleanRecord = id.toLowerCase();
    const cleanCurrent = userId.toLowerCase();
    if (cleanRecord === cleanCurrent) return true;
    if (
      (cleanRecord.includes('sl-001') || cleanRecord.includes('sales-001')) &&
      (cleanCurrent.includes('sl-001') || cleanCurrent.includes('sales-001'))
    ) {
      return true;
    }
    return false;
  };

  // Compile real activities from canonical mock services
  const activities = useMemo<ActivityItem[]>(() => {
    const list: ActivityItem[] = [];

    // 1. POS Invoices
    const invoices = salesMockService.getAllInvoices('ALL').filter((inv) => isUserMatch(inv.createdBy));
    invoices.forEach((inv) => {
      list.push({
        id: `ACT-INV-${inv.id}`,
        category: 'SALES',
        title: 'Retail POS Sale',
        reference: inv.invoiceNo,
        branchName: inv.branchName,
        timestamp: inv.createdAt,
        amount: inv.grandTotal,
        status: inv.status,
        statusVariant: inv.status === 'PAID' ? 'success' : 'default',
        icon: <ShoppingCart className="h-4 w-4" />,
      });
    });

    // 2. Money Services
    const msList = moneyServiceMockService.getTransactions('ALL').filter((t) => isUserMatch(t.userId));
    msList.forEach((t) => {
      list.push({
        id: `ACT-MS-${t.id}`,
        category: 'MONEY_SERVICES',
        title: t.transactionType === 'SEND_MONEY' ? 'Money Transfer (Send)' : 'Customer Cash Out',
        reference: t.officialReference || t.transactionNo,
        branchName: t.branchName,
        timestamp: t.postedAt || t.createdAt,
        amount: t.serviceAmount,
        status: t.status,
        statusVariant: t.status === 'POSTED' ? 'success' : 'warning',
        icon: <Send className="h-4 w-4" />,
      });
    });

    // 3. Easy Load
    const loadList = easyLoadMockService.getTransactions('ALL').filter((l) => isUserMatch(l.userId));
    loadList.forEach((l) => {
      list.push({
        id: `ACT-LOAD-${l.id}`,
        category: 'EASY_LOAD',
        title: `Easy Load (${l.providerName})`,
        reference: l.officialReference || l.transactionNo,
        branchName: l.branchName,
        timestamp: l.postedAt || l.createdAt,
        amount: l.faceValue,
        status: l.status,
        statusVariant: l.status === 'SUCCESS' ? 'success' : 'warning',
        icon: <Zap className="h-4 w-4" />,
      });
    });

    // 4. Expenses
    const expList = expenseMockService.getExpenses('ALL').filter((e) => isUserMatch(e.userId));
    expList.forEach((e) => {
      list.push({
        id: `ACT-EXP-${e.id}`,
        category: 'EXPENSES',
        title: `Expense: ${e.categoryName}`,
        reference: e.expenseNo,
        branchName: e.branchName,
        timestamp: e.postedAt || e.createdAt,
        amount: e.amount,
        status: e.status,
        statusVariant: e.status === 'POSTED' ? 'default' : 'warning',
        icon: <CreditCard className="h-4 w-4" />,
      });
    });

    // 5. Register Shifts
    const shiftList = shiftMockService.getShifts('ALL').filter((s) => isUserMatch(s.userId));
    shiftList.forEach((s) => {
      list.push({
        id: `ACT-SHF-${s.id}`,
        category: 'SHIFTS',
        title: s.status === 'ACTIVE' ? 'Register Shift In Progress' : 'Register Shift Closed',
        reference: s.id,
        branchName: s.branchName,
        timestamp: s.startedAt,
        amount: s.expectedBalances?.cash,
        status: s.status,
        statusVariant: s.status === 'ACTIVE' ? 'success' : 'default',
        icon: <Clock className="h-4 w-4" />,
      });
    });

    // 6. Settlements
    const settlementList = settlementMockService.getSettlements('ALL').filter((s) => isUserMatch(s.userId));
    settlementList.forEach((s) => {
      list.push({
        id: `ACT-SET-${s.id}`,
        category: 'SHIFTS',
        title: 'Custody Till Settlement',
        reference: s.settlementNo,
        branchName: s.branchName,
        timestamp: s.submittedAt,
        amount: s.handoverAmount,
        status: s.status,
        statusVariant: s.status === 'ACKNOWLEDGED' ? 'success' : 'warning',
        icon: <CheckCheck className="h-4 w-4" />,
      });
    });

    // Sort descending (most recent first)
    return list.sort((a, b) => b.id.localeCompare(a.id));
  }, [userId]);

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
                      {act.timestamp}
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

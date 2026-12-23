import React, { useState, useEffect } from 'react';
import { CurrencyText } from '../../components/ui/currency-text';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Send,
  ArrowDownLeft,
  ArrowRightLeft,
  Wallet,
  Smartphone,
  Info,
  Clock,
  CheckCircle2,
  AlertCircle,
  Building2,
  Banknote,
  Search,
  Filter,
  ArrowRight,
  Zap,
  ChevronRight,
  RotateCcw,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { paymentAccountMockService, PaymentAccount } from '../../services/account/paymentAccountMockService';
import { shiftMockService, ShiftRecord } from '../../services/shift/shiftMockService';
import { moneyServiceMockService } from '../../services/moneyService/moneyServiceMockService';
import { moneyServiceDraftService } from '../../services/moneyService/moneyServiceDraftService';
import { MoneyServiceTransaction, MoneyServiceTransactionType, MoneyServiceDraft } from '../../types/moneyService';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import { salesApiService } from '../../services/sales/salesApiService';

export interface SalesMoneyScreenProps {
  onNavigateTab?: (tab: string) => void;
  embeddedInPos?: boolean;
  initialAction?: 'SEND_MONEY' | 'CASH_OUT' | 'OTHER_SERVICE';
}

export const SalesMoneyScreen: React.FC<SalesMoneyScreenProps> = ({
  onNavigateTab,
  embeddedInPos = false,
  initialAction,
}) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();

  const userId = session?.user.id || 'usr-sales-001';
  const branchId = session?.assignedBranch || 'BR-001';

  const [activeShift, setActiveShift] = useState<ShiftRecord | undefined>(() =>
    shiftMockService.getActiveShiftForUser(userId)
  );

  const [assignedAccounts, setAssignedAccounts] = useState<PaymentAccount[]>(() =>
    paymentAccountMockService.getAccountsForUser(userId, branchId)
  );

  const [transactions, setTransactions] = useState<MoneyServiceTransaction[]>(() =>
    moneyServiceMockService.getTransactions(branchId)
  );

  const [pendingDrafts, setPendingDrafts] = useState<MoneyServiceDraft[]>(() =>
    moneyServiceDraftService.getDrafts()
  );

  const [appliedInitialAction, setAppliedInitialAction] = useState<string | undefined>(undefined);

  const openMoneyWorkflow = (type: MoneyServiceTransactionType) => {
    const qs = new URLSearchParams({
      type,
      from: embeddedInPos ? 'pos' : 'money-services',
    });
    if (onNavigateTab) {
      onNavigateTab(`money-services/new?${qs.toString()}`);
    } else if (typeof window !== 'undefined') {
      window.location.hash = `#/sales/money-services/new?${qs.toString()}`;
    }
  };

  useEffect(() => {
    if (initialAction && initialAction !== appliedInitialAction) {
      setAppliedInitialAction(initialAction);
      openMoneyWorkflow(initialAction);
    }
  }, [initialAction, appliedInitialAction]);

  // Search in recent activity
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    Promise.all([
      accountApiService.listAccounts(branchId),
      salesApiService.getActiveShift(branchId),
      moneyServicesApiService.listTransactions(branchId),
    ])
      .then(([accRes, shiftRes, txnRes]) => {
        if (accRes?.accounts) {
          setAssignedAccounts(
            accRes.accounts
              .filter((a) => a.status === 'ACTIVE' && (a.assignedUserIds || []).includes(userId))
              .map((a) => mapApiPaymentAccount(a))
          );
        }
        if (shiftRes?.shift) {
          setActiveShift({
            id: shiftRes.shift.id,
            userId: shiftRes.shift.userId,
            branchId: shiftRes.shift.branchId,
            counterName: shiftRes.shift.counterName,
            openingCash: Number(shiftRes.shift.openingCash || 0),
            status: shiftRes.shift.status,
            openedAt: shiftRes.shift.openedAt,
          } as any);
        }
        if (txnRes?.transactions) {
          setTransactions(
            txnRes.transactions.map((t: any) => {
              const principal = Number(t.principalAmount ?? t.serviceAmount ?? 0);
              const fee = Number(t.serviceCharge ?? t.feeAmount ?? 0);
              const serviceType = String(t.serviceType || t.transactionType || 'OTHER_SERVICE');
              const createdAt = t.createdAt || new Date().toISOString();
              const formattedTime = new Date(createdAt).toLocaleString('en-PK', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              });
              return {
                id: t.id,
                transactionNo: t.txnNo || t.transactionNo || t.id,
                transactionType: serviceType,
                direction: t.direction || 'OUTBOUND',
                providerName: t.providerName || 'Provider',
                serviceAmount: principal,
                feeAmount: fee,
                commission: Number(t.commission || 0),
                officialReference: t.providerRef || t.officialReference || t.txnNo || '—',
                customerMobile: t.recipientPhone || t.senderPhone || t.customerMobile || '',
                branchId: t.branchId,
                shiftId: t.shiftId || undefined,
                userId: t.userId,
                status: t.status || 'POSTED',
                postedAt: formattedTime,
                createdAt,
              };
            }) as any
          );
        }
      })
      .catch(() => {
        // Never substitute fake data on API failure
      });
  }, [userId, branchId]);

  const isShiftActive = Boolean(activeShift && activeShift.status === 'ACTIVE');

  const handleOpenWorkflow = (type: MoneyServiceTransactionType) => {
    openMoneyWorkflow(type);
  };

  const handleOpenDetail = (txn: MoneyServiceTransaction) => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#/sales/money-services/${encodeURIComponent(txn.id)}`;
    }
  };

  const filteredTransactions = transactions.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      String(t.transactionNo || '').toLowerCase().includes(q) ||
      String(t.officialReference || '').toLowerCase().includes(q) ||
      String(t.customerMobile || '').includes(q) ||
      String(t.providerName || '').toLowerCase().includes(q)
    );
  });

  const getAccountIcon = (type: string) => {
    switch (type) {
      case 'PHYSICAL_CASH':
        return <Banknote className="h-4 w-4 text-emerald-600" />;
      case 'JAZZCASH':
        return <Wallet className="h-4 w-4 text-red-600" />;
      case 'EASYPAISA':
        return <Smartphone className="h-4 w-4 text-emerald-600" />;
      case 'LOAD_WALLET':
        return <Zap className="h-4 w-4 text-amber-600" />;
      default:
        return <Building2 className="h-4 w-4 text-slate-600" />;
    }
  };

  return (
    <div className="space-y-4 pb-2">
      {/* 1. Header (Standalone only; POS renders unified header) */}
      {!embeddedInPos ? (
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">Money Services</h2>
            <p className="text-xs text-slate-500">Send, receive and record customer money services</p>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('scan-receipt')}
              className="px-3 py-1.5 rounded-xl bg-orange-50 border border-orange-200 hover:bg-orange-100 active:scale-98 text-orange-700 text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
            >
              <ScanLine className="h-3.5 w-3.5 text-orange-600" />
              <span>Import Receipt</span>
            </button>
          )}
        </div>
      ) : (
        onNavigateTab && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">
              Wallet float transfers & payouts · Principal non-revenue
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('scan-receipt')}
              className="px-2.5 py-1.5 rounded-xl bg-orange-50 border border-orange-200 hover:bg-orange-100 text-orange-700 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <ScanLine className="h-3.5 w-3.5 text-orange-600" />
              <span>Scan Receipt</span>
            </button>
          </div>
        )
      )}

      {/* Pending Scanned Drafts Banner (If any) */}
      {pendingDrafts.length > 0 && (
        <div className="p-3.5 rounded-xl bg-orange-50 border border-orange-200/90 flex items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-orange-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <ScanLine className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-orange-950 truncate leading-tight">
                {pendingDrafts.length} Scanned Receipt Draft{pendingDrafts.length > 1 ? 's' : ''} Ready
              </p>
              <p className="text-[11px] text-orange-800/80 truncate mt-0.5">
                AI extracted from vouchers · Awaiting review & posting
              </p>
            </div>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('scan-receipt')}
              className="px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs shrink-0 cursor-pointer shadow-2xs"
            >
              Review Scans
            </button>
          )}
        </div>
      )}

      {/* 2. Active Shift Check Banner */}
      {!isShiftActive && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 flex items-start justify-between gap-3 shadow-2xs">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>Shift Not Started</span>
            </div>
            <p className="text-[11px] text-amber-800 leading-tight">
              Start your shift before posting operational transactions.
            </p>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('my-shift')}
              className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shadow-2xs cursor-pointer shrink-0 transition-all"
            >
              Start Shift
            </button>
          )}
        </div>
      )}

      {/* 3. Separated Cash Custody vs Money Service Digital Account Balances */}
      <div className="space-y-2.5">
        {assignedAccounts.filter((a) => a.type === 'PHYSICAL_CASH').length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">
                Physical Cash Custody (Separate Till)
              </h3>
              <span className="text-[10px] text-slate-400 font-medium">Cashier Till</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {assignedAccounts
                .filter((a) => a.type === 'PHYSICAL_CASH')
                .map((acc) => (
                  <div
                    key={acc.id}
                    className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200/80 shadow-2xs flex items-center justify-between"
                  >
                    <div>
                      <span className="text-[11px] font-semibold text-slate-800 block">
                        {acc.name}
                      </span>
                      <span className="text-[10px] text-emerald-700">Physical Cash</span>
                    </div>
                    <CurrencyText
                      amount={acc.currentBalance}
                      size="md"
                      className="font-semibold text-slate-900 leading-none"
                    />
                  </div>
                ))}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Money Service Digital Accounts
            </h3>
            <span className="text-[10px] text-slate-400 font-medium">Separate Digital Float</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {assignedAccounts
              .filter((a) => a.type !== 'PHYSICAL_CASH' && a.type !== 'LOAD_WALLET')
              .map((acc) => (
                <div
                  key={acc.id}
                  className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700 truncate pr-1">
                      {acc.name}
                    </span>
                    {getAccountIcon(acc.type)}
                  </div>
                  <div>
                    <CurrencyText
                      amount={acc.currentBalance}
                      size="md"
                      className="font-semibold text-slate-900 leading-none"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="truncate">{acc.provider}</span>
                      <span className="font-mono text-emerald-600 font-semibold">{acc.status}</span>
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* 4. Primary Actions (3 Compact Professional Cards) */}
      <div className="space-y-2 pt-1">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-0.5">
          Operational Actions
        </h3>

        <div className="grid grid-cols-3 gap-2">
          {/* Action 1: Send Money */}
          <button
            type="button"
            onClick={() => handleOpenWorkflow('SEND_MONEY')}
            className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs hover:border-slate-300 hover:bg-slate-50/40 active:scale-98 transition-all cursor-pointer flex flex-col items-center text-center space-y-1.5"
          >
            <div className="h-10 w-10 rounded-xl bg-slate-50 text-slate-600 flex items-center justify-center shadow-2xs border border-slate-100">
              <Send className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900 leading-tight">Send Money</p>
              <span className="text-[10px] text-slate-400 block mt-0.5">CNIC & Wallet</span>
            </div>
          </button>

          {/* Action 2: Cash Out */}
          <button
            type="button"
            onClick={() => handleOpenWorkflow('CASH_OUT')}
            className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs hover:border-emerald-300 hover:bg-emerald-50/40 active:scale-98 transition-all cursor-pointer flex flex-col items-center text-center space-y-1.5"
          >
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shadow-2xs border border-emerald-100">
              <ArrowDownLeft className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900 leading-tight">Cash Out</p>
              <span className="text-[10px] text-slate-400 block mt-0.5">OTC Payout</span>
            </div>
          </button>

          {/* Action 3: Other Service */}
          <button
            type="button"
            onClick={() => handleOpenWorkflow('OTHER_SERVICE')}
            className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs hover:border-slate-300 hover:bg-slate-50/40 active:scale-98 transition-all cursor-pointer flex flex-col items-center text-center space-y-1.5"
          >
            <div className="h-10 w-10 rounded-xl bg-slate-50 text-slate-600 flex items-center justify-center shadow-2xs border border-slate-100">
              <ArrowRightLeft className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900 leading-tight">Other Service</p>
              <span className="text-[10px] text-slate-400 block mt-0.5">Banking & OTC</span>
            </div>
          </button>
        </div>
      </div>

      {/* 5. Recent Activity List */}
      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Today's Money Transactions
          </h3>
          <span className="text-[10px] font-mono font-semibold text-slate-400">
            {filteredTransactions.length} Recorded
          </span>
        </div>

        {/* Quick Search Bar */}
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <Search className="h-3.5 w-3.5" />
          </div>
          <input
            type="text"
            placeholder="Search reference, mobile, or ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
          />
        </div>

        {/* Transactions List */}
        {filteredTransactions.length === 0 ? (
          <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-400">
            No money service transactions recorded yet.
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
            {filteredTransactions.map((txn) => (
              <div
                key={txn.id}
                onClick={() => handleOpenDetail(txn)}
                className="p-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer select-none"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      'p-2 rounded-xl border shadow-2xs',
                      txn.transactionType === 'SEND_MONEY'
                        ? 'bg-slate-50 border-slate-100 text-slate-600'
                        : txn.transactionType === 'CASH_OUT'
                          ? 'bg-emerald-50 border-emerald-100 text-emerald-600'
                          : 'bg-slate-50 border-slate-100 text-slate-600'
                    )}
                  >
                    {txn.transactionType === 'SEND_MONEY' ? (
                      <Send className="h-4 w-4" />
                    ) : txn.transactionType === 'CASH_OUT' ? (
                      <ArrowDownLeft className="h-4 w-4" />
                    ) : (
                      <ArrowRightLeft className="h-4 w-4" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {String(txn.transactionType || 'SERVICE').replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] text-slate-400">·</span>
                      <span className="text-[10px] font-semibold text-slate-500 truncate">
                        {txn.providerName || 'Provider'}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
                      <span>REF: {txn.officialReference || '—'}</span>
                      <span>·</span>
                      <span>{txn.postedAt || ''}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 flex items-center gap-2">
                  <div>
                    <span className="text-xs font-semibold text-slate-900 block">
                      Rs {Number(txn.serviceAmount || 0).toLocaleString()}
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-600 block">
                      Fee Rs {Number(txn.feeAmount || 0).toLocaleString()}
                    </span>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-300" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

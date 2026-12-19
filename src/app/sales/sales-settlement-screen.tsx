import React, { useState, useEffect, useMemo } from 'react';
import { CurrencyText } from '../../components/ui/currency-text';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { shiftApiService } from '../../services/shift/shiftApiService';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import type { ShiftRecord } from '../../services/shift/shiftMockService';
import type { PaymentAccount } from '../../services/account/paymentAccountMockService';
import type { SettlementRecord } from '../../services/settlement/settlementMockService';
import {
  ReceiptText,
  CheckCircle2,
  Clock,
  Building2,
  ShieldCheck,
  Info,
  Banknote,
  Send,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  X,
  History,
  Check,
  ChevronDown,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SalesSettlementScreenProps {
  onStartSubmitHandover?: () => void;
}

export const SalesSettlementScreen: React.FC<SalesSettlementScreenProps> = ({
  onStartSubmitHandover,
}) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();

  const userId = session?.user.id || 'usr-sales-001';
  const userName = session?.user.fullName || 'Sales Operator';
  const userRole = session?.user.role || 'SALES';
  const branchId = session?.assignedBranch || '';
  const branchName = currentBranch?.name || 'Selected Branch';

  const [activeShift, setActiveShift] = useState<ShiftRecord | undefined>(undefined);
  const linkedShift = activeShift;

  const [userAccounts, setUserAccounts] = useState<PaymentAccount[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [expectedCashAmount, setExpectedCashAmount] = useState<number>(0);

  // Modal state for read-only Voucher Detail inspection
  const [detailModalSettlement, setDetailModalSettlement] = useState<SettlementRecord | null>(null);

  useEffect(() => {
    let active = true;
    const scope = branchId && branchId !== 'ALL' ? branchId : undefined;
    Promise.all([
      salesApiService.getActiveShift(scope).catch(() => ({ shift: null })),
      accountApiService.listAccounts(scope).catch(() => ({ accounts: [] })),
      shiftApiService.listSettlements({ branchId: scope }).catch(() => ({ settlements: [] })),
    ]).then(async ([shiftRes, accRes, stlRes]) => {
      if (!active) return;
      const sh = shiftRes?.shift;
      if (sh) {
        const openCash = Number(sh.openingCash || 0);
        setActiveShift({
          id: sh.id,
          userId: sh.userId,
          userName,
          branchId: sh.branchId,
          branchName,
          counterId: sh.counterId || '',
          counterName: sh.counterName || 'Counter',
          startedAt: sh.openedAt || new Date().toISOString(),
          openedAt: sh.openedAt || new Date().toISOString(),
          status: sh.status,
          openingBalances: { cash: openCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
          expectedBalances: { cash: openCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
        } as ShiftRecord);
        try {
          const sum = await shiftApiService.getShiftSummary(sh.id);
          if (active) setExpectedCashAmount(Number(sum?.expectedCash ?? openCash));
        } catch {
          if (active) setExpectedCashAmount(openCash);
        }
      } else {
        setActiveShift(undefined);
        setExpectedCashAmount(0);
      }
      setUserAccounts(
        (accRes?.accounts || [])
          .filter((a) => a.status === 'ACTIVE' && (a.assignedUserIds || []).includes(userId))
          .map((a) => mapApiPaymentAccount(a, branchName))
      );
      setSettlements(
        (stlRes?.settlements || []).map((s) => ({
          id: s.id,
          settlementNo: s.settlementNo || s.id,
          shiftId: s.shiftId,
          userId: s.userId,
          userName,
          userRole,
          branchId: s.branchId,
          branchName,
          sourceAccountId: '',
          sourceAccountName: 'Cash Till',
          handoverAmount: Number(s.submittedAmount || 0),
          submittedAmount: Number(s.submittedAmount || 0),
          expectedTillAmount: Number(s.expectedCash || 0),
          actualCash: Number(s.actualCash || 0),
          varianceAmount: Number(s.variance || 0),
          recipientSupervisorId: s.approvedById || '',
          recipientSupervisorName: s.approvedById || 'Supervisor',
          acceptedAmount: s.acceptedAmount != null ? Number(s.acceptedAmount) : undefined,
          status: s.status === 'PENDING' ? 'PENDING_APPROVAL' : s.status,
          notes: s.notes || undefined,
          rejectionReason: s.rejectionReason || undefined,
          createdAt: s.createdAt || new Date().toISOString(),
          submittedAt: s.createdAt || new Date().toISOString(),
        })) as SettlementRecord[]
      );
    });
    return () => {
      active = false;
    };
  }, [userId, branchId]);

  const selectedSourceAccount = useMemo(() => {
    return userAccounts.find((a) => a.type === 'PHYSICAL_CASH') || userAccounts[0];
  }, [userAccounts]);

  const expectedCash = activeShift ? expectedCashAmount : (selectedSourceAccount?.currentBalance ?? 0);

  // Pending settlements
  const pendingSettlement = settlements.find((s) => s.status === 'PENDING_APPROVAL');

  const handleOpenSubmit = () => {
    if (onStartSubmitHandover) {
      onStartSubmitHandover();
    } else if (typeof window !== 'undefined') {
      window.location.hash = '#/sales/settlement/new';
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Account Settlement</h2>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-100 text-orange-900 border border-orange-200">
            Custody Handover
          </span>
        </div>
        <p className="text-xs text-slate-500">Hand over physical till cash & float to branch management</p>
      </div>

      {/* 2. Main Settlement Status Card */}
      <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
            Till Custody Overview
          </span>
          <span
            className={cn(
              'text-[11px] font-semibold px-2 py-0.5 rounded-md',
              pendingSettlement
                ? 'bg-amber-100 text-amber-900'
                : 'bg-emerald-100 text-emerald-800'
            )}
          >
            {pendingSettlement ? 'Handover Pending Approval' : 'Balanced'}
          </span>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex justify-between items-center text-slate-600">
            <span className="text-slate-500">Available / Expected Cash:</span>
            <CurrencyText amount={expectedCash} size="md" className="font-semibold text-slate-900" />
          </div>

          <div className="flex justify-between items-center text-slate-600">
            <span className="text-slate-500">Pending Verification:</span>
            <CurrencyText
              amount={pendingSettlement ? pendingSettlement.handoverAmount : 0}
              size="md"
              className="font-semibold text-amber-700"
            />
          </div>

          <div className="flex justify-between items-center text-slate-600">
            <span className="text-slate-500">Last Acknowledged:</span>
            <span className="font-semibold text-slate-800">
              {settlements.find((s) => s.status === 'ACKNOWLEDGED')?.acknowledgedAt || 'None today'}
            </span>
          </div>
        </div>

        {/* Primary Action Button */}
        {pendingSettlement ? (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <Clock className="h-4 w-4 text-amber-600" />
              <span>Handover #{pendingSettlement.settlementNo} Submitted</span>
            </div>
            <p className="text-[11px] text-amber-800">
              Handover of <strong>Rs {pendingSettlement.handoverAmount.toLocaleString()}</strong> to{' '}
              {pendingSettlement.recipientSupervisorName} is awaiting management verification.
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleOpenSubmit}
            className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer mt-1"
          >
            <ReceiptText className="h-4 w-4" />
            <span>Submit Till Handover</span>
          </button>
        )}

        {/* Dual-Custody Info Note */}
        <div className="p-3 rounded-xl bg-orange-50/75 border border-orange-200/80 flex items-start gap-2.5 text-[11px] text-orange-950 font-medium leading-relaxed">
          <Info className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />
          <span>
            Settlement transfers custody from cash drawer to management vault. It is not income or expense. A branch manager or supervisor must count and acknowledge cash handover.
          </span>
        </div>
      </div>

      {/* 3. Past Settlements Log */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-0.5">
          Settlement History ({settlements.length})
        </h3>

        {settlements.length === 0 ? (
          <div className="p-6 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center text-xs text-slate-500">
            <p className="font-semibold text-slate-700">No past handovers found</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Verified day-end settlement vouchers will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {settlements.map((s) => (
              <div
                key={s.id}
                className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="h-8 w-8 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center font-semibold text-xs">
                      <Banknote className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-xs text-slate-900">{s.settlementNo}</span>
                        <span
                          className={cn(
                            'text-[9px] font-semibold px-1.5 py-0.2 rounded',
                            s.status === 'ACKNOWLEDGED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : s.status === 'PENDING_APPROVAL'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-red-100 text-red-800'
                          )}
                        >
                          {s.status}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 font-mono">
                        {s.submittedAt} · Handed to {s.recipientSupervisorName}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <CurrencyText
                      amount={s.handoverAmount}
                      size="sm"
                      className="font-semibold text-slate-900"
                    />
                    {s.varianceAmount !== 0 && (
                      <span className="text-[10px] text-amber-700 block font-mono">
                        Variance: {s.varianceAmount > 0 ? `+Rs ${s.varianceAmount}` : `-Rs ${Math.abs(s.varianceAmount)}`}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px] text-slate-500">
                  <span>From: {s.sourceAccountName}</span>
                  <button
                    type="button"
                    onClick={() => setDetailModalSettlement(s)}
                    className="text-[10px] text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                  >
                    View Voucher
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Voucher Detail Modal (Read-Only Inspection) */}
      {detailModalSettlement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-5 w-5 text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-900">Settlement Voucher</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalSettlement(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Voucher No:</span>
                <span className="font-mono font-semibold text-slate-900">{detailModalSettlement.settlementNo}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Handover Amount:</span>
                <CurrencyText amount={detailModalSettlement.handoverAmount} size="sm" className="font-semibold text-slate-900" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Handed Over By:</span>
                <span className="font-semibold text-slate-800">{detailModalSettlement.userName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Supervisor Recipient:</span>
                <span className="font-semibold text-slate-800">{detailModalSettlement.recipientSupervisorName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Status:</span>
                <span className="font-semibold text-slate-900">{detailModalSettlement.status}</span>
              </div>
              {detailModalSettlement.acknowledgedAt && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Acknowledged At:</span>
                  <span className="text-slate-800">{detailModalSettlement.acknowledgedAt}</span>
                </div>
              )}
              {detailModalSettlement.notes && (
                <div className="py-1">
                  <span className="text-slate-500 block">Notes:</span>
                  <span className="text-slate-700 italic">{detailModalSettlement.notes}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setDetailModalSettlement(null)}
              className="w-full h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

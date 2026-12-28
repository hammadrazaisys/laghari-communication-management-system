/**
 * Inter-Branch Physical Cash Transfer Panel (100% MockService-free)
 *
 * NOTE: Two-step physical cash-in-transit across branches (DISPATCH -> IN_TRANSIT -> RECEIVE)
 * does not yet have a dedicated Prisma table in PostgreSQL. This screen NEVER uses localStorage
 * mock posting. It surfaces live PostgreSQL physical cash accounts, pending cash handovers,
 * and (for Super Admin) shared external allocation transfers while clearly disabling unbacked
 * inter-branch physical cash dispatch.
 */
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { accountApiService } from '../../services/account/accountApiService';
import { shiftApiService, CashHandoverRecord } from '../../services/shift/shiftApiService';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { Truck, Info, ArrowRight, RefreshCw } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface InterBranchCashTransferModalProps {
  onClose?: () => void;
  defaultSourceAccountId?: string;
  defaultDestBranchId?: string;
  embedded?: boolean;
}

export const InterBranchCashTransferPanel: React.FC<InterBranchCashTransferModalProps> = ({
  onClose,
  embedded = false,
}) => {
  const { session } = useAuth();
  const { branches, currentBranchId } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const scope = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';

  const [cashAccounts, setCashAccounts] = useState<any[]>([]);
  const [handovers, setHandovers] = useState<CashHandoverRecord[]>([]);
  const [sharedAllocations, setSharedAllocations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const branchParam = scope && scope !== 'ALL' ? scope : undefined;
    try {
      const [accRes, hoRes, saRes] = await Promise.all([
        accountApiService.listAccounts(scope || 'ALL'),
        shiftApiService.listHandovers({ branchId: branchParam }),
        isSuperAdmin
          ? accountApiService.listSharedAllocationTransfers().catch(() => ({ transfers: [] }))
          : Promise.resolve({ transfers: [] }),
      ]);
      setCashAccounts(
        (accRes?.accounts || []).filter(
          (a: any) => a.type === 'PHYSICAL_CASH' && a.status === 'ACTIVE'
        )
      );
      setHandovers(hoRes?.handovers || []);
      setSharedAllocations(saRes?.transfers || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load live PostgreSQL cash custody records.');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, scope]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const branchLabel = useMemo(() => {
    if (!scope || scope === 'ALL') return 'All Branches';
    const b = branches.find((br) => br.id === scope);
    return b ? (b.code ? `${b.name} (${b.code})` : b.name) : 'Branch';
  }, [branches, scope]);

  const pendingHandovers = useMemo(
    () => handovers.filter((h) => h.status === 'PENDING'),
    [handovers]
  );
  const pendingTotal = useMemo(
    () => pendingHandovers.reduce((s, h) => s + Number(h.amount || 0), 0),
    [pendingHandovers]
  );

  const content = (
    <div className="space-y-3">
      <div className="bg-amber-50 rounded-xl border border-amber-200 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
        <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">
            Inter-Branch Physical Cash-in-Transit Disabled (No Mock Data)
          </p>
          <p className="text-[11px] text-amber-800 leading-relaxed">
            Legacy browser-only mock cash transfers have been removed. A dedicated PostgreSQL
            inter-branch physical cash transit workflow is not yet provisioned in the database
            schema. For live canonical transfers today, use{' '}
            <strong>Same-Branch Account Transfer</strong>,{' '}
            <strong>Shared Digital Allocation</strong> (Super Admin), or{' '}
            <strong>Shift Cash Handovers</strong>.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={loadData} className="font-semibold underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Truck className="h-4 w-4 text-amber-600" />
            <h3 className="text-xs font-semibold text-slate-900">
              Live Pending Cash Handovers ({pendingHandovers.length})
            </h3>
          </div>
          <p className="text-[10.5px] text-slate-500 mt-0.5">
            Canonical PostgreSQL pending custody transfers awaiting acceptance
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <CurrencyText amount={pendingTotal} size="sm" className="font-semibold text-amber-900" />
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
            aria-label="Refresh live custody transfers"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Live Pending Handovers List */}
      {pendingHandovers.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
          {pendingHandovers.map((h) => (
            <div key={h.id} className="p-3 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-semibold text-slate-900">{h.handoverNo}</span>
                  <Badge variant="warning" className="text-[9.5px]">PENDING</Badge>
                </div>
                <span className="text-[10.5px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                  <span>{h.fromAccountName || 'Source'}</span>
                  <ArrowRight className="h-3 w-3 shrink-0" />
                  <span>{h.toAccountName || 'Destination'}</span>
                </span>
              </div>
              <CurrencyText amount={Number(h.amount || 0)} size="sm" className="font-semibold text-slate-900 shrink-0" />
            </div>
          ))}
        </div>
      )}

      {/* Live Physical Cash Accounts */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2">
        <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider block">
          Active Physical Cash Accounts ({cashAccounts.length})
        </span>
        {cashAccounts.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-2">
            {loading ? 'Loading live accounts...' : 'No active physical cash accounts in selected scope.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {cashAccounts.map((a: any) => (
              <div key={a.id} className="py-2 flex items-center justify-between text-xs">
                <div className="min-w-0 pr-2">
                  <span className="font-semibold text-slate-900 block truncate">{a.name}</span>
                  <span className="text-[10px] text-slate-500 block truncate">
                    {a.branch?.name ? `${a.branch.name}${a.branch.code ? ` (${a.branch.code})` : ''}` : a.branchName || 'Branch'} · {a.accountNumber}
                  </span>
                </div>
                <CurrencyText amount={Number(a.currentBalance || 0)} size="sm" className="font-semibold text-slate-900 shrink-0" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Super Admin Shared External Allocations */}
      {isSuperAdmin && sharedAllocations.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2">
          <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider block">
            Recent Cross-Branch Shared Allocations ({sharedAllocations.length})
          </span>
          <div className="divide-y divide-slate-100">
            {sharedAllocations.slice(0, 10).map((sh: any) => (
              <div key={sh.id} className="py-2 flex items-center justify-between text-xs">
                <div className="min-w-0 pr-2">
                  <span className="font-mono font-semibold text-slate-900 block">{sh.reference}</span>
                  <span className="text-[10px] text-slate-500 block truncate">
                    {sh.fromBranchName} → {sh.toBranchName} · {sh.status}
                  </span>
                </div>
                <CurrencyText amount={Number(sh.amount || 0)} size="sm" className="font-semibold text-slate-900 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        disabled
        className="w-full h-11 rounded-xl bg-slate-200 text-slate-500 text-xs font-semibold cursor-not-allowed"
      >
        Physical Inter-Branch Dispatch Disabled (Pending Backend Transit Module)
      </button>
    </div>
  );

  if (embedded) return content;

  return (
    <WorkflowPageLayout
      title="Inter-Branch Cash Transfers"
      subtitle="Live PostgreSQL Custody View (Legacy Mock Transfers Removed)"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={scope === 'ALL'}
      onBack={onClose || (() => window.history.back())}
      testId="inter-branch-cash-transfer-page"
    >
      {content}
    </WorkflowPageLayout>
  );
};

export const InterBranchCashTransferWorkflowPage = InterBranchCashTransferPanel;

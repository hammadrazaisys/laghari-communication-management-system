/**
 * Full Physical Cash Breakdown Page (100% PostgreSQL-backed — zero MockServices)
 */
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { accountApiService } from '../../services/account/accountApiService';
import { shiftApiService, CashHandoverRecord } from '../../services/shift/shiftApiService';
import { apiRequest } from '../../services/api/apiClient';
import { CurrencyText } from '../ui/currency-text';
import { Button } from '../ui/button';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { cn } from '../../utils/cn';
import {
  Building2,
  User,
  ArrowRightLeft,
  ChevronRight,
  ChevronLeft,
  Truck,
  RefreshCw,
} from 'lucide-react';

export interface FullCashBreakdownModalProps {
  initialBranchId?: string;
  onClose: () => void;
  onOpenCashTransfer?: () => void;
}

interface AccountLedgerSummary {
  openingBalance: number;
  moneyIn: number;
  moneyOut: number;
  reconciledBalance: number;
  currentBalance: number;
}

function classifyTier(acc: any): 'MANAGEMENT_SAFE' | 'SUPER_ADMIN_CUSTODY' | 'ADMIN_CUSTODY' | 'SALES_CUSTODY' {
  if (acc.isManagementVault || acc.custodyTier === 'MANAGEMENT_SAFE') return 'MANAGEMENT_SAFE';
  if (acc.custodyTier === 'SUPER_ADMIN_CUSTODY') return 'SUPER_ADMIN_CUSTODY';
  if (acc.custodyTier === 'ADMIN_CUSTODY') return 'ADMIN_CUSTODY';
  return 'SALES_CUSTODY';
}

export const FullCashBreakdownModal: React.FC<FullCashBreakdownModalProps> = ({
  initialBranchId,
  onClose,
  onOpenCashTransfer,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const effectiveBranchId = isSuperAdmin
    ? initialBranchId || currentBranchId || 'ALL'
    : session?.assignedBranch || '';

  const [drillBranchId, setDrillBranchId] = useState<string | null>(
    effectiveBranchId && effectiveBranchId !== 'ALL' ? effectiveBranchId : null
  );
  const [accounts, setAccounts] = useState<any[]>([]);
  const [handovers, setHandovers] = useState<CashHandoverRecord[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [ledgerMap, setLedgerMap] = useState<Record<string, AccountLedgerSummary>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const scopeParam = effectiveBranchId && effectiveBranchId !== 'ALL' ? effectiveBranchId : undefined;
    try {
      const [accRes, hoRes, usrRes] = await Promise.all([
        accountApiService.listAccounts(effectiveBranchId || 'ALL'),
        shiftApiService.listHandovers({ branchId: scopeParam }),
        apiRequest<{ success: boolean; users: any[] }>(
          `/users${scopeParam ? `?branchId=${encodeURIComponent(scopeParam)}` : ''}`
        ).catch(() => ({ success: false, users: [] })),
      ]);

      const activeCash = (accRes?.accounts || []).filter(
        (a: any) => a.status === 'ACTIVE' && a.type === 'PHYSICAL_CASH'
      );
      setAccounts(activeCash);
      setHandovers(hoRes?.handovers || []);
      setUsers(usrRes?.users || []);

      const ledgerEntries = await Promise.all(
        activeCash.map((a: any) =>
          accountApiService
            .getAccountLedger(a.id)
            .then((l) => [
              a.id,
              {
                openingBalance: Number(l.accountOpeningBalance ?? l.openingBalance ?? 0),
                moneyIn: Number(l.totalMoneyIn ?? 0),
                moneyOut: Number(l.totalMoneyOut ?? 0),
                reconciledBalance: Number(l.reconciledBalance ?? a.currentBalance ?? 0),
                currentBalance: Number(l.currentBalance ?? a.currentBalance ?? 0),
              },
            ] as const)
            .catch(() => [
              a.id,
              {
                openingBalance: Number(a.openingBalance ?? 0),
                moneyIn: 0,
                moneyOut: 0,
                reconciledBalance: Number(a.currentBalance ?? 0),
                currentBalance: Number(a.currentBalance ?? 0),
              },
            ] as const)
        )
      );
      setLedgerMap(Object.fromEntries(ledgerEntries));
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load live PostgreSQL cash breakdown.');
    } finally {
      setLoading(false);
    }
  }, [effectiveBranchId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const userMap = useMemo(() => new Map(users.map((u: any) => [u.id, u])), [users]);
  const branchLabelMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const b of branches) {
      m[b.id] = b.code ? `${b.name} (${b.code})` : b.name;
    }
    return m;
  }, [branches]);

  const getBranchLabel = useCallback(
    (acc: any) => {
      if (acc.branch?.name) {
        return acc.branch.code ? `${acc.branch.name} (${acc.branch.code})` : acc.branch.name;
      }
      return branchLabelMap[acc.branchId] || acc.branchName || 'Branch';
    },
    [branchLabelMap]
  );

  const pendingByAccount = useMemo(() => {
    const map: Record<string, number> = {};
    for (const h of handovers) {
      if (h.status === 'PENDING' && h.fromAccountId) {
        map[h.fromAccountId] = (map[h.fromAccountId] || 0) + Number(h.amount || 0);
      }
    }
    return map;
  }, [handovers]);

  const totals = useMemo(() => {
    let managementSafeCash = 0;
    let superAdminCustodyCash = 0;
    let adminCustodyCash = 0;
    let salesCustodyCash = 0;
    for (const a of accounts) {
      const bal = Number(a.currentBalance || 0);
      const tier = classifyTier(a);
      if (tier === 'MANAGEMENT_SAFE') managementSafeCash += bal;
      else if (tier === 'SUPER_ADMIN_CUSTODY') superAdminCustodyCash += bal;
      else if (tier === 'ADMIN_CUSTODY') adminCustodyCash += bal;
      else salesCustodyCash += bal;
    }
    const pendingHandovers = handovers
      .filter((h) => h.status === 'PENDING')
      .reduce((s, h) => s + Number(h.amount || 0), 0);
    return {
      managementSafeCash,
      superAdminCustodyCash,
      adminCustodyCash,
      salesCustodyCash,
      totalPhysicalCash:
        managementSafeCash + superAdminCustodyCash + adminCustodyCash + salesCustodyCash,
      pendingHandovers,
    };
  }, [accounts, handovers]);

  const branchMatrix = useMemo(() => {
    const byBranch = new Map<
      string,
      {
        branchId: string;
        branchName: string;
        managementSafeCash: number;
        superAdminCustodyCash: number;
        adminCustodyCash: number;
        salesCustodyCash: number;
        pendingHandovers: number;
        branchAvailableTotal: number;
      }
    >();
    for (const a of accounts) {
      let row = byBranch.get(a.branchId);
      if (!row) {
        row = {
          branchId: a.branchId,
          branchName: getBranchLabel(a),
          managementSafeCash: 0,
          superAdminCustodyCash: 0,
          adminCustodyCash: 0,
          salesCustodyCash: 0,
          pendingHandovers: 0,
          branchAvailableTotal: 0,
        };
        byBranch.set(a.branchId, row);
      }
      const bal = Number(a.currentBalance || 0);
      const tier = classifyTier(a);
      if (tier === 'MANAGEMENT_SAFE') row.managementSafeCash += bal;
      else if (tier === 'SUPER_ADMIN_CUSTODY') row.superAdminCustodyCash += bal;
      else if (tier === 'ADMIN_CUSTODY') row.adminCustodyCash += bal;
      else row.salesCustodyCash += bal;
      row.branchAvailableTotal += bal;
      row.pendingHandovers += pendingByAccount[a.id] || 0;
    }
    return Array.from(byBranch.values());
  }, [accounts, getBranchLabel, pendingByAccount]);

  const drilledAccounts = useMemo(
    () => (drillBranchId ? accounts.filter((a) => a.branchId === drillBranchId) : []),
    [accounts, drillBranchId]
  );

  const staffRows = useMemo(() => {
    const list: Array<{
      key: string;
      userName: string;
      roleLabel: string;
      branchName: string;
      accountName: string;
      amount: number;
    }> = [];
    for (const a of accounts) {
      const assigned: string[] = Array.isArray(a.assignedUserIds) ? a.assignedUserIds : [];
      const tier = classifyTier(a);
      if (assigned.length === 0) {
        list.push({
          key: `${a.id}-unassigned`,
          userName: tier === 'MANAGEMENT_SAFE' ? 'Management Safe (Shared)' : 'Unassigned Custody',
          roleLabel: tier,
          branchName: getBranchLabel(a),
          accountName: a.name,
          amount: Number(a.currentBalance || 0),
        });
      } else {
        for (const uid of assigned) {
          const u = userMap.get(uid);
          list.push({
            key: `${a.id}-${uid}`,
            userName: u?.fullName || uid,
            roleLabel: u?.role || tier,
            branchName: getBranchLabel(a),
            accountName: a.name,
            amount: Number(a.currentBalance || 0),
          });
        }
      }
    }
    return list;
  }, [accounts, getBranchLabel, userMap]);

  const activeBranchName = drillBranchId
    ? branchLabelMap[drillBranchId] ||
      branchMatrix.find((b) => b.branchId === drillBranchId)?.branchName ||
      'Branch'
    : effectiveBranchId === 'ALL'
      ? 'All Branches'
      : branchLabelMap[effectiveBranchId] || 'Branch';

  const canTransferCash =
    Boolean(onOpenCashTransfer) &&
    (session?.user.role === 'SUPER_ADMIN' || session?.user.role === 'ADMIN');

  return (
    <WorkflowPageLayout
      title={drillBranchId ? `${activeBranchName} Custody` : 'Full Physical Cash Breakdown'}
      subtitle="Live PostgreSQL Physical Cash Accounts & Pending Handover Reservations"
      branchLabel={activeBranchName}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={effectiveBranchId === 'ALL' && !drillBranchId}
      onBack={() => {
        if (drillBranchId && effectiveBranchId === 'ALL') {
          setDrillBranchId(null);
        } else {
          onClose();
        }
      }}
      testId="cash-breakdown-page"
      footer={
        canTransferCash ? (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
            >
              Back
            </Button>
            <Button
              type="button"
              onClick={() => {
                onClose();
                onOpenCashTransfer?.();
              }}
              className="flex-[1.5] h-10 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span>Account &amp; Cash Transfers</span>
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
            PostgreSQL Verified
          </span>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 px-2.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={cn('h-3 w-3', loading && 'animate-spin')} />
            <span>Refresh</span>
          </button>
        </div>

        {loadError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
            <span>{loadError}</span>
            <button type="button" onClick={loadData} className="font-semibold underline cursor-pointer">
              Retry
            </button>
          </div>
        )}

        {drillBranchId && effectiveBranchId === 'ALL' && (
          <button
            type="button"
            onClick={() => setDrillBranchId(null)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-800 bg-orange-50 border border-orange-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Back to All-Branch Matrix</span>
          </button>
        )}

        {/* Top Custody Summary */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5">
          <div>
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">
              {effectiveBranchId === 'ALL'
                ? 'Company Total Physical Cash (Active Accounts)'
                : 'Branch Physical Cash (Active Accounts)'}
            </span>
            <CurrencyText amount={totals.totalPhysicalCash} size="kpi" />
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
            <div className="p-2 rounded-lg bg-[#FCFBF9] border border-slate-200/80">
              <span className="text-[10px] text-slate-500 block">Management Safe</span>
              <span className="font-semibold text-slate-900">
                Rs {totals.managementSafeCash.toLocaleString()}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-[#FCFBF9] border border-slate-200/80">
              <span className="text-[10px] text-slate-500 block">Super Admin Custody</span>
              <span className="font-semibold text-slate-900">
                Rs {totals.superAdminCustodyCash.toLocaleString()}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-[#FCFBF9] border border-slate-200/80">
              <span className="text-[10px] text-slate-500 block">Admin Custody</span>
              <span className="font-semibold text-slate-900">
                Rs {totals.adminCustodyCash.toLocaleString()}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-[#FCFBF9] border border-slate-200/80">
              <span className="text-[10px] text-slate-500 block">Sales / Cashier Tills</span>
              <span className="font-semibold text-slate-900">
                Rs {totals.salesCustodyCash.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-200/80 flex items-center justify-between text-xs tabular-nums">
            <div className="flex items-center gap-1.5 text-amber-900 font-medium">
              <Truck className="h-3.5 w-3.5 text-amber-600" />
              <span>Pending Handover Reservations</span>
            </div>
            <span className="font-semibold text-amber-950">
              Rs {totals.pendingHandovers.toLocaleString()}
            </span>
          </div>

          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[10px] text-slate-600 tabular-nums leading-relaxed">
            <strong>Custody Check:</strong> Safe (Rs {totals.managementSafeCash.toLocaleString()}) + SA (Rs {totals.superAdminCustodyCash.toLocaleString()}) + Admins (Rs {totals.adminCustodyCash.toLocaleString()}) + Sales (Rs {totals.salesCustodyCash.toLocaleString()}) ={' '}
            <strong className="text-slate-900">Rs {totals.totalPhysicalCash.toLocaleString()}</strong>
            <span className="block text-slate-500 mt-0.5">
              Note: This view tracks physical cash custody accounts only (not a formal company Balance Sheet).
            </span>
          </div>
        </div>

        {/* Staff & Custodian Holdings */}
        {!drillBranchId && (
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                Account Custodians ({staffRows.length})
              </span>
            </div>
            {staffRows.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-2">
                {loading ? 'Loading live custody accounts...' : 'No active physical cash accounts found.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {staffRows.map((c) => (
                  <div key={c.key} className="py-1.5 flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2">
                      <span className="font-medium text-slate-900 block truncate">{c.userName}</span>
                      <span className="text-[10px] text-slate-500 block truncate">
                        {c.roleLabel} · {c.branchName} · {c.accountName}
                      </span>
                    </div>
                    <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                      Rs {c.amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Branch-Wise Matrix */}
        {!drillBranchId && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-0.5 block">
              Branch-Wise Custody Matrix ({branchMatrix.length})
            </span>
            {branchMatrix.map((row) => (
              <button
                key={row.branchId}
                type="button"
                onClick={() => setDrillBranchId(row.branchId)}
                className="w-full text-left bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs hover:border-orange-300 cursor-pointer space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-orange-600" />
                    <span className="text-xs font-semibold text-slate-900">{row.branchName}</span>
                  </div>
                  <div className="flex items-center gap-1.5 tabular-nums">
                    <span className="text-xs font-semibold text-slate-900">
                      Rs {row.branchAvailableTotal.toLocaleString()}
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[10px] tabular-nums">
                  <div className="bg-slate-50 rounded px-2 py-1">
                    <span className="text-slate-400 block">Safe</span>
                    <span className="font-semibold text-slate-800">
                      Rs {row.managementSafeCash.toLocaleString()}
                    </span>
                  </div>
                  <div className="bg-slate-50 rounded px-2 py-1">
                    <span className="text-slate-400 block">SA / Admin</span>
                    <span className="font-semibold text-slate-800">
                      Rs {row.superAdminCustodyCash.toLocaleString()} / {row.adminCustodyCash.toLocaleString()}
                    </span>
                  </div>
                  <div className="bg-slate-50 rounded px-2 py-1">
                    <span className="text-slate-400 block">Sales / Pend.</span>
                    <span className="font-semibold text-slate-800">
                      Rs {row.salesCustodyCash.toLocaleString()} / {row.pendingHandovers.toLocaleString()}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Branch-Drilled Physical Cash Account Ledgers */}
        {drillBranchId && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-0.5 block">
              Physical Cash Account Ledgers ({drilledAccounts.length})
            </span>
            {drilledAccounts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">
                {loading ? 'Loading branch accounts...' : 'No active physical cash accounts in this branch.'}
              </div>
            ) : (
              drilledAccounts.map((acc) => {
                const l = ledgerMap[acc.id];
                const assigned: string[] = Array.isArray(acc.assignedUserIds) ? acc.assignedUserIds : [];
                const assigneeNames =
                  assigned.length > 0
                    ? assigned.map((uid) => userMap.get(uid)?.fullName || uid).join(', ')
                    : classifyTier(acc) === 'MANAGEMENT_SAFE'
                      ? 'Management Safe (Shared)'
                      : 'Unassigned';
                const pending = pendingByAccount[acc.id] || 0;
                return (
                  <div
                    key={acc.id}
                    className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="h-8 w-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                          <User className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-slate-900 block truncate">
                            {acc.name}
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {classifyTier(acc)} · {assigneeNames}
                          </span>
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <span className="text-xs font-semibold text-slate-900 block">
                          Rs {Number(acc.currentBalance || 0).toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-400 block">Current Balance</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[10px] pt-1.5 border-t border-slate-100 tabular-nums">
                      <div>
                        <span className="text-slate-400 block">Opening</span>
                        <span className="font-semibold text-slate-800">
                          Rs {(l?.openingBalance ?? Number(acc.openingBalance || 0)).toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Money In / Out</span>
                        <span className="font-semibold text-slate-800">
                          +{(l?.moneyIn ?? 0).toLocaleString()} / -{(l?.moneyOut ?? 0).toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Pending Handover</span>
                        <span className={cn('font-semibold', pending > 0 ? 'text-amber-700' : 'text-slate-700')}>
                          Rs {pending.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </WorkflowPageLayout>
  );
};

export const FullCashBreakdownPage = FullCashBreakdownModal;

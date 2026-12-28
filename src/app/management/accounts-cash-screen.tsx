import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useBranch } from '../../store/branchContext';
import { PaymentAccountsScreen } from './payment-accounts-screen';
import { AccountTransferScreen } from './account-transfer-screen';
import { reportDateRangeService } from '../../services/reports/reportDateRangeService';
import { accountApiService } from '../../services/account/accountApiService';
import { shiftApiService, CashHandoverRecord } from '../../services/shift/shiftApiService';
import { apiRequest } from '../../services/api/apiClient';
import { reportApiService } from '../../services/reports/reportApiService';
import { InterBranchCashTransferPanel } from '../../components/accounts/inter-branch-cash-transfer-modal';
import { SettlementsOperationsPanel } from '../../components/accounts/settlements-operations-panel';
import { CurrencyText } from '../../components/ui/currency-text';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../utils/cn';
import {
  LayoutGrid,
  WalletCards,
  ArrowLeftRight,
  ShieldCheck,
  CheckCircle2,
  ChevronRight,
  ScrollText,
} from 'lucide-react';

export type AccountsCashTab =
  | 'overview'
  | 'custody'
  | 'accounts'
  | 'transfers'
  | 'settlements'
  | 'accounting'
  | 'ledger'
  | 'cash-transfers';

export interface AccountsCashScreenProps {
  initialTab?: AccountsCashTab;
}

const normalizeAccountsTab = (tab: AccountsCashTab): AccountsCashTab => {
  if (tab === 'cash-transfers') return 'transfers';
  if (tab === 'accounting') return 'overview';
  return tab;
};

export const AccountsCashScreen: React.FC<AccountsCashScreenProps> = ({
  initialTab = 'overview',
}) => {
  const { currentBranchId } = useBranch();
  const [activeTab, setActiveTab] = useState<AccountsCashTab>(() => normalizeAccountsTab(initialTab));
  const [transferMode, setTransferMode] = useState<'account' | 'cash'>(() =>
    initialTab === 'cash-transfers' ? 'cash' : 'account'
  );
  const [custodyLevel, setCustodyLevel] = useState<'tiers' | 'users'>('tiers');
  const [ledgerRange] = useState(() => reportDateRangeService.getDateRange('THIS_MONTH'));
  const [liveAccounts, setLiveAccounts] = useState<any[]>([]);
  const [liveHandovers, setLiveHandovers] = useState<CashHandoverRecord[]>([]);
  const [liveSettlements, setLiveSettlements] = useState<any[]>([]);
  const [liveUsers, setLiveUsers] = useState<any[]>([]);
  const [liveLedgerEntries, setLiveLedgerEntries] = useState<any[]>([]);
  const [liveBalanceSheet, setLiveBalanceSheet] = useState<any | null>(null);
  const [bsLoading, setBsLoading] = useState<boolean>(false);
  const [bsError, setBsError] = useState<string | null>(null);

  const loadLiveOverview = useCallback(() => {
    let active = true;
    const scope = currentBranchId && currentBranchId !== 'ALL' ? currentBranchId : undefined;
    setBsLoading(true);
    setBsError(null);
    Promise.all([
      accountApiService.listAccounts(currentBranchId),
      shiftApiService.listHandovers({ branchId: scope }),
      shiftApiService.listSettlements({ branchId: scope }),
      apiRequest<{ success: boolean; users: any[] }>(
        `/users${scope ? `?branchId=${encodeURIComponent(scope)}` : ''}`
      ).catch(() => ({ success: false, users: [] })),
      reportApiService
        .getCenter({ branchId: currentBranchId || 'ALL' })
        .catch((err: any) => ({ success: false, balanceSheet: null, _err: err?.message || 'Report unavailable' })),
    ])
      .then(([accRes, hoRes, setRes, usrRes, repRes]: any[]) => {
        if (!active) return;
        setLiveAccounts(accRes?.accounts || []);
        setLiveHandovers(hoRes?.handovers || []);
        setLiveSettlements(setRes?.settlements || []);
        setLiveUsers(usrRes?.users || []);
        const bsData = repRes?.financial?.balanceSheet || repRes?.balanceSheet;
        if (bsData) {
          setLiveBalanceSheet(bsData);
          setBsError(null);
        } else {
          setLiveBalanceSheet(null);
          setBsError(repRes?._err || 'Live Balance Sheet snapshot unavailable.');
        }
        setBsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLiveBalanceSheet(null);
        setBsError('Failed to load live financial overview.');
        setBsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentBranchId]);

  useEffect(() => {
    return loadLiveOverview();
  }, [loadLiveOverview, activeTab]);

  useEffect(() => {
    if (activeTab !== 'ledger' && activeTab !== 'custody') return;
    const activeAccounts = liveAccounts.filter((a) => a.status === 'ACTIVE');
    if (activeAccounts.length === 0) {
      setLiveLedgerEntries([]);
      return;
    }
    let active = true;
    const userMap = new Map(liveUsers.map((u: any) => [u.id, u.fullName]));
    Promise.all(
      activeAccounts.map((acc) =>
        accountApiService
          .getAccountLedger(acc.id)
          .then((res) =>
            (res?.entries || []).map((e: any) => ({
              id: e.id,
              accountId: acc.id,
              accountName: acc.name,
              type: e.entryType,
              reference: e.referenceNo,
              userName: e.actorUserName || userMap.get(e.actorUserId) || 'System',
              timestamp: e.createdAt,
              moneyIn: Number(e.credit || 0),
              moneyOut: Number(e.debit || 0),
              balanceAfter: Number(e.runningBalance ?? 0),
            }))
          )
          .catch(() => [])
      )
    ).then((nested) => {
      if (!active) return;
      const flat = nested
        .flat()
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      setLiveLedgerEntries(flat);
    });
    return () => {
      active = false;
    };
  }, [activeTab, liveAccounts, liveUsers]);

  useEffect(() => {
    if (initialTab === 'cash-transfers') {
      setActiveTab('transfers');
      setTransferMode('cash');
    } else {
      setActiveTab(normalizeAccountsTab(initialTab));
    }
  }, [initialTab]);

  // Canonical live physical cash custody breakdown (summed once per active PHYSICAL_CASH account)
  const custodyBreakdown = useMemo(() => {
    const activeCash = liveAccounts.filter(
      (a) => a.status === 'ACTIVE' && a.type === 'PHYSICAL_CASH'
    );
    let managementSafeCash = 0;
    let superAdminCustodyCash = 0;
    let adminCustodyCash = 0;
    let salesCustodyCash = 0;

    for (const acc of activeCash) {
      const bal = Number(acc.currentBalance || 0);
      if (acc.isManagementVault || acc.custodyTier === 'MANAGEMENT_SAFE') {
        managementSafeCash += bal;
      } else if (acc.custodyTier === 'SUPER_ADMIN_CUSTODY') {
        superAdminCustodyCash += bal;
      } else if (acc.custodyTier === 'ADMIN_CUSTODY') {
        adminCustodyCash += bal;
      } else {
        salesCustodyCash += bal;
      }
    }

    const totalPhysicalCash =
      managementSafeCash + superAdminCustodyCash + adminCustodyCash + salesCustodyCash;

    const pendingHandoverCash = liveHandovers
      .filter((h) => h.status === 'PENDING')
      .reduce((s, h) => s + Number(h.amount || 0), 0);

    return {
      totalPhysicalCash,
      managementSafeCash,
      superAdminCustodyCash,
      adminCustodyCash,
      salesCustodyCash,
      cashInTransit: pendingHandoverCash,
      cashInTransitOutbound: pendingHandoverCash,
      cashInTransitInbound: pendingHandoverCash,
    };
  }, [liveAccounts, liveHandovers]);

  // Canonical live By-User custody rows (avoids hiding unassigned accounts or double-counting totals)
  const userCashRows = useMemo(() => {
    const activeCash = liveAccounts.filter(
      (a) => a.status === 'ACTIVE' && a.type === 'PHYSICAL_CASH'
    );
    const userMap = new Map(liveUsers.map((u: any) => [u.id, u]));
    const pendingByAccount: Record<string, number> = {};
    for (const h of liveHandovers) {
      if (h.status === 'PENDING') {
        pendingByAccount[h.fromAccountId] =
          (pendingByAccount[h.fromAccountId] || 0) + Number(h.amount || 0);
      }
    }

    const rows: Array<{
      accountId: string;
      userId: string;
      userName: string;
      role: string;
      branchName: string;
      accountName: string;
      currentCashHeld: number;
      pendingSettlement: number;
    }> = [];

    for (const acc of activeCash) {
      const assignedIds: string[] = Array.isArray(acc.assignedUserIds) ? acc.assignedUserIds : [];
      const pendingForAcc = pendingByAccount[acc.id] || 0;
      const branchLabel = acc.branch?.name
        ? `${acc.branch.name}${acc.branch.code ? ` (${acc.branch.code})` : ''}`
        : acc.branchName || 'Branch';

      if (assignedIds.length === 0) {
        rows.push({
          accountId: acc.id,
          userId: 'unassigned',
          userName: acc.isManagementVault ? 'Management Safe (Shared)' : 'Unassigned Custody',
          role: acc.custodyTier || 'PHYSICAL_CASH',
          branchName: branchLabel,
          accountName: `${acc.name} (${acc.accountNumber})`,
          currentCashHeld: Number(acc.currentBalance || 0),
          pendingSettlement: pendingForAcc,
        });
      } else {
        for (const uid of assignedIds) {
          const u = userMap.get(uid);
          rows.push({
            accountId: acc.id,
            userId: uid,
            userName: u?.fullName || uid,
            role: u?.role || acc.custodyTier || 'CUSTODIAN',
            branchName: u?.assignedBranch?.name || branchLabel,
            accountName: `${acc.name} (${acc.accountNumber})`,
            currentCashHeld: Number(acc.currentBalance || 0),
            pendingSettlement: pendingForAcc,
          });
        }
      }
    }
    return rows;
  }, [liveAccounts, liveHandovers, liveUsers]);

  const ledgerEntries = liveLedgerEntries;

  const overviewStats = useMemo(() => {
    const accounts = liveAccounts.filter((a) => a.status === 'ACTIVE');
    const digitalBalance = accounts
      .filter(
        (a) =>
          a.type === 'JAZZCASH' ||
          a.type === 'EASYPAISA' ||
          a.type === 'BANK' ||
          a.type === 'ONLINE_ACCOUNT' ||
          a.type === 'OTHER'
      )
      .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
    const loadFaceValue = accounts
      .filter((a) => a.type === 'LOAD_WALLET')
      .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
    const pendingHandovers = liveHandovers.filter((h) => h.status === 'PENDING');
    const pendingHandoverAmt = pendingHandovers.reduce((s, h) => s + Number(h.amount || 0), 0);
    const pendingSettlements = liveSettlements.filter(
      (s) => s.status === 'PENDING'
    );
    const pendingClosedAmt = pendingSettlements.reduce(
      (s, it) => s + Number(it.submittedAmount ?? 0),
      0
    );
    const bs = liveBalanceSheet;
    return {
      physicalCash: custodyBreakdown.totalPhysicalCash,
      digitalBalance,
      loadFaceValue,
      loadCostBasis: bs ? Number(bs.assets?.easyLoadCostBasis ?? 0) : null,
      pendingHandoverCount: pendingHandovers.length,
      pendingHandoverAmt,
      pendingSettlementCount: pendingSettlements.length,
      pendingSettlementAmt: pendingClosedAmt,
      totalAssets: bs ? Number(bs.assets?.totalAssets ?? 0) : null,
      totalLiabilities: bs ? Number(bs.liabilities?.totalLiabilities ?? 0) : null,
      customerReceivables: bs ? Number(bs.assets?.customerReceivables ?? 0) : null,
      supplierPayables: bs ? Number(bs.liabilities?.supplierPayables ?? 0) : null,
      loadVendorPayables: bs ? Number(bs.liabilities?.loadVendorPayables ?? 0) : null,
      netEquity: bs ? Number(bs.equity?.totalEquity ?? 0) : null,
      isBalanced: bs ? Boolean(bs.isBalanced) : null,
      bsDiff: bs ? Number(bs.difference ?? 0) : null,
    };
  }, [custodyBreakdown, liveAccounts, liveBalanceSheet, liveHandovers, liveSettlements]);

  const tabs: Array<{ id: AccountsCashTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutGrid className="h-3.5 w-3.5" /> },
    { id: 'custody', label: 'Cash & Custody', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { id: 'accounts', label: 'Accounts', icon: <WalletCards className="h-3.5 w-3.5" /> },
    { id: 'transfers', label: 'Transfers', icon: <ArrowLeftRight className="h-3.5 w-3.5" /> },
    { id: 'settlements', label: 'Settlements', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-3 pb-4">
      <div className="flex gap-1 bg-slate-100 p-1 pr-2 rounded-xl border border-slate-200/80 overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer shrink-0',
                isSelected
                  ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: OVERVIEW (Max 5 compact drillable cards) */}
      {activeTab === 'overview' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('custody')}
              className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs text-left hover:border-orange-300 transition-colors cursor-pointer flex items-center justify-between gap-2"
            >
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Physical Cash & Transit
                </span>
                <CurrencyText amount={overviewStats.physicalCash} size="lg" className="text-slate-900 mt-0.5 block" />
                <span className="text-[10.5px] text-slate-500">
                  Safe + Super Admin + Admin + Sales Tills
                </span>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('accounts')}
                className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs text-left hover:border-orange-300 transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-medium text-slate-500 block">
                  Bank & Digital Wallets
                </span>
                <CurrencyText amount={overviewStats.digitalBalance} size="md" className="text-slate-900 mt-0.5 block" />
                <span className="text-[10px] text-slate-400">JazzCash · Easypaisa · Bank</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('accounts')}
                className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs text-left hover:border-orange-300 transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-medium text-slate-500 block">
                  Load Float (Face Value)
                </span>
                <CurrencyText amount={overviewStats.loadFaceValue} size="md" className="text-amber-700 mt-0.5 block" />
                <span className="text-[10px] text-slate-400">
                  Cost:{' '}
                  {overviewStats.loadCostBasis !== null
                    ? `Rs ${overviewStats.loadCostBasis.toLocaleString()}`
                    : bsLoading
                      ? 'Loading...'
                      : 'Unavailable'}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('settlements')}
              className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs text-left hover:border-orange-300 transition-colors cursor-pointer flex items-center justify-between gap-2"
            >
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-medium text-slate-500">
                    Pending Handovers &amp; Settlements
                  </span>
                  <Badge
                    variant={
                      overviewStats.pendingHandoverCount + overviewStats.pendingSettlementCount > 0
                        ? 'warning'
                        : 'outline'
                    }
                    className="text-[9.5px]"
                  >
                    {overviewStats.pendingHandoverCount + overviewStats.pendingSettlementCount}
                  </Badge>
                </div>
                <CurrencyText
                  amount={overviewStats.pendingHandoverAmt}
                  size="md"
                  className="text-slate-900 mt-0.5 block"
                />
                <span className="text-[10.5px] text-slate-500 block mt-0.5">
                  Handovers: {overviewStats.pendingHandoverCount} (Rs{' '}
                  {overviewStats.pendingHandoverAmt.toLocaleString()}) · Shift Reconciliation:{' '}
                  {overviewStats.pendingSettlementCount}
                </span>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.location.hash = '#/management/reports/FINANCIAL?tab=bs';
                }
              }}
              className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 shadow-2xs text-left hover:border-orange-300 transition-colors cursor-pointer flex items-center justify-between gap-2"
            >
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-medium text-slate-600">
                    Balance Sheet Snapshot (Live PostgreSQL)
                  </span>
                  {overviewStats.isBalanced === false && (
                    <Badge variant="warning" className="text-[9.5px]">
                      Diff: Rs {Number(overviewStats.bsDiff || 0).toLocaleString()}
                    </Badge>
                  )}
                </div>
                {bsLoading && overviewStats.totalAssets === null ? (
                  <span className="text-xs text-slate-500 mt-0.5 block">
                    Loading canonical ledger totals...
                  </span>
                ) : bsError && overviewStats.totalAssets === null ? (
                  <span className="text-xs text-rose-600 mt-0.5 block">{bsError}</span>
                ) : (
                  <>
                    <span className="text-xs font-semibold text-slate-900 tabular-nums mt-0.5 block">
                      Assets Rs {(overviewStats.totalAssets ?? 0).toLocaleString()} · Liab Rs {(overviewStats.totalLiabilities ?? 0).toLocaleString()}
                    </span>
                    <span className="text-[10.5px] text-slate-600 tabular-nums block mt-0.5">
                      Receivables Rs {(overviewStats.customerReceivables ?? 0).toLocaleString()} · Suppliers Rs {(overviewStats.supplierPayables ?? 0).toLocaleString()} · Load Vendors Rs {(overviewStats.loadVendorPayables ?? 0).toLocaleString()}
                    </span>
                  </>
                )}
                <span className="text-[10px] text-orange-700 font-medium">
                  Open P&amp;L, Trial Balance &amp; Balance Sheet
                </span>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      )}

      {/* SECTION 2: CASH & CUSTODY (Progressive disclosure: Tiers -> User Cash) */}
      {activeTab === 'custody' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">Physical Cash Custody</h2>
                <p className="text-[11px] text-slate-500">
                  Branch &amp; custodian cash distribution
                </p>
              </div>
              <CurrencyText amount={custodyBreakdown.totalPhysicalCash} size="lg" />
            </div>

            <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setCustodyLevel('tiers')}
                className={cn(
                  'flex-1 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors',
                  custodyLevel === 'tiers' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                )}
              >
                By Custody Tier
              </button>
              <button
                type="button"
                onClick={() => setCustodyLevel('users')}
                className={cn(
                  'flex-1 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors',
                  custodyLevel === 'users' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                )}
              >
                By User ({userCashRows.length})
              </button>
            </div>

            {custodyLevel === 'tiers' ? (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-orange-50/70 border border-orange-200/70">
                  <span className="text-[11px] text-orange-800 font-medium block">Management Safe</span>
                  <CurrencyText amount={custodyBreakdown.managementSafeCash} size="md" className="text-slate-900 mt-0.5 block" />
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[11px] text-slate-600 font-medium block">Super Admin</span>
                  <CurrencyText amount={custodyBreakdown.superAdminCustodyCash} size="md" className="text-slate-900 mt-0.5 block" />
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[11px] text-slate-600 font-medium block">Admin Custody</span>
                  <CurrencyText amount={custodyBreakdown.adminCustodyCash} size="md" className="text-slate-900 mt-0.5 block" />
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[11px] text-slate-600 font-medium block">Sales Tills</span>
                  <CurrencyText amount={custodyBreakdown.salesCustodyCash} size="md" className="text-slate-900 mt-0.5 block" />
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                {userCashRows.map((u) => (
                  <div key={`${u.accountId}-${u.userId}`} className="p-2.5 flex items-center justify-between text-xs bg-white">
                    <div className="min-w-0 pr-2">
                      <span className="font-semibold text-slate-900 block truncate">{u.userName}</span>
                      <span className="text-[10px] text-slate-500 block truncate">
                        {u.role} · {u.branchName} · {u.accountName}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <CurrencyText amount={u.currentCashHeld} size="sm" className="font-semibold text-slate-900 block" />
                      {u.pendingSettlement > 0 && (
                        <span className="text-[9.5px] text-amber-700 font-medium">
                          Pending Set: Rs {u.pendingSettlement.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 flex items-center justify-between text-xs tabular-nums">
              <span className="font-medium text-amber-900">
                Pending Handover Reservations
              </span>
              <span className="font-semibold text-amber-950">
                Rs {custodyBreakdown.cashInTransit.toLocaleString()}
              </span>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.location.hash = '#/management/accounts/cash-breakdown?from=accounts';
                  }
                }}
                className="flex-1 h-10 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
              >
                Open Full Branch &amp; User Breakdown
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('transfers');
                  setTransferMode('cash');
                }}
                className="px-3.5 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                Cash Transfers
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className="w-full bg-white rounded-xl border border-slate-200 p-3 flex items-center justify-between text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <ScrollText className="h-4 w-4 text-orange-500" />
              View Payment Account Ledger ({ledgerEntries.length} rows)
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
        </div>
      )}

      {/* SECTION 3: ACCOUNTS */}
      {activeTab === 'accounts' && <PaymentAccountsScreen />}

      {/* SECTION 4: TRANSFERS (Account Transfer | Cash Transfer) */}
      {activeTab === 'transfers' && (
        <div className="space-y-3">
          <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => setTransferMode('account')}
              className={cn(
                'flex-1 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors',
                transferMode === 'account' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              )}
            >
              Account Transfer
            </button>
            <button
              type="button"
              onClick={() => setTransferMode('cash')}
              className={cn(
                'flex-1 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors',
                transferMode === 'cash' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              )}
            >
              Cash Transfer (Inter-Branch)
            </button>
          </div>

          {transferMode === 'account' ? (
            <AccountTransferScreen />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
                <div>
                  <h2 className="text-xs font-semibold text-slate-900">Inter-Branch Cash Transfers</h2>
                  <p className="text-[10.5px] text-slate-500">Dispatch, transit &amp; branch custody receipt</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      window.location.hash = '#/management/accounts/cash-transfer';
                    }
                  }}
                  className="h-9 px-3 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  Open Transfer Page
                </button>
              </div>
              <InterBranchCashTransferPanel embedded />
            </div>
          )}
        </div>
      )}

      {/* SECTION 5: SETTLEMENTS */}
      {activeTab === 'settlements' && <SettlementsOperationsPanel onDataChanged={loadLiveOverview} />}

      {/* PRESERVED LEGACY LEDGER SUB-VIEW */}
      {activeTab === 'ledger' && (
        <div className="space-y-2.5">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Canonical Payment Account Ledger</h2>
              <p className="text-[11px] text-slate-500">
                Append-only cash, bank, digital wallet &amp; load float history ({ledgerRange.label})
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {ledgerEntries.length} rows
            </span>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {ledgerEntries.length > 0 ? (
              ledgerEntries.map((entry) => (
                <div key={entry.id} className="p-3 flex items-center justify-between text-xs hover:bg-slate-50">
                  <div className="min-w-0 pr-2">
                    <span className="font-medium text-slate-900 block truncate">
                      {entry.accountName} · {entry.type}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono block">
                      {entry.reference} · {entry.userName} · {new Date(entry.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    {entry.moneyIn > 0 && (
                      <span className="text-emerald-700 font-medium block">
                        +Rs {entry.moneyIn.toLocaleString()}
                      </span>
                    )}
                    {entry.moneyOut > 0 && (
                      <span className="text-rose-700 font-medium block">
                        -Rs {entry.moneyOut.toLocaleString()}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400">
                      Bal: Rs {entry.balanceAfter.toLocaleString()}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">
                No ledger entries recorded in selected date range.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

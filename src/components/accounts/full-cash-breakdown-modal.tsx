import React, { useState, useMemo, useEffect } from 'react';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import {
  accountReportService,
  BranchCashCustodyMatrixRow,
  UserCashCustodyDetailRow,
} from '../../services/reports/accountReportService';
import { reportDateRangeService } from '../../services/reports/reportDateRangeService';
import { paymentAccountMockService } from '../../services/account/paymentAccountMockService';
import { interBranchCashTransferMockService } from '../../services/account/interBranchCashTransferMockService';
import { CurrencyText } from '../ui/currency-text';
import { Button } from '../ui/button';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { cn } from '../../utils/cn';
import {
  X,
  Building2,
  ShieldCheck,
  User,
  ArrowRightLeft,
  ChevronRight,
  ChevronLeft,
  Truck,
} from 'lucide-react';

export interface FullCashBreakdownModalProps {
  initialBranchId?: string;
  onClose: () => void;
  onOpenCashTransfer?: () => void;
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
    ? initialBranchId || currentBranchId
    : session?.assignedBranch || '';

  const [drillBranchId, setDrillBranchId] = useState<string | null>(
    effectiveBranchId !== 'ALL' ? effectiveBranchId : null
  );
  const [, setRev] = useState(0);

  useEffect(() => {
    const refresh = () => setRev((r) => r + 1);
    const u1 = paymentAccountMockService.subscribe(refresh);
    const u2 = interBranchCashTransferMockService.subscribe(refresh);
    return () => {
      u1();
      u2();
    };
  }, []);

  const todayRange = useMemo(() => reportDateRangeService.getDateRange('TODAY'), []);
  const companyBreakdown = paymentAccountMockService.getPhysicalCashCustodyBreakdown(
    effectiveBranchId
  );
  const roleCustody = accountReportService.getRoleCustodySummary(effectiveBranchId);
  const branchMatrix: BranchCashCustodyMatrixRow[] = accountReportService.getBranchPhysicalCashMatrix(
    effectiveBranchId,
    todayRange
  );
  const superAdminByBranch = isSuperAdmin
    ? accountReportService.getSuperAdminBranchCustodyBreakdown()
    : null;
  const userRows: UserCashCustodyDetailRow[] = drillBranchId
    ? accountReportService.getUserCashCustodyDetails(drillBranchId, todayRange)
    : [];
  const activeBranchMeta = drillBranchId
    ? branchMatrix.find((b) => b.branchId === drillBranchId)
    : null;

  const activeBranchName = drillBranchId
    ? activeBranchMeta?.branchName ||
      branches.find((b) => b.id === drillBranchId)?.name ||
      drillBranchId
    : effectiveBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === effectiveBranchId)?.name || effectiveBranchId;

  const canTransferCash =
    Boolean(onOpenCashTransfer) &&
    (session?.user.role === 'SUPER_ADMIN' || session?.user.role === 'ADMIN');

  return (
    <WorkflowPageLayout
      title={drillBranchId ? `${activeBranchMeta?.branchName || drillBranchId} Custody` : 'Full Physical Cash Breakdown'}
      subtitle={
        effectiveBranchId === 'ALL'
          ? 'Company Total = Safe + SA + Admin + Sales + In Transit'
          : 'Branch Available Physical Cash (excludes IN_TRANSIT)'
      }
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
              <span>Inter-Branch Cash Transfer</span>
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="space-y-3">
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
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">
                  {effectiveBranchId === 'ALL'
                    ? 'Company Total Physical Cash'
                    : 'Branch Available Physical Cash'}
                </span>
                <CurrencyText amount={companyBreakdown.totalPhysicalCash} size="kpi" />
              </div>
              {onOpenCashTransfer && (session?.user.role === 'SUPER_ADMIN' || session?.user.role === 'ADMIN') && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCashTransfer();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-700 text-[11px] font-semibold hover:bg-orange-100 cursor-pointer"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>Cash Transfer</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="p-2 rounded-lg bg-[#FCFBF9] border border-slate-200/80">
                <span className="text-[10px] text-slate-500 block">Management Safe</span>
                <span className="font-semibold text-slate-900">
                  Rs {companyBreakdown.managementSafeCash.toLocaleString()}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-[#FCFBF9] border border-slate-200/80">
                <span className="text-[10px] text-slate-500 block">Super Admin Custody</span>
                <span className="font-semibold text-slate-900">
                  Rs {companyBreakdown.superAdminCustodyCash.toLocaleString()}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-[#FCFBF9] border border-slate-200/80">
                <span className="text-[10px] text-slate-500 block">Admin Custody</span>
                <span className="font-semibold text-slate-900">
                  Rs {companyBreakdown.adminCustodyCash.toLocaleString()}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-[#FCFBF9] border border-slate-200/80">
                <span className="text-[10px] text-slate-500 block">Sales / Cashier Custody</span>
                <span className="font-semibold text-slate-900">
                  Rs {companyBreakdown.salesCustodyCash.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-200/80 flex items-center justify-between text-xs tabular-nums">
              <div className="flex items-center gap-1.5 text-amber-900 font-medium">
                <Truck className="h-3.5 w-3.5 text-amber-600" />
                <span>
                  {effectiveBranchId === 'ALL'
                    ? 'Company Cash In Transit'
                    : 'Cash In Transit (Out / In)'}
                </span>
              </div>
              <span className="font-semibold text-amber-950">
                {effectiveBranchId === 'ALL'
                  ? `Rs ${companyBreakdown.cashInTransit.toLocaleString()}`
                  : `Out Rs ${companyBreakdown.cashInTransitOutbound.toLocaleString()} · In Rs ${companyBreakdown.cashInTransitInbound.toLocaleString()}`}
              </span>
            </div>

            <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[10px] text-slate-600 tabular-nums leading-relaxed">
              {effectiveBranchId === 'ALL' ? (
                <>
                  <strong>Company Reconciliation:</strong> Safe (Rs {companyBreakdown.managementSafeCash.toLocaleString()}) + Super Admin (Rs {companyBreakdown.superAdminCustodyCash.toLocaleString()}) + Admins (Rs {companyBreakdown.adminCustodyCash.toLocaleString()}) + Sales (Rs {companyBreakdown.salesCustodyCash.toLocaleString()}) + Transit (Rs {companyBreakdown.cashInTransit.toLocaleString()}) ={' '}
                  <strong className="text-slate-900">Rs {companyBreakdown.totalPhysicalCash.toLocaleString()}</strong>
                </>
              ) : (
                <>
                  <strong>Branch Available Reconciliation:</strong> Safe (Rs {companyBreakdown.managementSafeCash.toLocaleString()}) + Super Admin (Rs {companyBreakdown.superAdminCustodyCash.toLocaleString()}) + Admins (Rs {companyBreakdown.adminCustodyCash.toLocaleString()}) + Sales (Rs {companyBreakdown.salesCustodyCash.toLocaleString()}) ={' '}
                  <strong className="text-slate-900">Rs {companyBreakdown.totalPhysicalCash.toLocaleString()}</strong> (IN_TRANSIT tracked separately)
                </>
              )}
            </div>
          </div>

          {/* Dynamic Admins & Sales Custodians Summary */}
          {!drillBranchId && (
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  Staff & Custodian Cash Holdings
                </span>
                <span className="text-xs font-semibold text-slate-900 tabular-nums">
                  Rs {(roleCustody.admins.total + roleCustody.sales.total).toLocaleString()}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {[...roleCustody.admins.custodians, ...roleCustody.sales.custodians].map((c) => (
                  <div key={c.key} className="py-1.5 flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2">
                      <span className="font-medium text-slate-900 block truncate">{c.userName}</span>
                      <span className="text-[10px] text-slate-500 block truncate">
                        {c.roleLabel} · {c.branchName}
                      </span>
                    </div>
                    <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                      Rs {c.amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Super Admin Branch Attribution View */}
          {!drillBranchId && isSuperAdmin && superAdminByBranch && (
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  Super Admin Custody by Branch
                </span>
                <span className="text-xs font-semibold text-slate-900 tabular-nums">
                  Rs {superAdminByBranch.totalSuperAdminCustody.toLocaleString()}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {superAdminByBranch.byBranch.map((sb) => (
                  <div
                    key={sb.branchId}
                    className="py-1.5 flex items-center justify-between text-xs"
                  >
                    <span className="text-slate-700 font-medium">{sb.branchName}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      Rs {sb.amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Branch Matrix View (Company ALL or single branch summary before user drilldown) */}
          {!drillBranchId && (
            <div className="space-y-2">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-0.5 block">
                Branch-Wise Custody Matrix (Tap Branch for User Custody)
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
                      <span className="text-slate-400 block">Sales / Transit</span>
                      <span className="font-semibold text-slate-800">
                        Rs {row.salesCustodyCash.toLocaleString()} / {row.cashInTransitOutbound.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* User-Level Custody Inside Branch */}
          {drillBranchId && (
            <div className="space-y-2">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-0.5 block">
                User & Custodian Cash Ledgers ({userRows.length})
              </span>
              {userRows.map((u) => (
                <div
                  key={u.accountId}
                  className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                        <User className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-slate-900 block truncate">
                          {u.userName}
                        </span>
                        <span className="text-[10px] text-slate-500 block truncate">
                          {u.role} · {u.accountName}
                        </span>
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <span className="text-xs font-semibold text-slate-900 block">
                        Rs {u.currentCustody.toLocaleString()}
                      </span>
                      <span className="text-[10px] text-slate-400 block">Current Custody</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[10px] pt-1.5 border-t border-slate-100 tabular-nums">
                    <div>
                      <span className="text-slate-400 block">Open / Carry</span>
                      <span className="font-semibold text-slate-800">
                        Rs {u.openingCarry.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">In / Out</span>
                      <span className="font-semibold text-slate-800">
                        +{u.cashIn.toLocaleString()} / -{u.cashOut.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Expected</span>
                      <span className="font-semibold text-slate-800">
                        Rs {u.expectedBalance.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Settlements</span>
                      <span className="font-semibold text-slate-800">
                        Rs {u.settlements.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Pending Stl.</span>
                      <span
                        className={cn(
                          'font-semibold',
                          u.pendingSettlement > 0 ? 'text-amber-700' : 'text-slate-700'
                        )}
                      >
                        Rs {u.pendingSettlement.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Variance / Carry</span>
                      <span
                        className={cn(
                          'font-semibold',
                          Math.abs(u.variance) > 0.01 ? 'text-rose-600' : 'text-emerald-700'
                        )}
                      >
                        Rs {u.variance.toLocaleString()} / {u.carryForward.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
    </WorkflowPageLayout>
  );
};

export const FullCashBreakdownPage = FullCashBreakdownModal;

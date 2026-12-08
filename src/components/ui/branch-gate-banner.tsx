import React from 'react';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Building2, AlertCircle } from 'lucide-react';

export interface BranchGateBannerProps {
  actionLabel?: string;
  compact?: boolean;
}

/**
 * Displayed when SUPER_ADMIN currently has ALL BRANCHES selected inside an
 * operational Create / Post flow. ALL is strictly read-only; this requires
 * selecting a concrete branch rather than silently falling back to BR-001.
 */
export const BranchGateBanner: React.FC<BranchGateBannerProps> = ({
  actionLabel = 'post this transaction',
  compact = false,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches, setCurrentBranch } = useBranch();

  if (session?.user.role !== 'SUPER_ADMIN' || currentBranchId !== 'ALL') {
    return null;
  }

  return (
    <div
      className={
        compact
          ? 'p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2'
          : 'p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 shadow-2xs'
      }
    >
      <div className="flex items-start gap-2">
        <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-amber-950">
            Select Active Branch Required (ALL is Read-Only)
          </p>
          <p className="text-[11px] text-amber-800 mt-0.5 leading-snug">
            Company-wide view cannot be used to {actionLabel}. Pick the target branch below:
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {branches.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setCurrentBranch(b.id)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-slate-900 hover:bg-orange-50 hover:border-orange-300 cursor-pointer shadow-2xs"
          >
            <Building2 className="h-3.5 w-3.5 text-orange-600" />
            <span>{b.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

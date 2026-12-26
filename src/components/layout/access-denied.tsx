import React from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { Button } from '../ui/button';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { getDefaultRouteForUser } from '../../constants/routes';

export interface AccessDeniedScreenProps {
  onGoHome?: () => void;
  requiredRole?: string;
  reason?: string;
}

export const AccessDeniedScreen: React.FC<AccessDeniedScreenProps> = ({
  onGoHome,
  reason = 'You do not have permission to access this area.',
}) => {
  const { session } = useAuth();
  const { currentBranch, getBranchById } = useBranch();

  const handleHomeClick = () => {
    if (onGoHome) {
      onGoHome();
    } else {
      // Role-aware home fallback
      window.location.hash = getDefaultRouteForUser(session?.user);
    }
  };

  const assignedBranchObj = session?.assignedBranch ? getBranchById(session.assignedBranch) : currentBranch;
  const isGlobalAccess = session?.user.role === 'SUPER_ADMIN' && !session?.assignedBranch;
  const primaryBranchName = assignedBranchObj?.name || null;
  const branchCode = assignedBranchObj?.code || null;

  return (
    <div className="h-full w-full flex items-center justify-center p-6 overflow-y-auto no-scrollbar">
      <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-8 shadow-sm text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-100 mb-5">
          <ShieldAlert className="h-8 w-8 stroke-[1.8]" />
        </div>

        <span className="text-xs font-semibold text-red-600 tracking-wider uppercase bg-red-50 px-2.5 py-1 rounded-md border border-red-200">
          Security Restriction
        </span>

        <h2 className="text-xl font-semibold text-slate-900 mt-3 mb-2">
          Access Restricted
        </h2>

        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          {reason}
        </p>

        {session && (
          <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 text-xs text-slate-600 mb-6 text-left space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Current User:</span>
              <span className="font-semibold text-slate-800">{session.user.fullName}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Current Role:</span>
              <span className="font-semibold text-slate-800">{session.user.role}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Assigned Branch:</span>
              <div className="text-right">
                {primaryBranchName ? (
                  <>
                    <span className="font-semibold text-slate-800 block leading-tight">{primaryBranchName}</span>
                    {branchCode && (
                      <span className="text-[10px] text-slate-500 font-mono block leading-tight">{branchCode}</span>
                    )}
                  </>
                ) : (
                  <span className="font-semibold text-slate-800">
                    {isGlobalAccess
                      ? 'All Branches (Global)'
                      : session.assignedBranch
                      ? 'Assigned Branch'
                      : 'Unassigned'}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        <Button
          onClick={handleHomeClick}
          className="w-full cursor-pointer"
          leftIcon={<ArrowLeft className="h-4 w-4" />}
        >
          Go to Home
        </Button>
      </div>
    </div>
  );
};

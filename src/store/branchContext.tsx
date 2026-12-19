import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { Branch, BranchContextState } from '../types/branch';
import { branchMockService } from '../services/branch/branchMockService';
import { useAuth } from './authContext';
import { STORAGE_KEYS } from '../constants/config';

const BranchContext = createContext<BranchContextState | undefined>(undefined);

export const BranchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | 'ALL'>(() => {
    if (!session) return 'ALL';
    if (session.user.role !== 'SUPER_ADMIN') {
      return session.assignedBranch || '';
    }
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.ACTIVE_BRANCH);
      if (stored && (stored === 'ALL' || branchMockService.getBranches().some((b) => b.id === stored))) {
        return stored as string | 'ALL';
      }
    } catch {
      // Ignore
    }
    return 'ALL';
  });
  const [branches, setBranches] = useState<Branch[]>(() => branchMockService.getBranches());

  useEffect(() => {
    const unsubscribe = branchMockService.subscribe(() => {
      setBranches(branchMockService.getBranches());
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!session) {
      branchMockService.clearCache();
      return;
    }
    branchMockService.refreshBranches().catch(() => {
      // Branch list remains empty until backend is reachable; never substitute mock branches
    });
  }, [session?.user?.id]);

  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const assignedBranchId = session?.assignedBranch;

  // Determine allowed branches
  const allowedBranches = useMemo(() => {
    if (!session) return [];
    if (isSuperAdmin) {
      return branches;
    }
    if (assignedBranchId) {
      return branches.filter((b) => b.id === assignedBranchId);
    }
    return [];
  }, [session, isSuperAdmin, assignedBranchId, branches]);

  // Synchronize active branch with session role
  useEffect(() => {
    if (!session) {
      setSelectedBranchId('ALL');
      return;
    }

    if (!isSuperAdmin) {
      // Admin and Sales must always be strictly locked to assigned branch
      setSelectedBranchId(assignedBranchId || '');
    } else {
      // Super Admin can restore previous choice if valid
      const stored = localStorage.getItem(STORAGE_KEYS.ACTIVE_BRANCH);
      if (stored === 'ALL' || branches.some((b) => b.id === stored)) {
        setSelectedBranchId(stored as string | 'ALL');
      } else {
        setSelectedBranchId('ALL');
      }
    }
  }, [session, isSuperAdmin, assignedBranchId, branches]);

  const canSwitchBranch = isSuperAdmin;

  const setCurrentBranch = useCallback(
    (branchId: string | 'ALL') => {
      if (!canSwitchBranch) {
        console.warn('Switching branches is restricted for non-superadmin users.');
        return;
      }
      setSelectedBranchId(branchId);
      try {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_BRANCH, branchId);
      } catch {
        // Ignore
      }
    },
    [canSwitchBranch]
  );

  const getBranchById = useCallback(
    (branchId: string) => {
      return branches.find((b) => b.id === branchId);
    },
    [branches]
  );

  const currentBranch = useMemo(() => {
    if (selectedBranchId === 'ALL') {
      return null;
    }
    return branches.find((b) => b.id === selectedBranchId) || null;
  }, [selectedBranchId, branches]);

  const value: BranchContextState = {
    currentBranchId: selectedBranchId,
    currentBranch,
    branches,
    allowedBranches,
    canSwitchBranch,
    setCurrentBranch,
    getBranchById,
  };

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
};

export function useBranch(): BranchContextState {
  const context = useContext(BranchContext);
  if (!context) {
    throw new Error('useBranch must be used within a BranchProvider');
  }
  return context;
}

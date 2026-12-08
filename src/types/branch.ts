export interface Branch {
  id: string;
  name: string;
  code: string;
  city: string;
  address?: string;
  phone?: string;
  openingDate?: string;
  status: 'ACTIVE' | 'INACTIVE';
  isMain?: boolean;
  defaultCounterName?: string;
  notes?: string;
  assignedAdminName?: string;
  usersCount?: number;
  todaySales?: number;
}

export interface BranchContextState {
  currentBranchId: string | 'ALL';
  currentBranch: Branch | null;
  branches: Branch[];
  allowedBranches: Branch[];
  canSwitchBranch: boolean;
  setCurrentBranch: (branchId: string | 'ALL') => void;
  getBranchById: (branchId: string) => Branch | undefined;
}

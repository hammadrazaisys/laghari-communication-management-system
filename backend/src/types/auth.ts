export interface AuthContext {
  userId: string;
  username: string;
  fullName: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'SALES';
  assignedBranchId: string | null;
  permissions: string[];
  sessionId: string;
}

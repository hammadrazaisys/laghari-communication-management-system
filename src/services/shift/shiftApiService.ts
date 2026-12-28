import { apiRequest } from '../api/apiClient';

export interface HandoverReceiver {
  id: string;
  fullName: string;
  role: 'SUPER_ADMIN' | 'ADMIN';
}

export interface HandoverReceivingAccount {
  id: string;
  name: string;
  accountNumber: string;
  branchId: string;
  custodyTier: string | null;
  isManagementVault: boolean;
  assignedUserIds: string[];
}

export interface CashHandoverRecord {
  id: string;
  handoverNo: string;
  branchId: string;
  branchName?: string | null;
  branchCode?: string | null;
  shiftId: string;
  shiftNo?: string | null;
  shiftStatus?: string | null;
  fromUserId: string;
  fromUserName?: string | null;
  fromUserRole?: string | null;
  toUserId?: string | null;
  toUserName?: string | null;
  toUserRole?: string | null;
  fromAccountId: string;
  fromAccountName?: string | null;
  fromAccountNumber?: string | null;
  fromAccountCustodyTier?: string | null;
  toAccountId: string;
  toAccountName?: string | null;
  toAccountNumber?: string | null;
  toAccountCustodyTier?: string | null;
  amount: number;
  denominations?: Record<string, number> | null;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'REVERSED';
  acceptedById?: string | null;
  acceptedByName?: string | null;
  acceptedAt?: string | null;
  rejectedById?: string | null;
  rejectedByName?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  reversedById?: string | null;
  reversedByName?: string | null;
  reversedAt?: string | null;
  reversalReason?: string | null;
  debitLedgerEntryId?: string | null;
  creditLedgerEntryId?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ShiftClosingSnapshotRecord {
  id: string;
  shiftId: string;
  shiftNo?: string;
  counterName?: string | null;
  openedAt?: string | null;
  shiftStatus?: string;
  branchId: string;
  branchName?: string | null;
  branchCode?: string | null;
  userId: string;
  userName?: string | null;
  userRole?: string | null;
  closedById: string;
  closedByName?: string | null;
  closedByRole?: string | null;
  openingCash: number;
  posCashIn: number;
  customerCashIn: number;
  cashRefundsOut: number;
  moneyServiceIn: number;
  moneyServiceOut: number;
  easyLoadIn: number;
  managementCashIn: number;
  supplierRefundsIn: number;
  cashExpensesOut: number;
  handoversOut: number;
  cashTransfersOut: number;
  cashPurchasesOut: number;
  supplierPaymentsOut: number;
  expectedCash: number;
  actualCash: number;
  variance: number;
  varianceReason?: string | null;
  closedAt: string;
  settlement?: any | null;
}

export const shiftApiService = {
  listShifts: (params?: { branchId?: string; status?: 'ACTIVE' | 'CLOSED' }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.status) qs.set('status', params.status);
    const str = qs.toString();
    return apiRequest<{ success: boolean; shifts: any[] }>(`/shifts${str ? `?${str}` : ''}`);
  },
  listClosingSnapshots: (params?: { branchId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    const str = qs.toString();
    return apiRequest<{ success: boolean; snapshots: ShiftClosingSnapshotRecord[] }>(
      `/shifts/closing-snapshots${str ? `?${str}` : ''}`
    );
  },
  listSettlements: (params?: { branchId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.status) qs.set('status', params.status);
    const str = qs.toString();
    return apiRequest<{ success: boolean; settlements: any[] }>(`/shifts/settlements${str ? `?${str}` : ''}`);
  },
  getHandoverReceivers: (branchId?: string) => {
    const qs = new URLSearchParams();
    if (branchId) qs.set('branchId', branchId);
    const str = qs.toString();
    return apiRequest<{
      success: boolean;
      receivers: HandoverReceiver[];
      receivingAccounts: HandoverReceivingAccount[];
    }>(`/shifts/handover-receivers${str ? `?${str}` : ''}`);
  },
  listHandovers: (params?: { branchId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.status) qs.set('status', params.status);
    const str = qs.toString();
    return apiRequest<{ success: boolean; handovers: CashHandoverRecord[] }>(`/shifts/handovers${str ? `?${str}` : ''}`);
  },
  getHandover: (handoverId: string) =>
    apiRequest<{ success: boolean; handover: CashHandoverRecord & { ledgerEntries?: any[] } }>(
      `/shifts/handovers/${handoverId}`
    ),
  getShiftSummary: (shiftId: string) =>
    apiRequest<{ success: boolean; expectedCash: number; [key: string]: any }>(`/shifts/${shiftId}/summary`),
  recordCashCount: (data: { shiftId: string; branchId: string; actualCash: number; reason?: string; denominations?: any }) =>
    apiRequest<{ success: boolean; cashCount: any }>('/shifts/cash-count', { method: 'POST', body: data }),
  closeShift: (data: { shiftId: string; branchId: string; actualCash: number; varianceReason?: string }) =>
    apiRequest<{ success: boolean; snapshot: any }>('/shifts/close', { method: 'POST', body: data }),
  createHandover: (data: {
    branchId: string;
    shiftId: string;
    fromAccountId: string;
    toUserId: string;
    toAccountId: string;
    amount: number;
    denominations?: Record<string, number>;
    notes?: string;
    idempotencyKey?: string;
  }) => apiRequest<{ success: boolean; handover: CashHandoverRecord }>('/shifts/handovers', { method: 'POST', body: data }),
  decideHandover: (handoverId: string, data: { branchId: string; action: 'ACCEPT' | 'REJECT'; rejectionReason?: string }) =>
    apiRequest<{ success: boolean; handover: CashHandoverRecord }>(`/shifts/handovers/${handoverId}/decide`, { method: 'POST', body: data }),
  reverseHandover: (handoverId: string, data: { branchId: string; reason: string }) =>
    apiRequest<{ success: boolean; handover: CashHandoverRecord }>(`/shifts/handovers/${handoverId}/reverse`, { method: 'POST', body: data }),
  submitSettlement: (data: { branchId: string; shiftId: string; submittedAmount: number; notes?: string; idempotencyKey?: string }) =>
    apiRequest<{ success: boolean; settlement: any }>('/shifts/settlements', { method: 'POST', body: data }),
  decideSettlement: (
    settlementId: string,
    data: { branchId: string; action: 'APPROVE' | 'REJECT'; acceptedAmount?: number; rejectionReason?: string }
  ) => apiRequest<{ success: boolean; settlement: any }>(`/shifts/settlements/${settlementId}/decide`, { method: 'POST', body: data }),
};

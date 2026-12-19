import { apiRequest } from '../api/apiClient';

export const shiftApiService = {
  listShifts: (params?: { branchId?: string; status?: 'ACTIVE' | 'CLOSED' }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.status) qs.set('status', params.status);
    const str = qs.toString();
    return apiRequest<{ success: boolean; shifts: any[] }>(`/shifts${str ? `?${str}` : ''}`);
  },
  listSettlements: (params?: { branchId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.status) qs.set('status', params.status);
    const str = qs.toString();
    return apiRequest<{ success: boolean; settlements: any[] }>(`/shifts/settlements${str ? `?${str}` : ''}`);
  },
  listHandovers: (params?: { branchId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.status) qs.set('status', params.status);
    const str = qs.toString();
    return apiRequest<{ success: boolean; handovers: any[] }>(`/shifts/handovers${str ? `?${str}` : ''}`);
  },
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
    toAccountId: string;
    amount: number;
    notes?: string;
    idempotencyKey?: string;
  }) => apiRequest<{ success: boolean; handover: any }>('/shifts/handovers', { method: 'POST', body: data }),
  decideHandover: (handoverId: string, data: { branchId: string; action: 'ACCEPT' | 'REJECT'; rejectionReason?: string }) =>
    apiRequest<{ success: boolean; handover: any }>(`/shifts/handovers/${handoverId}/decide`, { method: 'POST', body: data }),
  submitSettlement: (data: { branchId: string; shiftId: string; submittedAmount: number; notes?: string }) =>
    apiRequest<{ success: boolean; settlement: any }>('/shifts/settlements', { method: 'POST', body: data }),
  decideSettlement: (
    settlementId: string,
    data: { branchId: string; action: 'APPROVE' | 'REJECT'; acceptedAmount?: number; rejectionReason?: string }
  ) => apiRequest<{ success: boolean; settlement: any }>(`/shifts/settlements/${settlementId}/decide`, { method: 'POST', body: data }),
};

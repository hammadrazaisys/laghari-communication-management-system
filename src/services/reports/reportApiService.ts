import { apiRequest } from '../api/apiClient';

function buildQuery(params?: { branchId?: string; userId?: string; from?: string; to?: string; preset?: string }) {
  const qs = new URLSearchParams();
  if (params?.branchId) qs.set('branchId', params.branchId);
  if (params?.userId) qs.set('userId', params.userId);
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.preset) qs.set('preset', params.preset);
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const reportApiService = {
  getCenter: (params?: { branchId?: string; userId?: string; from?: string; to?: string }) =>
    apiRequest<{ success: boolean; [key: string]: any }>(`/reports/center${buildQuery(params)}`),
  getDashboard: (params?: { branchId?: string; from?: string; to?: string }) =>
    apiRequest<{ success: boolean; [key: string]: any }>(`/reports/dashboard${buildQuery(params)}`),
  getProfitAndLoss: (params?: { branchId?: string; from?: string; to?: string }) =>
    apiRequest<{ success: boolean; [key: string]: any }>(`/reports/profit-and-loss${buildQuery(params)}`),
  getSalesReport: (params?: { branchId?: string; from?: string; to?: string }) =>
    apiRequest<{ success: boolean; [key: string]: any }>(`/reports/sales${buildQuery(params)}`),
  getInventoryReport: (params?: { branchId?: string }) =>
    apiRequest<{ success: boolean; [key: string]: any }>(`/reports/inventory${buildQuery(params)}`),
  getReceivablesAndPayables: (params?: { branchId?: string }) =>
    apiRequest<{ success: boolean; totalReceivables: number; totalPayables: number }>(
      `/reports/receivables-payables${buildQuery(params)}`
    ),
  getCashFlowReport: (params?: { branchId?: string; from?: string; to?: string }) =>
    apiRequest<{ success: boolean; [key: string]: any }>(`/reports/cash-flow${buildQuery(params)}`),
  getAuditLogs: (params?: {
    branchId?: string;
    action?: string;
    entityType?: string;
    search?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.branchId && params.branchId !== 'ALL') qs.set('branchId', params.branchId);
    if (params?.action) qs.set('action', params.action);
    if (params?.entityType) qs.set('entityType', params.entityType);
    if (params?.search) qs.set('search', params.search);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const str = qs.toString();
    return apiRequest<{
      success: boolean;
      branchId: string;
      page: number;
      limit: number;
      total: number;
      logs: Array<{
        id: string;
        actorUserId: string | null;
        actorName: string;
        actorRole: string | null;
        branchId: string | null;
        branchName: string;
        action: string;
        entityType: string;
        entityId: string | null;
        details: unknown;
        createdAt: string;
      }>;
    }>(`/reports/audit-logs${str ? `?${str}` : ''}`);
  },
};

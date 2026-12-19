import { apiRequest } from '../api/apiClient';

export interface BackendCounter {
  id: string;
  code: string;
  name: string;
  branchId: string;
  branchName: string;
  assignedCashierId?: string | null;
  assignedCashierName?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface CounterPayload {
  code: string;
  name: string;
  branchId: string;
  assignedCashierId?: string | null;
  status?: 'ACTIVE' | 'INACTIVE';
  notes?: string | null;
}

export const counterApiService = {
  listCounters: (params?: { branchId?: string; status?: 'ACTIVE' | 'INACTIVE'; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const str = qs.toString();
    return apiRequest<{ success: boolean; counters: BackendCounter[] }>(`/counters${str ? `?${str}` : ''}`);
  },

  getCounter: (id: string) =>
    apiRequest<{ success: boolean; counter: BackendCounter }>(`/counters/${id}`),

  createCounter: (data: CounterPayload) =>
    apiRequest<{ success: boolean; counter: BackendCounter }>('/counters', {
      method: 'POST',
      body: data,
    }),

  updateCounter: (id: string, data: Partial<CounterPayload>) =>
    apiRequest<{ success: boolean; counter: BackendCounter }>(`/counters/${id}`, {
      method: 'PATCH',
      body: data,
    }),
};

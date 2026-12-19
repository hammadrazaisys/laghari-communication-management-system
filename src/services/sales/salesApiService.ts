import { apiRequest } from '../api/apiClient';

export const salesApiService = {
  // Customers
  listCustomers: (branchId?: string, search?: string) => {
    const params = new URLSearchParams();
    if (branchId) params.set('branchId', branchId);
    if (search) params.set('search', search);
    const qs = params.toString();
    return apiRequest<{ success: boolean; customers: any[] }>(`/sales/customers${qs ? `?${qs}` : ''}`);
  },
  getCustomer: (id: string) =>
    apiRequest<{ success: boolean; customer: any }>(`/sales/customers/${id}`),
  createCustomer: (data: any) =>
    apiRequest<{ success: boolean; customer: any }>('/sales/customers', { method: 'POST', body: data }),
  updateCustomer: (id: string, data: any) =>
    apiRequest<{ success: boolean; customer: any }>(`/sales/customers/${id}`, { method: 'PATCH', body: data }),
  getCustomerLedger: (id: string, branchId?: string) =>
    apiRequest<{ success: boolean; entries: any[]; closingBalance: number }>(
      `/sales/customers/${id}/ledger${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  collectCustomerPayment: (data: any) =>
    apiRequest<{ success: boolean; payment: any }>('/sales/customers/collect', { method: 'POST', body: data }),

  // Shifts (Phase 5 foundation)
  getActiveShift: (branchId?: string) =>
    apiRequest<{ success: boolean; shift: any }>(
      `/sales/shifts/active${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  startShift: (data: { branchId: string; counterId?: string; counterName: string; openingCash: number }) =>
    apiRequest<{ success: boolean; shift: any }>('/sales/shifts/start', { method: 'POST', body: data }),

  // Sales & Returns
  listSales: (branchId?: string) =>
    apiRequest<{ success: boolean; sales: any[] }>(
      `/sales${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getSale: (id: string) =>
    apiRequest<{ success: boolean; sale: any }>(`/sales/${id}`),
  postSale: (data: any) =>
    apiRequest<{ success: boolean; sale: any }>('/sales', { method: 'POST', body: data }),
  listSaleReturns: (branchId?: string) =>
    apiRequest<{ success: boolean; returns: any[] }>(
      `/sales/returns${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  postSaleReturn: (data: any) =>
    apiRequest<{ success: boolean; saleReturn: any }>('/sales/returns', { method: 'POST', body: data }),
};

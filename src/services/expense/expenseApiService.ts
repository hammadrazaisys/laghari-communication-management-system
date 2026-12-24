import { apiRequest } from '../api/apiClient';

export const expenseApiService = {
  listCategories: (branchId?: string, includeInactive = false) => {
    const qs = new URLSearchParams();
    if (branchId) qs.set('branchId', branchId);
    if (includeInactive) qs.set('includeInactive', 'true');
    const q = qs.toString();
    return apiRequest<{ success: boolean; categories: any[] }>(`/expenses/categories${q ? `?${q}` : ''}`);
  },
  createCategory: (data: { name: string; description?: string; branchId?: string }) =>
    apiRequest<{ success: boolean; category: any }>('/expenses/categories', { method: 'POST', body: data }),
  updateCategory: (
    id: string,
    data: { name?: string; description?: string | null; status?: 'ACTIVE' | 'INACTIVE' }
  ) =>
    apiRequest<{ success: boolean; category: any }>(`/expenses/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: data,
    }),
  listExpenses: (branchId?: string) =>
    apiRequest<{ success: boolean; expenses: any[] }>(
      `/expenses${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  postExpense: (data: any) =>
    apiRequest<{ success: boolean; expense: any }>('/expenses', { method: 'POST', body: data }),
  reverseExpense: (data: { expenseId: string; branchId: string; reason: string }) =>
    apiRequest<{ success: boolean; reversal: any }>('/expenses/reversals', { method: 'POST', body: data }),
};

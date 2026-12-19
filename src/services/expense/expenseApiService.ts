import { apiRequest } from '../api/apiClient';

export const expenseApiService = {
  listCategories: (branchId?: string) =>
    apiRequest<{ success: boolean; categories: any[] }>(
      `/expenses/categories${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  createCategory: (data: { name: string; description?: string; branchId?: string }) =>
    apiRequest<{ success: boolean; category: any }>('/expenses/categories', { method: 'POST', body: data }),
  listExpenses: (branchId?: string) =>
    apiRequest<{ success: boolean; expenses: any[] }>(
      `/expenses${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  postExpense: (data: any) =>
    apiRequest<{ success: boolean; expense: any }>('/expenses', { method: 'POST', body: data }),
  reverseExpense: (data: { expenseId: string; branchId: string; reason: string }) =>
    apiRequest<{ success: boolean; reversal: any }>('/expenses/reversals', { method: 'POST', body: data }),
};

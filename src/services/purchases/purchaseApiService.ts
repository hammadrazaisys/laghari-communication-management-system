import { apiRequest } from '../api/apiClient';

export const purchaseApiService = {
  // Suppliers
  listSuppliers: (branchId?: string) =>
    apiRequest<{ success: boolean; suppliers: any[] }>(
      `/purchases/suppliers${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getSupplier: (id: string) =>
    apiRequest<{ success: boolean; supplier: any }>(`/purchases/suppliers/${encodeURIComponent(id)}`),
  createSupplier: (data: any) =>
    apiRequest<{ success: boolean; supplier: any }>('/purchases/suppliers', { method: 'POST', body: data }),
  updateSupplier: (id: string, data: any) =>
    apiRequest<{ success: boolean; supplier: any }>(`/purchases/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', body: data }),
  getSupplierLedger: (id: string, branchId?: string) =>
    apiRequest<{
      success: boolean;
      supplierId: string;
      branchId: string;
      openingBalance: number;
      closingBalance: number;
      totalPurchases: number;
      totalPayments: number;
      totalReturns: number;
      totalRefunds: number;
      totalAdjustments: number;
      entries: any[];
    }>(`/purchases/suppliers/${encodeURIComponent(id)}/ledger${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`),
  addSupplierAdjustment: (
    supplierId: string,
    data: { branchId: string; adjustmentType: 'DEBIT' | 'CREDIT'; amount: number; reason: string; reference?: string }
  ) =>
    apiRequest<{ success: boolean; entry: any }>(
      `/purchases/suppliers/${encodeURIComponent(supplierId)}/adjustments`,
      { method: 'POST', body: data }
    ),

  // Purchases, Payments & Returns
  listPurchases: (branchId?: string) =>
    apiRequest<{ success: boolean; purchases: any[] }>(
      `/purchases${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getPurchase: (id: string) =>
    apiRequest<{ success: boolean; purchase: any }>(`/purchases/${encodeURIComponent(id)}`),
  listOutstandingPurchases: (branchId?: string) =>
    apiRequest<{ success: boolean; purchases: any[] }>(
      `/purchases/outstanding${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  createPurchase: (data: any) =>
    apiRequest<{ success: boolean; purchase: any }>('/purchases', { method: 'POST', body: data }),
  listSupplierPayments: (branchId?: string) =>
    apiRequest<{ success: boolean; payments: any[] }>(
      `/purchases/payments${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  recordSupplierPayment: (data: any) =>
    apiRequest<{ success: boolean; payment: any }>('/purchases/payments', { method: 'POST', body: data }),
  listPurchaseReturns: (branchId?: string) =>
    apiRequest<{ success: boolean; returns: any[] }>(
      `/purchases/returns${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  postPurchaseReturn: (data: any) =>
    apiRequest<{ success: boolean; return?: any; purchaseReturn: any }>('/purchases/returns', { method: 'POST', body: data }),
};

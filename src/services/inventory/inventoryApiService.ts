import { apiRequest } from '../api/apiClient';

export const inventoryApiService = {
  // Master Data
  listCategories: () => apiRequest<{ success: boolean; categories: any[] }>('/inventory/categories'),
  createCategory: (name: string) =>
    apiRequest<{ success: boolean; category: any }>('/inventory/categories', { method: 'POST', body: { name } }),
  updateCategory: (id: string, data: { name?: string; status?: 'ACTIVE' | 'INACTIVE' }) =>
    apiRequest<{ success: boolean; category: any }>(`/inventory/categories/${id}`, { method: 'PATCH', body: data }),

  listBrands: () => apiRequest<{ success: boolean; brands: any[] }>('/inventory/brands'),
  createBrand: (name: string) =>
    apiRequest<{ success: boolean; brand: any }>('/inventory/brands', { method: 'POST', body: { name } }),
  updateBrand: (id: string, data: { name?: string; status?: 'ACTIVE' | 'INACTIVE' }) =>
    apiRequest<{ success: boolean; brand: any }>(`/inventory/brands/${id}`, { method: 'PATCH', body: data }),

  listUnits: () => apiRequest<{ success: boolean; units: any[] }>('/inventory/units'),
  createUnit: (data: { name: string; shortName: string }) =>
    apiRequest<{ success: boolean; unit: any }>('/inventory/units', { method: 'POST', body: data }),
  updateUnit: (id: string, data: { name?: string; shortName?: string; status?: 'ACTIVE' | 'INACTIVE' }) =>
    apiRequest<{ success: boolean; unit: any }>(`/inventory/units/${id}`, { method: 'PATCH', body: data }),

  listProducts: (branchId?: string) =>
    apiRequest<{ success: boolean; products: any[] }>(
      `/inventory/products${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getProductById: (id: string) =>
    apiRequest<{ success: boolean; product: any }>(`/inventory/products/${id}`),
  createProduct: (data: any) =>
    apiRequest<{ success: boolean; product: any }>('/inventory/products', { method: 'POST', body: data }),
  updateProduct: (id: string, data: any) =>
    apiRequest<{ success: boolean; product: any }>(`/inventory/products/${id}`, { method: 'PATCH', body: data }),

  // Stock Operations
  postOpeningStock: (data: any) =>
    apiRequest('/inventory/opening-stock', { method: 'POST', body: data }),
  bulkImport: (data: { branchId: string; fileName?: string; rows: any[] }) =>
    apiRequest<{ success: boolean; result: any }>('/inventory/bulk-import', { method: 'POST', body: data }),
  postAdjustment: (data: any) =>
    apiRequest('/inventory/adjustments', { method: 'POST', body: data }),
  reverseMovement: (id: string, reason: string) =>
    apiRequest<{ success: boolean; movement: any }>(`/inventory/movements/${id}/reverse`, {
      method: 'POST',
      body: { reason },
    }),
  dispatchTransfer: (data: any) =>
    apiRequest('/inventory/transfers', { method: 'POST', body: data }),
  receiveTransfer: (id: string) =>
    apiRequest(`/inventory/transfers/${id}/receive`, { method: 'POST' }),
  postPhysicalCount: (data: any) =>
    apiRequest('/inventory/counts', { method: 'POST', body: data }),

  // Read APIs
  getBranchStock: (branchId?: string) =>
    apiRequest<{ success: boolean; stock: any[]; stocks?: any[] }>(
      `/inventory/stock${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getValuation: (branchId?: string) =>
    apiRequest<{ success: boolean; valuation: any }>(
      `/inventory/valuation${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getMovements: (branchId?: string) =>
    apiRequest<{ success: boolean; movements: any[] }>(
      `/inventory/movements${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getDevices: (branchId?: string, opts?: { imei?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (branchId) qs.set('branchId', branchId);
    if (opts?.imei) qs.set('imei', opts.imei);
    if (opts?.search) qs.set('search', opts.search);
    const q = qs.toString();
    return apiRequest<{ success: boolean; devices: any[] }>(`/inventory/devices${q ? `?${q}` : ''}`);
  },
  getLowStock: (branchId?: string) =>
    apiRequest<{ success: boolean; items: any[] }>(
      `/inventory/low-stock${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getOutOfStock: (branchId?: string) =>
    apiRequest<{ success: boolean; items: any[] }>(
      `/inventory/out-of-stock${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getTransfers: (branchId?: string) =>
    apiRequest<{ success: boolean; transfers: any[] }>(
      `/inventory/transfers${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getStockCounts: (branchId?: string) =>
    apiRequest<{ success: boolean; counts: any[] }>(
      `/inventory/counts${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
};

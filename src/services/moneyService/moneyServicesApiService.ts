import { apiRequest } from '../api/apiClient';

export const moneyServicesApiService = {
  // Providers & Fee Rules
  listProviders: () =>
    apiRequest<{ success: boolean; providers: any[] }>('/money-services/providers'),
  createProvider: (data: { code: string; name: string; supportedTypes?: string[]; linkedAccountId?: string }) =>
    apiRequest<{ success: boolean; provider: any }>('/money-services/providers', { method: 'POST', body: data }),
  listFeeRules: (params?: { branchId?: string; providerId?: string; serviceType?: string }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.providerId) qs.set('providerId', params.providerId);
    if (params?.serviceType) qs.set('serviceType', params.serviceType);
    const str = qs.toString();
    return apiRequest<{ success: boolean; feeRules: any[] }>(`/money-services/fee-rules${str ? `?${str}` : ''}`);
  },
  getFeeRule: (id: string) =>
    apiRequest<{ success: boolean; feeRule: any }>(`/money-services/fee-rules/${id}`),
  createFeeRule: (data: any) =>
    apiRequest<{ success: boolean; feeRule: any }>('/money-services/fee-rules', { method: 'POST', body: data }),
  updateFeeRule: (id: string, data: any) =>
    apiRequest<{ success: boolean; feeRule: any }>(`/money-services/fee-rules/${id}`, { method: 'PATCH', body: data }),

  // Drafts, Transactions & Reversals
  createDraft: (data: any) =>
    apiRequest<{ success: boolean; draft: any }>('/money-services/drafts', { method: 'POST', body: data }),
  listTransactions: (branchId?: string) =>
    apiRequest<{ success: boolean; transactions: any[] }>(
      `/money-services/transactions${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getTransaction: (id: string) =>
    apiRequest<{ success: boolean; transaction: any }>(
      `/money-services/transactions/${encodeURIComponent(id)}`
    ),
  postTransaction: (data: any) =>
    apiRequest<{ success: boolean; transaction: any }>('/money-services/transactions', { method: 'POST', body: data }),
  reverseTransaction: (data: { transactionId: string; branchId: string; reason: string }) =>
    apiRequest<{ success: boolean; reversal: any }>('/money-services/reversals', { method: 'POST', body: data }),

  // Easy Load
  listEasyLoadNetworks: () =>
    apiRequest<{ success: boolean; networks: any[] }>('/money-services/easyload/networks'),
  createEasyLoadNetwork: (data: { code: string; name: string; commissionRate?: number; linkedAccountId?: string }) =>
    apiRequest<{ success: boolean; network: any }>('/money-services/easyload/networks', { method: 'POST', body: data }),
  updateEasyLoadNetwork: (id: string, data: { name?: string; commissionRate?: number; status?: 'ACTIVE' | 'INACTIVE' }) =>
    apiRequest<{ success: boolean; network: any }>(`/money-services/easyload/networks/${id}`, { method: 'PATCH', body: data }),
  listEasyLoadTransactions: (params?: { branchId?: string; networkId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.networkId) qs.set('networkId', params.networkId);
    const str = qs.toString();
    return apiRequest<{ success: boolean; transactions: any[] }>(`/money-services/easyload/transactions${str ? `?${str}` : ''}`);
  },
  postEasyLoad: (data: any) =>
    apiRequest<{ success: boolean; transaction: any }>('/money-services/easyload/transactions', { method: 'POST', body: data }),
  reverseEasyLoad: (data: { transactionId: string; branchId: string; reason: string }) =>
    apiRequest<{ success: boolean; transaction: any }>('/money-services/easyload/reversals', { method: 'POST', body: data }),
  listEasyLoadVendors: (branchId?: string) =>
    apiRequest<{ success: boolean; vendors: any[] }>(`/money-services/easyload/vendors${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`),
  createEasyLoadVendor: (data: any) =>
    apiRequest<{ success: boolean; vendor: any }>('/money-services/easyload/vendors', { method: 'POST', body: data }),
  updateEasyLoadVendor: (id: string, data: any) =>
    apiRequest<{ success: boolean; vendor: any }>(`/money-services/easyload/vendors/${id}`, { method: 'PATCH', body: data }),
  getEasyLoadVendorLedger: (vendorId: string, branchId?: string) =>
    apiRequest<{ success: boolean; vendor: any; entries: any[]; summary: { totalPurchases: number; totalPayments: number; closingPayable: number } }>(
      `/money-services/easyload/vendors/${vendorId}/ledger${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  postEasyLoadVendorPayment: (vendorId: string, data: any) =>
    apiRequest<{ success: boolean; entry: any }>(`/money-services/easyload/vendors/${vendorId}/payments`, { method: 'POST', body: data }),
  postEasyLoadVendorReturn: (vendorId: string, data: { branchId: string; amount: number; reason: string; reference?: string }) =>
    apiRequest<{ success: boolean; entry: any }>(`/money-services/easyload/vendors/${vendorId}/returns`, { method: 'POST', body: data }),
  listEasyLoadPackages: (networkId?: string) =>
    apiRequest<{ success: boolean; packages: any[] }>(`/money-services/easyload/packages${networkId ? `?networkId=${encodeURIComponent(networkId)}` : ''}`),
  createEasyLoadPackage: (data: any) =>
    apiRequest<{ success: boolean; package: any }>('/money-services/easyload/packages', { method: 'POST', body: data }),
  updateEasyLoadPackage: (id: string, data: any) =>
    apiRequest<{ success: boolean; package: any }>(`/money-services/easyload/packages/${id}`, { method: 'PATCH', body: data }),
  listEasyLoadPurchases: (params?: { branchId?: string; vendorId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.vendorId) qs.set('vendorId', params.vendorId);
    const str = qs.toString();
    return apiRequest<{ success: boolean; purchases: any[] }>(`/money-services/easyload/purchases${str ? `?${str}` : ''}`);
  },
  postEasyLoadPurchase: (data: any) =>
    apiRequest<{ success: boolean; purchase: any }>('/money-services/easyload/purchases', { method: 'POST', body: data }),

  // AI Receipt Scanner (Backend-only Gemini 2.5 Flash-Lite, returns DRAFT only)
  extractReceipt: (data: {
    branchId: string;
    fileName: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
    fileSize: number;
    base64Content: string;
  }) =>
    apiRequest<{ success: boolean; extraction: any; draft: any; normalized: any }>('/money-services/ai/extract', {
      method: 'POST',
      body: data,
    }),
  getAIUsageSummary: (branchId?: string) =>
    apiRequest<{ success: boolean; totals: any; logs: any[] }>(
      `/money-services/ai/usage${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
};

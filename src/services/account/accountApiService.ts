import { apiRequest } from '../api/apiClient';

export const accountApiService = {
  listAccounts: (branchId?: string) =>
    apiRequest<{ success: boolean; accounts: any[] }>(
      `/accounts${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  getAccount: (id: string) =>
    apiRequest<{ success: boolean; account: any }>(`/accounts/${id}`),
  getAccountLedger: (id: string) =>
    apiRequest<{
      success: boolean;
      account?: any;
      openingBalance?: number;
      accountOpeningBalance?: number;
      hasMissingOpeningLedgerEntry?: boolean;
      reconciledWithAccountOpening?: number;
      totalMoneyIn?: number;
      totalMoneyOut?: number;
      reconciledBalance?: number;
      currentBalance?: number;
      matchesCachedBalance?: boolean;
      discrepancyAmount?: number;
      entries: any[];
    }>(`/accounts/${id}/ledger`),
  createAccount: (data: any) =>
    apiRequest<{ success: boolean; account: any }>('/accounts', { method: 'POST', body: data }),
  updateAccount: (id: string, data: any) =>
    apiRequest<{ success: boolean; account: any }>(`/accounts/${id}`, { method: 'PATCH', body: data }),
  listTransfers: (branchId?: string) =>
    apiRequest<{ success: boolean; transfers: any[] }>(
      `/accounts/transfers${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  executeTransfer: (data: any) =>
    apiRequest<{ success: boolean; transfer: any }>('/accounts/transfers', { method: 'POST', body: data }),
  reverseTransfer: (id: string, reason: string) =>
    apiRequest<{ success: boolean; transfer: any }>(`/accounts/transfers/${id}/reverse`, {
      method: 'POST',
      body: { reason },
    }),
  getCashCustodySummary: (branchId?: string) =>
    apiRequest<{ success: boolean; summary: any }>(
      `/accounts/custody${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`
    ),
  listSharedMasters: () =>
    apiRequest<{ success: boolean; masters: any[] }>('/accounts/shared-masters'),
  listSharedAllocationTransfers: (masterAccountId?: string) =>
    apiRequest<{ success: boolean; transfers: any[] }>(
      `/accounts/shared-allocations${masterAccountId ? `?masterAccountId=${encodeURIComponent(masterAccountId)}` : ''}`
    ),
  executeSharedAllocationTransfer: (data: {
    masterAccountId: string;
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    reference?: string;
    notes?: string;
    idempotencyKey?: string;
  }) =>
    apiRequest<{ success: boolean; transfer: any }>('/accounts/shared-allocations', {
      method: 'POST',
      body: data,
    }),
  reverseSharedAllocationTransfer: (id: string, reason: string) =>
    apiRequest<{ success: boolean; transfer: any }>(`/accounts/shared-allocations/${encodeURIComponent(id)}/reverse`, {
      method: 'POST',
      body: { reason },
    }),
};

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
};

import { FeeRule, FeeSlabTier } from '../../utils/financial';
import { UserRole } from '../../types/auth';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const FEE_RULES_STORAGE_KEY = 'lc_store_fee_rules';

export interface FeeRuleActor {
  role?: UserRole | string;
}

export interface FeeRuleFormData {
  name: string;
  provider: 'JazzCash' | 'Easypaisa' | 'Bank' | 'Other';
  transactionType: 'SEND_MONEY' | 'CASH_OUT' | 'ACCOUNT_SERVICE' | 'OTHER';
  chargeMethod: 'FIXED' | 'PERCENTAGE' | 'SLAB' | 'MANUAL';
  handlingMode: 'ADD_ON_TOP' | 'DEDUCT_FROM_PAYOUT';
  fixedFee?: number;
  percentageRate?: number;
  minFee?: number;
  maxFee?: number;
  slabs?: FeeSlabTier[];
  status: 'ACTIVE' | 'INACTIVE';
  branchId?: string | null;
  notes?: string;
}

class FeeRuleMockService {
  private rules: FeeRule[];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.rules = loadPersistedData<FeeRule[]>(FEE_RULES_STORAGE_KEY, []);
  }

  _hydrateForTests(seedRules: FeeRule[]): void {
    this.rules = seedRules.map((r) => ({ ...r }));
    this.listeners.forEach((l) => l());
  }

  getFeeRules(branchId?: string | 'ALL'): FeeRule[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.rules];
    }
    return this.rules.filter((r) => !r.branchId || r.branchId === branchId);
  }

  getRuleById(id: string): FeeRule | undefined {
    return this.rules.find((r) => r.id === id);
  }

  findApplicableRule(
    provider: string,
    transactionType: string,
    branchId?: string | null
  ): FeeRule | undefined {
    return this.rules.find(
      (r) =>
        r.status === 'ACTIVE' &&
        r.provider.toLowerCase() === provider.toLowerCase() &&
        r.transactionType === transactionType &&
        (!r.branchId || r.branchId === branchId)
    );
  }

  getRulesForTransaction(
    provider: string,
    transactionType: string,
    branchId?: string | null
  ): FeeRule[] {
    return this.rules.filter(
      (r) =>
        r.status === 'ACTIVE' &&
        (provider.toLowerCase().includes(r.provider.toLowerCase()) || r.provider.toLowerCase().includes(provider.toLowerCase())) &&
        (!r.branchId || r.branchId === branchId)
    );
  }

  validateSlabs(slabs: FeeSlabTier[]): { valid: boolean; error?: string } {
    if (!slabs || slabs.length === 0) return { valid: true };
    const sorted = [...slabs].sort((a, b) => a.fromAmount - b.fromAmount);

    for (let i = 0; i < sorted.length; i++) {
      const current = sorted[i];
      if (current.fromAmount >= current.toAmount) {
        return {
          valid: false,
          error: `Slab "${current.fromAmount} - ${current.toAmount}" is invalid. Min amount must be less than max amount.`,
        };
      }
      if (i > 0) {
        const prev = sorted[i - 1];
        if (current.fromAmount <= prev.toAmount) {
          return {
            valid: false,
            error: `Overlapping slab ranges detected between (${prev.fromAmount}-${prev.toAmount}) and (${current.fromAmount}-${current.toAmount}).`,
          };
        }
      }
    }
    return { valid: true };
  }

  addFeeRule(
    data: FeeRuleFormData,
    actorUser?: FeeRuleActor
  ): { success: boolean; rule?: FeeRule; error?: string } {
    if (actorUser && actorUser.role !== 'SUPER_ADMIN') {
      return { success: false, error: 'Restricted: Only Super Administrators can modify fee rules.' };
    }
    if (!data.name.trim()) return { success: false, error: 'Rule Name is required.' };

    if (data.chargeMethod === 'SLAB') {
      const slabCheck = this.validateSlabs(data.slabs || []);
      if (!slabCheck.valid) {
        return { success: false, error: slabCheck.error };
      }
    }

    const newId = `RULE-${(this.rules.length + 1).toString().padStart(3, '0')}`;
    const newRule: FeeRule = {
      ...data,
      id: newId,
      name: data.name.trim(),
      status: data.status || 'ACTIVE',
      updatedAt: new Date().toISOString().split('T')[0],
    };

    this.rules.unshift(newRule);
    this.notify();
    return { success: true, rule: newRule };
  }

  updateFeeRule(
    id: string,
    data: Partial<FeeRuleFormData>,
    actorUser?: FeeRuleActor
  ): { success: boolean; rule?: FeeRule; error?: string } {
    if (actorUser && actorUser.role !== 'SUPER_ADMIN') {
      return { success: false, error: 'Restricted: Only Super Administrators can modify fee rules.' };
    }
    const idx = this.rules.findIndex((r) => r.id === id);
    if (idx === -1) return { success: false, error: 'Rule not found.' };

    if (data.chargeMethod === 'SLAB' || (this.rules[idx].chargeMethod === 'SLAB' && data.slabs)) {
      const slabCheck = this.validateSlabs(data.slabs || this.rules[idx].slabs || []);
      if (!slabCheck.valid) {
        return { success: false, error: slabCheck.error };
      }
    }

    const existing = this.rules[idx];
    const updated: FeeRule = {
      ...existing,
      ...data,
      name: data.name ? data.name.trim() : existing.name,
      updatedAt: new Date().toISOString().split('T')[0],
    };

    this.rules[idx] = updated;
    this.notify();
    return { success: true, rule: updated };
  }

  toggleRuleStatus(id: string, actorUser?: FeeRuleActor): { success: boolean; error?: string } {
    if (actorUser && actorUser.role !== 'SUPER_ADMIN') {
      return { success: false, error: 'Restricted: Only Super Administrators can modify fee rules.' };
    }
    const rule = this.rules.find((r) => r.id === id);
    if (!rule) return { success: false, error: 'Rule not found.' };
    rule.status = rule.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    rule.updatedAt = new Date().toISOString().split('T')[0];
    this.notify();
    return { success: true };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(FEE_RULES_STORAGE_KEY, this.rules);
    this.listeners.forEach((l) => l());
  }
}

export const feeRuleMockService = new FeeRuleMockService();

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { FeeRuleFormData } from '../../services/fee/feeRuleMockService';
import { FeeRule, FeeSlabTier, calculateServiceFee } from '../../utils/financial';
import { StatusBadge } from '../../components/ui/status-badge';
import { CurrencyText } from '../../components/ui/currency-text';
import {
  Percent,
  Plus,
  Search,
  ArrowLeft,
  Edit2,
  PowerOff,
  Power,
  Trash2,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Sparkles,
  Lock,
  Layers,
  ArrowDownLeft,
  Send,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';

export const FeeRulesScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const { currentBranchId } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [rules, setRules] = useState<FeeRule[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<'ALL' | 'JazzCash' | 'Easypaisa' | 'Bank' | 'Other'>('ALL');
  const [viewMode, setViewMode] = useState<'list' | 'add' | 'edit'>('list');
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState<FeeRuleFormData>({
    name: '',
    provider: 'JazzCash',
    transactionType: 'SEND_MONEY',
    chargeMethod: 'FIXED',
    handlingMode: 'ADD_ON_TOP',
    fixedFee: 50,
    percentageRate: 1.5,
    minFee: 20,
    maxFee: 500,
    slabs: [
      { id: '1', fromAmount: 1, toAmount: 5000, fee: 50 },
      { id: '2', fromAmount: 5001, toAmount: 10000, fee: 100 },
      { id: '3', fromAmount: 10001, toAmount: 20000, fee: 180 },
    ],
    status: 'ACTIVE',
    notes: '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  // Interactive fee simulator state
  const [testAmount, setTestAmount] = useState<number>(10000);

  const mapApiRuleToFeeRule = (r: any): FeeRule => {
    const providerName = r.providerName || r.provider?.name || 'Other';
    const chargeMethod = r.feeType === 'FLAT' ? 'FIXED' : (r.feeType || 'FIXED');
    return {
      id: r.id,
      name: r.name || `${providerName} — ${r.serviceType}`,
      provider: providerName as any,
      transactionType: r.serviceType,
      chargeMethod: chargeMethod as any,
      handlingMode: (r.handlingMode || 'ADD_ON_TOP') as any,
      fixedFee: Number(r.flatAmount || 0),
      percentageRate: Number(r.percentage || 0),
      minFee: Number(r.minFee || 0),
      maxFee: Number(r.maxFee || 0),
      slabs: (r.slabs || []).map((s: any, idx: number) => ({
        id: s.id || String(idx + 1),
        fromAmount: Number(s.minAmount ?? s.fromAmount ?? 0),
        toAmount: Number(s.maxAmount ?? s.toAmount ?? 0),
        fee: Number(s.feeAmount ?? s.fee ?? 0),
      })),
      status: r.isActive ? 'ACTIVE' : 'INACTIVE',
      notes: r.notes || '',
      updatedAt: r.updatedAt || r.createdAt || '',
    };
  };

  const formatRuleTimestamp = (iso?: string): string => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-PK', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const refreshFromApi = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const scope = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
      const res = await moneyServicesApiService.listFeeRules({ branchId: scope || undefined });
      setRules((res.feeRules || []).map(mapApiRuleToFeeRule));
    } catch (err: any) {
      setRules([]);
      setLoadError(err?.message || 'Failed to load fee rules from server.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshFromApi();
  }, [currentBranchId, isSuperAdmin, session?.user.id]);

  const filteredRules = useMemo(() => {
    return rules.filter((r) => {
      const matchesSearch =
        r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.provider.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.chargeMethod.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesProvider = providerFilter === 'ALL' || r.provider === providerFilter;

      return matchesSearch && matchesProvider;
    });
  }, [rules, searchQuery, providerFilter]);

  const handleOpenAdd = () => {
    if (!isSuperAdmin) {
      toast.error('Fee rules configuration requires Super Admin authority.');
      return;
    }
    setFormData({
      name: '',
      provider: 'JazzCash',
      transactionType: 'SEND_MONEY',
      chargeMethod: 'FIXED',
      handlingMode: 'ADD_ON_TOP',
      fixedFee: 50,
      percentageRate: 1.5,
      minFee: 20,
      maxFee: 500,
      slabs: [
        { id: '1', fromAmount: 1, toAmount: 5000, fee: 50 },
        { id: '2', fromAmount: 5001, toAmount: 10000, fee: 100 },
        { id: '3', fromAmount: 10001, toAmount: 20000, fee: 180 },
      ],
      status: 'ACTIVE',
      notes: '',
    });
    setFormError(null);
    setViewMode('add');
  };

  const handleOpenEdit = (rule: FeeRule) => {
    if (!isSuperAdmin) {
      toast.error('Fee rules configuration requires Super Admin authority.');
      return;
    }
    setSelectedRuleId(rule.id);
    setFormData({
      name: rule.name,
      provider: rule.provider,
      transactionType: rule.transactionType,
      chargeMethod: rule.chargeMethod,
      handlingMode: rule.handlingMode,
      fixedFee: rule.fixedFee || 0,
      percentageRate: rule.percentageRate || 1.5,
      minFee: rule.minFee || 0,
      maxFee: rule.maxFee || 0,
      slabs: rule.slabs ? [...rule.slabs] : [],
      status: rule.status,
      notes: rule.notes || '',
    });
    setFormError(null);
    setViewMode('edit');
  };

  const handleAddSlab = () => {
    const current = formData.slabs || [];
    const lastTo = current.length > 0 ? current[current.length - 1].toAmount : 0;
    const newFrom = lastTo + 1;
    const newTo = newFrom + 10000;
    const nextFee = current.length > 0 ? current[current.length - 1].fee + 50 : 50;

    const newSlab: FeeSlabTier = {
      id: Date.now().toString(),
      fromAmount: newFrom,
      toAmount: newTo,
      fee: nextFee,
    };
    setFormData({ ...formData, slabs: [...current, newSlab] });
  };

  const handleRemoveSlab = (id: string) => {
    setFormData({
      ...formData,
      slabs: (formData.slabs || []).filter((s) => s.id !== id),
    });
  };

  const handleUpdateSlab = (id: string, field: keyof FeeSlabTier, value: number) => {
    setFormData({
      ...formData,
      slabs: (formData.slabs || []).map((s) => {
        if (s.id === id) {
          return { ...s, [field]: value };
        }
        return s;
      }),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setIsSubmitting(true);

    const payload = {
      name: formData.name.trim() || `${formData.provider} — ${formData.transactionType}`,
      providerName: formData.provider,
      serviceType: formData.transactionType,
      feeType: formData.chargeMethod === 'FIXED' ? 'FLAT' : formData.chargeMethod,
      handlingMode: formData.handlingMode,
      flatAmount: Number(formData.fixedFee || 0),
      percentage: Number(formData.percentageRate || 0),
      minFee: Number(formData.minFee || 0),
      maxFee: Number(formData.maxFee || 0),
      notes: formData.notes?.trim() || null,
      isActive: formData.status === 'ACTIVE',
      slabs: (formData.slabs || []).map((s) => ({
        minAmount: Number(s.fromAmount || 0),
        maxAmount: Number(s.toAmount || 0),
        feeAmount: Number(s.fee || 0),
      })),
    };

    try {
      if (viewMode === 'add') {
        await moneyServicesApiService.createFeeRule(payload);
        toast.success('Fee rule created.');
      } else if (viewMode === 'edit' && selectedRuleId) {
        await moneyServicesApiService.updateFeeRule(selectedRuleId, payload);
        toast.success('Fee rule updated.');
      }
      await refreshFromApi();
      setViewMode('list');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save fee rule.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (id: string) => {
    if (!isSuperAdmin) return;
    const rule = rules.find((r) => r.id === id);
    if (!rule) return;
    try {
      await moneyServicesApiService.updateFeeRule(id, { isActive: rule.status !== 'ACTIVE' });
      toast.success(`Fee rule ${rule.status === 'ACTIVE' ? 'deactivated' : 'activated'}.`);
      await refreshFromApi();
    } catch (err: any) {
      toast.error(err?.message || 'Could not change status.');
    }
  };

  // Preview simulator based on current form
  const simulationResult = useMemo(() => {
    const mockRule: FeeRule = {
      id: 'mock-sim',
      name: formData.name || 'Current Rule',
      provider: formData.provider,
      transactionType: formData.transactionType,
      chargeMethod: formData.chargeMethod,
      handlingMode: formData.handlingMode,
      fixedFee: formData.fixedFee,
      percentageRate: formData.percentageRate,
      minFee: formData.minFee,
      maxFee: formData.maxFee,
      slabs: formData.slabs,
      status: 'ACTIVE',
    };
    return calculateServiceFee({
      amount: testAmount,
      rule: mockRule,
    });
  }, [formData, testAmount]);

  return (
    <div className="space-y-4">
      {viewMode === 'list' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 leading-tight">Money Service Fee Rules</h2>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? 'Master service charges, commission tiers, and deduction rules'
                  : 'Company standard tariff and fee ladders (view-only)'}
              </p>
            </div>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={handleOpenAdd}
                className="h-10 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Add Fee Rule</span>
              </button>
            )}
          </div>

          {!isSuperAdmin && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5 text-xs text-slate-950">
              <Lock className="h-4 w-4 text-slate-600 shrink-0 mt-0.5" />
              <span>
                Standard fee structures are centrally administered by Super Admin to ensure cross-branch pricing compliance.
              </span>
            </div>
          )}

          {/* Search bar */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Search className="h-4 w-4" />
            </div>
            <input
              type="text"
              placeholder="Search rule name, provider, or method..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
            />
          </div>

          {/* Provider Filter Chips */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {[
              { id: 'ALL', label: 'All Providers' },
              { id: 'JazzCash', label: 'JazzCash' },
              { id: 'Easypaisa', label: 'Easypaisa' },
              { id: 'Bank', label: 'Bank 1Link' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setProviderFilter(tab.id as any)}
                className={cn(
                  'px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer select-none',
                  providerFilter === tab.id
                    ? 'bg-orange-500 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Rules Cards List */}
          {isLoading ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-500">
              Loading fee rules...
            </div>
          ) : loadError ? (
            <div className="p-6 rounded-xl bg-rose-50 border border-rose-200 text-center space-y-2">
              <p className="text-xs font-medium text-rose-700">{loadError}</p>
              <button
                type="button"
                onClick={refreshFromApi}
                className="px-3 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-700 text-xs font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : filteredRules.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <Percent className="h-8 w-8 text-slate-300 mb-2" />
              <h4 className="text-xs font-semibold text-slate-800">No fee rules found</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">Create a tariff rule to automate OTC commission deduction.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3 select-none"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center font-semibold text-xs shrink-0">
                        <Percent className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 leading-tight">
                          {rule.name}
                        </h3>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                          <span className="font-semibold text-slate-700">{rule.provider}</span>
                          <span>·</span>
                          <span className="font-mono">{rule.transactionType.replace('_', ' ')}</span>
                        </div>
                      </div>
                    </div>

                    <StatusBadge status={rule.status} size="sm" />
                  </div>

                  {/* Summary Rate Pill */}
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Method & Handling</span>
                      <span className="font-semibold text-slate-800">
                        {rule.chargeMethod} · {rule.handlingMode === 'ADD_ON_TOP' ? 'Add On Top' : 'Deduct From Payout'}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block font-semibold">Rate</span>
                      <span className="font-semibold text-orange-600">
                        {rule.chargeMethod === 'FIXED' && `Rs ${rule.fixedFee}`}
                        {rule.chargeMethod === 'PERCENTAGE' && `${rule.percentageRate}%`}
                        {rule.chargeMethod === 'SLAB' && `${rule.slabs?.length || 0} Tiers`}
                        {rule.chargeMethod === 'MANUAL' && 'Manual Entry'}
                      </span>
                    </div>
                  </div>

                  {rule.notes && (
                    <p className="text-[11px] text-slate-500 italic">
                      "{rule.notes}"
                    </p>
                  )}

                  {isSuperAdmin && (
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[10px] text-slate-400">
                        Updated: {formatRuleTimestamp(rule.updatedAt || (rule as any).createdAt)}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(rule)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="h-3 w-3" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleStatus(rule.id)}
                          className={cn(
                            'px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors',
                            rule.status === 'ACTIVE'
                              ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          )}
                        >
                          {rule.status === 'ACTIVE' ? (
                            <>
                              <PowerOff className="h-3 w-3" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <Power className="h-3 w-3" />
                              <span>Reactivate</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* FORM: ADD OR EDIT FEE RULE */
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="p-1.5 -ml-1 text-slate-600 hover:text-slate-900 active:bg-slate-100 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 leading-tight">
                {viewMode === 'add' ? 'Create Fee Rule' : 'Edit Fee Rule'}
              </h2>
              <p className="text-xs text-slate-500">
                Configure tariff rates, tiered slabs, and payout deduction rules
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Rule Name */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Rule Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. JazzCash OTC Standard Send"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Provider & Transaction Type */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Provider
                  </label>
                  <select
                    value={formData.provider}
                    onChange={(e) => setFormData({ ...formData, provider: e.target.value as any })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                  >
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                    <option value="Bank">Bank (1Link)</option>
                    <option value="Other">Other Provider</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Transaction Type
                  </label>
                  <select
                    value={formData.transactionType}
                    onChange={(e) => setFormData({ ...formData, transactionType: e.target.value as any })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                  >
                    <option value="SEND_MONEY">SEND MONEY</option>
                    <option value="CASH_OUT">CASH OUT (Withdrawal)</option>
                    <option value="ACCOUNT_SERVICE">ACCOUNT SERVICE</option>
                    <option value="OTHER">OTHER SERVICE</option>
                  </select>
                </div>
              </div>

              {/* Charge Method */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Charge Method
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['FIXED', 'PERCENTAGE', 'SLAB', 'MANUAL'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setFormData({ ...formData, chargeMethod: method })}
                      className={cn(
                        'py-2 px-1 text-center rounded-xl border text-[11px] font-semibold transition-all cursor-pointer',
                        formData.chargeMethod === method
                          ? 'border-orange-500 bg-orange-50 text-orange-950 ring-1 ring-orange-500'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      )}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>

              {/* DYNAMIC METHOD FIELDS */}
              {formData.chargeMethod === 'FIXED' && (
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Flat Fee (PKR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.fixedFee}
                    onChange={(e) => setFormData({ ...formData, fixedFee: Number(e.target.value) || 0 })}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>
              )}

              {formData.chargeMethod === 'PERCENTAGE' && (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      Percentage Rate (%)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.percentageRate}
                      onChange={(e) => setFormData({ ...formData, percentageRate: Number(e.target.value) || 0 })}
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Minimum Fee (Optional)
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="Rs 0"
                        value={formData.minFee || ''}
                        onChange={(e) => setFormData({ ...formData, minFee: Number(e.target.value) || 0 })}
                        className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Maximum Fee (Optional)
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="Rs 0"
                        value={formData.maxFee || ''}
                        onChange={(e) => setFormData({ ...formData, maxFee: Number(e.target.value) || 0 })}
                        className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {formData.chargeMethod === 'SLAB' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">Tier Slabs (Ladder)</span>
                    <button
                      type="button"
                      onClick={handleAddSlab}
                      className="text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Tier</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {(formData.slabs || []).map((slab, idx) => (
                      <div key={slab.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] text-slate-400 block font-semibold">From (Rs)</span>
                          <input
                            type="number"
                            value={slab.fromAmount}
                            onChange={(e) => handleUpdateSlab(slab.id, 'fromAmount', Number(e.target.value) || 0)}
                            className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-mono font-semibold"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] text-slate-400 block font-semibold">To (Rs)</span>
                          <input
                            type="number"
                            value={slab.toAmount}
                            onChange={(e) => handleUpdateSlab(slab.id, 'toAmount', Number(e.target.value) || 0)}
                            className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-mono font-semibold"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] text-slate-400 block font-semibold">Fee (Rs)</span>
                          <input
                            type="number"
                            value={slab.fee}
                            onChange={(e) => handleUpdateSlab(slab.id, 'fee', Number(e.target.value) || 0)}
                            className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-mono font-semibold text-orange-600"
                          />
                        </div>
                        {(formData.slabs || []).length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSlab(slab.id)}
                            className="p-2 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer shrink-0 mt-3"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Fee Handling Mode */}
              <div className="pt-2 border-t border-slate-100">
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Fee Handling Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, handlingMode: 'ADD_ON_TOP' })}
                    className={cn(
                      'p-2.5 rounded-xl border text-left transition-all cursor-pointer',
                      formData.handlingMode === 'ADD_ON_TOP'
                        ? 'border-orange-500 bg-orange-50 text-orange-950 font-semibold ring-1 ring-orange-500'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    )}
                  >
                    <span className="text-xs block">Add On Top</span>
                    <span className="text-[10px] text-slate-400 font-normal">Customer pays Amount + Fee (e.g. Send Money)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, handlingMode: 'DEDUCT_FROM_PAYOUT' })}
                    className={cn(
                      'p-2.5 rounded-xl border text-left transition-all cursor-pointer',
                      formData.handlingMode === 'DEDUCT_FROM_PAYOUT'
                        ? 'border-orange-500 bg-orange-50 text-orange-950 font-semibold ring-1 ring-orange-500'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    )}
                  >
                    <span className="text-xs block">Deduct From Payout</span>
                    <span className="text-[10px] text-slate-400 font-normal">Customer receives Amount - Fee (e.g. Cash Out)</span>
                  </button>
                </div>
              </div>

              {/* Status */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Status
                </label>
                <select
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>

              {/* Notes */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  placeholder="Official circular or network tariff reference"
                  value={formData.notes || ''}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>
            </div>

            {/* LIVE TARIFF SIMULATOR PREVIEW */}
            <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-semibold text-slate-800 uppercase tracking-wide">
                  Live Rule Simulator
                </span>
                <span className="text-[10px] text-orange-600 font-semibold">Realtime Math</span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-500 shrink-0">Test Amount (PKR):</span>
                <input
                  type="number"
                  value={testAmount}
                  onChange={(e) => setTestAmount(Number(e.target.value) || 0)}
                  className="h-9 px-2.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-900 w-32"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-700">
                <div className="flex justify-between">
                  <span>Calculated Fee:</span>
                  <strong className="text-orange-600">Rs {simulationResult.feeAmount.toLocaleString()}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Customer Gives / Pays:</span>
                  <strong className="text-slate-900">Rs {simulationResult.customerPays.toLocaleString()}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Customer Receives / Transferred:</span>
                  <strong className="text-slate-900">Rs {simulationResult.customerReceives.toLocaleString()}</strong>
                </div>
              </div>
            </div>

            <div className="pt-2 sticky bottom-2 z-10">
              <button
                type="submit"
                className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{viewMode === 'add' ? 'Save Fee Rule' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

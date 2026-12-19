import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { counterApiService, BackendCounter, CounterPayload } from '../../services/counter/counterApiService';
import { userMockService, ManagedUserRecord } from '../../services/user/userMockService';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Layers,
  Plus,
  Search,
  Building2,
  UserCheck,
  ArrowLeft,
  Edit2,
  PowerOff,
  Power,
  CheckCircle2,
  AlertCircle,
  Clock,
  Lock,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';

export const CountersScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const { branches, currentBranch, currentBranchId } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [counters, setCounters] = useState<BackendCounter[]>([]);
  const [cashiersList, setCashiersList] = useState<ManagedUserRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'add' | 'edit'>('list');
  const [selectedCounterId, setSelectedCounterId] = useState<string | null>(null);

  const [formData, setFormData] = useState<CounterPayload & { status: 'ACTIVE' | 'INACTIVE'; notes: string }>({
    name: '',
    code: '',
    branchId: session?.assignedBranch || branches[0]?.id || '',
    assignedCashierId: '',
    status: 'ACTIVE',
    notes: '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  const scopeBranchId = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';

  const refreshCounters = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [counterRes, users] = await Promise.all([
        counterApiService.listCounters({ branchId: scopeBranchId || undefined }),
        userMockService.refreshUsers().catch(() => userMockService.getUsers(session?.user.role || 'ADMIN', session?.assignedBranch)),
      ]);
      setCounters(counterRes.counters || []);
      setCashiersList(users || []);
    } catch (err: any) {
      setCounters([]);
      setLoadError(err?.message || 'Failed to load counters from server.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshCounters();
  }, [scopeBranchId, session?.user.id]);

  const branchCashiers = useMemo(() => {
    return cashiersList.filter(
      (u) =>
        u.role === 'SALES' &&
        u.status === 'ACTIVE' &&
        (!formData.branchId || u.assignedBranchId === formData.branchId)
    );
  }, [cashiersList, formData.branchId]);

  const filteredCounters = useMemo(() => {
    return counters.filter((c) => {
      return (
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.branchName || '').toLowerCase().includes(searchQuery.toLowerCase())
      );
    });
  }, [counters, searchQuery]);

  const handleOpenAdd = () => {
    const targetBranch = isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : branches[0]?.id || ''
      : session?.assignedBranch || '';
    setFormData({
      name: '',
      code: '',
      branchId: targetBranch,
      assignedCashierId: '',
      status: 'ACTIVE',
      notes: '',
    });
    setFormError(null);
    setViewMode('add');
  };

  const handleOpenEdit = (counter: BackendCounter) => {
    setSelectedCounterId(counter.id);
    setFormData({
      name: counter.name,
      code: counter.code,
      branchId: counter.branchId,
      assignedCashierId: counter.assignedCashierId || '',
      status: counter.status,
      notes: counter.notes || '',
    });
    setFormError(null);
    setViewMode('edit');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setIsSubmitting(true);

    const payload: CounterPayload = {
      name: formData.name.trim(),
      code: formData.code.trim().toUpperCase(),
      branchId: formData.branchId,
      assignedCashierId: formData.assignedCashierId?.trim() || null,
      status: formData.status,
      notes: formData.notes?.trim() || null,
    };

    try {
      if (viewMode === 'add') {
        await counterApiService.createCounter(payload);
        toast.success('Counter created successfully.');
      } else if (viewMode === 'edit' && selectedCounterId) {
        await counterApiService.updateCounter(selectedCounterId, payload);
        toast.success('Counter updated successfully.');
      }
      await refreshCounters();
      setViewMode('list');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save counter.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (counter: BackendCounter) => {
    const nextStatus = counter.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await counterApiService.updateCounter(counter.id, { status: nextStatus });
      toast.success(`Counter ${nextStatus === 'ACTIVE' ? 'activated' : 'deactivated'}.`);
      await refreshCounters();
    } catch (err: any) {
      toast.error(err?.message || 'Could not change counter status.');
    }
  };

  return (
    <div className="space-y-4">
      {viewMode === 'list' ? (
        <div className="space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 leading-tight">Counter Management</h2>
              <p className="text-xs text-slate-500">
                {isSuperAdmin ? 'Registers and till desks across branches' : `Counter registers for ${currentBranch?.name || 'Selected Branch'}`}
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenAdd}
              className="h-10 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Add Counter</span>
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Search className="h-4 w-4" />
            </div>
            <input
              type="text"
              placeholder="Search counter name, code, or branch..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
            />
          </div>

          {/* Counters List */}
          {isLoading ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-500">
              Loading counters...
            </div>
          ) : loadError ? (
            <div className="p-6 rounded-xl bg-rose-50 border border-rose-200 text-center space-y-2">
              <p className="text-xs font-medium text-rose-700">{loadError}</p>
              <button
                type="button"
                onClick={refreshCounters}
                className="px-3 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-700 text-xs font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : filteredCounters.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <Layers className="h-8 w-8 text-slate-300 mb-2" />
              <h4 className="text-xs font-semibold text-slate-800">No counters found</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">Click Add Counter to create a register desk.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredCounters.map((counter) => (
                <div
                  key={counter.id}
                  className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center font-semibold text-xs shrink-0">
                        <Layers className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 leading-tight">
                          {counter.name}
                        </h3>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500 flex-wrap">
                          <span className="font-mono font-semibold text-slate-700">{counter.code}</span>
                          <span>·</span>
                          <span>Branch: {counter.branchName}</span>
                          {counter.assignedCashierName && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                                <UserCheck className="h-3 w-3 text-emerald-600" />
                                Cashier: {counter.assignedCashierName}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <StatusBadge status={counter.status} size="sm" />
                  </div>

                  {counter.notes && (
                    <p className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded-lg border border-slate-100">
                      {counter.notes}
                    </p>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">
                      Created: {counter.createdAt ? String(counter.createdAt).split('T')[0] : ''}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(counter)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Edit2 className="h-3 w-3" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleStatus(counter)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors',
                          counter.status === 'ACTIVE'
                            ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        )}
                      >
                        {counter.status === 'ACTIVE' ? (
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
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* FORM: ADD OR EDIT COUNTER */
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
                {viewMode === 'add' ? 'Add Terminal Counter' : 'Edit Counter'}
              </h2>
              <p className="text-xs text-slate-500">
                {viewMode === 'add' ? 'Configure a register desk or mobile till' : `Editing ${formData.name}`}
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

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Counter Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Counter 3 (SIM Activations)"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Counter Code <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CTR-3"
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Branch Assignment
                </label>
                {isSuperAdmin ? (
                  <select
                    value={formData.branchId}
                    onChange={(e) => setFormData({ ...formData, branchId: e.target.value })}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 font-semibold flex items-center justify-between">
                    <span>{currentBranch?.name || 'Selected Branch'}</span>
                    <Lock className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Assigned Cashier (Optional)
                </label>
                <select
                  value={formData.assignedCashierId || ''}
                  onChange={(e) => {
                    const chosen = branchCashiers.find((u) => u.id === e.target.value);
                    setFormData({
                      ...formData,
                      assignedCashierId: chosen?.id || '',
                    });
                  }}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                >
                  <option value="">Unassigned</option>
                  {branchCashiers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Operational Status
                </label>
                <select
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as 'ACTIVE' | 'INACTIVE' })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Hardware terminal specs or desk location"
                  value={formData.notes || ''}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>
            </div>

            <div className="pt-2 sticky bottom-2 z-10">
              <button
                type="submit"
                className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{viewMode === 'add' ? 'Create Counter' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

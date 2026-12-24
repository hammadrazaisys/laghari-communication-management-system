import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { Branch } from '../../types/branch';
import { branchMockService, BranchFormData } from '../../services/branch/branchMockService';
import { StatusBadge } from '../../components/ui/status-badge';
import { CurrencyText } from '../../components/ui/currency-text';
import { RequireRole } from '../../components/auth/auth-guard';
import {
  Building2,
  Plus,
  Search,
  MapPin,
  Phone,
  Calendar,
  Users,
  TrendingUp,
  ArrowLeft,
  Edit2,
  PowerOff,
  Power,
  CheckCircle2,
  AlertCircle,
  FileText,
  Clock,
  ChevronRight,
  Shield,
  Layers,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';

export const BranchesScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const [branches, setBranches] = useState<Branch[]>(() => branchMockService.getBranches());
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Subview state: 'list' | 'detail' | 'add' | 'edit'
  const [viewMode, setViewMode] = useState<'list' | 'detail' | 'add' | 'edit'>('list');
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);

  // Form state
  const [formData, setFormData] = useState<BranchFormData>({
    name: '',
    code: '',
    phone: '',
    address: '',
    city: '',
    openingDate: new Date().toISOString().split('T')[0],
    defaultCounterName: 'Counter 1',
    notes: '',
    status: 'ACTIVE',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadBranches = () => {
    setIsLoading(true);
    setLoadError(null);
    branchMockService
      .refreshBranches()
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : 'Unable to load branches from server.');
      })
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadBranches();
    const unsubscribe = branchMockService.subscribe(() => {
      setBranches(branchMockService.getBranches());
    });
    return unsubscribe;
  }, []);

  const filteredBranches = useMemo(() => {
    return branches.filter((b) => {
      const matchesSearch =
        b.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.city.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesStatus =
        statusFilter === 'ALL' || b.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [branches, searchQuery, statusFilter]);

  const selectedBranch = useMemo(() => {
    return branches.find((b) => b.id === selectedBranchId);
  }, [branches, selectedBranchId]);

  const handleOpenDetail = (id: string) => {
    setSelectedBranchId(id);
    setViewMode('detail');
  };

  const handleOpenAdd = () => {
    setFormData({
      name: '',
      code: '',
      phone: '',
      address: '',
      city: '',
      openingDate: new Date().toISOString().split('T')[0],
      defaultCounterName: 'Counter 1',
      notes: '',
      status: 'ACTIVE',
    });
    setFormError(null);
    setFormSuccess(null);
    setViewMode('add');
  };

  const handleOpenEdit = (branch: Branch) => {
    setFormData({
      name: branch.name,
      code: branch.code,
      phone: branch.phone || '',
      address: branch.address || '',
      city: branch.city,
      openingDate: branch.openingDate || new Date().toISOString().split('T')[0],
      defaultCounterName: branch.defaultCounterName || 'Counter 1',
      notes: branch.notes || '',
      status: branch.status,
    });
    setFormError(null);
    setFormSuccess(null);
    setViewMode('edit');
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (viewMode === 'add') {
      const res = await branchMockService.addBranchAsync(formData);
      if (!res.success) {
        setFormError(res.error || 'Failed to create branch.');
        return;
      }
      setSelectedBranchId(res.branch?.id || null);
      setViewMode('detail');
    } else if (viewMode === 'edit' && selectedBranchId) {
      const res = await branchMockService.updateBranchAsync(selectedBranchId, formData);
      if (!res.success) {
        setFormError(res.error || 'Failed to update branch.');
        return;
      }
      setViewMode('detail');
    }
  };

  const handleToggleStatus = async (id: string, currentStatus: 'ACTIVE' | 'INACTIVE') => {
    const nextStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const res = await branchMockService.updateBranchAsync(id, { status: nextStatus });
    if (!res.success) {
      toast.error(res.error || `Failed to ${nextStatus === 'INACTIVE' ? 'deactivate' : 'reactivate'} branch.`);
    }
  };

  return (
    <RequireRole allowedRoles={['SUPER_ADMIN']}>
      <div className="space-y-4">
        {/* SUBVIEW 1: BRANCH LIST */}
        {viewMode === 'list' && (
          <div className="space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 leading-tight">Branches</h2>
                <p className="text-xs text-slate-500">Manage company branches and locations</p>
              </div>

              <button
                type="button"
                onClick={handleOpenAdd}
                className="h-10 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Add Branch</span>
              </button>
            </div>

            {/* Search Bar */}
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Search className="h-4 w-4" />
              </div>
              <input
                type="text"
                placeholder="Search branch name, code, or city..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
              />
            </div>

            {/* Status Filter Chips */}
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setStatusFilter(filter)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer select-none',
                    statusFilter === filter
                      ? 'bg-orange-500 text-white shadow-2xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  )}
                >
                  {filter === 'ALL' ? 'All Branches' : filter}
                </button>
              ))}
            </div>

            {/* Branch Cards List */}
            {loadError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{loadError}</span>
                </span>
                <button
                  type="button"
                  onClick={loadBranches}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold text-[11px] cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {isLoading && filteredBranches.length === 0 ? (
              <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-500">
                Loading branches from server...
              </div>
            ) : filteredBranches.length === 0 && !loadError ? (
              <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
                <Building2 className="h-8 w-8 text-slate-300 mb-2" />
                <h4 className="text-xs font-semibold text-slate-800">No branches match your filter</h4>
                <p className="text-[11px] text-slate-500 mt-0.5">Try adjusting your search query or status filter.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredBranches.map((branch) => (
                  <div
                    key={branch.id}
                    onClick={() => handleOpenDetail(branch.id)}
                    className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:bg-slate-50 transition-all cursor-pointer space-y-3 select-none"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-10 w-10 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center font-semibold text-sm shrink-0">
                          <Building2 className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-sm font-semibold text-slate-900 leading-tight">
                              {branch.name}
                            </h3>
                            {branch.isMain && (
                              <span className="text-[10px] bg-slate-100 text-slate-700 font-semibold px-1.5 py-0.2 rounded font-mono">
                                HQ
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                            <span className="font-mono text-slate-700 font-semibold">{branch.code}</span>
                            <span>·</span>
                            <span>{branch.city}</span>
                          </div>
                        </div>
                      </div>

                      <StatusBadge status={branch.status} size="sm" />
                    </div>

                    {/* Secondary metadata */}
                    <div className="pt-2 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-400 block text-[10px]">Admin</span>
                        <span className="font-semibold text-slate-700 truncate block">
                          {branch.assignedAdminName || 'None'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Staff</span>
                        <span className="font-semibold text-slate-700 block">
                          {branch.usersCount || 0} users
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-400 block text-[10px]">Today Sales</span>
                        <CurrencyText amount={branch.todaySales || 0} size="sm" className="font-semibold text-slate-900" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUBVIEW 2: BRANCH DETAIL */}
        {viewMode === 'detail' && selectedBranch && (
          <div className="space-y-4">
            {/* Top Navigation */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 active:scale-95 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-slate-100"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>All Branches</span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(selectedBranch)}
                  className="h-9 px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 active:scale-95 text-slate-700 font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>

                {!selectedBranch.isMain && (
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(selectedBranch.id, selectedBranch.status)}
                    className={cn(
                      'h-9 px-3 rounded-xl font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all active:scale-95',
                      selectedBranch.status === 'ACTIVE'
                        ? 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
                        : 'bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    )}
                  >
                    {selectedBranch.status === 'ACTIVE' ? (
                      <>
                        <PowerOff className="h-3.5 w-3.5" />
                        <span>Deactivate</span>
                      </>
                    ) : (
                      <>
                        <Power className="h-3.5 w-3.5" />
                        <span>Reactivate</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Branch Header Card */}
            <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center font-semibold text-base shrink-0">
                    <Building2 className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 leading-tight">
                      {selectedBranch.name}
                    </h3>
                    <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                      <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-800 font-semibold">
                        Code: {selectedBranch.code}
                      </span>
                      <span>·</span>
                      <span>{selectedBranch.city}</span>
                    </div>
                  </div>
                </div>

                <StatusBadge status={selectedBranch.status} size="md" />
              </div>

              {/* Meta Grid */}
              <div className="pt-3 border-t border-slate-100 space-y-2.5 text-xs">
                <div className="flex items-start gap-2.5 text-slate-600">
                  <MapPin className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                  <span>{selectedBranch.address || 'No street address specified'}</span>
                </div>
                <div className="flex items-center gap-2.5 text-slate-600">
                  <Phone className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>{selectedBranch.phone || 'No phone entered'}</span>
                </div>
                <div className="flex items-center gap-2.5 text-slate-600">
                  <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>Opened on: {selectedBranch.openingDate || '2023-01-01'}</span>
                </div>
                <div className="flex items-center gap-2.5 text-slate-600">
                  <Layers className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>Default Counter: {selectedBranch.defaultCounterName || 'Counter 1'}</span>
                </div>
              </div>

              {selectedBranch.notes && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800 block mb-0.5">Notes</span>
                  <p>{selectedBranch.notes}</p>
                </div>
              )}
            </div>

            {/* Operational Summary */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs">
                <span className="text-slate-400 block text-[11px]">Assigned Administrator</span>
                <p className="font-semibold text-slate-900 mt-1">{selectedBranch.assignedAdminName || 'None'}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Branch governance</p>
              </div>

              <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs">
                <span className="text-slate-400 block text-[11px]">Staff Count</span>
                <p className="font-semibold text-slate-900 mt-1">{selectedBranch.usersCount || 0} active users</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Terminals authorized</p>
              </div>
            </div>
          </div>
        )}

        {/* SUBVIEW 3 & 4: ADD / EDIT BRANCH FORM */}
        {(viewMode === 'add' || viewMode === 'edit') && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode(selectedBranchId ? 'detail' : 'list')}
                className="p-1.5 -ml-1 text-slate-600 hover:text-slate-900 active:bg-slate-100 rounded-lg cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div>
                <h2 className="text-lg font-semibold text-slate-900 leading-tight">
                  {viewMode === 'add' ? 'Add New Branch' : 'Edit Branch'}
                </h2>
                <p className="text-xs text-slate-500">
                  {viewMode === 'add' ? 'Configure a new company location' : `Updating ${formData.name}`}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-3.5">
              <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
                {formError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Branch Name */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Branch Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Faisalabad Mall Branch"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>

                {/* Branch Code */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Branch Code <span className="text-red-500">*</span> (Unique)
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. FSD-01"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>

                {/* City */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    City <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Faisalabad"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>

                {/* Phone */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="tel"
                    placeholder="e.g. +92 300 0000000"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>

                {/* Address */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Physical Address
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Shop number, plaza, street..."
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 resize-none"
                  />
                </div>

                {/* Opening Date */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Opening Date
                  </label>
                  <input
                    type="date"
                    value={formData.openingDate}
                    onChange={(e) => setFormData({ ...formData, openingDate: e.target.value })}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>

                {/* Status Selection */}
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

                {/* Notes */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Branch Notes (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Operational remarks or transit notes"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              </div>

              {/* Sticky Bottom Save Action */}
              <div className="pt-2 sticky bottom-2 z-10">
                <button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{viewMode === 'add' ? 'Create Branch' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </RequireRole>
  );
};

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { shiftApiService } from '../../services/shift/shiftApiService';
import { salesApiService } from '../../services/sales/salesApiService';
import { counterApiService } from '../../services/counter/counterApiService';
import { ShiftRecord } from '../../services/shift/shiftMockService';
import { userMockService } from '../../services/user/userMockService';
import { Badge } from '../../components/ui/badge';
import { useToast } from '../../components/ui/toast';
import { Clock, Plus, Building2, Users, ArrowLeft, AlertCircle } from 'lucide-react';
import { cn } from '../../utils/cn';

export const ShiftsScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const { branches, currentBranch, currentBranchId } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const scopedBranchId = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';

  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [viewMode, setViewMode] = useState<'list' | 'add'>('list');

  // Add Shift Form
  const [shiftName, setShiftName] = useState('Day Shift');
  const [branchId, setBranchId] = useState(() =>
    isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : branches[0]?.id || ''
      : session?.assignedBranch || ''
  );
  const [startTimeLabel, setStartTimeLabel] = useState('12:00 AM');
  const [endTimeLabel, setEndTimeLabel] = useState('12:00 PM');
  const [assignedUserId, setAssignedUserId] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'CLOSED'>('ACTIVE');
  const [formError, setFormError] = useState<string | null>(null);

  const refreshShifts = async () => {
    try {
      const res = await shiftApiService.listShifts({ branchId: scopedBranchId && scopedBranchId !== 'ALL' ? scopedBranchId : undefined });
      setShifts(
        (res.shifts || []).map((s: any) => {
          const openCash = Number(s.openingCash || 0);
          return {
            id: s.id,
            shiftName: s.shiftNo || s.counterName || 'Shift',
            userId: s.userId,
            userName: s.userId,
            branchId: s.branchId,
            branchName: s.branch?.name || s.branchId,
            counterId: s.counterId || '',
            counterName: s.counter?.name || s.counterName || 'Counter',
            startedAt: s.openedAt || new Date().toISOString(),
            openedAt: s.openedAt || new Date().toISOString(),
            closedAt: s.closedAt || undefined,
            status: s.status,
            openingBalances: { cash: openCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
            expectedBalances: { cash: openCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
          } as ShiftRecord;
        })
      );
    } catch {
      setShifts([]);
    }
  };

  useEffect(() => {
    refreshShifts();
    userMockService.refreshUsers().catch(() => {});
  }, [scopedBranchId]);

  const branchSalesUsers = useMemo(() => {
    const allUsers = userMockService.getUsers(
      session?.user.role || 'ADMIN',
      session?.assignedBranch || null
    );
    return allUsers.filter(
      (u) =>
        u.role === 'SALES' &&
        u.status === 'ACTIVE' &&
        (!branchId || u.assignedBranchId === branchId)
    );
  }, [session, branchId]);

  const handleOpenAdd = () => {
    const defaultBranch = isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : branches[0]?.id || ''
      : session?.assignedBranch || '';
    setShiftName('Day Shift');
    setBranchId(defaultBranch);
    setStartTimeLabel('12:00 AM');
    setEndTimeLabel('12:00 PM');
    setAssignedUserId('');
    setStatus('ACTIVE');
    setFormError(null);
    setViewMode('add');
  };

  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!shiftName.trim()) {
      setFormError('Shift Name is required.');
      return;
    }
    if (!branchId || branchId === 'ALL') {
      setFormError('Please select a concrete branch.');
      return;
    }

    try {
      const ctrRes = await counterApiService.listCounters({ branchId, status: 'ACTIVE' });
      const targetCounter = (ctrRes.counters || [])[0];
      if (!targetCounter) {
        setFormError('No active Counter exists in this branch yet. Add Counter 1 first.');
        return;
      }
      await salesApiService.startShift({
        branchId,
        counterId: targetCounter.id,
        counterName: targetCounter.name,
        openingCash: 0,
      });
      toast.success(`Shift "${shiftName.trim()}" started and saved to database.`);
      await refreshShifts();
      setViewMode('list');
    } catch (err: any) {
      setFormError(err?.message || 'Could not create shift.');
    }
  };

  const handleToggleStatus = (_shiftId: string) => {
    toast.info('Close an active shift through Shift Reconciliation to maintain cash integrity.');
  };

  if (viewMode === 'add') {
    return (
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
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">Add Shift</h2>
            <p className="text-xs text-slate-500">Configure a branch operational shift schedule</p>
          </div>
        </div>

        <form onSubmit={handleSaveShift} className="space-y-3.5">
          <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Shift Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Day Shift"
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Branch <span className="text-rose-500">*</span>
              </label>
              {isSuperAdmin ? (
                <select
                  value={branchId}
                  onChange={(e) => {
                    setBranchId(e.target.value);
                    setAssignedUserId('');
                  }}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                >
                  <option value="">Select Branch</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center text-xs text-slate-700 font-medium">
                  {currentBranch?.name || 'Assigned Branch'}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Start Time <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="12:00 AM"
                  value={startTimeLabel}
                  onChange={(e) => setStartTimeLabel(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  End Time <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="12:00 PM"
                  value={endTimeLabel}
                  onChange={(e) => setEndTimeLabel(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Assigned Users (Cashier)
              </label>
              <select
                value={assignedUserId}
                onChange={(e) => setAssignedUserId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              >
                <option value="">Auto-assign active branch Cashier</option>
                {branchSalesUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'CLOSED')}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              >
                <option value="ACTIVE">Active</option>
                <option value="CLOSED">Inactive</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shadow-xs cursor-pointer"
          >
            Save Shift
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Shifts</h2>
          <p className="text-xs text-slate-500">
            {isSuperAdmin
              ? 'Branch shift schedules and cashier assignments'
              : `Shift schedule for ${currentBranch?.name || 'Assigned Branch'}`}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="h-10 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add Shift</span>
        </button>
      </div>

      {shifts.length === 0 ? (
        <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
          <Clock className="h-8 w-8 text-slate-300 mb-2" />
          <h4 className="text-xs font-semibold text-slate-800">No shifts configured</h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Tap Add Shift to configure Day Shift for this branch.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {shifts.map((shift) => {
            const isActive = shift.status === 'ACTIVE';
            const assignedCount = shift.assignedUserIds?.length || (shift.userId ? 1 : 0);
            const displayTitle = shift.shiftName || 'Day Shift';
            const timeWindow =
              shift.startTimeLabel && shift.endTimeLabel
                ? `${shift.startTimeLabel} - ${shift.endTimeLabel}`
                : '12:00 AM - 12:00 PM';

            return (
              <div
                key={shift.id}
                className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center shrink-0">
                      <Clock className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 leading-tight truncate">
                        {displayTitle}
                      </h3>
                      <p className="text-xs text-slate-600 font-medium mt-0.5">{timeWindow}</p>
                    </div>
                  </div>

                  <Badge variant={isActive ? 'success' : 'default'} size="sm">
                    {isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5 text-slate-400" />
                      <span>Branch: {shift.branchName}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        Assigned Users: {assignedCount}
                        {shift.userName ? ` (${shift.userName})` : ''}
                      </span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleStatus(shift.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer shrink-0',
                      isActive
                        ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    )}
                  >
                    {isActive ? 'Set Inactive' : 'Activate'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

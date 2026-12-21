import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import {
  userMockService,
  ManagedUserRecord,
  UserFormData,
} from '../../services/user/userMockService';
import {
  permissionMockService,
  PERMISSION_GROUPS,
} from '../../services/permission/permissionMockService';
import { StatusBadge } from '../../components/ui/status-badge';
import { RoleBadge } from '../../components/branding/role-badge';
import { Permission, UserRole } from '../../types/auth';
import { useToast } from '../../components/ui/toast';
import {
  Users,
  Plus,
  Search,
  User as UserIcon,
  Phone,
  Mail,
  Building2,
  Calendar,
  Clock,
  ArrowLeft,
  Edit2,
  KeyRound,
  PowerOff,
  Power,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Check,
  ChevronRight,
  Lock,
  Copy,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export const UsersScreen: React.FC = () => {
  const { session } = useAuth();
  const { branches, currentBranch } = useBranch();
  const toast = useToast();

  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const isAdmin = session?.user.role === 'ADMIN';

  // Subviews: 'list' | 'detail' | 'add' | 'edit'
  const [viewMode, setViewMode] = useState<'list' | 'detail' | 'add' | 'edit'>('list');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  // Users data from service
  const [userList, setUserList] = useState<ManagedUserRecord[]>(() =>
    userMockService.getUsers(session?.user.role || 'ADMIN', session?.assignedBranch)
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ADMIN' | 'SALES'>('ALL');

  // Form State
  const [formData, setFormData] = useState<UserFormData>({
    fullName: '',
    username: '',
    phone: '',
    email: '',
    password: '',
    role: isAdmin ? 'SALES' : 'SALES',
    assignedBranchId: session?.assignedBranch || branches[0]?.id || '',
    status: 'ACTIVE',
    permissions: permissionMockService.getDefaultPermissionsForRole('SALES'),
    notes: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [tempPasswordNotice, setTempPasswordNotice] = useState<string | null>(null);
  const [copiedTempPassword, setCopiedTempPassword] = useState(false);

  useEffect(() => {
    userMockService.refreshUsers().catch(() => {});
    const unsubscribe = userMockService.subscribe(() => {
      setUserList(userMockService.getUsers(session?.user.role || 'ADMIN', session?.assignedBranch));
    });
    return unsubscribe;
  }, [session]);

  // Branch Name mapping helper
  const branchNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    branches.forEach((b) => {
      map[b.id] = b.name;
    });
    return map;
  }, [branches]);

  // Filtered users list
  const filteredUsers = useMemo(() => {
    return userList.filter((u) => {
      // Search by name, username, phone
      const matchesSearch =
        u.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.phone.includes(searchQuery);

      // Role filter for Super Admin (Admin only sees Sales anyway)
      const matchesRole =
        roleFilter === 'ALL' || u.role === roleFilter;

      return matchesSearch && matchesRole;
    });
  }, [userList, searchQuery, roleFilter]);

  const selectedUser = useMemo(() => {
    return userList.find((u) => u.id === selectedUserId);
  }, [userList, selectedUserId]);

  const handleOpenDetail = (id: string) => {
    setSelectedUserId(id);
    setViewMode('detail');
  };

  const handleOpenAdd = () => {
    const defaultBranch = isAdmin
      ? session?.assignedBranch || ''
      : currentBranch && currentBranch.status === 'ACTIVE'
      ? currentBranch.id
      : '';
    setFormData({
      fullName: '',
      username: '',
      phone: '',
      email: '',
      password: '',
      role: 'SALES',
      assignedBranchId: defaultBranch,
      status: 'ACTIVE',
      permissions: permissionMockService.getDefaultPermissionsForRole('SALES'),
      notes: '',
    });
    setFormError(null);
    setConfirmPassword('');
    setTempPasswordNotice(null);
    setViewMode('add');
  };

  const handleOpenEdit = (user: ManagedUserRecord) => {
    setFormData({
      fullName: user.fullName,
      username: user.username,
      phone: user.phone,
      email: user.email || '',
      role: user.role === 'ADMIN' ? 'ADMIN' : 'SALES',
      assignedBranchId: user.assignedBranchId || '',
      status: user.status,
      permissions: [...user.permissions],
      notes: user.notes || '',
    });
    setFormError(null);
    setTempPasswordNotice(null);
    setViewMode('edit');
  };

  const handleTogglePermission = (code: Permission) => {
    setFormData((prev) => {
      const has = prev.permissions.includes(code);
      const updated = has
        ? prev.permissions.filter((p) => p !== code)
        : [...prev.permissions, code];
      return { ...prev, permissions: updated };
    });
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (viewMode === 'add') {
      const pwd = (formData.password || '').trim();
      if (!pwd) {
        setFormError('Password is required when creating a new user.');
        return;
      }
      if (pwd.length < 8) {
        setFormError('Password must be at least 8 characters long.');
        return;
      }
      if (pwd !== confirmPassword.trim()) {
        setFormError('Password and Confirm Password do not match.');
        return;
      }
      const res = await userMockService.addUserAsync({ ...formData, password: pwd });
      if (!res.success) {
        setFormError(res.error || 'Failed to create user.');
        return;
      }
      setSelectedUserId(res.user?.id || null);
      setViewMode('detail');
    } else if (viewMode === 'edit' && selectedUserId) {
      const res = await userMockService.updateUserAsync(selectedUserId, formData);
      if (!res.success) {
        setFormError(res.error || 'Failed to update user.');
        return;
      }
      setViewMode('detail');
    }
  };

  const handleToggleStatus = async (id: string) => {
    const res = await userMockService.toggleUserStatusAsync(id);
    if (!res.success) {
      toast.error(res.error || 'Could not change status.');
    }
  };

  const handleResetPassword = async (id: string) => {
    const res = await userMockService.resetPasswordAsync(id);
    if (!res.success) {
      toast.error(res.error || 'Could not reset password.');
      return;
    }
    if (res.success && res.tempPassword) {
      setTempPasswordNotice(res.tempPassword);
      setCopiedTempPassword(false);
    }
  };

  const handleCopyTempPassword = async () => {
    if (!tempPasswordNotice) return;
    try {
      if (!navigator?.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(tempPasswordNotice);
      setCopiedTempPassword(true);
      toast.success('Temporary password copied.');
      window.setTimeout(() => setCopiedTempPassword(false), 2500);
    } catch {
      toast.error('Could not copy automatically. Please select and copy the password manually.');
    }
  };

  return (
    <div className="space-y-4">
      {/* SUBVIEW 1: USERS LIST */}
      {viewMode === 'list' && (
        <div className="space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 leading-tight">Users & Permissions</h2>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? 'System-wide staff accounts and capability roles'
                  : `Counter staff accounts for ${currentBranch?.name || 'Selected Branch'}`}
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenAdd}
              className="h-10 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>{isAdmin ? 'Add Sales Staff' : 'Add User'}</span>
            </button>
          </div>

          {/* Search Field */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Search className="h-4 w-4" />
            </div>
            <input
              type="text"
              placeholder="Search user by name, username, or phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
            />
          </div>

          {/* Role Filter Chips (Super Admin only - Admin is strictly locked to Sales Staff) */}
          {isSuperAdmin ? (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {(['ALL', 'ADMIN', 'SALES'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setRoleFilter(filter)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer select-none',
                    roleFilter === filter
                      ? 'bg-orange-500 text-white shadow-2xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  )}
                >
                  {filter === 'ALL' ? 'All Roles' : filter === 'ADMIN' ? 'Branch Admins' : 'Sales Staff'}
                </button>
              ))}
            </div>
          ) : (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs text-slate-900">
              <span className="font-semibold">Showing Sales Staff in {currentBranch?.name || 'Selected Branch'}</span>
              <span className="text-[10px] bg-slate-100 text-slate-800 font-semibold px-2 py-0.5 rounded">
                Branch Scope
              </span>
            </div>
          )}

          {/* Users List */}
          {filteredUsers.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <Users className="h-8 w-8 text-slate-300 mb-2" />
              <h4 className="text-xs font-semibold text-slate-800">No users match your criteria</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">Try searching with a different term.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredUsers.map((user) => (
                <div
                  key={user.id}
                  onClick={() => handleOpenDetail(user.id)}
                  className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:bg-slate-50 transition-all cursor-pointer space-y-2.5 select-none"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-orange-500 text-white flex items-center justify-center font-semibold text-xs shadow-xs shrink-0">
                        {user.fullName.substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-sm font-semibold text-slate-900 leading-tight">
                            {user.fullName}
                          </h3>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                          <span className="font-mono text-slate-700">@{user.username}</span>
                          <span>·</span>
                          <span>{user.phone}</span>
                        </div>
                      </div>
                    </div>

                    <StatusBadge status={user.status} size="sm" />
                  </div>

                  {/* Branch and Role footer */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 text-slate-600">
                      <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="truncate max-w-[150px]">{user.assignedBranchName}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <RoleBadge role={user.role} size="sm" />
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBVIEW 2: USER DETAIL */}
      {viewMode === 'detail' && selectedUser && (
        <div className="space-y-4">
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setTempPasswordNotice(null);
                setViewMode('list');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 active:scale-95 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Users</span>
            </button>

            {/* Actions: Edit & Deactivate */}
            {(isSuperAdmin || (isAdmin && selectedUser.role === 'SALES')) && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(selectedUser)}
                  className="h-9 px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 active:scale-95 text-slate-700 font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>

                {selectedUser.role !== 'SUPER_ADMIN' && (
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(selectedUser.id)}
                    className={cn(
                      'h-9 px-3 rounded-xl font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all active:scale-95',
                      selectedUser.status === 'ACTIVE'
                        ? 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
                        : 'bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    )}
                  >
                    {selectedUser.status === 'ACTIVE' ? (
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
            )}
          </div>

          {tempPasswordNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
              <div className="flex items-start gap-2 min-w-0">
                <KeyRound className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-semibold">Password Reset Successful</p>
                  <p className="mt-0.5 break-all">
                    Temporary Password generated:{' '}
                    <span className="font-mono font-semibold text-emerald-950 select-all">
                      {tempPasswordNotice}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyTempPassword}
                aria-label="Copy temporary password"
                title="Copy temporary password"
                className="h-9 px-3 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 active:scale-95 text-emerald-800 font-semibold text-xs inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer shrink-0 transition-all"
              >
                {copiedTempPassword ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Copy Password</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* User Profile Card */}
          <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-xl bg-orange-500 text-white flex items-center justify-center font-semibold text-base shadow-xs shrink-0">
                  {selectedUser.fullName.substring(0, 2).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 leading-tight">
                    {selectedUser.fullName}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <RoleBadge role={selectedUser.role} size="sm" />
                    <span className="text-xs text-slate-500 font-mono">@{selectedUser.username}</span>
                  </div>
                </div>
              </div>

              <StatusBadge status={selectedUser.status} size="md" />
            </div>

            {/* Metadata Info */}
            <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
              <div className="flex items-center gap-2.5 text-slate-600">
                <Building2 className="h-4 w-4 text-slate-400 shrink-0" />
                <span>Assigned Branch: <strong>{selectedUser.assignedBranchName}</strong></span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-600">
                <Phone className="h-4 w-4 text-slate-400 shrink-0" />
                <span>Phone: <strong>{selectedUser.phone}</strong></span>
              </div>
              {selectedUser.email && (
                <div className="flex items-center gap-2.5 text-slate-600">
                  <Mail className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>Email: {selectedUser.email}</span>
                </div>
              )}
              <div className="flex items-center gap-2.5 text-slate-600">
                <Clock className="h-4 w-4 text-slate-400 shrink-0" />
                <span>Last Login: <strong>{selectedUser.lastLoginAt}</strong></span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-600">
                <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
                <span>Created Date: {selectedUser.createdAt}</span>
              </div>
            </div>

            {/* Password Reset Action */}
            {selectedUser.role !== 'SUPER_ADMIN' && (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">Security Credentials</span>
                <button
                  type="button"
                  onClick={() => handleResetPassword(selectedUser.id)}
                  className="text-xs font-semibold text-orange-600 hover:text-orange-700 active:scale-95 cursor-pointer py-1 px-2.5 rounded-lg border border-orange-200 bg-orange-50"
                >
                  Generate Temp Password
                </button>
              </div>
            )}
          </div>

          {/* Assigned Grouped Permissions View */}
          <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                Assigned Operational Permissions ({selectedUser.permissions.length})
              </h4>
              <span className="text-[10px] font-semibold text-slate-500">Granular Capabilities</span>
            </div>

            <div className="space-y-3 text-xs">
              {PERMISSION_GROUPS.map((group) => {
                const groupPermissions = group.permissions.filter((p) =>
                  selectedUser.permissions.includes(p.code)
                );
                return (
                  <div key={group.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <p className="font-semibold text-slate-800 text-[11px] mb-1.5 uppercase tracking-wide">
                      {group.title}
                    </p>
                    {groupPermissions.length === 0 ? (
                      <p className="text-[11px] text-slate-400 italic">No permissions granted in this module</p>
                    ) : (
                      <div className="grid grid-cols-1 gap-1.5">
                        {groupPermissions.map((p) => (
                          <div key={p.id} className="flex items-center gap-2 text-slate-700">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            <span className="font-medium text-[11px]">{p.label}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW 3 & 4: ADD / EDIT USER FORM */}
      {(viewMode === 'add' || viewMode === 'edit') && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode(selectedUserId ? 'detail' : 'list')}
              className="p-1.5 -ml-1 text-slate-600 hover:text-slate-900 active:bg-slate-100 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 leading-tight">
                {viewMode === 'add'
                  ? isAdmin
                    ? 'Add Sales Staff'
                    : 'Add New Staff'
                  : `Edit ${formData.fullName}`}
              </h2>
              <p className="text-xs text-slate-500">
                {viewMode === 'add'
                  ? 'Assign credentials, role and capability toggles'
                  : 'Modify staff details and permissions'}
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

              {/* Full Name */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Tariq Mehmood"
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Username */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Username <span className="text-red-500">*</span> (For Login)
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. tariq.sales"
                  value={formData.username}
                  onChange={(e) => setFormData({ ...formData, username: e.target.value.toLowerCase() })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Phone */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Contact Phone <span className="text-red-500">*</span>
                </label>
                <input
                  type="tel"
                  required
                  placeholder="e.g. +92 300 1234567"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Email */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Email Address (Optional)
                </label>
                <input
                  type="email"
                  placeholder="e.g. tariq@laghari.comm"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Password & Confirm Password (Create mode only) */}
              {viewMode === 'add' && (
                <>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      Password <span className="text-red-500">*</span> (Min 8 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Enter a strong password"
                      value={formData.password || ''}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      Confirm Password <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                    />
                  </div>
                </>
              )}

              {/* Role Selection */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Role Assignment
                </label>
                {isAdmin ? (
                  /* Admin can only add/manage Sales Staff */
                  <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 font-semibold flex items-center justify-between">
                    <span>Sales Staff</span>
                    <span className="text-[10px] text-slate-500 font-normal">Branch Locked</span>
                  </div>
                ) : (
                  /* Super Admin can choose Admin or Sales Staff */
                  <select
                    value={formData.role}
                    onChange={(e) => {
                      const newRole = e.target.value as 'ADMIN' | 'SALES';
                      setFormData({
                        ...formData,
                        role: newRole,
                        permissions: permissionMockService.getDefaultPermissionsForRole(newRole),
                      });
                    }}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                  >
                    <option value="SALES">Sales Staff</option>
                    <option value="ADMIN">Branch Admin</option>
                  </select>
                )}
              </div>

              {/* Branch Selection */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Assigned Branch <span className="text-red-500">*</span>
                </label>
                {isAdmin ? (
                  <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 font-semibold flex items-center justify-between">
                    <span>{currentBranch?.name || 'Selected Branch'}</span>
                    <Lock className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                ) : (
                  <select
                    value={formData.assignedBranchId || ''}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, assignedBranchId: e.target.value }))
                    }
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                  >
                    <option value="">Select Branch</option>
                    {branches
                      .filter((b) => b.status === 'ACTIVE' || b.id === formData.assignedBranchId)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.city}){b.status === 'INACTIVE' ? ' - Inactive' : ''}
                        </option>
                      ))}
                  </select>
                )}
              </div>

              {/* Status */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Status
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
            </div>

            {/* Granular Permission Toggles */}
            <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Permission Toggles
                </h4>
                <span className="text-[10px] text-slate-500 font-medium">Touch to Grant / Revoke</span>
              </div>

              <div className="space-y-4">
                {PERMISSION_GROUPS.map((group) => (
                  <div key={group.id} className="space-y-2">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide px-0.5">
                      {group.title}
                    </p>
                    <div className="space-y-1.5">
                      {group.permissions.map((p) => {
                        const isGranted = formData.permissions.includes(p.code);
                        return (
                          <div
                            key={p.id}
                            onClick={() => handleTogglePermission(p.code)}
                            className={cn(
                              'p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-colors select-none',
                              isGranted
                                ? 'bg-orange-50/70 border-orange-300 text-orange-950 font-semibold'
                                : 'bg-slate-50/70 border-slate-200 text-slate-600'
                            )}
                          >
                            <div className="pr-3">
                              <p className="text-xs">{p.label}</p>
                              <p className="text-[10px] text-slate-400 font-normal">{p.description}</p>
                            </div>
                            <div
                              className={cn(
                                'h-5 w-5 rounded-md flex items-center justify-center shrink-0 transition-colors',
                                isGranted ? 'bg-orange-500 text-white' : 'border border-slate-300 bg-white'
                              )}
                            >
                              {isGranted && <Check className="h-3.5 w-3.5" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Sticky Save Action */}
            <div className="pt-2 sticky bottom-2 z-10">
              <button
                type="submit"
                className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{viewMode === 'add' ? 'Create User Account' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

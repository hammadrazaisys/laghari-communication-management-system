import React, { useState } from 'react';
import {
  User,
  Building2,
  Shield,
  Phone,
  Mail,
  Calendar,
  Clock,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Edit2,
  X,
  Save,
} from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { apiRequest } from '../../services/api/apiClient';
import { RoleBadge } from '../../components/branding/role-badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { FormField } from '../../components/ui/form-field';

export interface MyProfileScreenProps {
  onBack: () => void;
  portalType: 'MANAGEMENT' | 'SALES';
}

export const MyProfileScreen: React.FC<MyProfileScreenProps> = ({ onBack }) => {
  const { session } = useAuth();
  const { branches } = useBranch();
  const user = session?.user;

  // Editable safe fields
  const [isEditing, setIsEditing] = useState(false);
  const [displayName, setDisplayName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState('');
  const [email] = useState(
    user?.username?.includes('@') ? user.username : `${user?.username || 'user'}`
  );
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  if (!user) return null;

  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const branchName = isSuperAdmin
    ? 'All Branches / Company Wide'
    : branches.find((b) => b.id === session?.assignedBranch)?.name || session?.assignedBranch || 'Unassigned Branch';

  // Deterministic initials
  const initials = user.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join('') || 'LC';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      setSaveError('Display Full Name must be at least 2 characters.');
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    try {
      const res = await apiRequest<{ success: boolean; user: any }>('/users/me/profile', {
        method: 'PATCH',
        body: {
          fullName: trimmedName,
          ...(phone.trim() ? { phone: phone.trim() } : {}),
        },
      });
      if (res?.user && session) {
        session.user.fullName = res.user.fullName || trimmedName;
      }
      setDisplayName(res?.user?.fullName || trimmedName);
      setIsEditing(false);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to update profile.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4 pb-12 select-none">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 -ml-1 text-slate-600 hover:text-slate-900 active:bg-slate-100 rounded-lg cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 leading-tight">My Profile</h1>
            <p className="text-[11px] text-slate-500 font-medium">Personal account & employment overview</p>
          </div>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={() => setIsEditing(true)}
          className="h-8 px-2.5 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <Edit2 className="h-3.5 w-3.5 mr-1 text-orange-600" />
          Edit Info
        </Button>
      </div>

      {/* Success Notification */}
      {savedSuccess && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs font-semibold text-emerald-800 animate-in fade-in">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>Contact details updated successfully.</span>
        </div>
      )}

      {/* Profile Card Hero */}
      <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex items-center gap-3.5">
          {/* Avatar with Initials */}
          <div className="h-14 w-14 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white font-semibold text-lg flex items-center justify-center shrink-0 shadow-xs border-2 border-white">
            {initials}
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900 leading-snug truncate">
              {displayName}
            </h2>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <RoleBadge role={user.role} size="sm" showIcon={false} />
              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50 font-semibold px-2 py-0.5 rounded-full border border-emerald-100">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Active Account
              </span>
            </div>
          </div>
        </div>

        {/* Assigned Branch Banner */}
        <div className="p-2.5 rounded-xl bg-orange-50/70 border border-orange-100/90 flex items-center gap-2 text-xs">
          <Building2 className="h-4 w-4 text-orange-600 shrink-0" />
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-orange-950 block">
              Assigned Operational Scope
            </span>
            <span className="font-semibold text-slate-800 truncate block text-[11px]">
              {branchName}
            </span>
          </div>
        </div>
      </div>

      {/* Account Details Group */}
      <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <span className="text-xs font-semibold text-slate-900">Account Information</span>
          <span className="text-[10px] text-slate-400 font-medium">Verified Credentials</span>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between py-1 border-b border-dashed border-slate-100">
            <span className="text-slate-500 flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-slate-400" />
              Username
            </span>
            <span className="font-mono font-semibold text-slate-800">@{user.username}</span>
          </div>

          <div className="flex items-center justify-between py-1 border-b border-dashed border-slate-100">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-slate-400" />
              Phone Number
            </span>
            <span className="font-mono font-semibold text-slate-800">{phone}</span>
          </div>

          <div className="flex items-center justify-between py-1 border-b border-dashed border-slate-100">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-slate-400" />
              Email Address
            </span>
            <span className="font-mono text-slate-800 text-[11px] truncate max-w-[170px]">{email && email.includes('@') ? email : 'Not available'}</span>
          </div>

          <div className="flex items-center justify-between py-1 border-b border-dashed border-slate-100">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              Member Since
            </span>
            <span className="font-medium text-slate-500">Not available</span>
          </div>

          <div className="flex items-center justify-between py-1">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              Last Sign-In
            </span>
            <span className="font-mono text-[11px] text-slate-500">Not available</span>
          </div>
        </div>
      </div>

      {/* Security Notice Card */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 text-xs text-slate-600 space-y-1.5">
        <div className="flex items-center gap-1.5 text-slate-800 font-semibold">
          <Lock className="h-3.5 w-3.5 text-orange-600" />
          <span>Security & Access Governance</span>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-500">
          User roles, branch assignments, and system permissions are strictly managed by system
          administrators under central User Management. Password resets and credentials modification
          are executed through administrative policy.
        </p>
      </div>

      {/* Edit Safe Fields Modal */}
      {isEditing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 select-none">
          <div className="bg-white rounded-xl max-w-sm w-full p-4 shadow-lg border border-slate-100 space-y-3.5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-1.5">
                <Edit2 className="h-4 w-4 text-orange-600" />
                <h3 className="text-xs font-semibold text-slate-900">Edit Personal Information</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
              <FormField label="Display Full Name">
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
              </FormField>

              <FormField label="Contact Phone">
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-9 text-xs font-mono"
                  placeholder="+92 300 1234567"
                  required
                />
              </FormField>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[10px] text-slate-500 flex items-center gap-1.5">
                <Lock className="h-3 w-3 text-slate-400 shrink-0" />
                <span>Username, role, and branch assignment are locked.</span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEditing(false)}
                  className="flex-1 h-9 text-xs font-semibold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="flex-1 h-9 text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white flex items-center justify-center gap-1"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

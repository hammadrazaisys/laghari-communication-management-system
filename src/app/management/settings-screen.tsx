import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../store/authContext';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { BusinessSettings } from '../../types/settings';
import { AppLogo } from '../../components/branding/app-logo';
import {
  Settings,
  Building2,
  Image,
  Upload,
  Trash2,
  Receipt,
  Phone,
  Mail,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Palette,
  Shield,
  FileText,
  Lock,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';

export const SettingsScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [activeTab, setActiveTab] = useState<'profile' | 'branding' | 'receipts'>('profile');
  const [settings, setSettings] = useState<BusinessSettings>(() =>
    businessSettingsService.getSettings()
  );

  const [formData, setFormData] = useState<BusinessSettings>(settings);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string | null>(settings.logoUrl);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsubscribe = businessSettingsService.subscribe((updated) => {
      setSettings(updated);
      setFormData(updated);
      setLogoPreview(updated.logoUrl);
    });
    return unsubscribe;
  }, []);

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isSuperAdmin) return;
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        toast.error('Logo image should be under 2MB.');
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        setLogoPreview(result);
        setFormData((prev) => ({ ...prev, logoUrl: result }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveLogo = () => {
    if (!isSuperAdmin) return;
    setLogoPreview(null);
    setFormData((prev) => ({ ...prev, logoUrl: null }));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      toast.error('Only Super Admin is authorized to change global business branding.');
      return;
    }

    businessSettingsService.updateSettings(formData);
    setSaveSuccess(true);
    setTimeout(() => {
      setSaveSuccess(false);
    }, 3000);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-slate-900 leading-tight">Business Profile & Settings</h2>
        <p className="text-xs text-slate-500">
          {isSuperAdmin
            ? 'Global branding, business parameters, and receipt defaults'
            : 'Viewing company brand profile and receipt settings'}
        </p>
      </div>

      {/* Admin View-Only Notice */}
      {!isSuperAdmin && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5 text-xs text-slate-950">
          <Lock className="h-4 w-4 text-slate-600 shrink-0 mt-0.5" />
          <span>
            You are viewing company business settings in read-only mode. Global branding changes and receipt layout configuration require Super Admin authority.
          </span>
        </div>
      )}

      {/* Save Success Alert */}
      {saveSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center gap-2 shadow-2xs">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>Business settings saved! Changes are now active across all application portals.</span>
        </div>
      )}

      {/* Segmented Settings Tabs */}
      <div className="grid grid-cols-3 gap-1 bg-slate-200/70 p-1 rounded-xl">
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={cn(
            'py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            activeTab === 'profile'
              ? 'bg-white text-orange-600 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Information
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('branding')}
          className={cn(
            'py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            activeTab === 'branding'
              ? 'bg-white text-orange-600 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Branding
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('receipts')}
          className={cn(
            'py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            activeTab === 'receipts'
              ? 'bg-white text-orange-600 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Receipts
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        {/* TAB 1: BUSINESS INFORMATION */}
        {activeTab === 'profile' && (
          <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                Company Details
              </span>
              <span className="text-[10px] text-slate-400">Official Profile</span>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Business Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                disabled={!isSuperAdmin}
                value={formData.businessName}
                onChange={(e) => setFormData({ ...formData, businessName: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Tagline / Subtitle
              </label>
              <input
                type="text"
                disabled={!isSuperAdmin}
                value={formData.tagline || ''}
                onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Headquarters Phone
              </label>
              <input
                type="tel"
                disabled={!isSuperAdmin}
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Support Email
              </label>
              <input
                type="email"
                disabled={!isSuperAdmin}
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Principal Address
              </label>
              <input
                type="text"
                disabled={!isSuperAdmin}
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                City
              </label>
              <input
                type="text"
                disabled={!isSuperAdmin}
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>
        )}

        {/* TAB 2: BRANDING & LOGO */}
        {activeTab === 'branding' && (
          <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                Visual Branding & Logo
              </span>
              <span className="text-[10px] text-slate-400">App-Wide Identity</span>
            </div>

            {/* Logo Preview & Upload */}
            <div className="space-y-3">
              <label className="text-xs font-semibold text-slate-700 block">
                Brand Logo
              </label>

              <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                {/* Live Logo Render */}
                <div className="h-16 w-16 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center justify-center p-2 overflow-hidden shrink-0">
                  {logoPreview ? (
                    <img
                      src={logoPreview}
                      alt="Brand Logo Preview"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <div className="h-full w-full rounded-xl bg-orange-500 text-white font-semibold text-xl flex items-center justify-center">
                      LC
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-800">
                    {logoPreview ? 'Custom Logo Uploaded' : 'Fallback Mark (LC) Active'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {isSuperAdmin
                      ? 'Upload PNG or JPEG (recommended 256x256 square).'
                      : 'Managed centrally by Super Administrator.'}
                  </p>

                  {isSuperAdmin && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="file"
                        ref={fileInputRef}
                        accept="image/png, image/jpeg, image/webp"
                        onChange={handleLogoFileChange}
                        className="hidden"
                        id="logo-upload"
                      />
                      <label
                        htmlFor="logo-upload"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs cursor-pointer active:scale-95 shadow-2xs transition-all"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload Logo</span>
                      </label>

                      {logoPreview && (
                        <button
                          type="button"
                          onClick={handleRemoveLogo}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-semibold text-xs hover:bg-rose-100 active:scale-95 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Color Palette Display */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <label className="text-xs font-semibold text-slate-700 block">
                Primary Brand Color
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2.5">
                  <span className="h-6 w-6 rounded-lg bg-[#F97316] shadow-2xs border border-white" />
                  <div>
                    <span className="text-[10px] text-slate-400 block font-semibold">Primary</span>
                    <span className="text-xs font-mono font-semibold text-slate-800">#F97316</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2.5">
                  <span className="h-6 w-6 rounded-lg bg-[#EA580C] shadow-2xs border border-white" />
                  <div>
                    <span className="text-[10px] text-slate-400 block font-semibold">Primary Dark</span>
                    <span className="text-xs font-mono font-semibold text-slate-800">#EA580C</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-orange-50 border border-orange-200/80 text-[11px] text-orange-950 flex items-start gap-2 leading-relaxed">
              <Sparkles className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />
              <span>Saving updates the logo across Launch Screen, Login Screen, Headers, and Navigation Drawer instantly.</span>
            </div>
          </div>
        )}

        {/* TAB 3: RECEIPT DEFAULTS */}
        {activeTab === 'receipts' && (
          <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                Thermal Slip & Receipt Format
              </span>
              <span className="text-[10px] text-slate-400">Print Template</span>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Receipt Header Name
              </label>
              <input
                type="text"
                disabled={!isSuperAdmin}
                value={formData.receiptBusinessName || formData.businessName}
                onChange={(e) => setFormData({ ...formData, receiptBusinessName: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Receipt Phone
              </label>
              <input
                type="text"
                disabled={!isSuperAdmin}
                value={formData.receiptPhone || formData.phone}
                onChange={(e) => setFormData({ ...formData, receiptPhone: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Receipt Address Line
              </label>
              <input
                type="text"
                disabled={!isSuperAdmin}
                value={formData.receiptAddress || formData.address}
                onChange={(e) => setFormData({ ...formData, receiptAddress: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Receipt Footer Message
              </label>
              <textarea
                rows={3}
                disabled={!isSuperAdmin}
                value={formData.receiptFooter}
                onChange={(e) => setFormData({ ...formData, receiptFooter: e.target.value })}
                className="w-full p-3 rounded-xl border border-slate-300 bg-white disabled:bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-orange-500 resize-none leading-relaxed"
              />
            </div>
          </div>
        )}

        {/* Sticky Save Changes (Super Admin only) */}
        {isSuperAdmin && (
          <div className="pt-2 sticky bottom-2 z-10">
            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Save Business Settings</span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

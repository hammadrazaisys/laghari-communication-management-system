/**
 * Add / Edit Supplier Modal Form
 * Laghari Communication Management System
 */

import React, { useState } from 'react';
import { purchaseApiService } from '../../services/purchases/purchaseApiService';
import { mapApiSupplier } from '../../services/api/domainMappers';
import { Supplier, SupplierBalanceType } from '../../types/purchases';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { X, Building2, Phone, Mail, MapPin, User, AlertCircle, Check } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface AddSupplierModalProps {
  supplier?: Supplier | null;
  onClose: () => void;
  onSuccess: (supplier: Supplier) => void;
}

export const AddSupplierModal: React.FC<AddSupplierModalProps> = ({
  supplier,
  onClose,
  onSuccess,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const isEditing = Boolean(supplier);

  const [name, setName] = useState(supplier?.name || '');
  const [supplierCode, setSupplierCode] = useState(supplier?.supplierCode || '');
  const [targetBranchId, setTargetBranchId] = useState(
    (supplier as any)?.branchId ||
      (isSuperAdmin
        ? currentBranchId !== 'ALL'
          ? currentBranchId
          : ''
        : session?.assignedBranch || '')
  );
  const [phone, setPhone] = useState(supplier?.phone || '');
  const [alternatePhone, setAlternatePhone] = useState(supplier?.alternatePhone || '');
  const [email, setEmail] = useState(supplier?.email || '');
  const [contactPerson, setContactPerson] = useState(supplier?.contactPerson || '');
  const [address, setAddress] = useState(supplier?.address || '');
  const [city, setCity] = useState(supplier?.city || '');

  // Opening balance fields (locked if activity exists or when editing)
  const hasActivity = Boolean(isEditing && ((supplier as any)?.hasActivity || supplier?.openingBalance));
  const [openingBalance, setOpeningBalance] = useState(
    supplier ? String(supplier.openingBalance) : '0'
  );
  const [openingBalanceType, setOpeningBalanceType] = useState<SupplierBalanceType>(
    supplier?.openingBalanceType || 'PAYABLE'
  );

  const [notes, setNotes] = useState(supplier?.notes || '');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>(supplier?.status || 'ACTIVE');

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('Supplier Name is required.');
      return;
    }
    if (!phone.trim()) {
      setFormError('Primary Contact Phone is required.');
      return;
    }
    if (!contactPerson.trim()) {
      setFormError('Contact Person Name is required.');
      return;
    }
    if (!address.trim()) {
      setFormError('Supplier Address is required.');
      return;
    }
    if (!city.trim()) {
      setFormError('City is required.');
      return;
    }

    const rawOpBal = openingBalanceType === 'NONE' ? 0 : Math.max(0, Number(openingBalance) || 0);
    const signedOpBal = openingBalanceType === 'ADVANCE' ? -rawOpBal : rawOpBal;

    if (!isEditing && signedOpBal !== 0 && !targetBranchId) {
      setFormError('Select a target branch when setting a non-zero opening balance.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing && supplier) {
        const res = await purchaseApiService.updateSupplier(supplier.id, {
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          contactPerson: contactPerson.trim() || null,
          address: address.trim() || null,
          notes: notes.trim() || null,
          status,
        });
        onSuccess(mapApiSupplier(res.supplier));
      } else {
        const res = await purchaseApiService.createSupplier({
          ...(supplierCode.trim() ? { supplierCode: supplierCode.trim().toUpperCase() } : {}),
          name: name.trim(),
          phone: phone.trim(),
          ...(email.trim() ? { email: email.trim() } : {}),
          ...(contactPerson.trim() ? { contactPerson: contactPerson.trim() } : {}),
          ...(address.trim() ? { address: address.trim() } : {}),
          openingBalance: signedOpBal,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(targetBranchId ? { branchId: targetBranchId } : {}),
        });
        onSuccess(mapApiSupplier(res.supplier));
      }
    } catch (err: any) {
      const details = err?.details;
      const fieldMsg =
        details && typeof details === 'object'
          ? Object.entries(details)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
              .join(' | ')
          : '';
      const baseMsg = err?.message || 'Failed to save supplier record.';
      setFormError(fieldMsg ? `${baseMsg} (${fieldMsg})` : baseMsg);
      setIsSubmitting(false);
    }
  };

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  return (
    <WorkflowPageLayout
      title={isEditing ? 'Edit Supplier' : 'Register New Supplier'}
      subtitle={isEditing ? `Vendor Code: ${supplier?.supplierCode}` : 'Procurement Account Setup'}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL'}
      onBack={onClose}
      testId="supplier-form-page"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={isSubmitting}
            onClick={() => handleSubmit({ preventDefault: () => {} } as React.FormEvent)}
            className="flex-[1.5] h-10 text-xs font-semibold shadow-sm"
          >
            {isSubmitting ? 'Saving Vendor...' : isEditing ? 'Update Supplier' : 'Register Supplier'}
          </Button>
        </>
      }
    >
      {/* FORM CONTENT */}
      <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* BASIC INFORMATION */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Vendor Identity
            </span>

            <FormField label="Supplier Name" required>
              <Input
                placeholder="e.g. ABC Mobiles Distribution"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="text-xs font-semibold"
                required
              />
            </FormField>

            <div className="grid grid-cols-2 gap-2">
              <FormField label="Supplier Code (optional)">
                <Input
                  placeholder="Auto (SUP-...)"
                  value={supplierCode}
                  onChange={(e) => setSupplierCode(e.target.value.toUpperCase())}
                  className="text-xs font-mono"
                  disabled={isEditing}
                />
              </FormField>

              <FormField label="Contact Person" required>
                <Input
                  placeholder="e.g. Muhammad Tariq"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  className="text-xs"
                  required
                />
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <FormField label="Primary Phone" required>
                <Input
                  placeholder="03001234567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="text-xs font-mono"
                  required
                />
              </FormField>

              <FormField label="Alternate Phone">
                <Input
                  placeholder="Optional secondary"
                  value={alternatePhone}
                  onChange={(e) => setAlternatePhone(e.target.value)}
                  className="text-xs font-mono"
                />
              </FormField>
            </div>

            <FormField label="Email Address">
              <Input
                type="email"
                placeholder="vendor@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="text-xs"
              />
            </FormField>

            <FormField label="Business Address" required>
              <Input
                placeholder="Shop number, plaza, street"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="text-xs"
                required
              />
            </FormField>

            <FormField label="City" required>
              <Input
                placeholder="e.g. Lahore, Karachi, Faisalabad"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="text-xs"
                required
              />
            </FormField>

            {!isEditing && isSuperAdmin && (
              <FormField label="Assigned Branch (required if opening balance ≠ 0)">
                <select
                  value={targetBranchId}
                  onChange={(e) => setTargetBranchId(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800"
                >
                  <option value="">Global (All Branches — zero opening balance only)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}{b.code ? ` (${b.code})` : ''}
                    </option>
                  ))}
                </select>
              </FormField>
            )}
          </div>

          {/* OPENING BALANCE & FINANCIAL BASELINE */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Financial Baseline (Migration)
            </span>

            {hasActivity ? (
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-800 text-xs">
                <p className="font-semibold">Locked Baseline</p>
                <p className="text-[11px] mt-0.5 text-amber-700">
                  Opening balance cannot be edited after supplier activity exists. Current balance is derived dynamically from canonical ledger movements.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <FormField label="Opening Balance (Rs)">
                    <Input
                      type="number"
                      min="0"
                      value={openingBalance}
                      onChange={(e) => setOpeningBalance(e.target.value)}
                      className="text-xs font-semibold"
                    />
                  </FormField>

                  <FormField label="Balance Type">
                    <select
                      value={openingBalanceType}
                      onChange={(e) => setOpeningBalanceType(e.target.value as SupplierBalanceType)}
                      className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      <option value="PAYABLE">Payable (We owe supplier)</option>
                      <option value="ADVANCE">Advance (Supplier owes us)</option>
                      <option value="NONE">Zero Balance (None)</option>
                    </select>
                  </FormField>
                </div>
                <p className="text-[10px] text-slate-400">
                  Note: Opening balance can only be set during setup. Once transactions occur, changes require approved adjustments.
                </p>
              </>
            )}
          </div>

          {/* STATUS & NOTES */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Status & Notes
            </span>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStatus('ACTIVE')}
                className={cn(
                  'flex-1 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
                  status === 'ACTIVE'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-white border-slate-200 text-slate-600'
                )}
              >
                ACTIVE VENDOR
              </button>
              <button
                type="button"
                onClick={() => setStatus('INACTIVE')}
                className={cn(
                  'flex-1 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
                  status === 'INACTIVE'
                    ? 'bg-slate-100 border-slate-300 text-slate-800'
                    : 'bg-white border-slate-200 text-slate-600'
                )}
              >
                INACTIVE
              </button>
            </div>

            <FormField label="Notes / Commercial Terms">
              <Input
                placeholder="e.g. 15-day credit cycle, warranty policy..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="text-xs"
              />
            </FormField>
          </div>
        </form>
    </WorkflowPageLayout>
  );
};

export const SupplierFormWorkflowPage = AddSupplierModal;

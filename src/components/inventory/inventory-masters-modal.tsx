/**
 * Inventory Configuration Masters Page (Categories, Brands, Units — PostgreSQL-backed)
 * Laghari Communication Management System
 */

import React, { useState, useEffect, useCallback } from 'react';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  Plus,
  Edit2,
  Check,
  Search,
  AlertTriangle,
  X,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface InventoryMastersModalProps {
  onClose: () => void;
  onSuccess?: () => void;
}

export const InventoryMastersModal: React.FC<InventoryMastersModalProps> = ({
  onClose,
  onSuccess,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const [activeTab, setActiveTab] = useState<'categories' | 'brands' | 'units'>('categories');
  const [searchQuery, setSearchQuery] = useState('');

  const [categories, setCategories] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newShortName, setNewShortName] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editShortName, setEditShortName] = useState('');

  const refreshAll = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [cRes, bRes, uRes] = await Promise.all([
        inventoryApiService.listCategories(),
        inventoryApiService.listBrands(),
        inventoryApiService.listUnits(),
      ]);
      setCategories(cRes?.categories || []);
      setBrands(bRes?.brands || []);
      setUnits(uRes?.units || []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load inventory masters from server.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (activeTab === 'categories') {
        await inventoryApiService.createCategory(clean);
      } else if (activeTab === 'brands') {
        await inventoryApiService.createBrand(clean);
      } else {
        await inventoryApiService.createUnit({
          name: clean,
          shortName: newShortName.trim() || clean.slice(0, 3),
        });
      }
      setNewName('');
      setNewShortName('');
      await refreshAll();
      onSuccess?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to create master record.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async (item: any) => {
    setErrorMsg(null);
    const nextStatus = item.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE';
    try {
      if (activeTab === 'categories') {
        await inventoryApiService.updateCategory(item.id, { status: nextStatus });
      } else if (activeTab === 'brands') {
        await inventoryApiService.updateBrand(item.id, { status: nextStatus });
      } else {
        await inventoryApiService.updateUnit(item.id, { status: nextStatus });
      }
      await refreshAll();
      onSuccess?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update status.');
    }
  };

  const handleSaveEdit = async (id: string) => {
    const clean = editName.trim();
    if (!clean) return;
    setErrorMsg(null);
    setIsSaving(true);
    try {
      if (activeTab === 'categories') {
        await inventoryApiService.updateCategory(id, { name: clean });
      } else if (activeTab === 'brands') {
        await inventoryApiService.updateBrand(id, { name: clean });
      } else {
        await inventoryApiService.updateUnit(id, {
          name: clean,
          shortName: editShortName.trim() || clean.slice(0, 3),
        });
      }
      setEditingId(null);
      setEditName('');
      setEditShortName('');
      await refreshAll();
      onSuccess?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update master record.');
    } finally {
      setIsSaving(false);
    }
  };

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'Global Masters'
      : branches.find((b) => b.id === currentBranchId)?.name || 'Selected Branch';

  const q = searchQuery.trim().toLowerCase();
  const activeList =
    activeTab === 'categories'
      ? categories.filter((c) => !q || String(c.name).toLowerCase().includes(q))
      : activeTab === 'brands'
      ? brands.filter((b) => !q || String(b.name).toLowerCase().includes(q))
      : units.filter(
          (u) =>
            !q ||
            String(u.name).toLowerCase().includes(q) ||
            String(u.shortName || '').toLowerCase().includes(q)
        );

  return (
    <WorkflowPageLayout
      title="Master Configurations"
      subtitle="Categories, Brands & Measurement Units"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL'}
      onBack={onClose}
      testId="inventory-masters-page"
    >
      <div className="space-y-3">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex border border-slate-200 bg-white rounded-xl overflow-hidden shadow-2xs">
          {[
            { id: 'categories', label: `Categories (${categories.length})` },
            { id: 'brands', label: `Brands (${brands.length})` },
            { id: 'units', label: `Units (${units.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id as any);
                setEditingId(null);
                setErrorMsg(null);
              }}
              className={cn(
                'flex-1 py-2.5 text-xs font-semibold border-b-2 text-center transition-colors cursor-pointer',
                activeTab === tab.id
                  ? 'border-orange-500 text-orange-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleAdd} className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2.5 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider block">
            Add New {activeTab === 'categories' ? 'Category' : activeTab === 'brands' ? 'Brand' : 'Unit'}
          </span>
          <div className="flex gap-2">
            <Input
              placeholder={
                activeTab === 'categories'
                  ? 'e.g. Charging Cables'
                  : activeTab === 'brands'
                  ? 'e.g. Samsung'
                  : 'e.g. Pieces'
              }
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="flex-1 h-9 text-xs"
            />
            {activeTab === 'units' && (
              <Input
                placeholder="Short (pcs)"
                value={newShortName}
                onChange={(e) => setNewShortName(e.target.value)}
                className="w-24 h-9 text-xs"
              />
            )}
            <Button type="submit" size="sm" disabled={isSaving || !newName.trim()} className="h-9 px-3">
              <Plus className="h-4 w-4 mr-1" />
              Add
            </Button>
          </div>
        </form>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder={`Search ${activeTab}...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-xs bg-white"
          />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
          {isLoading ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading {activeTab}...</div>
          ) : activeList.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No {activeTab} found.</div>
          ) : (
            activeList.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <div key={item.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                  {isEditing ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-8 text-xs flex-1"
                      />
                      {activeTab === 'units' && (
                        <Input
                          value={editShortName}
                          onChange={(e) => setEditShortName(e.target.value)}
                          className="h-8 text-xs w-20"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(item.id)}
                        disabled={isSaving}
                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-pointer"
                        aria-label="Save"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
                        aria-label="Cancel"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900">{item.name}</span>
                        {activeTab === 'units' && item.shortName && (
                          <span className="ml-1.5 text-[10px] font-mono text-slate-500">({item.shortName})</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(item)}
                          className="cursor-pointer"
                          title="Toggle Active / Inactive"
                        >
                          <Badge variant={item.status === 'INACTIVE' ? 'default' : 'success'}>
                            {item.status || 'ACTIVE'}
                          </Badge>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditName(item.name);
                            setEditShortName(item.shortName || '');
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </WorkflowPageLayout>
  );
};

export const InventoryMastersPage = InventoryMastersModal;

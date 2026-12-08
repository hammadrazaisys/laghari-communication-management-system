/**
 * Inventory Configuration Masters Modal (Categories, Brands, Units)
 * Laghari Communication Management System
 */

import React, { useState, useEffect } from 'react';
import { ProductCategory, Brand, Unit } from '../../types/inventory';
import { productCategoryMockService } from '../../services/inventory/productCategoryMockService';
import { brandMockService } from '../../services/inventory/brandMockService';
import { unitMockService } from '../../services/inventory/unitMockService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  Layers,
  Plus,
  Edit2,
  Check,
  Search,
  Tag,
  Scale,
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

  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);

  // Add inputs
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newShortName, setNewShortName] = useState('');

  // Editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const refreshAll = () => {
    setCategories(productCategoryMockService.getCategories(false));
    setBrands(brandMockService.getBrands(false));
    setUnits(unitMockService.getUnits(false));
  };

  useEffect(() => {
    refreshAll();
  }, []);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    if (activeTab === 'categories') {
      productCategoryMockService.addCategory(newName.trim(), newDesc.trim() || undefined);
    } else if (activeTab === 'brands') {
      brandMockService.addBrand(newName.trim());
    } else if (activeTab === 'units') {
      unitMockService.addUnit(newName.trim(), newShortName.trim() || newName.trim().substring(0, 3));
    }

    setNewName('');
    setNewDesc('');
    setNewShortName('');
    refreshAll();
    onSuccess?.();
  };

  const handleToggleStatus = (id: string) => {
    if (activeTab === 'categories') {
      productCategoryMockService.toggleCategoryStatus(id);
    } else if (activeTab === 'brands') {
      brandMockService.toggleBrandStatus(id);
    } else if (activeTab === 'units') {
      unitMockService.toggleUnitStatus(id);
    }
    refreshAll();
    onSuccess?.();
  };

  const handleSaveEdit = (id: string) => {
    if (!editName.trim()) return;
    if (activeTab === 'categories') {
      productCategoryMockService.updateCategory(id, editName.trim());
    } else if (activeTab === 'brands') {
      brandMockService.updateBrand(id, editName.trim());
    } else if (activeTab === 'units') {
      unitMockService.updateUnit(id, editName.trim(), editName.trim().substring(0, 3));
    }
    setEditingId(null);
    setEditName('');
    refreshAll();
    onSuccess?.();
  };

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'Global Masters'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  const q = searchQuery.trim().toLowerCase();
  const filteredCategories = categories.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q)
  );
  const filteredBrands = brands.filter((b) => !q || b.name.toLowerCase().includes(q));
  const filteredUnits = units.filter(
    (u) => !q || u.name.toLowerCase().includes(q) || u.shortName.toLowerCase().includes(q)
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
      {/* TABS */}
      <div className="flex border border-slate-200 bg-white rounded-xl overflow-hidden shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('categories')}
            className={cn(
              'flex-1 py-2.5 text-xs font-semibold border-b-2 text-center transition-colors cursor-pointer',
              activeTab === 'categories'
                ? 'border-orange-500 text-orange-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            Categories ({categories.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('brands')}
            className={cn(
              'flex-1 py-2.5 text-xs font-semibold border-b-2 text-center transition-colors cursor-pointer',
              activeTab === 'brands'
                ? 'border-orange-500 text-orange-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            Brands ({brands.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('units')}
            className={cn(
              'flex-1 py-2.5 text-xs font-semibold border-b-2 text-center transition-colors cursor-pointer',
              activeTab === 'units'
                ? 'border-orange-500 text-orange-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            Units ({units.length})
          </button>
        </div>

        {/* CONTENT */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder={`Search ${activeTab}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs bg-white"
            />
          </div>
          {/* QUICK ADD FORM */}
          <form onSubmit={handleAdd} className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-800">
              Add New {activeTab === 'categories' ? 'Category' : activeTab === 'brands' ? 'Brand' : 'Unit'}
            </h3>

            <div className="flex gap-2">
              <Input
                placeholder={`Name (e.g. ${activeTab === 'categories' ? 'Smart Watches' : activeTab === 'brands' ? 'Motorola' : 'Roll'})`}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="text-xs h-9"
                required
              />

              {activeTab === 'units' && (
                <Input
                  placeholder="Short"
                  value={newShortName}
                  onChange={(e) => setNewShortName(e.target.value)}
                  className="text-xs h-9 w-20"
                />
              )}

              <Button type="submit" className="h-9 px-3 text-xs font-semibold shrink-0">
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add
              </Button>
            </div>
          </form>

          {/* LIST */}
          <div className="space-y-2">
            {activeTab === 'categories' &&
              filteredCategories.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-between text-xs"
                >
                  <div className="min-w-0">
                    {editingId === c.id ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="h-8 text-xs w-40"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(c.id)}
                          className="p-1.5 bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{c.name}</span>
                          <Badge variant={c.status === 'ACTIVE' ? 'success' : 'default'}>
                            {c.status}
                          </Badge>
                        </div>
                        {c.description && (
                          <span className="text-[10px] text-slate-400 block truncate">
                            {c.description}
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(c.id);
                        setEditName(c.name);
                      }}
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(c.id)}
                      className={cn(
                        'text-[10px] font-semibold px-2 py-1 rounded cursor-pointer',
                        c.status === 'ACTIVE'
                          ? 'text-rose-600 hover:bg-rose-50'
                          : 'text-emerald-600 hover:bg-emerald-50'
                      )}
                    >
                      {c.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}

            {activeTab === 'brands' &&
              filteredBrands.map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-between text-xs"
                >
                  <div className="min-w-0">
                    {editingId === b.id ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="h-8 text-xs w-40"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(b.id)}
                          className="p-1.5 bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{b.name}</span>
                        <Badge variant={b.status === 'ACTIVE' ? 'success' : 'default'}>
                          {b.status}
                        </Badge>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(b.id);
                        setEditName(b.name);
                      }}
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(b.id)}
                      className={cn(
                        'text-[10px] font-semibold px-2 py-1 rounded cursor-pointer',
                        b.status === 'ACTIVE'
                          ? 'text-rose-600 hover:bg-rose-50'
                          : 'text-emerald-600 hover:bg-emerald-50'
                      )}
                    >
                      {b.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}

            {activeTab === 'units' &&
              filteredUnits.map((u) => (
                <div
                  key={u.id}
                  className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-between text-xs"
                >
                  <div className="min-w-0">
                    {editingId === u.id ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="h-8 text-xs w-40"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(u.id)}
                          className="p-1.5 bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{u.name}</span>
                        <span className="text-[10px] text-slate-400 font-mono">({u.shortName})</span>
                        <Badge variant={u.status === 'ACTIVE' ? 'success' : 'default'}>
                          {u.status}
                        </Badge>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(u.id);
                        setEditName(u.name);
                      }}
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(u.id)}
                      className={cn(
                        'text-[10px] font-semibold px-2 py-1 rounded cursor-pointer',
                        u.status === 'ACTIVE'
                          ? 'text-rose-600 hover:bg-rose-50'
                          : 'text-emerald-600 hover:bg-emerald-50'
                      )}
                    >
                      {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
    </WorkflowPageLayout>
  );
};

export const InventoryMastersPage = InventoryMastersModal;

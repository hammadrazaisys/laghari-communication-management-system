/**
 * Branch-to-Branch Stock Transfer Modal
 * Laghari Communication Management System
 *
 * Flow:
 * Source creates -> Dispatches (BRANCH_TRANSFER_OUT, IN_TRANSIT) ->
 * Destination receives (BRANCH_TRANSFER_IN, RECEIVED).
 * Destination stock changes ONLY on receipt.
 */

import React, { useState, useEffect } from 'react';
import { BranchTransfer, Product, InventoryDevice } from '../../types/inventory';
import { branchStockTransferMockService } from '../../services/inventory/branchStockTransferMockService';
import { productMockService } from '../../services/inventory/productMockService';
import { inventoryStockService } from '../../services/inventory/inventoryStockService';
import { inventoryDeviceMockService } from '../../services/inventory/inventoryDeviceMockService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  Truck,
  Plus,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Trash2,
  Check,
  Package,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface BranchTransferModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

interface NewTransferItemRow {
  productId: string;
  quantity: number;
  selectedDeviceIds: string[];
}

export const BranchTransferModal: React.FC<BranchTransferModalProps> = ({
  onClose,
  onSuccess,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [activeTab, setActiveTab] = useState<'transfers' | 'new'>('transfers');
  const [transfers, setTransfers] = useState<BranchTransfer[]>([]);

  const [selectedTransfer, setSelectedTransfer] = useState<BranchTransfer | null>(null);

  // New Transfer State
  const [fromBranchId, setFromBranchId] = useState(
    isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : ''
      : session?.assignedBranch || ''
  );
  const [toBranchId, setToBranchId] = useState(
    branches.find((b) => b.id !== (currentBranchId !== 'ALL' ? currentBranchId : ''))?.id || ''
  );
  const [transferNotes, setTransferNotes] = useState('');

  const products = productMockService.getProducts(true);
  const [itemRows, setItemRows] = useState<NewTransferItemRow[]>([
    {
      productId: products[0]?.id || '',
      quantity: 1,
      selectedDeviceIds: [],
    },
  ]);

  // Receive verification state
  const [receiveData, setReceiveData] = useState<
    { productId: string; receivedQuantity: number; varianceReason?: string }[]
  >([]);
  const [receiveNotes, setReceiveNotes] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const refreshTransfers = () => {
    setTransfers(branchStockTransferMockService.getTransfers(currentBranchId));
  };

  useEffect(() => {
    refreshTransfers();
    const unsub = branchStockTransferMockService.subscribe(refreshTransfers);
    return unsub;
  }, [currentBranchId]);

  useEffect(() => {
    if (selectedTransfer && selectedTransfer.status === 'IN_TRANSIT') {
      setReceiveData(
        selectedTransfer.items.map((i) => ({
          productId: i.productId,
          receivedQuantity: i.quantity,
          varianceReason: '',
        }))
      );
    }
  }, [selectedTransfer]);

  const handleAddItemRow = () => {
    setItemRows((prev) => [
      ...prev,
      {
        productId: products[0]?.id || '',
        quantity: 1,
        selectedDeviceIds: [],
      },
    ]);
  };

  const handleRemoveItemRow = (idx: number) => {
    setItemRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleItemChange = (idx: number, field: keyof NewTransferItemRow, value: any) => {
    setItemRows((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], [field]: value };
      return copy;
    });
  };

  const handleCreateTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (fromBranchId === toBranchId) {
      setFormError('Source and destination branches must be different.');
      return;
    }

    setIsSubmitting(true);
    try {
      const transferItems = itemRows.map((row) => ({
        productId: row.productId,
        quantity: row.quantity,
        deviceIds: row.selectedDeviceIds.length ? row.selectedDeviceIds : undefined,
      }));

      const newTrf = branchStockTransferMockService.createTransfer(
        fromBranchId,
        toBranchId,
        transferItems,
        session?.user.fullName || 'Admin',
        transferNotes.trim() || undefined
      );

      // Immediately offer dispatch
      branchStockTransferMockService.dispatchTransfer(
        newTrf.id,
        session?.user.fullName || 'Admin'
      );

      setIsSubmitting(false);
      setActiveTab('transfers');
      setSelectedTransfer(newTrf);
      refreshTransfers();
      onSuccess();
    } catch (err: any) {
      setIsSubmitting(false);
      setFormError(err.message || 'Failed to create branch transfer.');
    }
  };

  const handleReceiveConfirm = () => {
    if (!selectedTransfer) return;
    setFormError(null);
    setIsSubmitting(true);
    try {
      branchStockTransferMockService.receiveTransfer(
        selectedTransfer.id,
        receiveData,
        session?.user.fullName || 'Admin',
        receiveNotes.trim() || undefined
      );
      setIsSubmitting(false);
      refreshTransfers();
      setSelectedTransfer(null);
      onSuccess();
    } catch (err: any) {
      setIsSubmitting(false);
      setFormError(err.message || 'Failed to receive transfer.');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'RECEIVED':
        return <Badge variant="success">RECEIVED</Badge>;
      case 'IN_TRANSIT':
        return <Badge variant="warning">IN TRANSIT</Badge>;
      case 'PARTIALLY_RECEIVED':
        return <Badge variant="warning">PARTIAL / VARIANCE</Badge>;
      case 'SUBMITTED':
        return <Badge variant="info">SUBMITTED</Badge>;
      case 'CANCELLED_BEFORE_DISPATCH':
        return <Badge variant="default">CANCELLED</Badge>;
      default:
        return <Badge variant="default">{status}</Badge>;
    }
  };

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  const stickyFooter =
    activeTab === 'new' ? (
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
          onClick={() => handleCreateTransfer({ preventDefault: () => {} } as React.FormEvent)}
          disabled={isSubmitting}
          className="flex-[1.5] h-10 text-xs font-semibold shadow-sm shadow-orange-500/20"
        >
          {isSubmitting ? 'Dispatching...' : 'Dispatch Transfer'}
        </Button>
      </>
    ) : (
      <>
        <Button
          type="button"
          variant="outline"
          onClick={selectedTransfer ? () => setSelectedTransfer(null) : onClose}
          className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
        >
          {selectedTransfer ? 'Back to List' : 'Back to Inventory'}
        </Button>
        {!selectedTransfer && (
          <Button
            type="button"
            variant="primary"
            onClick={() => setActiveTab('new')}
            className="flex-[1.4] h-10 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            New Transfer
          </Button>
        )}
      </>
    );

  return (
    <WorkflowPageLayout
      title="Branch Stock Transfer"
      subtitle="Branch to Branch Logistics"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL'}
      onBack={onClose}
      footer={stickyFooter}
      testId="branch-transfer-page"
    >
      {/* TABS */}
      <div className="flex border-b border-stone-200 bg-white rounded-lg px-2 -mt-0.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('transfers');
              setSelectedTransfer(null);
            }}
            className={cn(
              'px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer',
              activeTab === 'transfers'
                ? 'border-orange-500 text-orange-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            All Transfers ({transfers.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('new');
              setSelectedTransfer(null);
            }}
            className={cn(
              'px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1',
              activeTab === 'new'
                ? 'border-orange-500 text-orange-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Transfer</span>
          </button>
        </div>

        {/* CONTENT */}
        <div className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          {activeTab === 'new' ? (
            // NEW TRANSFER FORM
            <form onSubmit={handleCreateTransfer} className="space-y-4">
              <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Transfer Route
                </h3>

                <div className="grid grid-cols-2 gap-3 items-center">
                  <FormField label="From Branch" required>
                    <select
                      value={fromBranchId}
                      disabled={!isSuperAdmin}
                      onChange={(e) => setFromBranchId(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500 disabled:bg-slate-50"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField label="To Branch" required>
                    <select
                      value={toBranchId}
                      onChange={(e) => setToBranchId(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500"
                    >
                      {branches
                        .filter((b) => b.id !== fromBranchId)
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                    </select>
                  </FormField>
                </div>
              </div>

              {/* TRANSFER ITEMS */}
              <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800">Transfer Manifest</h3>
                  <button
                    type="button"
                    onClick={handleAddItemRow}
                    className="text-xs text-orange-600 font-semibold hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="h-3 w-3" />
                    Add Item
                  </button>
                </div>

                <div className="space-y-3">
                  {itemRows.map((row, idx) => {
                    const prod = products.find((p) => p.id === row.productId);
                    const availableInSource = inventoryStockService.getAvailableQuantity(
                      row.productId,
                      fromBranchId
                    );
                    const sourceDevices = prod?.imeiTracking
                      ? inventoryDeviceMockService.getDevicesByProductAndBranch(
                          row.productId,
                          fromBranchId,
                          true
                        )
                      : [];

                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2 relative"
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-semibold text-slate-700">Item #{idx + 1}</span>
                          {itemRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveItemRow(idx)}
                              className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <FormField label="Product" required>
                          <select
                            value={row.productId}
                            onChange={(e) => handleItemChange(idx, 'productId', e.target.value)}
                            className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
                          >
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku})
                              </option>
                            ))}
                          </select>
                        </FormField>

                        <div className="flex justify-between items-center text-[11px] text-slate-500 bg-white p-2 rounded-lg border border-slate-200/80">
                          <span>Available at source:</span>
                          <span className="font-semibold text-slate-900">{availableInSource} Units</span>
                        </div>

                        {prod?.imeiTracking ? (
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-700">
                              Select Tracked Device (IMEI)
                            </label>
                            {sourceDevices.length === 0 ? (
                              <p className="text-xs text-rose-600 font-medium">
                                No available IMEIs at source branch.
                              </p>
                            ) : (
                              <select
                                value={row.selectedDeviceIds[0] || ''}
                                onChange={(e) =>
                                  handleItemChange(idx, 'selectedDeviceIds', [e.target.value])
                                }
                                className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800"
                              >
                                <option value="">-- Choose IMEI --</option>
                                {sourceDevices.map((d) => (
                                  <option key={d.id} value={d.id}>
                                    IMEI: {d.imei1} ({d.condition})
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        ) : (
                          <FormField label="Quantity (Units)" required>
                            <Input
                              type="number"
                              min="1"
                              max={availableInSource}
                              value={row.quantity}
                              onChange={(e) =>
                                handleItemChange(idx, 'quantity', parseInt(e.target.value, 10) || 1)
                              }
                              required
                            />
                          </FormField>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <FormField label="Transfer Notes">
                <Input
                  placeholder="Dispatch notes or vehicle details..."
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                />
              </FormField>
            </form>
          ) : selectedTransfer ? (
            // TRANSFER DETAIL / RECEIPT VIEW
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setSelectedTransfer(null)}
                className="text-xs text-orange-600 font-semibold hover:underline cursor-pointer"
              >
                ← Back to Transfers List
              </button>

              <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-sm text-slate-900 font-mono">
                    {selectedTransfer.transferNo}
                  </span>
                  {getStatusBadge(selectedTransfer.status)}
                </div>

                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                  <div className="flex-1 text-center">
                    <span className="text-[10px] text-slate-400 block font-semibold uppercase">Source</span>
                    <span className="font-semibold text-slate-900">{selectedTransfer.fromBranchId}</span>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
                  <div className="flex-1 text-center">
                    <span className="text-[10px] text-slate-400 block font-semibold uppercase">Destination</span>
                    <span className="font-semibold text-slate-900">{selectedTransfer.toBranchId}</span>
                  </div>
                </div>

                {selectedTransfer.notes && (
                  <p className="text-xs text-slate-600 italic bg-amber-50/60 p-2.5 rounded-lg border border-amber-200/60">
                    Notes: {selectedTransfer.notes}
                  </p>
                )}
              </div>

              {/* MANIFEST ITEMS */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block px-0.5">
                  Manifest Items ({selectedTransfer.items.length})
                </span>

                <div className="space-y-2">
                  {selectedTransfer.items.map((item, idx) => {
                    const prod = productMockService.getProductById(item.productId);
                    const isReceiving = selectedTransfer.status === 'IN_TRANSIT';

                    return (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2 text-xs"
                      >
                        <div className="flex justify-between items-start">
                          <div>
                            <h4 className="font-semibold text-slate-900 leading-tight">{prod?.name}</h4>
                            <span className="text-[10px] text-slate-400 font-mono">SKU: {prod?.sku}</span>
                          </div>
                          <span className="font-semibold text-sm text-slate-900">
                            Sent: {item.quantity} Units
                          </span>
                        </div>

                        {item.deviceIds && item.deviceIds.length > 0 && (
                          <div className="p-2 rounded bg-slate-50 border border-slate-100 text-[11px] font-mono">
                            <span className="text-slate-400 block text-[9px] uppercase font-sans">Device ID:</span>
                            {item.deviceIds.join(', ')}
                          </div>
                        )}

                        {isReceiving && (
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                            <label className="text-[11px] font-semibold text-slate-700">
                              Received Qty:
                            </label>
                            <Input
                              type="number"
                              min="0"
                              max={item.quantity}
                              value={receiveData[idx]?.receivedQuantity ?? item.quantity}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10);
                                setReceiveData((prev) => {
                                  const copy = [...prev];
                                  if (copy[idx]) {
                                    copy[idx].receivedQuantity = isNaN(val) ? 0 : val;
                                  }
                                  return copy;
                                });
                              }}
                              className="w-24 h-9 font-semibold text-center"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* RECEIVE CONFIRMATION BUTTON IF IN_TRANSIT */}
              {selectedTransfer.status === 'IN_TRANSIT' && (
                <div className="pt-2 pb-6 space-y-2">
                  <FormField label="Receiving Inspection Notes">
                    <Input
                      placeholder="Condition check upon delivery..."
                      value={receiveNotes}
                      onChange={(e) => setReceiveNotes(e.target.value)}
                    />
                  </FormField>

                  <Button
                    onClick={handleReceiveConfirm}
                    disabled={isSubmitting}
                    className="w-full h-12 text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-md"
                  >
                    {isSubmitting ? 'Receiving...' : 'Acknowledge Receipt & Inward Stock'}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            // TRANSFERS LIST
            <div className="space-y-2">
              {transfers.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                  No stock transfers found. Tap "New Transfer" to initiate one.
                </div>
              ) : (
                transfers.map((trf) => (
                  <div
                    key={trf.id}
                    onClick={() => setSelectedTransfer(trf)}
                    className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs hover:border-orange-300 active:scale-98 transition-all cursor-pointer space-y-2 select-none"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="font-semibold text-xs text-slate-900 block font-mono">
                          {trf.transferNo}
                        </span>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-600 mt-0.5">
                          <span>{trf.fromBranchId}</span>
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                          <span>{trf.toBranchId}</span>
                        </div>
                      </div>
                      {getStatusBadge(trf.status)}
                    </div>

                    <div className="flex justify-between items-center text-xs text-slate-400 pt-1 border-t border-slate-100">
                      <span>Items: {trf.items.length}</span>
                      <span>{new Date(trf.dispatchDate).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
    </WorkflowPageLayout>
  );
};

export const BranchTransferWorkflowPage = BranchTransferModal;

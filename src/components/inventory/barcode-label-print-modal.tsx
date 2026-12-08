/**
 * CODE128 Barcode Label Printing Modal
 * Laghari Communication Management System
 *
 * STRICT INVARIANT:
 * Printing or reprinting barcode labels is presentation-only and MUST NEVER create any
 * inventory movement, sale, purchase, ledger entry, or financial mutation.
 */

import React, { useState, useMemo } from 'react';
import { Product } from '../../types/inventory';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { encodeCode128SvgData } from '../../utils/barcodeCode128';
import { X, Printer, Barcode, Tag, Check } from 'lucide-react';
import { CurrencyText } from '../ui/currency-text';

export interface BarcodeLabelPrintItem {
  product: Product;
  quantity?: number;
  imei?: string;
}

export interface BarcodeLabelPrintModalProps {
  items: BarcodeLabelPrintItem[];
  onClose: () => void;
}

export const BarcodeLabelPrintModal: React.FC<BarcodeLabelPrintModalProps> = ({
  items,
  onClose,
}) => {
  const settings = businessSettingsService.getSettings();
  const [showPrice, setShowPrice] = useState(true);
  const [showBusinessName, setShowBusinessName] = useState(true);
  const [copiesMap, setCopiesMap] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    items.forEach((it, idx) => {
      initial[`${it.product.id}-${idx}`] = Math.max(1, Math.min(50, it.quantity || 1));
    });
    return initial;
  });

  const expandedLabels = useMemo(() => {
    const out: Array<{ key: string; product: Product; imei?: string; barcodeText: string }> = [];
    items.forEach((it, idx) => {
      const count = copiesMap[`${it.product.id}-${idx}`] || 1;
      const barcodeText = (it.product.barcode || it.product.sku).trim();
      for (let c = 0; c < count; c++) {
        out.push({
          key: `${it.product.id}-${idx}-${c}`,
          product: it.product,
          imei: it.imei,
          barcodeText,
        });
      }
    });
    return out;
  }, [items, copiesMap]);

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs select-none">
      <div className="w-full max-w-[430px] max-h-[92vh] bg-[#F8FAFC] rounded-t-2xl sm:rounded-xl flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="bg-white px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
              <Barcode className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Print Barcode Labels</h3>
              <span className="text-[10px] text-slate-500 block">
                CODE128 Thermal Sticker Format · Zero Accounting Effect
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Options & Copies */}
        <div className="p-3.5 bg-white border-b border-slate-200 space-y-2.5 text-xs shrink-0">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-slate-700 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={showBusinessName}
                onChange={(e) => setShowBusinessName(e.target.checked)}
                className="rounded border-slate-300 text-orange-600"
              />
              <span>Show Shop Identifier</span>
            </label>
            <label className="flex items-center gap-2 text-slate-700 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
                className="rounded border-slate-300 text-orange-600"
              />
              <span>Show Selling Price</span>
            </label>
          </div>

          <div className="space-y-1.5 max-h-32 overflow-y-auto no-scrollbar">
            {items.map((it, idx) => {
              const mapKey = `${it.product.id}-${idx}`;
              return (
                <div
                  key={mapKey}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block truncate">
                      {it.product.name}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 block">
                      {it.product.barcode || it.product.sku}
                      {it.imei ? ` · IMEI ${it.imei}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] text-slate-500">Labels:</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={copiesMap[mapKey] || 1}
                      onChange={(e) =>
                        setCopiesMap((prev) => ({
                          ...prev,
                          [mapKey]: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                        }))
                      }
                      className="w-14 h-8 px-2 rounded-lg border border-slate-300 text-center font-semibold text-xs bg-white"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Thermal Label Preview Area */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-3 thermal-print-area print:p-0 print:overflow-visible">
          {expandedLabels.map((lbl) => {
            const svgData = encodeCode128SvgData(lbl.barcodeText);
            return (
              <div
                key={lbl.key}
                className="mx-auto max-w-[260px] p-3 rounded-lg bg-white border border-slate-300 shadow-2xs text-center space-y-1 print:border-0 print:shadow-none print:break-inside-avoid"
              >
                {showBusinessName && (
                  <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-600 truncate">
                    {settings.businessName}
                  </p>
                )}
                <p className="text-[11px] font-semibold text-slate-900 leading-tight line-clamp-2">
                  {lbl.product.name}
                </p>

                <div className="py-1 flex justify-center">
                  <svg
                    viewBox={`0 0 ${svgData.totalUnits} 38`}
                    className="w-full max-w-[210px] h-10"
                    role="img"
                    aria-label={`Barcode ${svgData.value}`}
                  >
                    <rect x="0" y="0" width={svgData.totalUnits} height="38" fill="#FFFFFF" />
                    {svgData.bars.map((bar, bIdx) => (
                      <rect
                        key={bIdx}
                        x={bar.x}
                        y="2"
                        width={bar.width}
                        height="34"
                        fill="#0F172A"
                      />
                    ))}
                  </svg>
                </div>

                <p className="text-[10px] font-mono font-semibold text-slate-900 tracking-wider">
                  {svgData.value}
                </p>

                <div className="flex items-center justify-between text-[9px] font-mono text-slate-600 pt-0.5 border-t border-slate-100">
                  <span>SKU: {lbl.product.sku}</span>
                  {showPrice && (
                    <span className="font-semibold text-slate-900">
                      <CurrencyText amount={lbl.product.defaultSalePrice} size="sm" />
                    </span>
                  )}
                </div>

                {lbl.imei && (
                  <p className="text-[9px] font-mono text-slate-700 bg-slate-50 px-1.5 py-0.5 rounded">
                    IMEI: {lbl.imei}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="p-3.5 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>Print Barcode ({expandedLabels.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
};

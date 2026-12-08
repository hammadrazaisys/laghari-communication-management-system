/**
 * Unified Operational Scanner Screen (Sales Portal Wrapper)
 * Routes directly to the canonical UnifiedScannerView across all 3 modes:
 * PRODUCT_BARCODE | EASY_LOAD_RECEIPT | MONEY_TRANSFER_RECEIPT
 */

import React from 'react';
import {
  UnifiedScannerView,
  UnifiedScannerMode,
} from '../../components/scanner/unified-scanner-view';

export interface SalesScanScreenProps {
  onNavigateTab?: (tab: string) => void;
  initialMode?: UnifiedScannerMode;
}

export const SalesScanScreen: React.FC<SalesScanScreenProps> = ({
  onNavigateTab,
  initialMode,
}) => {
  const hashMode =
    typeof window !== 'undefined' && window.location.hash.includes('mode=barcode')
      ? 'PRODUCT_BARCODE'
      : initialMode;

  return (
    <UnifiedScannerView
      initialMode={hashMode || 'PRODUCT_BARCODE'}
      onOpenPosSale={() => onNavigateTab?.('pos')}
      onNavigateTab={onNavigateTab}
    />
  );
};

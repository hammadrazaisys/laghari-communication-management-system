/**
 * Receipt Extraction Architecture & Abstraction.
 * Supports swappable adapters: MockReceiptExtractionAdapter (frontend/mock stage)
 * and future GeminiReceiptExtractionAdapter (Express REST API backend).
 */

import {
  ReceiptExtractionResult,
  MoneyServiceTransactionType,
  MoneyServiceTransaction,
} from '../../types/moneyService';
import { moneyServiceMockService } from '../moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../easyLoad/easyLoadMockService';

export interface EasyLoadReceiptExtractionResult {
  scanId: string;
  capturedAt: string;
  fileName: string;
  providerId: string;
  providerName: string;
  providerConfidence: number;
  customerMobile: string;
  mobileConfidence: number;
  faceValue: number;
  amountConfidence: number;
  officialReference: string;
  referenceConfidence: number;
  overallConfidence: number;
  lowConfidenceFields: string[];
  warnings: string[];
  rawExtractedText: string;
}

export interface SampleEasyLoadPreset {
  id: string;
  title: string;
  providerId: string;
  providerName: string;
  customerMobile: string;
  faceValue: number;
  officialReference: string;
  badge: string;
  isWarningScenario?: boolean;
}

export const SAMPLE_EASYLOAD_PRESETS: SampleEasyLoadPreset[] = [
  {
    id: 'el-jazz-1000',
    title: 'Jazz E-Load Receipt Rs 1,000',
    providerId: 'PROV-JAZZ',
    providerName: 'Jazz',
    customerMobile: '03001234567',
    faceValue: 1000,
    officialReference: 'JZ-EL-8839201',
    badge: 'High Confidence (98%)',
  },
  {
    id: 'el-zong-500',
    title: 'Zong Bundle Recharge Rs 500',
    providerId: 'PROV-ZONG',
    providerName: 'Zong',
    customerMobile: '03125556677',
    faceValue: 500,
    officialReference: 'ZG-EL-4410293',
    badge: 'High Confidence (96%)',
  },
  {
    id: 'el-low-conf',
    title: 'Blurry Easy Load SMS Screenshot',
    providerId: 'PROV-UFONE',
    providerName: 'Ufone',
    customerMobile: '0333000????',
    faceValue: 300,
    officialReference: 'UF-991??',
    badge: 'Low Confidence (54%)',
    isWarningScenario: true,
  },
];

export interface ExtractReceiptOptions {
  sampleId?: string;
  sourceImageUri?: string;
  fileName?: string;
  fileSize?: string;
  fileData?: File | string;
}

export interface ReceiptExtractionAdapter {
  extract(options: ExtractReceiptOptions): Promise<ReceiptExtractionResult>;
}

export interface SampleReceiptPreset {
  id: string;
  title: string;
  provider: 'JazzCash' | 'Easypaisa' | 'Bank / 1Link' | 'Other';
  type: MoneyServiceTransactionType;
  amount: number;
  badge: string;
  description: string;
  reference: string;
  isWarningScenario?: boolean;
}

export const SAMPLE_RECEIPT_PRESETS: SampleReceiptPreset[] = [
  {
    id: 'jazzcash-cashin-5000',
    title: 'JazzCash Send Money (Cash In)',
    provider: 'JazzCash',
    type: 'SEND_MONEY',
    amount: 5000,
    badge: 'High Confidence (99%)',
    description: 'Clean digital SMS screenshot with verified TID reference and recipient details.',
    reference: 'TID-94821039821',
  },
  {
    id: 'easypaisa-cashout-3500',
    title: 'Easypaisa Customer Cash Out',
    provider: 'Easypaisa',
    type: 'CASH_OUT',
    amount: 3500,
    badge: 'High Confidence (97%)',
    description: 'Customer withdrawal slip at agent counter with TRX verification.',
    reference: 'TRX-7719284102',
  },
  {
    id: 'bank-ibft-15000',
    title: 'Meezan Bank / 1Link IBFT Transfer',
    provider: 'Bank / 1Link',
    type: 'SEND_MONEY',
    amount: 15000,
    badge: 'High Confidence (96%)',
    description: 'Official 1Link interbank transfer slip with IBAN and trace ID.',
    reference: 'FT261003889104',
  },
  {
    id: 'low-confidence-blurry',
    title: 'Folded / Blurry Thermal Slip',
    provider: 'JazzCash',
    type: 'SEND_MONEY',
    amount: 2000,
    badge: 'Low Confidence (58%)',
    description: 'Low-contrast thermal receipt triggering manual operator verification warnings.',
    reference: 'TID-38910??',
    isWarningScenario: true,
  },
  {
    id: 'duplicate-reference',
    title: 'Duplicate Transaction Reference',
    provider: 'JazzCash',
    type: 'SEND_MONEY',
    amount: 4500,
    badge: 'Duplicate Alert',
    description: 'Receipt with reference already recorded in system to test safety duplicate checks.',
    reference: 'TXN-DUP-884920',
    isWarningScenario: true,
  },
];

export class MockReceiptExtractionAdapter implements ReceiptExtractionAdapter {
  async extract(options: ExtractReceiptOptions): Promise<ReceiptExtractionResult> {
    // Simulate real optical processing latency (1.4s)
    await new Promise((resolve) => setTimeout(resolve, 1400));

    const sampleId = options.sampleId || 'jazzcash-cashin-5000';
    const existingTransactions = moneyServiceMockService.getAllTransactions();

    if (sampleId === 'easypaisa-cashout-3500') {
      const ref = 'TRX-7719284102';
      const duplicate = existingTransactions.find((t: MoneyServiceTransaction) => t.officialReference === ref);

      return {
        scanId: `SCAN-EP-${Date.now().toString().slice(-6)}`,
        sourceImageUri: options.sourceImageUri || '/assets/mock-receipts/easypaisa-cashout.png',
        capturedAt: new Date().toISOString(),
        fileName: options.fileName || 'easypaisa_cashout_slip.jpg',
        fileSize: options.fileSize || '382 KB',
        detectedProvider: 'Easypaisa',
        providerConfidence: 97,
        officialReference: ref,
        referenceConfidence: 98,
        transactionDate: new Date().toISOString().split('T')[0],
        dateConfidence: 99,
        transactionTime: '11:05',
        timeConfidence: 98,
        amount: 3500,
        amountConfidence: 98,
        senderName: 'Kashif Shah',
        senderNameConfidence: 94,
        senderMobile: '03455551234',
        senderMobileConfidence: 98,
        recipientName: 'Laghari Shop Cashier',
        recipientNameConfidence: 96,
        recipientMobile: '03459998877',
        recipientMobileConfidence: 98,
        direction: 'INBOUND',
        directionConfidence: 97,
        transactionStatus: 'COMPLETED',
        statusConfidence: 99,
        transactionTypeSuggestion: 'CASH_OUT',
        typeConfidence: 96,
        rawExtractedText: `Easypaisa Cash Out Voucher\nTRX ID: ${ref}\nCustomer Mobile: 0345-5551234 (Kashif Shah)\nAgent Till: 0345-9998877\nPrincipal Cash Dispensed: PKR 3,500.00\nTime: 11:05 AM\nStatus: Successful`,
        warnings: [],
        duplicateCandidate: duplicate
          ? {
              transactionId: duplicate.id,
              transactionNo: duplicate.transactionNo,
              officialReference: duplicate.officialReference,
              postedAt: duplicate.postedAt,
              amount: duplicate.serviceAmount,
            }
          : undefined,
      };
    }

    if (sampleId === 'bank-ibft-15000') {
      const ref = 'FT261003889104';
      const duplicate = existingTransactions.find((t: MoneyServiceTransaction) => t.officialReference === ref);

      return {
        scanId: `SCAN-BK-${Date.now().toString().slice(-6)}`,
        sourceImageUri: options.sourceImageUri || '/assets/mock-receipts/meezan-1link.png',
        capturedAt: new Date().toISOString(),
        fileName: options.fileName || '1link_ibft_voucher.jpg',
        fileSize: options.fileSize || '514 KB',
        detectedProvider: 'Bank / 1Link',
        providerConfidence: 96,
        officialReference: ref,
        referenceConfidence: 96,
        transactionDate: new Date().toISOString().split('T')[0],
        dateConfidence: 98,
        transactionTime: '16:40',
        timeConfidence: 96,
        amount: 15000,
        amountConfidence: 98,
        senderName: 'Zubair Ahmed',
        senderNameConfidence: 92,
        senderMobile: '03008899123',
        senderMobileConfidence: 90,
        recipientName: 'Laghari Comm Trading',
        recipientNameConfidence: 95,
        recipientMobile: 'PK42MEZN00018829471923',
        recipientMobileConfidence: 97,
        direction: 'OUTBOUND',
        directionConfidence: 95,
        transactionStatus: 'SUCCESS',
        statusConfidence: 98,
        transactionTypeSuggestion: 'SEND_MONEY',
        typeConfidence: 94,
        rawExtractedText: `Meezan Bank 1Link IBFT Transfer\nReference: ${ref}\nAmount: PKR 15,000.00\nSender: Zubair Ahmed (0300-8899123)\nBeneficiary: Laghari Comm Trading\nIBAN: PK42MEZN00018829471923\nStatus: Executed Successfully\nChannel: Mobile Banking`,
        warnings: ['Interbank settlement via 1Link switch verified.'],
        duplicateCandidate: duplicate
          ? {
              transactionId: duplicate.id,
              transactionNo: duplicate.transactionNo,
              officialReference: duplicate.officialReference,
              postedAt: duplicate.postedAt,
              amount: duplicate.serviceAmount,
            }
          : undefined,
      };
    }

    if (sampleId === 'low-confidence-blurry') {
      const ref = 'TID-38910??';
      return {
        scanId: `SCAN-WARN-${Date.now().toString().slice(-6)}`,
        sourceImageUri: options.sourceImageUri || '/assets/mock-receipts/blurry-thermal.png',
        capturedAt: new Date().toISOString(),
        fileName: options.fileName || 'thermal_slip_blurred.jpg',
        fileSize: options.fileSize || '210 KB',
        detectedProvider: 'JazzCash',
        providerConfidence: 68,
        officialReference: ref,
        referenceConfidence: 52,
        transactionDate: new Date().toISOString().split('T')[0],
        dateConfidence: 71,
        transactionTime: '10:15',
        timeConfidence: 65,
        amount: 2000,
        amountConfidence: 76,
        senderName: 'Customer (Unclear)',
        senderNameConfidence: 45,
        senderMobile: '0301-???',
        senderMobileConfidence: 48,
        recipientName: 'Kashif Ali',
        recipientNameConfidence: 78,
        recipientMobile: '03218871923',
        recipientMobileConfidence: 82,
        direction: 'OUTBOUND',
        directionConfidence: 72,
        transactionStatus: 'SUCCESS',
        statusConfidence: 80,
        transactionTypeSuggestion: 'SEND_MONEY',
        typeConfidence: 68,
        rawExtractedText: `*** THERMAL SLIP BLURRED OCR ***\nJazz...sh Transfer\nTID: 38910??\nAmount: Rs. 2000 (Approx)\nTo: 0321-8871923\nFrom: 0301-???\nDate: 2026-10-03\n[LOW OPTICAL FIDELITY]`,
        warnings: [
          'Low optical confidence (<60%) on transaction reference ID.',
          'Sender mobile number incomplete or obscured by fold.',
          'Please verify recipient and amount against provider portal before posting.',
        ],
      };
    }

    if (sampleId === 'duplicate-reference') {
      // Find an existing real transaction to create an authentic duplicate collision
      const existing = existingTransactions[0];
      const dupRef = existing ? existing.officialReference : 'TXN-DUP-884920';

      return {
        scanId: `SCAN-DUP-${Date.now().toString().slice(-6)}`,
        sourceImageUri: options.sourceImageUri || '/assets/mock-receipts/duplicate-slip.png',
        capturedAt: new Date().toISOString(),
        fileName: options.fileName || 'duplicate_slip_scan.jpg',
        fileSize: options.fileSize || '440 KB',
        detectedProvider: 'JazzCash',
        providerConfidence: 98,
        officialReference: dupRef,
        referenceConfidence: 99,
        transactionDate: new Date().toISOString().split('T')[0],
        dateConfidence: 98,
        transactionTime: '13:10',
        timeConfidence: 97,
        amount: existing ? existing.serviceAmount : 4500,
        amountConfidence: 99,
        senderName: 'Muhammad Tariq',
        senderNameConfidence: 95,
        senderMobile: '03001234567',
        senderMobileConfidence: 97,
        recipientName: 'Aslam Pervez',
        recipientNameConfidence: 94,
        recipientMobile: '03029876543',
        recipientMobileConfidence: 98,
        direction: 'OUTBOUND',
        directionConfidence: 98,
        transactionStatus: 'SUCCESS',
        statusConfidence: 99,
        transactionTypeSuggestion: 'SEND_MONEY',
        typeConfidence: 97,
        rawExtractedText: `JazzCash Instant Transfer\nTransaction ID: ${dupRef}\nAmount: PKR ${existing ? existing.serviceAmount : 4500}.00\nFrom: 0300-1234567\nTo: 0302-9876543\nDate: 2026-10-03\nStatus: SUCCESSFUL`,
        warnings: [
          `DUPLICATE REFERENCE DETECTED: Reference '${dupRef}' has already been recorded in ledger.`,
          'Posting this transaction again will create a double-entry discrepancy.',
        ],
        duplicateCandidate: existing
          ? {
              transactionId: existing.id,
              transactionNo: existing.transactionNo,
              officialReference: existing.officialReference,
              postedAt: existing.postedAt,
              amount: existing.serviceAmount,
            }
          : {
              transactionId: 'TXN-MS-0001',
              transactionNo: 'TXN-MS-0001',
              officialReference: dupRef,
              postedAt: new Date().toISOString(),
              amount: 4500,
            },
      };
    }

    // Default / Custom Image Upload
    const customRef = `TID-${Math.floor(10000000000 + Math.random() * 90000000000)}`;
    const duplicate = existingTransactions.find((t: MoneyServiceTransaction) => t.officialReference === customRef);

    return {
      scanId: `SCAN-JC-${Date.now().toString().slice(-6)}`,
      sourceImageUri: options.sourceImageUri || '/assets/mock-receipts/jazzcash-cashin.png',
      capturedAt: new Date().toISOString(),
      fileName: options.fileName || 'jazzcash_receipt.jpg',
      fileSize: options.fileSize || '420 KB',
      detectedProvider: 'JazzCash',
      providerConfidence: 99,
      officialReference: customRef,
      referenceConfidence: 99,
      transactionDate: new Date().toISOString().split('T')[0],
      dateConfidence: 99,
      transactionTime: '14:22',
      timeConfidence: 98,
      amount: 5000,
      amountConfidence: 99,
      senderName: 'Muhammad Laghari',
      senderNameConfidence: 96,
      senderMobile: '03009281726',
      senderMobileConfidence: 98,
      recipientName: 'Tariq Ali',
      recipientNameConfidence: 95,
      recipientMobile: '03041928374',
      recipientMobileConfidence: 99,
      direction: 'OUTBOUND',
      directionConfidence: 98,
      transactionStatus: 'SUCCESS',
      statusConfidence: 99,
      transactionTypeSuggestion: 'SEND_MONEY',
      typeConfidence: 98,
      rawExtractedText: `JazzCash Confirmation\nTransaction ID: ${customRef}\nAmount: Rs 5,000.00\nFee: Rs 0.00\nFrom: Muhammad Laghari (03009281726)\nTo: Tariq Ali (03041928374)\nDate: ${new Date().toISOString().split('T')[0]} 14:22:15\nStatus: SUCCESSFUL`,
      warnings: [],
      duplicateCandidate: duplicate
        ? {
            transactionId: duplicate.id,
            transactionNo: duplicate.transactionNo,
            officialReference: duplicate.officialReference,
            postedAt: duplicate.postedAt,
            amount: duplicate.serviceAmount,
          }
        : undefined,
    };
  }
}

class ReceiptExtractionService {
  private adapter: ReceiptExtractionAdapter;
  private recentScans: ReceiptExtractionResult[] = [];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.adapter = new MockReceiptExtractionAdapter();
  }

  setAdapter(adapter: ReceiptExtractionAdapter) {
    this.adapter = adapter;
  }

  async extractMoneyReceipt(options: ExtractReceiptOptions): Promise<ReceiptExtractionResult> {
    const result = await this.adapter.extract(options);

    // Dynamic duplicate check against current ledger
    const existing = moneyServiceMockService
      .getAllTransactions()
      .find((t: MoneyServiceTransaction) => t.officialReference && t.officialReference === result.officialReference);

    if (existing && !result.duplicateCandidate) {
      result.duplicateCandidate = {
        transactionId: existing.id,
        transactionNo: existing.transactionNo,
        officialReference: existing.officialReference,
        postedAt: existing.postedAt,
        amount: existing.serviceAmount,
      };
      if (!result.warnings.some((w) => w.includes('DUPLICATE REFERENCE'))) {
        result.warnings.unshift(
          `DUPLICATE REFERENCE DETECTED: Reference '${result.officialReference}' matches existing posted transaction ${existing.transactionNo}.`
        );
      }
    }

    this.recentScans.unshift(result);
    if (this.recentScans.length > 20) {
      this.recentScans.pop();
    }

    this.notify();
    return result;
  }

  async extractEasyLoadReceipt(
    options: ExtractReceiptOptions
  ): Promise<EasyLoadReceiptExtractionResult> {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const sampleId = options.sampleId || 'el-jazz-1000';
    const preset =
      SAMPLE_EASYLOAD_PRESETS.find((p) => p.id === sampleId) || SAMPLE_EASYLOAD_PRESETS[0];

    const isLowConf = sampleId === 'el-low-conf';
    const refConf = isLowConf ? 52 : 97;
    const mobConf = isLowConf ? 58 : 98;
    const amtConf = isLowConf ? 74 : 98;
    const lowFields: string[] = [];
    if (refConf < 80) lowFields.push('officialReference');
    if (mobConf < 80) lowFields.push('customerMobile');
    if (amtConf < 80) lowFields.push('faceValue');

    const warnings: string[] = [];
    if (isLowConf) {
      warnings.push('Low OCR confidence on mobile number and official reference. Human verification required.');
    }

    const dup = easyLoadMockService
      .getTransactions('ALL')
      .find(
        (t) =>
          t.officialReference &&
          t.officialReference.trim().toLowerCase() === preset.officialReference.toLowerCase() &&
          t.status !== 'REVERSED'
      );
    if (dup) {
      warnings.unshift(
        `DUPLICATE REFERENCE DETECTED: ${preset.officialReference} matches ${dup.transactionNo}.`
      );
    }

    return {
      scanId: `SCAN-EL-${Date.now().toString().slice(-6)}`,
      capturedAt: new Date().toISOString(),
      fileName: options.fileName || `${sampleId}.jpg`,
      providerId: preset.providerId,
      providerName: preset.providerName,
      providerConfidence: isLowConf ? 72 : 98,
      customerMobile: preset.customerMobile,
      mobileConfidence: mobConf,
      faceValue: preset.faceValue,
      amountConfidence: amtConf,
      officialReference: preset.officialReference,
      referenceConfidence: refConf,
      overallConfidence: isLowConf ? 54 : 97,
      lowConfidenceFields: lowFields,
      warnings,
      rawExtractedText: `${preset.providerName} E-Load Voucher\nRef: ${preset.officialReference}\nMobile: ${preset.customerMobile}\nFace Value: Rs ${preset.faceValue}`,
    };
  }

  getRecentScans(): ReceiptExtractionResult[] {
    return [...this.recentScans];
  }

  getScanById(scanId: string): ReceiptExtractionResult | undefined {
    return this.recentScans.find((s) => s.scanId === scanId);
  }

  deleteScan(scanId: string) {
    this.recentScans = this.recentScans.filter((s) => s.scanId !== scanId);
    this.notify();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }
}

export const receiptExtractionService = new ReceiptExtractionService();

/**
 * Unified 3-Mode Live Camera Operational Scanner Component
 * Responsive across Mobile (320px–430px rear camera), Tablet, Laptop & Desktop webcam.
 * Accessible to SUPER_ADMIN, ADMIN, and SALES within strict branch scope.
 *
 * Modes:
 * 1. PRODUCT_BARCODE -> Identify Product/IMEI -> Hand off cleanly to POS Sale mode
 * 2. EASY_LOAD_RECEIPT -> Capture/Upload -> Preview -> Extract Draft -> Review/Verify -> Canonical Easy Load Posting
 * 3. MONEY_TRANSFER_RECEIPT -> Capture/Upload -> Preview -> Extract Draft -> Manual Service Charge -> Canonical Money Service Posting
 *
 * Strictly zero direct financial auto-posting from AI OCR.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  Image as ImageIcon,
  Barcode,
  Zap,
  Send,
  ArrowRight,
  RotateCcw,
  Building2,
  Trash2,
  ShieldCheck,
  RefreshCw,
  Flashlight,
  SwitchCamera,
  X,
  Check,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { shiftMockService, ShiftRecord } from '../../services/shift/shiftMockService';
import { productMockService } from '../../services/inventory/productMockService';
import { inventoryStockService } from '../../services/inventory/inventoryStockService';
import { inventoryDeviceMockService } from '../../services/inventory/inventoryDeviceMockService';
import { posCartService } from '../../services/sales/posCartService';
import { paymentAccountMockService } from '../../services/account/paymentAccountMockService';
import { loadProviderMockService } from '../../services/easyLoad/loadProviderMockService';
import { loadAccountMockService } from '../../services/easyLoad/loadAccountMockService';
import { customerMockService } from '../../services/customer/customerMockService';
import { receiptExtractionService } from '../../services/scanner/receiptExtractionService';
import {
  scannerDraftService,
  EasyLoadScanDraft,
} from '../../services/scanner/scannerDraftService';
import { moneyServiceDraftService } from '../../services/moneyService/moneyServiceDraftService';
import { moneyServiceMockService } from '../../services/moneyService/moneyServiceMockService';
import { MoneyServiceDraft, MoneyServiceTransactionType } from '../../types/moneyService';
import { Product, InventoryDevice } from '../../types/inventory';
import { useToast } from '../ui/toast';
import { CurrencyText } from '../ui/currency-text';
import {
  CameraStatus,
  isLiveCameraSupported,
  getCameraConstraints,
  mapCameraErrorToUserMessage,
  stopMediaStream,
  captureVideoFrameDataUrl,
  detectBarcodeFromSource,
} from '../../utils/cameraMedia';

export type UnifiedScannerMode =
  | 'PRODUCT_BARCODE'
  | 'EASY_LOAD_RECEIPT'
  | 'MONEY_TRANSFER_RECEIPT';

export interface UnifiedScannerViewProps {
  initialMode?: UnifiedScannerMode;
  onOpenPosSale: () => void;
  onNavigateTab?: (tabId: string) => void;
}

export const UnifiedScannerView: React.FC<UnifiedScannerViewProps> = ({
  initialMode = 'PRODUCT_BARCODE',
  onOpenPosSale,
  onNavigateTab,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches, setCurrentBranch } = useBranch();
  const toast = useToast();

  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const isAdmin = session?.user.role === 'ADMIN';
  const isMgmt = isSuperAdmin || isAdmin;
  const userId = session?.user.id || 'USR-SL-001';
  const userName = session?.user.fullName || 'Operator';
  const userRole = session?.user.role || 'SALES';

  const needsBranchSelection = isSuperAdmin && (!currentBranchId || currentBranchId === 'ALL');
  const branchId = isSuperAdmin
    ? currentBranchId === 'ALL'
      ? ''
      : currentBranchId
    : session?.assignedBranch || '';

  const [mode, setMode] = useState<UnifiedScannerMode>(initialMode);
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const resolveShift = (bId: string): ShiftRecord | undefined => {
    if (!bId) return undefined;
    const own = shiftMockService.getActiveShiftForUser(userId);
    if (own && own.branchId === bId && own.status === 'ACTIVE') return own;
    if (isMgmt) return shiftMockService.getShifts(bId, 'ACTIVE')[0];
    return undefined;
  };

  const [activeShift, setActiveShift] = useState<ShiftRecord | undefined>(() => resolveShift(branchId));
  const [msDrafts, setMsDrafts] = useState<MoneyServiceDraft[]>(() => moneyServiceDraftService.getDrafts());
  const [elDrafts, setElDrafts] = useState<EasyLoadScanDraft[]>(() => scannerDraftService.getEasyLoadDrafts());

  useEffect(() => {
    const sync = () => {
      setActiveShift(resolveShift(branchId));
      setMsDrafts(moneyServiceDraftService.getDrafts());
      setElDrafts(scannerDraftService.getEasyLoadDrafts());
    };
    sync();
    const u1 = shiftMockService.subscribe(sync);
    const u2 = moneyServiceDraftService.subscribe(sync);
    const u3 = scannerDraftService.subscribe(sync);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [branchId, userId]);

  // ------------------------------------------------------------------
  // LIVE CAMERA & CAPTURE / UPLOAD PREVIEW ENGINE
  // ------------------------------------------------------------------
  const videoRef = useRef<HTMLVideoElement>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('IDLE');
  const [cameraMessage, setCameraMessage] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [availableCameraCount, setAvailableCameraCount] = useState<number>(0);
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchEnabled, setTorchEnabled] = useState<boolean>(false);

  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [previewSource, setPreviewSource] = useState<'CAMERA' | 'UPLOAD' | null>(null);

  const releaseCamera = useCallback(() => {
    stopMediaStream(activeStreamRef.current);
    activeStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchEnabled(false);
    setTorchSupported(false);
  }, []);

  const startLiveCamera = useCallback(
    async (preferredFacing: 'environment' | 'user' = facingMode) => {
      releaseCamera();
      if (!isLiveCameraSupported()) {
        const mapped = mapCameraErrorToUserMessage(new Error('No camera unsupported'));
        setCameraStatus(mapped.status);
        setCameraMessage(mapped.userMessage);
        return;
      }

      setCameraStatus('REQUESTING_PERMISSION');
      setCameraMessage('Requesting camera permission...');

      try {
        const stream = await navigator.mediaDevices.getUserMedia(
          getCameraConstraints(preferredFacing)
        );
        activeStreamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {
            // Safari/autoplay may resolve automatically via autoPlay + muted
          });
        }

        // Probe torch capability safely (only display control when genuinely supported)
        const track = stream.getVideoTracks?.()[0];
        const caps =
          track && typeof track.getCapabilities === 'function'
            ? (track.getCapabilities() as { torch?: boolean })
            : undefined;
        setTorchSupported(Boolean(caps?.torch));

        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devs) => {
              const videoDevs = devs.filter((d) => d.kind === 'videoinput');
              setAvailableCameraCount(videoDevs.length);
            })
            .catch(() => setAvailableCameraCount(0));
        }

        setCameraStatus('READY');
        setCameraMessage('');
      } catch (err) {
        releaseCamera();
        const mapped = mapCameraErrorToUserMessage(err);
        setCameraStatus(mapped.status);
        setCameraMessage(mapped.userMessage);
      }
    },
    [facingMode, releaseCamera]
  );

  // Start camera on mount if supported & no preview image active; stop cleanly on unmount / tab hidden
  useEffect(() => {
    if (!session) {
      releaseCamera();
      return;
    }
    if (!previewImageUrl) {
      startLiveCamera(facingMode);
    }

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        releaseCamera();
      }
    };
    const handleUnload = () => releaseCamera();

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handleUnload);
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handleUnload);
      }
      releaseCamera();
    };
  }, [session, facingMode, previewImageUrl, startLiveCamera, releaseCamera]);

  const handleToggleTorch = async () => {
    const track = activeStreamRef.current?.getVideoTracks?.()[0];
    if (!track || !torchSupported) return;
    const next = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchEnabled(next);
    } catch {
      toast.info('Flash toggle unavailable on this camera.');
    }
  };

  const handleSwitchCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
  };

  // ------------------------------------------------------------------
  // MODE 1: PRODUCT BARCODE SCANNER STATE & LIVE DETECTION
  // ------------------------------------------------------------------
  const [barcodeInput, setBarcodeInput] = useState('');
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [matchedDevice, setMatchedDevice] = useState<InventoryDevice | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [barcodeNotFound, setBarcodeNotFound] = useState(false);

  const handleIdentifyBarcode = useCallback(
    (rawCode: string) => {
      const code = (rawCode || '').trim();
      setBarcodeError(null);
      setBarcodeNotFound(false);
      setMatchedProduct(null);
      setMatchedDevice(null);

      if (!code) {
        setBarcodeError('Enter or scan a product barcode or IMEI.');
        return;
      }

      const dev = inventoryDeviceMockService.getDeviceByImeiOrSerial(code);
      if (dev) {
        const prod = productMockService.getProductById(dev.productId);
        if (!prod || prod.status !== 'ACTIVE') {
          setBarcodeNotFound(true);
          setBarcodeError(`Product Not Found for device code "${code}".`);
          return;
        }
        if (branchId && dev.branchId !== branchId) {
          setBarcodeError(`Device IMEI ${dev.imei1} belongs to branch ${dev.branchId}, not ${branchId}.`);
          return;
        }
        if (dev.stockStatus !== 'AVAILABLE') {
          setBarcodeError(`Device IMEI ${dev.imei1} is ${dev.stockStatus} and cannot be sold.`);
          return;
        }
        setMatchedProduct(prod);
        setMatchedDevice(dev);
        return;
      }

      const prod = productMockService.getProductByBarcode(code) || productMockService.getProductBySku(code);
      if (!prod || prod.status !== 'ACTIVE') {
        setBarcodeNotFound(true);
        setBarcodeError(`Product Not Found for code "${code}".`);
        return;
      }
      setMatchedProduct(prod);
    },
    [branchId]
  );

  // Continuous throttled BarcodeDetector loop when live camera is active in PRODUCT_BARCODE mode
  useEffect(() => {
    if (
      mode !== 'PRODUCT_BARCODE' ||
      cameraStatus !== 'READY' ||
      Boolean(previewImageUrl) ||
      typeof window === 'undefined'
    ) {
      return;
    }

    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (cancelled || !videoRef.current || videoRef.current.readyState < 2) return;
      const detected = await detectBarcodeFromSource(videoRef.current);
      if (!cancelled && detected) {
        setBarcodeInput(detected);
        handleIdentifyBarcode(detected);
      }
    }, 550);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [mode, cameraStatus, previewImageUrl, handleIdentifyBarcode]);

  const handleSendScannedBarcodeToPos = () => {
    const code = matchedDevice
      ? matchedDevice.imei1
      : matchedProduct?.barcode || matchedProduct?.sku || barcodeInput;
    if (!code) return;
    posCartService.setPendingScanCode(code);
    onOpenPosSale();
  };

  // ------------------------------------------------------------------
  // MODE 2: EASY LOAD RECEIPT SCANNER STATE
  // ------------------------------------------------------------------
  const [activeElDraft, setActiveElDraft] = useState<EasyLoadScanDraft | null>(null);
  const [elProviderId, setElProviderId] = useState('PROV-JAZZ');
  const [elMobile, setElMobile] = useState('');
  const [elFace, setElFace] = useState('');
  const [elSell, setElSell] = useState('');
  const [elRef, setElRef] = useState('');
  const [elCustomerId, setElCustomerId] = useState('WALK-IN');
  const [elLoadAccId, setElLoadAccId] = useState('');
  const [elColAccId, setElColAccId] = useState('');
  const [isScanning, setIsScanning] = useState(false);

  const loadWallets = branchId ? loadAccountMockService.getLoadAccounts(branchId) : [];
  const branchPayAccounts = branchId
    ? paymentAccountMockService.getAccounts(branchId).filter((a) => a.type !== 'LOAD_WALLET' && a.status === 'ACTIVE')
    : [];
  const walletAccounts = branchPayAccounts.filter((a) => a.type !== 'PHYSICAL_CASH');
  const cashAccount = branchPayAccounts.find((a) => a.type === 'PHYSICAL_CASH') || branchPayAccounts[0];

  const loadElDraftIntoForm = (draft: EasyLoadScanDraft) => {
    setActiveElDraft(draft);
    setElProviderId(draft.providerId);
    setElMobile(draft.customerMobile);
    setElFace(String(draft.faceValue));
    setElSell(String(draft.customerCharged));
    setElRef(draft.officialReference);
    const matchedLoad = loadWallets.find((w) => w.providerId === draft.providerId) || loadWallets[0];
    setElLoadAccId(matchedLoad?.id || '');
    setElColAccId(cashAccount?.id || branchPayAccounts[0]?.id || '');
  };

  const handleVerifyAndPostEasyLoad = () => {
    if (!activeElDraft) return;
    if (!branchId) {
      toast.error('Select a specific branch before posting Easy Load.');
      return;
    }
    if (!activeShift) {
      toast.error('Start an active shift before posting.');
      return;
    }
    const prov = loadProviderMockService.getProviderById(elProviderId);
    const verified = scannerDraftService.verifyEasyLoadDraft(activeElDraft.id, {
      providerId: elProviderId,
      providerName: prov?.name || elProviderId,
      customerMobile: elMobile,
      faceValue: Number(elFace),
      customerCharged: Number(elSell || elFace),
      officialReference: elRef,
    });
    if (!verified.success) {
      toast.error(verified.error || 'Please confirm all fields.');
      return;
    }

    const res = scannerDraftService.postVerifiedEasyLoadDraft({
      draftId: activeElDraft.id,
      actorUserId: userId,
      branchId,
      shiftId: activeShift.id,
      counterId: activeShift.counterId,
      counterName: activeShift.counterName,
      loadAccountId: elLoadAccId,
      collectionAccountId: elColAccId,
      customerId: elCustomerId !== 'WALK-IN' ? elCustomerId : undefined,
    });
    if (!res.success) {
      toast.error(res.error || 'Posting Easy Load failed.');
      return;
    }
    toast.success(`Posted Easy Load ${res.transaction?.transactionNo} via Scanner.`);
    setActiveElDraft(null);
    setPreviewImageUrl(null);
    setPreviewSource(null);
  };

  // ------------------------------------------------------------------
  // MODE 3: MONEY TRANSFER RECEIPT SCANNER STATE
  // ------------------------------------------------------------------
  const [activeMsDraft, setActiveMsDraft] = useState<MoneyServiceDraft | null>(null);
  const [msType, setMsType] = useState<MoneyServiceTransactionType>('SEND_MONEY');
  const [msSourceAccId, setMsSourceAccId] = useState('');
  const [msDestAccId, setMsDestAccId] = useState('');
  const [msAmount, setMsAmount] = useState('');
  const [msManualCharge, setMsManualCharge] = useState(''); // NEVER invented by AI
  const [msRef, setMsRef] = useState('');
  const [msMobile, setMsMobile] = useState('');
  const [msCustomerId, setMsCustomerId] = useState('WALK-IN');

  const loadMsDraftIntoForm = (draft: MoneyServiceDraft) => {
    setActiveMsDraft(draft);
    setMsType(draft.transactionType);
    setMsAmount(draft.serviceAmount ? String(draft.serviceAmount) : '');
    setMsManualCharge(''); // Human operator enters/confirms charge explicitly
    setMsRef(draft.officialReference || '');
    setMsMobile(draft.customerMobile || '');
    const matchAcc = walletAccounts.find((a) =>
      a.provider.toLowerCase().includes((draft.provider || '').toLowerCase())
    );
    setMsSourceAccId(matchAcc?.id || walletAccounts[0]?.id || '');
    setMsDestAccId('');
  };

  const handleVerifyAndPostMoneyDraft = () => {
    if (!activeMsDraft) return;
    if (!branchId) {
      toast.error('Select a specific branch before posting Money Transfer.');
      return;
    }
    if (!activeShift) {
      toast.error('Start an active shift before posting.');
      return;
    }
    if (msManualCharge.trim() === '') {
      toast.error('Enter Manual Service Charge (Rs 0 or higher) before posting.');
      return;
    }

    const dup = moneyServiceMockService.getTransactionByReference(activeMsDraft.provider, msRef);
    if (dup) {
      toast.error(`Duplicate reference "${msRef}" already posted on ${dup.transactionNo}.`);
      return;
    }

    const verified = moneyServiceDraftService.verifyDraft(activeMsDraft.id, {
      transactionType: msType,
      sourceAccountId: msSourceAccId,
      destinationAccountId: msDestAccId || undefined,
      serviceAmount: Number(msAmount),
      feeAmount: Number(msManualCharge),
      officialReference: msRef,
      customerMobile: msMobile,
    });
    if (!verified.success) {
      toast.error(verified.error || 'Verification failed.');
      return;
    }

    const res = moneyServiceDraftService.postVerifiedDraft({
      draftId: activeMsDraft.id,
      actorUserId: userId,
      branchId,
      shiftId: activeShift.id,
      counterId: activeShift.counterId,
      counterName: activeShift.counterName,
      sourceAccountId: msSourceAccId,
      destinationAccountId: msDestAccId || undefined,
      cashAccountId: cashAccount?.id,
      manualServiceCharge: Number(msManualCharge),
      customerId: msCustomerId !== 'WALK-IN' ? msCustomerId : undefined,
    });

    if (!res.success) {
      toast.error(res.error || 'Money Service posting failed.');
      return;
    }
    toast.success(`Posted ${res.transaction?.transactionNo} via Scanner.`);
    setActiveMsDraft(null);
    setPreviewImageUrl(null);
    setPreviewSource(null);
  };

  // ------------------------------------------------------------------
  // UNIFIED CAPTURE / UPLOAD HANDLERS
  // ------------------------------------------------------------------
  const handleCaptureFromLiveCamera = async () => {
    if (cameraStatus === 'READY' && videoRef.current) {
      if (mode === 'PRODUCT_BARCODE') {
        const detected = await detectBarcodeFromSource(videoRef.current);
        if (detected) {
          setBarcodeInput(detected);
          handleIdentifyBarcode(detected);
          toast.success(`Detected barcode: ${detected}`);
          return;
        }
      }
      const dataUrl = captureVideoFrameDataUrl(videoRef.current);
      if (dataUrl) {
        releaseCamera();
        setPreviewImageUrl(dataUrl);
        setPreviewSource('CAMERA');
        return;
      }
    }
    cameraFallbackInputRef.current?.click();
  };

  const handleFileSelected = (
    e: React.ChangeEvent<HTMLInputElement>,
    source: 'CAMERA' | 'UPLOAD'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        releaseCamera();
        setPreviewImageUrl(reader.result);
        setPreviewSource(source);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleContinueWithPreviewImage = async () => {
    if (mode === 'EASY_LOAD_RECEIPT') {
      const firstProvider = loadProviderMockService.getActiveProviders()[0];
      const draft = scannerDraftService.createEasyLoadDraftFromScan({
        scanId: `SCAN-EL-${Date.now().toString().slice(-6)}`,
        providerId: firstProvider?.id || '',
        providerName: firstProvider?.name || '',
        customerMobile: '',
        faceValue: 0,
        customerCharged: 0,
        officialReference: '',
        overallConfidence: 0,
        lowConfidenceFields: ['customerMobile', 'faceValue', 'officialReference'],
        warnings: ['Captured receipt image ready. Enter and verify voucher fields before posting.'],
        branchId: branchId || undefined,
        actorUserId: userId,
        actorUserName: userName,
        actorRole: userRole,
      });
      loadElDraftIntoForm(draft);
    } else if (mode === 'MONEY_TRANSFER_RECEIPT') {
      const scanId = `SCAN-MS-${Date.now().toString().slice(-6)}`;
      const draft = moneyServiceDraftService.createDraftFromScan(
        {
          scanId,
          detectedProvider: 'JazzCash',
          providerConfidence: 0,
          officialReference: '',
          referenceConfidence: 0,
          transactionDate: new Date().toISOString().split('T')[0],
          dateConfidence: 0,
          transactionTime: '',
          timeConfidence: 0,
          amount: 0,
          amountConfidence: 0,
          direction: 'OUTBOUND',
          directionConfidence: 0,
          transactionStatus: 'SUCCESS',
          statusConfidence: 0,
          transactionTypeSuggestion: 'SEND_MONEY',
          typeConfidence: 0,
          capturedAt: new Date().toISOString(),
          fileName: 'captured-slip.jpg',
          rawExtractedText: '',
          warnings: ['Captured transfer slip ready. Verify account, amount, reference, and enter service charge.'],
        },
        {
          branchId: branchId || undefined,
          createdByUserId: userId,
          createdByUserName: userName,
          createdByRole: userRole,
        }
      );
      loadMsDraftIntoForm(draft);
    } else {
      // Attempt image-element barcode detection before fallback notice
      if (previewImageUrl && typeof Image !== 'undefined') {
        const img = new Image();
        img.src = previewImageUrl;
        await new Promise((res) => {
          img.onload = res;
          img.onerror = res;
        });
        const detected = await detectBarcodeFromSource(img);
        if (detected) {
          setBarcodeInput(detected);
          handleIdentifyBarcode(detected);
          setPreviewImageUrl(null);
          setPreviewSource(null);
          return;
        }
      }
      if (barcodeInput.trim()) {
        handleIdentifyBarcode(barcodeInput.trim());
      } else {
        setBarcodeError('Enter the printed barcode or IMEI below to match this item.');
      }
    }
  };

  const handleRetakeOrRemovePreview = () => {
    setPreviewImageUrl(null);
    setPreviewSource(null);
  };

  return (
    <div className="space-y-3.5 pb-6">
      {/* 1. Header & Active Branch */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Unified Scanner</h2>
          <p className="text-[11px] text-slate-500 truncate">
            Live Camera · Barcode, Easy Load & Money Transfer Slips
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-800 border border-orange-200 shrink-0">
          {branchId || 'Select Branch'}
        </span>
      </div>

      {needsBranchSelection && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-amber-900">
            <Building2 className="h-4 w-4 text-amber-600" />
            <span>Select Concrete Operating Branch (ALL prohibited)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {branches
              .filter((b) => b.status === 'ACTIVE')
              .map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setCurrentBranch(b.id)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold cursor-pointer hover:bg-amber-100"
                >
                  {b.name}
                </button>
              ))}
          </div>
        </div>
      )}

      {/* 2. Mode Switcher Tabs */}
      <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 text-[11px]">
        <button
          type="button"
          onClick={() => setMode('PRODUCT_BARCODE')}
          className={cn(
            'py-2 px-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer',
            mode === 'PRODUCT_BARCODE'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Barcode className="h-3.5 w-3.5 text-orange-600 shrink-0" />
          <span className="truncate">Barcode</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('EASY_LOAD_RECEIPT')}
          className={cn(
            'py-2 px-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer',
            mode === 'EASY_LOAD_RECEIPT'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Zap className="h-3.5 w-3.5 text-orange-600 shrink-0" />
          <span className="truncate">Easy Load</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('MONEY_TRANSFER_RECEIPT')}
          className={cn(
            'py-2 px-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer',
            mode === 'MONEY_TRANSFER_RECEIPT'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Send className="h-3.5 w-3.5 text-orange-600 shrink-0" />
          <span className="truncate">Money Slip</span>
        </button>
      </div>

      {/* Hidden File Inputs (Mobile fallback capture + Universal Upload Image) */}
      <input
        ref={cameraFallbackInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handleFileSelected(e, 'CAMERA')}
        className="hidden"
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => handleFileSelected(e, 'UPLOAD')}
        className="hidden"
      />

      {/* 3. RESPONSIVE LIVE CAMERA VIEWFINDER & CAPTURE / UPLOAD PREVIEW */}
      <div className="w-full max-w-[560px] mx-auto space-y-2.5">
        <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 shadow-sm">
          {previewImageUrl ? (
            <img
              src={previewImageUrl}
              alt="Captured or uploaded slip preview"
              className="w-full h-full object-contain bg-slate-950"
            />
          ) : cameraStatus === 'READY' || cameraStatus === 'REQUESTING_PERMISSION' ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {/* Clean 4-Corner Orange / White Scan Frame Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-7">
                <div className="relative w-full max-w-[260px] h-full max-h-[175px]">
                  <span className="absolute top-0 left-0 h-5 w-5 border-t-[3px] border-l-[3px] border-orange-500 rounded-tl-md" />
                  <span className="absolute top-0 right-0 h-5 w-5 border-t-[3px] border-r-[3px] border-orange-500 rounded-tr-md" />
                  <span className="absolute bottom-0 left-0 h-5 w-5 border-b-[3px] border-l-[3px] border-orange-500 rounded-bl-md" />
                  <span className="absolute bottom-0 right-0 h-5 w-5 border-b-[3px] border-r-[3px] border-orange-500 rounded-br-md" />
                </div>
              </div>

              {/* Camera Top Status & Conditional Controls */}
              <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                <span className="px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[10px] font-medium backdrop-blur-xs">
                  {cameraStatus === 'REQUESTING_PERMISSION'
                    ? 'Requesting Camera...'
                    : mode === 'PRODUCT_BARCODE'
                    ? 'CODE128 / Barcode Ready'
                    : 'Align Receipt Within Frame'}
                </span>
                <div className="flex items-center gap-1.5">
                  {availableCameraCount > 1 && (
                    <button
                      type="button"
                      onClick={handleSwitchCamera}
                      aria-label="Switch camera"
                      className="p-2 rounded-full bg-slate-900/75 text-white hover:bg-slate-900 cursor-pointer"
                    >
                      <SwitchCamera className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {torchSupported && (
                    <button
                      type="button"
                      onClick={handleToggleTorch}
                      aria-label="Toggle flash"
                      className={cn(
                        'p-2 rounded-full cursor-pointer',
                        torchEnabled
                          ? 'bg-orange-500 text-white'
                          : 'bg-slate-900/75 text-white hover:bg-slate-900'
                      )}
                    >
                      <Flashlight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            /* Permission Denied / Unavailable / Camera Error Fallback */
            <div className="w-full h-full flex flex-col items-center justify-center p-5 text-center space-y-3 bg-slate-900 text-white">
              <div className="h-10 w-10 rounded-full bg-white/10 flex items-center justify-center">
                <Camera className="h-5 w-5 text-orange-400" />
              </div>
              <p className="text-xs text-slate-200 max-w-[290px] leading-relaxed">
                {cameraMessage || 'Live camera unavailable. Use Upload Image or enter code below.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => startLiveCamera(facingMode)}
                  className="px-3.5 h-9 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Try Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="px-3.5 h-9 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-orange-600" />
                  <span>Upload Image</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Capture / Preview Action Bar */}
        {previewImageUrl ? (
          <div className="flex flex-wrap gap-2">
            {previewSource === 'CAMERA' ? (
              <button
                type="button"
                onClick={handleRetakeOrRemovePreview}
                className="flex-1 h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Retake</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="flex-1 h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="h-4 w-4 text-orange-600" />
                  <span>Replace Image</span>
                </button>
                <button
                  type="button"
                  onClick={handleRetakeOrRemovePreview}
                  className="px-3.5 h-11 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                  <span>Remove Image</span>
                </button>
              </>
            )}
            <button
              type="button"
              disabled={isScanning}
              onClick={handleContinueWithPreviewImage}
              className="flex-1 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Check className="h-4 w-4" />
              <span>{previewSource === 'CAMERA' ? 'Use Photo' : 'Continue'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCaptureFromLiveCamera}
              className="h-12 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              <span>{mode === 'PRODUCT_BARCODE' ? 'Capture Frame' : 'Capture Receipt'}</span>
            </button>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="h-12 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-semibold text-xs flex items-center justify-center gap-2 shadow-2xs cursor-pointer"
            >
              <ImageIcon className="h-4 w-4 text-orange-600" />
              <span>Upload Image</span>
            </button>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* MODE 1: PRODUCT BARCODE / IMEI SCAN-TO-POS                        */}
      {/* ================================================================= */}
      {mode === 'PRODUCT_BARCODE' && (
        <div className="space-y-3">
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3">
            <label className="text-xs font-semibold text-slate-800 block">
              Manual Fallback — Barcode / IMEI / Serial / SKU
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleIdentifyBarcode(barcodeInput);
                  }
                }}
                placeholder="e.g. LGC-ACC0001-0001 or IMEI"
                className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-slate-300 font-mono text-xs bg-white focus:outline-none focus:border-orange-500"
              />
              <button
                type="button"
                onClick={() => handleIdentifyBarcode(barcodeInput)}
                className="px-4 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shrink-0 cursor-pointer shadow-2xs"
              >
                Detect
              </button>
            </div>

            {barcodeError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-semibold text-amber-900 block">
                    {barcodeNotFound ? 'Product Not Found' : 'Scan Notice'}
                  </span>
                  <span className="text-[11px] text-amber-800">{barcodeError}</span>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setBarcodeInput('');
                      setBarcodeError(null);
                      setBarcodeNotFound(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                  {isMgmt && barcodeNotFound && onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('inventory')}
                      className="px-2.5 py-1 rounded-lg bg-orange-500 text-white font-semibold cursor-pointer"
                    >
                      New Product
                    </button>
                  )}
                </div>
              </div>
            )}

            {matchedProduct && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase text-emerald-700 block">
                      {matchedDevice ? 'Exact IMEI Device Identified' : 'Canonical Product Identified'}
                    </span>
                    <h4 className="font-semibold text-slate-900 text-sm truncate">{matchedProduct.name}</h4>
                    <span className="font-mono text-[11px] text-slate-600 block">
                      SKU: {matchedProduct.sku} · Barcode: {matchedProduct.barcode || 'None'}
                    </span>
                    {matchedDevice && (
                      <span className="font-mono text-[11px] text-orange-800 block mt-0.5">
                        IMEI: {matchedDevice.imei1} ({matchedDevice.condition})
                      </span>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <CurrencyText amount={matchedProduct.defaultSalePrice} size="sm" className="font-semibold text-slate-900 block" />
                    <span className="text-[10px] text-emerald-800 font-semibold">
                      Stock: {branchId ? inventoryStockService.getAvailableQuantity(matchedProduct.id, branchId) : '-'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSendScannedBarcodeToPos}
                  disabled={!branchId}
                  className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Open in POS Sale</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 2: EASY LOAD RECEIPT SCANNER (DRAFT -> REVIEW -> POST)       */}
      {/* ================================================================= */}
      {mode === 'EASY_LOAD_RECEIPT' && (
        <div className="space-y-3">
          {!activeElDraft ? (
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
              <span className="text-xs font-semibold text-slate-800 block">
                Easy Load Receipt Capture
              </span>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Capture a receipt photo or upload an image above to extract voucher details into an unposted Easy Load draft for verification.
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-semibold text-slate-900">
                  Review Easy Load Draft ({activeElDraft.overallConfidence}% conf.)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    scannerDraftService.discardEasyLoadDraft(activeElDraft.id);
                    setActiveElDraft(null);
                  }}
                  className="text-rose-600 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Discard
                </button>
              </div>

              {activeElDraft.warnings.map((w, i) => (
                <div key={i} className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  {w}
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Provider</label>
                  <select
                    value={elProviderId}
                    onChange={(e) => setElProviderId(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    {loadProviderMockService.getActiveProviders().map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Customer Mobile</label>
                  <input
                    type="tel"
                    value={elMobile}
                    onChange={(e) => setElMobile(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Face Value</label>
                  <input
                    type="number"
                    value={elFace}
                    onChange={(e) => setElFace(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Selling Price</label>
                  <input
                    type="number"
                    value={elSell}
                    onChange={(e) => setElSell(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Load Wallet</label>
                  <select
                    value={elLoadAccId}
                    onChange={(e) => setElLoadAccId(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    {loadWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} (Rs {w.currentBalance.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Payment Account</label>
                  <select
                    value={elColAccId}
                    onChange={(e) => setElColAccId(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    {branchPayAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} (Rs {a.currentBalance.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <input
                type="text"
                value={elRef}
                onChange={(e) => setElRef(e.target.value)}
                placeholder="Official Provider Reference"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono"
              />

              <button
                type="button"
                onClick={handleVerifyAndPostEasyLoad}
                className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer"
              >
                Post Easy Load
              </button>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 3: MONEY TRANSFER RECEIPT SCANNER (DRAFT -> MANUAL CHARGE)   */}
      {/* ================================================================= */}
      {mode === 'MONEY_TRANSFER_RECEIPT' && (
        <div className="space-y-3">
          {!activeMsDraft ? (
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
              <span className="text-xs font-semibold text-slate-800 block">
                Money Transfer Slip Capture
              </span>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Capture a transfer receipt photo or upload an image above to verify account legs and enter the manual service charge before posting.
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-semibold text-slate-900">
                  Review Money Transfer Draft ({activeMsDraft.extractedConfidence || 90}% conf.)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    moneyServiceDraftService.discardDraft(activeMsDraft.id);
                    setActiveMsDraft(null);
                  }}
                  className="text-rose-600 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Discard
                </button>
              </div>

              {activeMsDraft.scanResult?.warnings.map((w, i) => (
                <div key={i} className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  {w}
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Transaction Type</label>
                  <select
                    value={msType}
                    onChange={(e) => setMsType(e.target.value as MoneyServiceTransactionType)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="SEND_MONEY">Send Money</option>
                    <option value="CASH_OUT">Cash Out</option>
                    <option value="OTHER_SERVICE">Customer Transfer (From -&gt; To)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Principal Amount</label>
                  <input
                    type="number"
                    value={msAmount}
                    onChange={(e) => setMsAmount(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Manual Service Charge (Rs) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={msManualCharge}
                    onChange={(e) => setMsManualCharge(e.target.value)}
                    placeholder="Enter operator fee"
                    className="w-full h-10 px-2.5 rounded-xl border border-orange-300 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Official Reference</label>
                  <input
                    type="text"
                    value={msRef}
                    onChange={(e) => setMsRef(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">From / Wallet Account</label>
                  <select
                    value={msSourceAccId}
                    onChange={(e) => setMsSourceAccId(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    {walletAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} (Avail: Rs {a.currentBalance.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Customer</label>
                  <select
                    value={msCustomerId}
                    onChange={(e) => setMsCustomerId(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="WALK-IN">Walk-In Customer</option>
                    {customerMockService.getCustomers().map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {msType === 'OTHER_SERVICE' && (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">To Account (Optional)</label>
                  <select
                    value={msDestAccId}
                    onChange={(e) => setMsDestAccId(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">External Recipient</option>
                    {walletAccounts
                      .filter((a) => a.id !== msSourceAccId)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} (Avail: Rs {a.currentBalance.toLocaleString()})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={handleVerifyAndPostMoneyDraft}
                className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer"
              >
                {msType === 'CASH_OUT' ? 'Cash Out' : 'Send Money'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Pending Scanner Drafts Queue Summary */}
      {(elDrafts.length > 0 || msDrafts.length > 0) && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
          <span className="text-slate-600 font-medium">
            Unposted Scanner Drafts: {elDrafts.length} Easy Load · {msDrafts.length} Money Service
          </span>
          <ShieldCheck className="h-4 w-4 text-orange-600" />
        </div>
      )}
    </div>
  );
};

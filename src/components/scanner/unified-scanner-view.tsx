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
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { posCartService } from '../../services/sales/posCartService';
import { customerMockService } from '../../services/customer/customerMockService';
import {
  scannerDraftService,
  EasyLoadScanDraft,
} from '../../services/scanner/scannerDraftService';
import { moneyServiceDraftService } from '../../services/moneyService/moneyServiceDraftService';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import {
  detectPakistaniNetworkFromMobile,
  matchNetworkProvider,
} from '../../utils/pakistanMobileNetwork';

const matchNetworkByName = <T extends { id: string; name?: string; code?: string }>(
  networks: T[],
  rawName: string,
  mobile?: string
): T | undefined => {
  const lower = String(rawName || '').trim().toLowerCase();
  if (lower) {
    const exact = networks.find(
      (n) => (n.name || '').toLowerCase() === lower || (n.code || '').toLowerCase() === lower
    );
    if (exact) return exact;
    const partial = networks.find(
      (n) =>
        (n.name || '').toLowerCase().includes(lower) ||
        lower.includes((n.name || '').toLowerCase()) ||
        (n.code || '').toLowerCase().includes(lower)
    );
    if (partial) return partial;
  }
  return mobile ? matchNetworkProvider(networks, detectPakistaniNetworkFromMobile(mobile)) : undefined;
};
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
  const { currentBranchId, currentBranch, branches, setCurrentBranch } = useBranch();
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
  const [previewFileMeta, setPreviewFileMeta] = useState<{
    fileName: string;
    mimeType: string;
    fileSize: number;
  } | null>(null);
  const [aiExtractError, setAiExtractError] = useState<string | null>(null);
  const [elAiExtractError, setElAiExtractError] = useState<string | null>(null);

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
  // MODE 1: PRODUCT BARCODE SCANNER STATE & LIVE POSTGRESQL LOOKUP
  // ------------------------------------------------------------------
  const [barcodeInput, setBarcodeInput] = useState('');
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [matchedDevice, setMatchedDevice] = useState<InventoryDevice | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [barcodeNotFound, setBarcodeNotFound] = useState(false);
  const [liveProducts, setLiveProducts] = useState<Product[]>([]);
  const [liveStockMap, setLiveStockMap] = useState<Record<string, number>>({});
  const [liveDevices, setLiveDevices] = useState<InventoryDevice[]>([]);
  const [inventoryLoadError, setInventoryLoadError] = useState<string | null>(null);
  const [isLoadingInventory, setIsLoadingInventory] = useState(false);

  useEffect(() => {
    if (mode !== 'PRODUCT_BARCODE' || !branchId) return;
    let active = true;
    setIsLoadingInventory(true);
    setInventoryLoadError(null);
    Promise.all([
      inventoryApiService.listProducts(branchId),
      inventoryApiService.getBranchStock(branchId),
      inventoryApiService.getDevices(branchId),
    ])
      .then(([prodRes, stockRes, devRes]) => {
        if (!active) return;
        const prods = (prodRes?.products || []).map((p: any) => {
          const rawPrice =
            p.defaultSellingPrice !== undefined && p.defaultSellingPrice !== null
              ? Number(p.defaultSellingPrice)
              : p.defaultSalePrice !== undefined && p.defaultSalePrice !== null
              ? Number(p.defaultSalePrice)
              : NaN;
          return {
            ...p,
            id: p.id,
            sku: p.sku || '',
            barcode: p.barcode || '',
            name: p.name || '',
            status: p.status || 'ACTIVE',
            defaultSalePrice: Number.isFinite(rawPrice) ? rawPrice : NaN,
            defaultSellingPrice: Number.isFinite(rawPrice) ? rawPrice : NaN,
          } as Product;
        });
        setLiveProducts(prods);

        const sRows = stockRes?.stock || stockRes?.stocks || [];
        const sMap: Record<string, number> = {};
        for (const s of sRows) {
          if (s.productId && (!s.branchId || s.branchId === branchId)) {
            sMap[s.productId] = Number(s.quantity ?? 0);
          }
        }
        setLiveStockMap(sMap);

        const devs = (devRes?.devices || []).map((d: any) => ({
          ...d,
          stockStatus: d.stockStatus || d.status || 'UNKNOWN',
          condition: d.condition || 'STANDARD',
        })) as InventoryDevice[];
        setLiveDevices(devs);
      })
      .catch((err: any) => {
        if (!active) return;
        setInventoryLoadError(err?.message || 'Unable to load live branch inventory.');
      })
      .finally(() => {
        if (active) setIsLoadingInventory(false);
      });
    return () => {
      active = false;
    };
  }, [mode, branchId]);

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

      if (!branchId) {
        setBarcodeError('Select a concrete branch before scanning products or IMEIs.');
        return;
      }

      if (inventoryLoadError) {
        setBarcodeError(inventoryLoadError);
        return;
      }

      const normCode = code.toLowerCase();
      const matchingDevs = liveDevices.filter((d) => {
        const i1 = (d.imei1 || '').trim().toLowerCase();
        const i2 = (d.imei2 || '').trim().toLowerCase();
        const sn = (d.serialNumber || '').trim().toLowerCase();
        return (i1 && i1 === normCode) || (i2 && i2 === normCode) || (sn && sn === normCode);
      });

      if (matchingDevs.length > 1) {
        setBarcodeError(`Duplicate IMEI/Serial detected (${matchingDevs.length} records match "${code}"). Contact Admin before selling.`);
        return;
      }

      if (matchingDevs.length === 1) {
        const dev = matchingDevs[0];
        const prod = liveProducts.find((p) => p.id === dev.productId);
        if (!prod || prod.status !== 'ACTIVE') {
          setBarcodeNotFound(true);
          setBarcodeError(`Product Not Found for device code "${code}".`);
          return;
        }
        if (dev.branchId && dev.branchId !== branchId) {
          setBarcodeError(`Device IMEI ${dev.imei1} belongs to another branch, not the active branch.`);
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

      const prod = liveProducts.find(
        (p) =>
          p.status === 'ACTIVE' &&
          (((p.barcode || '').trim().toLowerCase() === normCode) ||
            ((p.sku || '').trim().toLowerCase() === normCode))
      );
      if (!prod) {
        setBarcodeNotFound(true);
        setBarcodeError(`Product Not Found in PostgreSQL for code "${code}".`);
        return;
      }
      setMatchedProduct(prod);
    },
    [branchId, liveProducts, liveDevices, inventoryLoadError]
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
  const [elPackageName, setElPackageName] = useState('');
  const [isScanning, setIsScanning] = useState(false);

  // Live PostgreSQL context for Easy Load & Money Slip scanner review dropdowns
  const [elLiveNetworks, setElLiveNetworks] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [elLiveLoadWallets, setElLiveLoadWallets] = useState<Array<{ id: string; name: string; provider: string; currentBalance: number; assignedUserIds?: string[] }>>([]);
  const [elLivePayAccounts, setElLivePayAccounts] = useState<Array<{ id: string; name: string; type: string; provider: string; currentBalance: number; assignedUserIds?: string[] }>>([]);
  const [msLiveWallets, setMsLiveWallets] = useState<Array<{ id: string; name: string; type: string; provider: string; currentBalance: number; assignedUserIds?: string[] }>>([]);
  const [elContextError, setElContextError] = useState<string | null>(null);
  const [msContextError, setMsContextError] = useState<string | null>(null);

  useEffect(() => {
    if ((mode !== 'EASY_LOAD_RECEIPT' && mode !== 'MONEY_TRANSFER_RECEIPT') || !branchId) return;
    let active = true;
    if (mode === 'EASY_LOAD_RECEIPT') {
      setElContextError(null);
      Promise.all([
        moneyServicesApiService.listEasyLoadNetworks(),
        accountApiService.listAccounts(branchId),
      ])
        .then(([netRes, accRes]) => {
          if (!active) return;
          const nets = (netRes?.networks || [])
            .filter((n: any) => n.status === 'ACTIVE')
            .map((n: any) => ({ id: n.id, code: n.code || n.name, name: n.name }));
          setElLiveNetworks(nets);

          const mapped = (accRes?.accounts || []).map((a: any) => mapApiPaymentAccount(a, branchId));
          const activeAllowed = mapped.filter(
            (a: any) =>
              a.status === 'ACTIVE' &&
              (userRole !== 'SALES' || (a.assignedUserIds || []).includes(userId))
          );
          setElLiveLoadWallets(activeAllowed.filter((a: any) => a.type === 'LOAD_WALLET'));
          setElLivePayAccounts(activeAllowed.filter((a: any) => a.type !== 'LOAD_WALLET'));
          setMsLiveWallets(
            activeAllowed.filter((a: any) => a.type !== 'LOAD_WALLET' && a.type !== 'PHYSICAL_CASH')
          );
        })
        .catch((err: any) => {
          if (!active) return;
          setElContextError(err?.message || 'Unable to load live Easy Load networks and accounts.');
        });
    } else {
      setMsContextError(null);
      accountApiService
        .listAccounts(branchId)
        .then((accRes) => {
          if (!active) return;
          const mapped = (accRes?.accounts || []).map((a: any) => mapApiPaymentAccount(a, branchId));
          const activeAllowed = mapped.filter(
            (a: any) =>
              a.status === 'ACTIVE' &&
              (userRole !== 'SALES' || (a.assignedUserIds || []).includes(userId))
          );
          setMsLiveWallets(
            activeAllowed.filter((a: any) => a.type !== 'LOAD_WALLET' && a.type !== 'PHYSICAL_CASH')
          );
        })
        .catch((err: any) => {
          if (!active) return;
          setMsLiveWallets([]);
          setMsContextError(err?.message || 'Unable to load live authorized digital wallets.');
        });
    }
    return () => {
      active = false;
    };
  }, [mode, branchId, userId, userRole]);

  const walletAccounts = msLiveWallets;

  const loadElDraftIntoForm = (draft: EasyLoadScanDraft) => {
    setActiveElDraft(draft);
    const matchedNet =
      elLiveNetworks.find((n) => n.id === draft.providerId) ||
      matchNetworkByName(elLiveNetworks, draft.providerName || '', draft.customerMobile) ||
      elLiveNetworks[0];
    setElProviderId(matchedNet?.id || draft.providerId || '');
    setElMobile(draft.customerMobile || '');
    setElFace(draft.faceValue && draft.faceValue > 0 ? String(draft.faceValue) : '');
    setElSell(draft.customerCharged && draft.customerCharged > 0 ? String(draft.customerCharged) : '');
    setElRef(draft.officialReference || '');
    setElPackageName(draft.packageName || '');
    const targetName = (matchedNet?.name || draft.providerName || '').toLowerCase();
    const matchedLoad =
      elLiveLoadWallets.find(
        (w) =>
          targetName &&
          (w.provider.toLowerCase().includes(targetName) || w.name.toLowerCase().includes(targetName))
      ) || elLiveLoadWallets[0];
    setElLoadAccId(matchedLoad?.id || '');
    const liveCash = elLivePayAccounts.find((a) => a.type === 'PHYSICAL_CASH') || elLivePayAccounts[0];
    setElColAccId(liveCash?.id || '');
  };

  const handleOpenManualEasyLoadDraft = () => {
    setElAiExtractError(null);
    const manualDraft = scannerDraftService.createEasyLoadDraftFromScan({
      scanId: `MANUAL-EL-${Date.now().toString().slice(-6)}`,
      source: 'MANUAL',
      providerId: '',
      providerName: '',
      customerMobile: '',
      faceValue: 0,
      customerCharged: 0,
      officialReference: '',
      overallConfidence: 0,
      lowConfidenceFields: ['providerName', 'customerMobile', 'faceValue', 'officialReference'],
      warnings: ['Manual fallback entry (no AI extraction). Enter and verify fields before opening live Easy Load form.'],
      branchId: branchId || undefined,
      actorUserId: userId,
      actorUserName: userName,
      actorRole: userRole,
    });
    loadElDraftIntoForm(manualDraft);
  };

  const handleVerifyAndPostEasyLoad = () => {
    toast.error(
      'Direct local Easy Load posting is disabled. Use "Open in Live Easy Load Form" to post to PostgreSQL.'
    );
  };

  // ------------------------------------------------------------------
  // MODE 3: MONEY TRANSFER RECEIPT SCANNER STATE
  // ------------------------------------------------------------------
  const [activeMsDraft, setActiveMsDraft] = useState<MoneyServiceDraft | null>(null);
  const [msType, setMsType] = useState<MoneyServiceTransactionType>('SEND_MONEY');
  const [msProviderName, setMsProviderName] = useState('');
  const [msSourceAccId, setMsSourceAccId] = useState('');
  const [msDestAccId, setMsDestAccId] = useState('');
  const [msAmount, setMsAmount] = useState('');
  const [msManualCharge, setMsManualCharge] = useState(''); // NEVER invented by AI
  const [msRef, setMsRef] = useState('');
  const [msMobile, setMsMobile] = useState('');
  const [msSenderName, setMsSenderName] = useState('');
  const [msRecipientName, setMsRecipientName] = useState('');
  const [msCustomerId, setMsCustomerId] = useState('WALK-IN');

  const loadMsDraftIntoForm = (draft: MoneyServiceDraft) => {
    setActiveMsDraft(draft);
    setMsType(draft.transactionType);
    setMsProviderName(draft.provider || '');
    setMsAmount(draft.serviceAmount && draft.serviceAmount > 0 ? String(draft.serviceAmount) : '');
    setMsManualCharge(''); // Human operator enters/confirms charge explicitly
    setMsRef(draft.officialReference || '');
    setMsMobile(draft.customerMobile || '');
    setMsSenderName(draft.scanResult?.senderName || '');
    setMsRecipientName(draft.scanResult?.recipientName || '');
    const matchAcc = walletAccounts.find((a) =>
      draft.provider
        ? a.provider.toLowerCase().includes(draft.provider.toLowerCase()) ||
          a.name.toLowerCase().includes(draft.provider.toLowerCase())
        : false
    );
    setMsSourceAccId(matchAcc?.id || walletAccounts[0]?.id || '');
    setMsDestAccId('');
  };

  useEffect(() => {
    if (!activeMsDraft || walletAccounts.length === 0) return;
    if (msSourceAccId && walletAccounts.some((a) => a.id === msSourceAccId)) return;
    const prov = (msProviderName || activeMsDraft.provider || '').toLowerCase();
    const matched = prov
      ? walletAccounts.find(
          (a) => a.provider.toLowerCase().includes(prov) || a.name.toLowerCase().includes(prov)
        )
      : undefined;
    setMsSourceAccId(matched?.id || walletAccounts[0].id);
  }, [activeMsDraft, walletAccounts, msSourceAccId, msProviderName]);

  const handleOpenManualMoneyDraft = () => {
    setAiExtractError(null);
    const manualDraft = moneyServiceDraftService.createMoneyServiceDraft({
      source: 'MANUAL',
      transactionType: 'SEND_MONEY',
      provider: '',
      serviceAmount: undefined,
      officialReference: '',
      customerMobile: '',
      branchId: branchId || undefined,
      createdByUserId: userId,
      createdByUserName: userName,
      createdByRole: userRole,
      extractedConfidence: undefined,
      notes: 'Manual fallback entry after receipt capture (no AI extraction).',
    });
    loadMsDraftIntoForm(manualDraft);
  };

  const handleVerifyAndPostMoneyDraft = () => {
    toast.error(
      'Direct local posting is disabled. Use "Open in Live Money Transfer Form" to post to PostgreSQL.'
    );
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
        const commaIdx = dataUrl.indexOf(',');
        const rawB64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/i);
        const mimeType = mimeMatch?.[1] || 'image/jpeg';
        const approxBytes = Math.max(1, Math.floor((rawB64.length * 3) / 4));
        setAiExtractError(null);
        setElAiExtractError(null);
        if (mode === 'PRODUCT_BARCODE') {
          setBarcodeInput('');
          setBarcodeError(null);
          setBarcodeNotFound(false);
          setMatchedProduct(null);
          setMatchedDevice(null);
        }
        setPreviewImageUrl(dataUrl);
        setPreviewSource('CAMERA');
        setPreviewFileMeta({
          fileName: `captured-slip-${Date.now()}.jpg`,
          mimeType,
          fileSize: approxBytes,
        });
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
        setAiExtractError(null);
        setElAiExtractError(null);
        if (mode === 'PRODUCT_BARCODE') {
          setBarcodeInput('');
          setBarcodeError(null);
          setBarcodeNotFound(false);
          setMatchedProduct(null);
          setMatchedDevice(null);
        }
        setPreviewImageUrl(reader.result);
        setPreviewSource(source);
        setPreviewFileMeta({
          fileName: file.name || 'uploaded-slip.jpg',
          mimeType: file.type || 'image/jpeg',
          fileSize: file.size || 0,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleContinueWithPreviewImage = async () => {
    if (mode === 'EASY_LOAD_RECEIPT') {
      setElAiExtractError(null);
      if (!branchId) {
        setElAiExtractError('Please select a concrete operating branch before running AI receipt extraction.');
        return;
      }
      if (!previewImageUrl) {
        setElAiExtractError('Please capture or upload an Easy Load receipt image first.');
        return;
      }

      const dataUrlMatch = previewImageUrl.match(/^data:([^;]+);base64,(.+)$/s);
      if (!dataUrlMatch) {
        setElAiExtractError('Invalid image format. Please re-upload a JPG, PNG, or WebP receipt image, or enter manually.');
        return;
      }

      const mimeType = (previewFileMeta?.mimeType || dataUrlMatch[1] || '').toLowerCase();
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
      if (!allowedMimes.includes(mimeType)) {
        setElAiExtractError(`Unsupported file type "${mimeType}". Use JPG, PNG, WebP, or PDF, or enter manually.`);
        return;
      }

      const base64Content = dataUrlMatch[2].trim();
      const fileSize =
        previewFileMeta?.fileSize && previewFileMeta.fileSize > 0
          ? previewFileMeta.fileSize
          : Math.max(1, Math.floor((base64Content.length * 3) / 4));

      if (fileSize > 3 * 1024 * 1024 || base64Content.length > 4_000_000) {
        setElAiExtractError('Receipt file exceeds the 3 MB limit for AI extraction. Please upload a smaller image or enter manually.');
        return;
      }

      setIsScanning(true);
      try {
        const res = await moneyServicesApiService.extractEasyLoadReceipt({
          branchId,
          fileName: previewFileMeta?.fileName || 'easyload-receipt.jpg',
          mimeType: mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf',
          fileSize,
          base64Content,
        });

        const n = res?.normalized;
        if (!n || typeof n !== 'object') {
          throw new Error('AI extraction returned an empty or malformed response. Please enter manually.');
        }

        const networkName = typeof n.networkName === 'string' ? n.networkName.trim() : '';
        const cleanPhone = typeof n.customerPhone === 'string' ? n.customerPhone.replace(/\D/g, '') : '';
        const matchedNet = matchNetworkByName(elLiveNetworks, networkName, cleanPhone);
        const rawConf =
          typeof n.confidence === 'number' && Number.isFinite(n.confidence)
            ? Math.max(0, Math.min(1, n.confidence))
            : 0;
        const confPct = Math.round(rawConf * 100);
        const uncertainSet = new Set<string>(
          Array.isArray(n.uncertainFields) ? n.uncertainFields.map(String) : []
        );
        if (!cleanPhone) uncertainSet.add('customerPhone');
        if (!(typeof n.providerRef === 'string' && n.providerRef.trim())) uncertainSet.add('providerRef');
        const uncertain = Array.from(uncertainSet);
        const warnings: string[] = [
          'AI extraction created an unposted draft only. Verify network, mobile, selling price, wallet, and payment account before posting.',
        ];
        if (uncertain.length > 0) {
          warnings.push(`Please verify missing/uncertain fields: ${uncertain.join(', ')}`);
        }

        const loadAmount = Number(n.loadAmount);
        const safeFace = Number.isFinite(loadAmount) && loadAmount > 0 ? loadAmount : 0;
        const paidVal = n.customerPaid !== null && n.customerPaid !== undefined ? Number(n.customerPaid) : 0;
        const safeSell = Number.isFinite(paidVal) && paidVal > 0 ? paidVal : 0;

        const draft = scannerDraftService.createEasyLoadDraftFromScan({
          scanId: res?.extraction?.id || `SCAN-EL-${Date.now().toString().slice(-6)}`,
          source: 'AI_RECEIPT',
          aiExtractionId: typeof res?.extraction?.id === 'string' ? res.extraction.id : undefined,
          saleType: n.saleType === 'PACKAGE' ? 'PACKAGE' : 'LOAD',
          providerId: matchedNet?.id || '',
          providerName: matchedNet?.name || networkName,
          packageName: typeof n.packageName === 'string' ? n.packageName.trim() || undefined : undefined,
          customerMobile: typeof n.customerPhone === 'string' ? n.customerPhone.replace(/\D/g, '') : '',
          faceValue: safeFace,
          customerCharged: safeSell,
          officialReference: typeof n.providerRef === 'string' ? n.providerRef.trim() : '',
          overallConfidence: confPct,
          lowConfidenceFields: uncertain,
          warnings,
          branchId: branchId || undefined,
          actorUserId: userId,
          actorUserName: userName,
          actorRole: userRole,
        });
        loadElDraftIntoForm(draft);
        toast.success(`AI extracted Easy Load draft (${confPct}% confidence). Please review before posting.`);
      } catch (err: any) {
        const msg =
          err?.message ||
          'Easy Load AI receipt extraction failed or is unavailable. You can retry or enter details manually.';
        setElAiExtractError(msg);
        toast.error(msg);
      } finally {
        setIsScanning(false);
      }
    } else if (mode === 'MONEY_TRANSFER_RECEIPT') {
      setAiExtractError(null);
      if (!branchId) {
        setAiExtractError('Please select a concrete operating branch before running AI receipt extraction.');
        return;
      }
      if (!previewImageUrl) {
        setAiExtractError('Please capture or upload a receipt image first.');
        return;
      }

      const dataUrlMatch = previewImageUrl.match(/^data:([^;]+);base64,(.+)$/s);
      if (!dataUrlMatch) {
        setAiExtractError('Invalid image format. Please re-upload a JPG, PNG, or WebP receipt image, or enter manually.');
        return;
      }

      const mimeType = (previewFileMeta?.mimeType || dataUrlMatch[1] || '').toLowerCase();
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
      if (!allowedMimes.includes(mimeType)) {
        setAiExtractError(`Unsupported file type "${mimeType}". Use JPG, PNG, WebP, or PDF, or enter manually.`);
        return;
      }

      const base64Content = dataUrlMatch[2].trim();
      const fileSize =
        previewFileMeta?.fileSize && previewFileMeta.fileSize > 0
          ? previewFileMeta.fileSize
          : Math.max(1, Math.floor((base64Content.length * 3) / 4));

      if (fileSize > 3 * 1024 * 1024 || base64Content.length > 4_000_000) {
        setAiExtractError('Receipt file exceeds the 3 MB limit for AI extraction. Please upload a smaller image or enter manually.');
        return;
      }

      setIsScanning(true);
      try {
        const res = await moneyServicesApiService.extractReceipt({
          branchId,
          fileName: previewFileMeta?.fileName || 'receipt-slip.jpg',
          mimeType: mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf',
          fileSize,
          base64Content,
        });

        const n = res?.normalized;
        if (!n || typeof n !== 'object') {
          throw new Error('AI extraction returned an empty or malformed response. Please enter manually.');
        }

        const providerName = typeof n.providerName === 'string' ? n.providerName.trim() : '';
        const lowerProv = providerName.toLowerCase();
        const detectedProvider: 'JazzCash' | 'Easypaisa' | 'Bank / 1Link' | 'Other' = lowerProv.includes('jazz')
          ? 'JazzCash'
          : lowerProv.includes('easy')
            ? 'Easypaisa'
            : lowerProv.includes('bank') || lowerProv.includes('1link') || lowerProv.includes('meezan') || lowerProv.includes('hbl') || lowerProv.includes('ubl') || lowerProv.includes('mcb')
              ? 'Bank / 1Link'
              : 'Other';

        const rawConf = typeof n.confidence === 'number' && Number.isFinite(n.confidence)
          ? Math.max(0, Math.min(1, n.confidence))
          : 0;
        const confPct = Math.round(rawConf * 100);
        const uncertainSet = new Set<string>(
          Array.isArray(n.uncertainFields) ? n.uncertainFields.map(String) : []
        );
        if (!(typeof n.providerRef === 'string' && n.providerRef.trim())) uncertainSet.add('providerRef');
        if (!(typeof n.senderPhone === 'string' && n.senderPhone.trim())) uncertainSet.add('senderPhone');
        if (!(typeof n.recipientPhone === 'string' && n.recipientPhone.trim())) uncertainSet.add('recipientPhone');
        const uncertain = Array.from(uncertainSet);
        const warnings: string[] = [
          'AI extraction created a draft only. Review every field and enter Manual Service Charge before posting.',
        ];
        if (uncertain.length > 0) {
          warnings.push(`Please verify missing/uncertain fields: ${uncertain.join(', ')}`);
        }

        const scanId = res?.extraction?.id || `SCAN-MS-${Date.now().toString().slice(-6)}`;
        const amountVal = Number(n.principalAmount);
        const safeAmount = Number.isFinite(amountVal) && amountVal > 0 ? amountVal : 0;
        const draft = moneyServiceDraftService.createDraftFromScan(
          {
            scanId,
            detectedProvider,
            providerConfidence: confPct,
            officialReference: typeof n.providerRef === 'string' ? n.providerRef.trim() : '',
            referenceConfidence: confPct,
            transactionDate: new Date().toISOString().split('T')[0],
            dateConfidence: confPct,
            transactionTime: '',
            timeConfidence: 0,
            amount: safeAmount,
            amountConfidence: confPct,
            senderName: typeof n.senderName === 'string' ? n.senderName.trim() : undefined,
            senderMobile: typeof n.senderPhone === 'string' ? n.senderPhone.trim() : undefined,
            recipientName: typeof n.recipientName === 'string' ? n.recipientName.trim() : undefined,
            recipientMobile: typeof n.recipientPhone === 'string' ? n.recipientPhone.trim() : undefined,
            direction: n.direction === 'INBOUND' ? 'INBOUND' : 'OUTBOUND',
            directionConfidence: confPct,
            transactionStatus: 'SUCCESS',
            statusConfidence: confPct,
            transactionTypeSuggestion:
              n.serviceType === 'CASH_OUT' || n.serviceType === 'OTHER_SERVICE'
                ? n.serviceType
                : 'SEND_MONEY',
            typeConfidence: confPct,
            capturedAt: new Date().toISOString(),
            fileName: previewFileMeta?.fileName || 'receipt-slip.jpg',
            rawExtractedText: JSON.stringify(n),
            warnings,
          },
          {
            backendDraftId: typeof res?.draft?.id === 'string' ? res.draft.id : undefined,
            aiExtractionId: typeof res?.extraction?.id === 'string' ? res.extraction.id : undefined,
            provider: providerName || detectedProvider,
            extractedConfidence: confPct,
            branchId: branchId || undefined,
            createdByUserId: userId,
            createdByUserName: userName,
            createdByRole: userRole,
          }
        );

        loadMsDraftIntoForm(draft);
        toast.success(`AI extracted draft (${confPct}% confidence). Please review before posting.`);
      } catch (err: any) {
        const msg =
          err?.message ||
          'AI receipt extraction failed or is unavailable. You can retry or enter details manually.';
        setAiExtractError(msg);
        toast.error(msg);
      } finally {
        setIsScanning(false);
      }
    } else {
      // Attempt image-element barcode detection before fallback notice
      if (previewImageUrl && typeof Image !== 'undefined') {
        const img = new Image();
        await new Promise((res) => {
          img.onload = res;
          img.onerror = res;
          img.src = previewImageUrl;
          if (img.complete && img.naturalWidth > 0) res(null);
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
    setPreviewFileMeta(null);
    setAiExtractError(null);
    setElAiExtractError(null);
    if (mode === 'PRODUCT_BARCODE') {
      setBarcodeError(null);
      setBarcodeNotFound(false);
    }
  };

  // Switch scanner tab cleanly: clears stale preview image & transient errors WITHOUT deleting saved drafts
  const handleSwitchMode = (nextMode: UnifiedScannerMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setPreviewImageUrl(null);
    setPreviewSource(null);
    setPreviewFileMeta(null);
    setAiExtractError(null);
    setElAiExtractError(null);
    setBarcodeError(null);
    setBarcodeNotFound(false);
    setMatchedProduct(null);
    setMatchedDevice(null);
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
          {currentBranch
            ? `${currentBranch.name}${currentBranch.code ? ` (${currentBranch.code})` : ''}`
            : branchId || 'Select Branch'}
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
          onClick={() => handleSwitchMode('PRODUCT_BARCODE')}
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
          onClick={() => handleSwitchMode('EASY_LOAD_RECEIPT')}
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
          onClick={() => handleSwitchMode('MONEY_TRANSFER_RECEIPT')}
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
              className="flex-1 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
            >
              {isScanning ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              <span>
                {isScanning
                  ? 'Extracting with AI...'
                  : previewSource === 'CAMERA'
                    ? 'Use Photo'
                    : 'Continue'}
              </span>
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
                disabled={isLoadingInventory}
                onClick={() => handleIdentifyBarcode(barcodeInput)}
                className="px-4 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-semibold text-xs shrink-0 cursor-pointer shadow-2xs"
              >
                {isLoadingInventory ? 'Loading...' : 'Detect'}
              </button>
            </div>

            {inventoryLoadError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px]">
                {inventoryLoadError}
              </div>
            )}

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
                    {Number.isFinite(matchedProduct.defaultSalePrice) && matchedProduct.defaultSalePrice > 0 ? (
                      <CurrencyText amount={matchedProduct.defaultSalePrice} size="sm" className="font-semibold text-slate-900 block" />
                    ) : (
                      <span className="text-[11px] font-semibold text-rose-700 block">Price Unavailable</span>
                    )}
                    <span
                      className={cn(
                        'text-[10px] font-semibold',
                        (branchId ? (liveStockMap[matchedProduct.id] ?? 0) : 0) > 0
                          ? 'text-emerald-800'
                          : 'text-rose-700'
                      )}
                    >
                      Stock: {branchId ? (liveStockMap[matchedProduct.id] ?? 0) : '-'}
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
          {elAiExtractError && !activeElDraft && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5 text-xs">
              <div className="font-semibold text-rose-900">AI Receipt Extraction Unavailable</div>
              <p className="text-[11px] text-rose-800 leading-relaxed">{elAiExtractError}</p>
              <div className="flex flex-wrap gap-2">
                {previewImageUrl && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={handleContinueWithPreviewImage}
                    className="px-3 h-9 rounded-lg bg-white border border-rose-300 text-rose-900 font-semibold cursor-pointer hover:bg-rose-100 disabled:opacity-50"
                  >
                    Retry AI Extraction
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenManualEasyLoadDraft}
                  className="px-3 h-9 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer"
                >
                  Enter Manually
                </button>
              </div>
            </div>
          )}

          {!activeElDraft ? (
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
              <span className="text-xs font-semibold text-slate-800 block">
                Easy Load Receipt Capture
              </span>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Capture a receipt photo or upload an image above, then tap Continue to run AI extraction into an unposted Easy Load draft for verification.
              </p>
              <button
                type="button"
                onClick={handleOpenManualEasyLoadDraft}
                className="text-[11px] font-semibold text-orange-700 hover:underline cursor-pointer"
              >
                Or skip AI and enter manually
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2 gap-2">
                <span className="font-semibold text-slate-900">
                  Review Easy Load Draft (
                  {activeElDraft.source === 'AI_RECEIPT'
                    ? `${activeElDraft.overallConfidence}% AI conf.`
                    : 'Manual Entry — No AI'}
                  )
                </span>
                <button
                  type="button"
                  onClick={() => {
                    scannerDraftService.discardEasyLoadDraft(activeElDraft.id);
                    setActiveElDraft(null);
                  }}
                  className="text-rose-600 font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Discard
                </button>
              </div>

              {elContextError && (
                <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px]">
                  {elContextError}
                </div>
              )}

              {activeElDraft.warnings.map((w, i) => (
                <div key={i} className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  {w}
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Network / Provider</label>
                  <select
                    value={elProviderId}
                    onChange={(e) => setElProviderId(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">
                      {!elLiveNetworks.some((n) => n.id === elProviderId) && activeElDraft.providerName
                        ? `${activeElDraft.providerName} (Unmatched)`
                        : 'Select network'}
                    </option>
                    {elLiveNetworks.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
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
                    placeholder="03001234567"
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Face Value (Rs)</label>
                  <input
                    type="number"
                    value={elFace}
                    onChange={(e) => setElFace(e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Selling Price (Rs)</label>
                  <input
                    type="number"
                    value={elSell}
                    onChange={(e) => setElSell(e.target.value)}
                    placeholder="Confirm charge"
                    className="w-full h-10 px-2.5 rounded-xl border border-orange-300 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Load Wallet</label>
                  <select
                    value={elLoadAccId}
                    onChange={(e) => setElLoadAccId(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">{elLiveLoadWallets.length ? 'Select load wallet' : 'No assigned load wallet'}</option>
                    {elLiveLoadWallets.map((w) => (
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
                    <option value="">{elLivePayAccounts.length ? 'Select payment account' : 'No assigned account'}</option>
                    {elLivePayAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} (Rs {a.currentBalance.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {elPackageName && (
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                  Detected Package: <span className="font-semibold">{elPackageName}</span>
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Official Provider Reference</label>
                <input
                  type="text"
                  value={elRef}
                  onChange={(e) => setElRef(e.target.value)}
                  placeholder="Official Provider Reference"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono"
                />
              </div>

              {onNavigateTab ? (
                <button
                  type="button"
                  onClick={() => {
                    const selectedNet = elLiveNetworks.find((n) => n.id === elProviderId);
                    const patch = {
                      providerId: elProviderId || activeElDraft.providerId,
                      providerName: selectedNet?.name || activeElDraft.providerName,
                      customerMobile: elMobile.trim(),
                      faceValue: Number(elFace) || 0,
                      customerCharged: Number(elSell) || 0,
                      officialReference: elRef.trim(),
                    };
                    scannerDraftService.verifyEasyLoadDraft(activeElDraft.id, patch);
                    onNavigateTab(`pos:easy-load?draftId=${encodeURIComponent(activeElDraft.id)}`);
                  }}
                  className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer"
                >
                  Open in Live Easy Load Form
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleVerifyAndPostEasyLoad}
                  className="w-full h-10 rounded-xl bg-slate-100 text-slate-600 border border-slate-300 font-semibold text-xs cursor-not-allowed"
                >
                  Open Live Easy Load Form to Post
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 3: MONEY TRANSFER RECEIPT SCANNER (DRAFT -> MANUAL CHARGE)   */}
      {/* ================================================================= */}
      {mode === 'MONEY_TRANSFER_RECEIPT' && (
        <div className="space-y-3">
          {aiExtractError && !activeMsDraft && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5 text-xs">
              <div className="font-semibold text-rose-900">AI Receipt Extraction Unavailable</div>
              <p className="text-[11px] text-rose-800 leading-relaxed">{aiExtractError}</p>
              <div className="flex flex-wrap gap-2">
                {previewImageUrl && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={handleContinueWithPreviewImage}
                    className="px-3 h-9 rounded-lg bg-white border border-rose-300 text-rose-900 font-semibold cursor-pointer hover:bg-rose-100 disabled:opacity-50"
                  >
                    Retry AI Extraction
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenManualMoneyDraft}
                  className="px-3 h-9 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer"
                >
                  Enter Manually
                </button>
              </div>
            </div>
          )}

          {!activeMsDraft ? (
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
              <span className="text-xs font-semibold text-slate-800 block">
                Money Transfer Slip Capture
              </span>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Capture a transfer receipt photo or upload an image above, then tap Continue to run AI extraction into an unposted draft for review.
              </p>
              <button
                type="button"
                onClick={handleOpenManualMoneyDraft}
                className="text-[11px] font-semibold text-orange-700 hover:underline cursor-pointer"
              >
                Or skip AI and enter manually
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2 gap-2">
                <span className="font-semibold text-slate-900">
                  Review Money Transfer Draft (
                  {activeMsDraft.source === 'AI_RECEIPT' &&
                  typeof activeMsDraft.extractedConfidence === 'number'
                    ? `${activeMsDraft.extractedConfidence}% AI conf.`
                    : 'Manual Entry — No AI'}
                  )
                </span>
                <button
                  type="button"
                  onClick={() => {
                    moneyServiceDraftService.discardDraft(activeMsDraft.id);
                    setActiveMsDraft(null);
                  }}
                  className="text-rose-600 font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Discard
                </button>
              </div>

              {msContextError && (
                <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px]">
                  {msContextError}
                </div>
              )}

              {activeMsDraft.scanResult?.warnings.map((w, i) => (
                <div key={i} className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  {w}
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Provider</label>
                  <input
                    type="text"
                    value={msProviderName}
                    onChange={(e) => setMsProviderName(e.target.value)}
                    placeholder="e.g. JazzCash, Easypaisa"
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  />
                </div>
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
                  <label className="font-semibold text-slate-700 block mb-1">Customer Mobile</label>
                  <input
                    type="text"
                    value={msMobile}
                    onChange={(e) => setMsMobile(e.target.value)}
                    placeholder="03XX-XXXXXXX"
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                {(msSenderName || msRecipientName) && (
                  <>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Sender</label>
                      <div className="h-10 px-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center text-slate-800 truncate">
                        {msSenderName || '—'}
                      </div>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Receiver</label>
                      <div className="h-10 px-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center text-slate-800 truncate">
                        {msRecipientName || '—'}
                      </div>
                    </div>
                  </>
                )}
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">From / Wallet Account</label>
                  <select
                    value={msSourceAccId}
                    onChange={(e) => setMsSourceAccId(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">{walletAccounts.length ? 'Select wallet' : 'No assigned digital wallet'}</option>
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

              {onNavigateTab ? (
                <button
                  type="button"
                  onClick={() => {
                    if (Number(msAmount) > 0 && msRef.trim()) {
                      moneyServiceDraftService.verifyDraft(activeMsDraft.id, {
                        transactionType: msType,
                        provider: msProviderName.trim() || activeMsDraft.provider,
                        sourceAccountId: msSourceAccId || undefined,
                        serviceAmount: Number(msAmount),
                        officialReference: msRef.trim(),
                        customerMobile: msMobile.trim(),
                      });
                    }
                    onNavigateTab(
                      `money-services/new?type=${encodeURIComponent(msType)}&draftId=${encodeURIComponent(activeMsDraft.id)}`
                    );
                  }}
                  className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer"
                >
                  Open in Live Money Transfer Form
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleVerifyAndPostMoneyDraft}
                  className="w-full h-10 rounded-xl bg-slate-100 text-slate-600 border border-slate-300 font-semibold text-xs cursor-not-allowed"
                >
                  Open Live Money Transfer Form to Post
                </button>
              )}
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

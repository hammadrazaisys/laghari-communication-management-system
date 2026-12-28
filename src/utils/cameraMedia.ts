/**
 * Responsive Live Camera & Frame Detection Utilities
 * Clean abstraction over navigator.mediaDevices.getUserMedia, track capabilities,
 * safe user-friendly error mapping (never leaking raw DOMException text), and stream cleanup.
 */

export type CameraStatus =
  | 'IDLE'
  | 'REQUESTING_PERMISSION'
  | 'READY'
  | 'PERMISSION_DENIED'
  | 'UNAVAILABLE'
  | 'ERROR';

export interface CameraErrorMapping {
  status: 'PERMISSION_DENIED' | 'UNAVAILABLE' | 'ERROR';
  userMessage: string;
}

export function isLiveCameraSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

export function getCameraConstraints(
  facingMode: 'environment' | 'user' = 'environment',
  deviceId?: string
): MediaStreamConstraints {
  if (deviceId) {
    return {
      audio: false,
      video: {
        deviceId: { exact: deviceId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    };
  }
  return {
    audio: false,
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  };
}

export function mapCameraErrorToUserMessage(err: unknown): CameraErrorMapping {
  const errName =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const errMsg =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';

  if (
    errName === 'NotAllowedError' ||
    errName === 'PermissionDeniedError' ||
    /permission|denied/i.test(errMsg)
  ) {
    return {
      status: 'PERMISSION_DENIED',
      userMessage:
        'Camera permission was denied. Allow camera access in browser settings or use Upload Image below.',
    };
  }

  if (
    errName === 'NotFoundError' ||
    errName === 'DevicesNotFoundError' ||
    errName === 'OverconstrainedError' ||
    /not found|no camera|unavailable|unsupported/i.test(errMsg)
  ) {
    return {
      status: 'UNAVAILABLE',
      userMessage:
        'No live camera was found on this device. Use Upload Image below or enter a code manually.',
    };
  }

  return {
    status: 'ERROR',
    userMessage:
      'Camera preview could not be started. Try again or switch to Upload Image below.',
  };
}

export function stopMediaStream(stream: MediaStream | null | undefined): number {
  if (!stream) return 0;
  let stopped = 0;
  try {
    const tracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
    for (const track of tracks) {
      try {
        track.stop();
        stopped++;
      } catch {
        // ignore individual track stop errors
      }
    }
  } catch {
    // ignore
  }
  return stopped;
}

export function captureVideoFrameDataUrl(video: HTMLVideoElement): string | null {
  if (!video || !video.videoWidth || !video.videoHeight) return null;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  }
}

import { decodeCode128FromSource } from './code128Decoder';

export async function detectBarcodeFromSource(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  // 1. Native BarcodeDetector when available (Android WebView, ChromeOS, macOS)
  const BarcodeDetectorCtor = (
    window as unknown as {
      BarcodeDetector?: new (opts?: { formats?: string[] }) => {
        detect: (img: unknown) => Promise<Array<{ rawValue?: string }>>;
      };
    }
  ).BarcodeDetector;
  if (BarcodeDetectorCtor) {
    try {
      const detector = new BarcodeDetectorCtor({
        formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'qr_code'],
      });
      const results = await detector.detect(source);
      const val = results?.[0]?.rawValue?.trim();
      if (val) return val;
    } catch {
      // Fall through to pure-TS Code 128 decoder
    }
  }

  // 2. Cross-browser pure-TS Code 128 decoder fallback (Windows Chrome, Firefox, Safari)
  try {
    return decodeCode128FromSource(source);
  } catch {
    return null;
  }
}

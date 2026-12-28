/**
 * Pure-TypeScript Cross-Browser Code 128 (Sets A, B, C) Barcode Decoder
 *
 * Used as a fallback whenever native `window.BarcodeDetector` is unavailable
 * (e.g. Windows desktop Chrome, Firefox, Safari) or returns no result.
 * Zero external dependencies — decodes directly from ImageData scanlines
 * with adaptive luminance thresholding, left-to-right & right-to-left passes,
 * and strict modulo-103 checksum validation to prevent false positives.
 */

// Official Code 128 bar/space width patterns (6 elements: B, S, B, S, B, S, sum = 11)
// Value 106 (STOP) has 7 elements (13 modules): 2,3,3,1,1,1,2
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', // 0-7
  '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', // 8-15
  '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', // 16-23
  '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', // 24-31
  '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', // 32-39
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', // 40-47
  '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', // 48-55
  '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224', // 56-63
  '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', // 64-71
  '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', // 72-79
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', // 80-87
  '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', // 88-95
  '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', // 96-103 (103=Start A)
  '211214', '211232', '2331112',                                                   // 104=Start B, 105=Start C, 106=Stop
];

const START_A = 103;
const START_B = 104;
const START_C = 105;
const STOP = 106;
const CODE_C = 99;
const CODE_B = 100;
const CODE_A = 101;
const SHIFT = 98;

const PATTERN_LOOKUP = CODE128_PATTERNS.slice(0, 106).map((p) => p.split('').map(Number));
const STOP_PATTERN = [2, 3, 3, 1, 1, 1, 2];

function matchPattern(runs: number[], startIdx: number, expected: readonly number[], maxErr = 0.6): number {
  let total = 0;
  for (let i = 0; i < expected.length; i++) total += runs[startIdx + i];
  const expectedSum = expected.length === 7 ? 13 : 11;
  const unit = total / expectedSum;
  if (unit <= 0) return Infinity;

  let err = 0;
  for (let i = 0; i < expected.length; i++) {
    const norm = runs[startIdx + i] / unit;
    const d = Math.abs(norm - expected[i]);
    if (d > maxErr) return Infinity;
    err += d;
  }
  return err / expected.length;
}

function findBestCode(runs: number[], startIdx: number): number {
  let best = -1;
  let bestErr = 0.42; // tight average per-element error tolerance
  for (let code = 0; code < PATTERN_LOOKUP.length; code++) {
    const err = matchPattern(runs, startIdx, PATTERN_LOOKUP[code], 0.72);
    if (err < bestErr) {
      bestErr = err;
      best = code;
    }
  }
  return best;
}

function decodeValues(codes: number[]): string | null {
  if (codes.length < 3) return null; // start + >=1 data + checksum
  const start = codes[0];
  let set: 'A' | 'B' | 'C';
  if (start === START_A) set = 'A';
  else if (start === START_B) set = 'B';
  else if (start === START_C) set = 'C';
  else return null;

  const checksumVal = codes[codes.length - 1];
  let sum = start;
  for (let i = 1; i < codes.length - 1; i++) {
    sum += codes[i] * i;
  }
  if (sum % 103 !== checksumVal) return null;

  const data = codes.slice(1, -1);
  let out = '';
  let shiftOnce = false;

  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (set === 'C') {
      if (v < 100) {
        out += String(v).padStart(2, '0');
      } else if (v === CODE_A) {
        set = 'A';
      } else if (v === CODE_B) {
        set = 'B';
      }
      continue;
    }

    if (v === CODE_C) {
      set = 'C';
      shiftOnce = false;
      continue;
    }
    if (v === CODE_A) {
      set = 'A';
      shiftOnce = false;
      continue;
    }
    if (v === CODE_B) {
      set = 'B';
      shiftOnce = false;
      continue;
    }
    if (v === SHIFT) {
      shiftOnce = true;
      continue;
    }
    if (v >= 96) {
      // FNC1-4 / special control codes ignored
      continue;
    }

    const effectiveSet = shiftOnce ? (set === 'A' ? 'B' : 'A') : set;
    shiftOnce = false;
    if (effectiveSet === 'B') {
      out += String.fromCharCode(v + 32);
    } else {
      // Set A: 0..63 -> ASCII 32..95, 64..95 -> ASCII 0..31
      out += v < 64 ? String.fromCharCode(v + 32) : String.fromCharCode(v - 64);
    }
  }

  const trimmed = out.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function decodeRuns(runs: number[]): string | null {
  // Runs alternate starting with a BAR (index 0, 2, 4, ... are black bars)
  for (let i = 0; i <= runs.length - 19; i += 2) {
    const isA = matchPattern(runs, i, PATTERN_LOOKUP[START_A], 0.72) < 0.42;
    const isB = !isA && matchPattern(runs, i, PATTERN_LOOKUP[START_B], 0.72) < 0.42;
    const isC = !isA && !isB && matchPattern(runs, i, PATTERN_LOOKUP[START_C], 0.72) < 0.42;
    if (!isA && !isB && !isC) continue;

    const startCode = isA ? START_A : isB ? START_B : START_C;
    const codes: number[] = [startCode];
    let pos = i + 6;
    let valid = true;

    while (pos + 6 <= runs.length) {
      if (pos + 7 <= runs.length && matchPattern(runs, pos, STOP_PATTERN, 0.75) < 0.45) {
        const decoded = decodeValues(codes);
        if (decoded) return decoded;
        valid = false;
        break;
      }
      const next = findBestCode(runs, pos);
      if (next < 0) {
        valid = false;
        break;
      }
      codes.push(next);
      pos += 6;
      if (codes.length > 80) {
        valid = false;
        break;
      }
    }

    if (valid && codes.length >= 3) {
      const decoded = decodeValues(codes);
      if (decoded) return decoded;
    }
  }
  return null;
}

function extractBinaryRuns(luma: Float32Array, width: number, threshold: number): number[] {
  const runs: number[] = [];
  let inBar = false;
  let count = 0;
  let started = false;

  for (let x = 0; x < width; x++) {
    const dark = luma[x] < threshold;
    if (!started) {
      if (dark) {
        started = true;
        inBar = true;
        count = 1;
      }
      continue;
    }
    if (dark === inBar) {
      count++;
    } else {
      runs.push(count);
      inBar = dark;
      count = 1;
    }
  }
  if (started && count > 0) {
    runs.push(count);
  }
  return runs;
}

function scanRow(data: Uint8ClampedArray, width: number, y: number): string | null {
  const luma = new Float32Array(width);
  let min = 255;
  let max = 0;
  const rowOffset = y * width * 4;
  for (let x = 0; x < width; x++) {
    const idx = rowOffset + x * 4;
    // Composite against white if alpha < 255 (transparent PNG barcodes!)
    const a = data[idx + 3] / 255;
    const r = data[idx] * a + 255 * (1 - a);
    const g = data[idx + 1] * a + 255 * (1 - a);
    const b = data[idx + 2] * a + 255 * (1 - a);
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    luma[x] = l;
    if (l < min) min = l;
    if (l > max) max = l;
  }

  // Skip nearly uniform rows
  if (max - min < 35) return null;

  const mid = (min + max) / 2;
  const thresholds = [mid, min + (max - min) * 0.42, min + (max - min) * 0.58];

  for (const th of thresholds) {
    const runs = extractBinaryRuns(luma, width, th);
    if (runs.length < 19) continue;
    const fwd = decodeRuns(runs);
    if (fwd) return fwd;
    // Try reversed scan (upside-down barcode)
    const revRuns = runs.slice().reverse();
    const startsWithBar = runs.length % 2 === 1;
    if (startsWithBar) {
      const rev = decodeRuns(revRuns);
      if (rev) return rev;
    }
  }
  return null;
}

/**
 * Decodes a Code 128 barcode from an HTMLImageElement, HTMLCanvasElement, or HTMLVideoElement.
 * Returns the decoded string (e.g. "LGC-ACC0001-0001") or null if none is found.
 */
export function decodeCode128FromSource(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): string | null {
  if (typeof document === 'undefined') return null;
  let w = 0;
  let h = 0;
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    w = source.videoWidth;
    h = source.videoHeight;
  } else if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    w = source.naturalWidth || source.width;
    h = source.naturalHeight || source.height;
  } else if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
    w = source.width;
    h = source.height;
  }
  if (!w || !h) return null;

  // Keep image resolution crisp (don't downscale tiny bars!)
  const maxWidth = 1800;
  const scale = w > maxWidth ? maxWidth / w : 1;
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Paint white background first so transparent PNGs decode cleanly
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(source, 0, 0, cw, ch);

  const imgData = ctx.getImageData(0, 0, cw, ch).data;

  // Sample horizontal scanlines from center outward for fast, reliable hit rate
  const fractions = [
    0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7, 0.25, 0.75, 0.2, 0.8, 0.15, 0.85,
  ];
  for (const f of fractions) {
    const y = Math.min(ch - 1, Math.max(0, Math.floor(ch * f)));
    const found = scanRow(imgData, cw, y);
    if (found) return found;
  }

  return null;
}

export const __internal = { STOP, CODE128_PATTERNS };

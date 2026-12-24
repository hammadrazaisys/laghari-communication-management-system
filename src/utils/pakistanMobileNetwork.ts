/**
 * Pure Pakistani Mobile Network Prefix Detection Helper
 * Supports Jazz (incl. Warid), Telenor, Zong, Ufone, and SCOM prefixes.
 * Always pairs with a manual override for Mobile Number Portability (MNP) or unknown prefixes.
 */

export type CanonicalNetworkCode = 'JAZZ' | 'TELENOR' | 'ZONG' | 'UFONE' | 'SCOM';

const PREFIX_RULES: Array<{ code: CanonicalNetworkCode; label: string; regex: RegExp }> = [
  // Jazz (0300-0309) & merged Warid (0320-0329)
  { code: 'JAZZ', label: 'Jazz', regex: /^(030\d|032\d)/ },
  // Zong (0310-0319)
  { code: 'ZONG', label: 'Zong', regex: /^031\d/ },
  // Ufone (0330-0339)
  { code: 'UFONE', label: 'Ufone', regex: /^033\d/ },
  // Telenor (0340-0349)
  { code: 'TELENOR', label: 'Telenor', regex: /^034\d/ },
  // SCOM (0355)
  { code: 'SCOM', label: 'SCOM', regex: /^0355/ },
];

export interface DetectedNetworkMatch {
  code: CanonicalNetworkCode;
  label: string;
  prefix: string;
}

/**
 * Normalizes Pakistani mobile numbers (strips non-digits, converts +92/92 prefix to 03XX)
 */
export function normalizePakistaniMobile(input: string): string {
  const digits = String(input || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('923') && digits.length >= 12) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

/**
 * Detects canonical telecom network from a Pakistani mobile number prefix.
 */
export function detectPakistaniNetworkFromMobile(mobile: string): DetectedNetworkMatch | null {
  const clean = normalizePakistaniMobile(mobile);
  if (clean.length < 4) return null;
  for (const rule of PREFIX_RULES) {
    if (rule.regex.test(clean)) {
      return {
        code: rule.code,
        label: rule.label,
        prefix: clean.slice(0, 4),
      };
    }
  }
  return null;
}

/**
 * Matches a detected network code/label against active PostgreSQL EasyLoadNetwork providers.
 */
export function matchNetworkProvider<T extends { id: string; name?: string; code?: string; providerCode?: string }>(
  providers: T[],
  detected: DetectedNetworkMatch | null
): T | undefined {
  if (!detected || providers.length === 0) return undefined;
  const codeLower = detected.code.toLowerCase();
  const labelLower = detected.label.toLowerCase();
  return providers.find((p) => {
    const pCode = String(p.code || p.providerCode || '').trim().toLowerCase();
    const pName = String(p.name || '').trim().toLowerCase();
    return (
      pCode === codeLower ||
      pCode.includes(codeLower) ||
      pName === labelLower ||
      pName.includes(labelLower) ||
      (codeLower === 'jazz' && (pCode.includes('warid') || pName.includes('warid') || pName.includes('mobilink')))
    );
  });
}

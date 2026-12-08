/**
 * Canonical Local Business Date & Timezone Normalization Utility
 * Laghari Communication Management System (Accounting & Reporting V2)
 *
 * All "Today" and single-day / multi-day queries use local business day boundaries:
 *   [startOfDay, startOfNextDay)
 * All stored transaction and ledger timestamps use valid ISO-8601 strings.
 */

export interface LocalDayRange {
  start: Date;
  end: Date;
  startMs: number;
  endMs: number;
  dateKey: string;
}

const STRICT_ISO_8601_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Formats a local Date into YYYY-MM-DD in the local business timezone.
 */
export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a Date or YYYY-MM-DD / ISO string into a local calendar Date anchor.
 * Note: Bare "YYYY-MM-DD" strings are parsed as local midnight, not UTC midnight.
 */
function parseLocalCalendarAnchor(input: Date | string = new Date()): Date {
  if (input instanceof Date) {
    return new Date(input.getFullYear(), input.getMonth(), input.getDate(), 0, 0, 0, 0);
  }
  const trimmed = String(input || '').trim();
  const bareDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (bareDateMatch) {
    const year = Number(bareDateMatch[1]);
    const month = Number(bareDateMatch[2]) - 1;
    const day = Number(bareDateMatch[3]);
    return new Date(year, month, day, 0, 0, 0, 0);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  }
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 0, 0, 0, 0);
}

/**
 * Returns the canonical half-open local business day interval:
 * [startOfDay, startOfNextDay)
 */
export function getLocalBusinessDayRange(
  referenceDate: Date | string = new Date()
): LocalDayRange {
  const start = parseLocalCalendarAnchor(referenceDate);
  const end = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + 1,
    0,
    0,
    0,
    0
  );
  return {
    start,
    end,
    startMs: start.getTime(),
    endMs: end.getTime(),
    dateKey: formatLocalDateKey(start),
  };
}

/**
 * Returns true if the given ISO-8601 timestamp or Date falls strictly within
 * [start, end) of the specified LocalDayRange (defaults to local today).
 * Invalid, empty, or relative non-ISO strings ("Today, ...") return false.
 */
export function isWithinLocalDayRange(
  timestamp: string | Date | undefined | null,
  range: LocalDayRange = getLocalBusinessDayRange()
): boolean {
  if (!timestamp) return false;
  const ms =
    timestamp instanceof Date ? timestamp.getTime() : Date.parse(String(timestamp).trim());
  if (!Number.isFinite(ms)) return false;
  return ms >= range.startMs && ms < range.endMs;
}

/**
 * Checks whether a timestamp belongs to the local business day of referenceDate (default: today).
 */
export function isTodayInLocalBusinessDay(
  timestamp: string | Date | undefined | null,
  referenceDate: Date | string = new Date()
): boolean {
  return isWithinLocalDayRange(timestamp, getLocalBusinessDayRange(referenceDate));
}

/**
 * Checks whether a timestamp falls within a closed local date range [startDate, endDate]
 * interpreted as [startOfDay(startDate), startOfNextDay(endDate)).
 */
export function isWithinLocalDateBounds(
  timestamp: string | Date | undefined | null,
  startDate: string | Date,
  endDate: string | Date
): boolean {
  if (!timestamp) return false;
  const ms =
    timestamp instanceof Date ? timestamp.getTime() : Date.parse(String(timestamp).trim());
  if (!Number.isFinite(ms)) return false;
  const startRange = getLocalBusinessDayRange(startDate);
  const endRange = getLocalBusinessDayRange(endDate);
  return ms >= startRange.startMs && ms < endRange.endMs;
}

/**
 * Validates that a string is a canonical ISO-8601 timestamp (with timezone offset or Z)
 * and parses to a valid Date.
 */
export function isValidIsoTimestamp(value: string | undefined | null): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!STRICT_ISO_8601_REGEX.test(trimmed)) return false;
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed);
}

/**
 * Builds a valid ISO-8601 timestamp relative to the current local business day.
 * Used for deterministic seed records (dayOffset = 0 for today, -1 for yesterday).
 */
export function localDayTimestampIso(
  dayOffset = 0,
  hour = 10,
  minute = 0,
  referenceDate: Date = new Date()
): string {
  const dt = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + dayOffset,
    hour,
    minute,
    0,
    0
  );
  return dt.toISOString();
}

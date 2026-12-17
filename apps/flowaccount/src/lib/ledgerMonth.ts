/** YYYY-MM helpers for ledger monthly / yearly views */

export const TH_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

export function currentMonthKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/** Local calendar date YYYY-MM-DD (avoids UTC off-by-one-day drift in Thailand UTC+7). */
export function localTodayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Extract local YYYY-MM-DD from an ISO date or ISO timestamp string. */
export function extractIsoDateFromTimestamp(value?: string | null): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';
  return localTodayIso(parsed);
}

export function currentYearKey(now = new Date()): string {
  return String(now.getFullYear());
}

export function isMonthKey(value: string): boolean {
  return /^\d{4}-\d{2}$/.test(value);
}

export function isYearKey(value: string): boolean {
  return /^\d{4}$/.test(value);
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return currentMonthKey(d);
}

export function shiftYear(yearKey: string, delta: number): string {
  return String(Number(yearKey) + delta);
}

const TH_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

export function formatMonthLabel(monthKey: string): string {
  if (!isMonthKey(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  return `${TH_MONTHS[m - 1]} ${y + 543}`;
}

export function formatMonthShortLabel(monthKey: string): string {
  if (!isMonthKey(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const shortYear = String(y + 543).slice(-2);
  return `${TH_MONTHS_SHORT[m - 1]} ${shortYear}`;
}

export function formatYearLabel(yearKey: string): string {
  if (!isYearKey(yearKey)) return yearKey;
  return `ปี ${Number(yearKey) + 543}`;
}

/** Format YYYY-MM-DD as Thai Buddhist date dd/mm/yyyy (e.g., 2026-10-01 -> 01/10/2569). */
export function formatThaiShortDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate;
  const buddhistYear = Number(match[1]) + 543;
  const month = match[2];
  const day = match[3];
  return `${day}/${month}/${buddhistYear}`;
}

function buildValidIsoDate(ceYear: number, month: number, day: number): string | null {
  if (!Number.isInteger(ceYear) || ceYear < 1900 || ceYear > 2300) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const dt = new Date(ceYear, month - 1, day);
  if (
    dt.getFullYear() !== ceYear ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return `${String(ceYear).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function resolveCeYear(rawYear: number): number | null {
  if (rawYear >= 2400 && rawYear <= 2999) return rawYear - 543;
  if (rawYear >= 1900 && rawYear <= 2299) return rawYear;
  return null;
}

/**
 * Parse Thai BE dd/mm/yyyy (e.g. 04/12/2569), compact ddmmyyyy (04122569),
 * forgiving CE dd/mm/yyyy (04/12/2026), or ISO YYYY-MM-DD into strict ISO YYYY-MM-DD.
 * Returns '' for empty input and null for incomplete or invalid calendar dates.
 */
export function parseThaiDateToIso(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';

  // ISO YYYY-MM-DD (also handles BE YYYY-MM-DD if year >= 2400)
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const ceYear = resolveCeYear(Number(isoMatch[1]));
    if (ceYear == null) return null;
    return buildValidIsoDate(ceYear, Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // Delimited dd/mm/yyyy, d/m/yyyy, dd-mm-yyyy, dd.mm.yyyy
  const dmyMatch = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const ceYear = resolveCeYear(Number(dmyMatch[3]));
    if (ceYear == null) return null;
    return buildValidIsoDate(ceYear, Number(dmyMatch[2]), Number(dmyMatch[1]));
  }

  // Compact 8-digit ddmmyyyy (e.g. 04122569)
  const compactMatch = /^(\d{2})(\d{2})(\d{4})$/.exec(trimmed);
  if (compactMatch) {
    const ceYear = resolveCeYear(Number(compactMatch[3]));
    if (ceYear == null) return null;
    return buildValidIsoDate(ceYear, Number(compactMatch[2]), Number(compactMatch[1]));
  }

  return null;
}

/** Unique YYYY-MM from entry dates, newest first, always includes `fallback`. */
export function collectMonthKeys(dates: string[], fallback: string): string[] {
  const set = new Set<string>();
  if (isMonthKey(fallback)) set.add(fallback);
  for (const date of dates) {
    const key = date.slice(0, 7);
    if (isMonthKey(key)) set.add(key);
  }
  return [...set].sort((a, b) => b.localeCompare(a));
}

/** Prefer `fallback` if it has data; otherwise pick the newest month with actual data. */
export function defaultActiveMonth(dates: string[], fallback: string): string {
  const withData = new Set<string>();
  for (const date of dates) {
    const key = date.slice(0, 7);
    if (isMonthKey(key)) withData.add(key);
  }
  if (isMonthKey(fallback) && withData.has(fallback)) return fallback;
  const sorted = [...withData].sort((a, b) => b.localeCompare(a));
  return sorted[0] || fallback;
}

/** Unique YYYY from entry dates, newest first, always includes `fallback`. */
export function collectYearKeys(dates: string[], fallback: string): string[] {
  const set = new Set<string>();
  if (isYearKey(fallback)) set.add(fallback);
  for (const date of dates) {
    const key = date.slice(0, 4);
    if (isYearKey(key)) set.add(key);
  }
  return [...set].sort((a, b) => b.localeCompare(a));
}

export function defaultDateForMonth(monthKey: string, now = new Date()): string {
  const todayKey = currentMonthKey(now);
  if (monthKey === todayKey) {
    const d = String(now.getDate()).padStart(2, '0');
    return `${monthKey}-${d}`;
  }
  return `${monthKey}-01`;
}

export type PayCycleDateMode = 'work_period' | 'payment_date';

/**
 * Resolve actual cash payout date for a payroll/fleet cycle:
 * - '1-15' of YYYY-MM -> YYYY-MM-16
 * - '16-end' or 'monthly' of YYYY-MM -> (YYYY-MM + 1 month)-01
 */
export function resolvePayCyclePaymentDate(
  monthKey: string,
  cycle: '1-15' | '16-end' | 'monthly',
): string {
  if (cycle === '1-15') return `${monthKey}-16`;
  return `${shiftMonth(monthKey, 1)}-01`;
}

/** Format Thai Buddhist short period range, e.g. ('2026-11', 16, 30) -> '16–30/11/69'. */
export function formatThaiShortPeriodRange(
  monthKey: string,
  startDay: number,
  endDay: number,
): string {
  if (!isMonthKey(monthKey)) return `${startDay}–${endDay}`;
  const [y, m] = monthKey.split('-').map(Number);
  const shortBuddhistYear = String(y + 543).slice(-2);
  return `${startDay}–${endDay}/${m}/${shortBuddhistYear}`;
}

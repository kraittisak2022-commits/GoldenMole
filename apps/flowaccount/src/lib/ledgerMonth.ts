/** YYYY-MM helpers for ledger monthly / yearly views */

const TH_MONTHS = [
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

export function formatMonthLabel(monthKey: string): string {
  if (!isMonthKey(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  return `${TH_MONTHS[m - 1]} ${y + 543}`;
}

export function formatYearLabel(yearKey: string): string {
  if (!isYearKey(yearKey)) return yearKey;
  return `ปี ${Number(yearKey) + 543}`;
}

/** Format YYYY-MM-DD as Thai short Buddhist date D/M/YY (e.g., 2026-10-01 -> 1/10/69). */
export function formatThaiShortDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate;
  const buddhistYear = Number(match[1]) + 543;
  const month = Number(match[2]);
  const day = Number(match[3]);
  return `${day}/${month}/${String(buddhistYear).slice(-2)}`;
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

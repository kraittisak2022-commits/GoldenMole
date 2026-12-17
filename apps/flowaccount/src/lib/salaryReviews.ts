import type { FaEmployee, FaEmployeeSalaryReview } from '../types';
import { formatThaiShortDate, localTodayIso } from './ledgerMonth';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseIsoParts(iso: string): [number, number, number] | null {
  const trimmed = (iso || '').trim();
  if (!ISO_DATE_RE.test(trimmed)) return null;
  const [y, m, d] = trimmed.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return [y, m, d];
}

function daysInYearMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

/** Adds calendar months to YYYY-MM-DD, clamping day-of-month to the target month's last day. */
export function addMonthsIso(isoDate: string, months: number): string {
  const parts = parseIsoParts(isoDate);
  if (!parts || !Number.isFinite(months)) return isoDate;
  const [y, m, d] = parts;
  const totalMonths = y * 12 + (m - 1) + Math.trunc(months);
  const nextY = Math.floor(totalMonths / 12);
  const nextM = (totalMonths % 12 + 12) % 12 + 1;
  const maxDay = daysInYearMonth(nextY, nextM);
  const nextD = Math.min(d, maxDay);
  return `${String(nextY).padStart(4, '0')}-${String(nextM).padStart(2, '0')}-${String(nextD).padStart(2, '0')}`;
}

/** Computes next salary review date by adding intervalMonths to anchorDate. */
export function computeNextReviewDate(
  anchorDate?: string | null,
  intervalMonths?: number | null,
): string | null {
  if (!anchorDate || !ISO_DATE_RE.test(anchorDate.trim())) return null;
  const interval = Number(intervalMonths);
  if (!Number.isFinite(interval) || interval <= 0) return null;
  return addMonthsIso(anchorDate.trim(), Math.trunc(interval));
}

/** Calendar-day difference (toIso - fromIso). Positive means toIso is in the future. */
export function diffDaysIso(fromIso: string, toIso: string): number | null {
  const a = parseIsoParts(fromIso);
  const b = parseIsoParts(toIso);
  if (!a || !b) return null;
  const utcA = Date.UTC(a[0], a[1] - 1, a[2]);
  const utcB = Date.UTC(b[0], b[1] - 1, b[2]);
  return Math.round((utcB - utcA) / 86_400_000);
}

/** Default first day of next month (YYYY-MM-01) — convenient default effective date for monthly raises. */
export function firstDayOfNextMonthIso(now = new Date()): string {
  const today = localTodayIso(now);
  const next = addMonthsIso(`${today.slice(0, 7)}-01`, 1);
  return `${next.slice(0, 7)}-01`;
}

export function formatReviewIntervalLabel(intervalMonths?: number | null): string {
  const n = Number(intervalMonths);
  if (!Number.isFinite(n) || n <= 0) return 'ยังไม่ตั้งรอบ';
  if (n === 12) return 'ทุก 1 ปี';
  if (n % 12 === 0) return `ทุก ${n / 12} ปี`;
  return `ทุก ${Math.trunc(n)} เดือน`;
}

export type SalaryReviewDueStatus = 'overdue' | 'due_soon' | 'scheduled' | 'unscheduled';

export interface EmployeeReviewStatusInfo {
  status: SalaryReviewDueStatus;
  daysUntil: number | null;
  badgeText: string;
}

export function classifyEmployeeReviewStatus(
  employee: Pick<FaEmployee, 'inactive' | 'nextReviewDate'>,
  todayIso = localTodayIso(),
  dueSoonDays = 30,
): EmployeeReviewStatusInfo {
  if (employee.inactive || !employee.nextReviewDate || !ISO_DATE_RE.test(employee.nextReviewDate.trim())) {
    return { status: 'unscheduled', daysUntil: null, badgeText: 'ยังไม่ตั้งรอบ' };
  }
  const daysUntil = diffDaysIso(todayIso, employee.nextReviewDate.trim());
  if (daysUntil === null) {
    return { status: 'unscheduled', daysUntil: null, badgeText: 'ยังไม่ตั้งรอบ' };
  }
  if (daysUntil < 0) {
    return {
      status: 'overdue',
      daysUntil,
      badgeText: `เลยกำหนด ${Math.abs(daysUntil)} วัน`,
    };
  }
  if (daysUntil === 0) {
    return {
      status: 'overdue',
      daysUntil: 0,
      badgeText: 'ครบกำหนดวันนี้',
    };
  }
  if (daysUntil <= dueSoonDays) {
    return {
      status: 'due_soon',
      daysUntil,
      badgeText: `อีก ${daysUntil} วัน`,
    };
  }
  return {
    status: 'scheduled',
    daysUntil,
    badgeText: `รอบถัดไป ${formatThaiShortDate(employee.nextReviewDate.trim())}`,
  };
}

function sortRaisesChronological(reviews: FaEmployeeSalaryReview[]): FaEmployeeSalaryReview[] {
  return reviews
    .filter((r) => r.outcome === 'approved_raise' && ISO_DATE_RE.test((r.effectiveDate || '').trim()))
    .slice()
    .sort(
      (a, b) =>
        a.effectiveDate.localeCompare(b.effectiveDate) ||
        (a.createdAt || '').localeCompare(b.createdAt || '') ||
        a.id.localeCompare(b.id),
    );
}

/**
 * Resolves an employee's effective basePay for a given payroll month (YYYY-MM).
 * - If no approved raises exist, returns employee.basePay.
 * - If one or more approved raises have effectiveMonth <= monthKey, returns the latest such raise's newPay.
 * - If all approved raises have effectiveMonth > monthKey (viewing a past month before the first raise),
 *   returns the earliest raise's previousPay so historical payroll never changes retroactively.
 */
export function resolveEmployeeBasePayForMonth(
  employee: Pick<FaEmployee, 'id' | 'basePay'>,
  monthKey: string,
  reviews?: readonly FaEmployeeSalaryReview[],
): number {
  if (!reviews?.length || !/^\d{4}-\d{2}$/.test(monthKey)) {
    return round2(Number(employee.basePay) || 0);
  }
  const raises = sortRaisesChronological(reviews.filter((r) => r.employeeId === employee.id));
  if (raises.length === 0) {
    return round2(Number(employee.basePay) || 0);
  }
  let applicable: FaEmployeeSalaryReview | null = null;
  for (const r of raises) {
    if (r.effectiveDate.slice(0, 7) <= monthKey) {
      applicable = r;
    }
  }
  if (applicable) {
    return round2(Number(applicable.newPay) || 0);
  }
  return round2(Number(raises[0].previousPay) || 0);
}

/**
 * Resolves an employee's effective basePay as of an exact calendar date (YYYY-MM-DD).
 * Used to determine current active pay on `todayIso` or baseline pay right before a new raise.
 */
export function resolveEmployeeBasePayForDate(
  employee: Pick<FaEmployee, 'id' | 'basePay'>,
  isoDate: string,
  reviews?: readonly FaEmployeeSalaryReview[],
): number {
  if (!reviews?.length || !ISO_DATE_RE.test((isoDate || '').trim())) {
    return round2(Number(employee.basePay) || 0);
  }
  const target = isoDate.trim();
  const raises = sortRaisesChronological(reviews.filter((r) => r.employeeId === employee.id));
  if (raises.length === 0) {
    return round2(Number(employee.basePay) || 0);
  }
  let applicable: FaEmployeeSalaryReview | null = null;
  for (const r of raises) {
    if (r.effectiveDate <= target) {
      applicable = r;
    }
  }
  if (applicable) {
    return round2(Number(applicable.newPay) || 0);
  }
  return round2(Number(raises[0].previousPay) || 0);
}

/** Returns the earliest upcoming approved raise scheduled after `todayIso`, if any. */
export function getScheduledFutureRaise(
  employeeId: string,
  reviews: readonly FaEmployeeSalaryReview[],
  todayIso = localTodayIso(),
): FaEmployeeSalaryReview | null {
  const raises = sortRaisesChronological(reviews.filter((r) => r.employeeId === employeeId));
  return raises.find((r) => r.effectiveDate > todayIso) ?? null;
}

/** Returns a shallow copy of employees with monthly employees' basePay resolved for `monthKey`. */
export function applySalaryReviewsForMonth(
  employees: readonly FaEmployee[],
  monthKey: string,
  reviews?: readonly FaEmployeeSalaryReview[],
): FaEmployee[] {
  if (!reviews?.length || !/^\d{4}-\d{2}$/.test(monthKey)) {
    return employees.slice();
  }
  return employees.map((emp) => {
    if (emp.type !== 'monthly') return emp;
    const effectivePay = resolveEmployeeBasePayForMonth(emp, monthKey, reviews);
    return effectivePay === emp.basePay ? emp : { ...emp, basePay: effectivePay };
  });
}

export interface ReviewDueBuckets {
  overdue: FaEmployee[];
  dueSoon: FaEmployee[];
  scheduled: FaEmployee[];
  unscheduled: FaEmployee[];
}

export function summarizeReviewDueBuckets(
  employees: readonly FaEmployee[],
  todayIso = localTodayIso(),
  dueSoonDays = 30,
): ReviewDueBuckets {
  const overdue: FaEmployee[] = [];
  const dueSoon: FaEmployee[] = [];
  const scheduled: FaEmployee[] = [];
  const unscheduled: FaEmployee[] = [];

  for (const emp of employees) {
    if (emp.inactive) continue;
    const info = classifyEmployeeReviewStatus(emp, todayIso, dueSoonDays);
    if (info.status === 'overdue') overdue.push(emp);
    else if (info.status === 'due_soon') dueSoon.push(emp);
    else if (info.status === 'scheduled') scheduled.push(emp);
    else unscheduled.push(emp);
  }

  const byReviewDateAsc = (a: FaEmployee, b: FaEmployee) =>
    (a.nextReviewDate || '').localeCompare(b.nextReviewDate || '') || a.name.localeCompare(b.name, 'th');
  overdue.sort(byReviewDateAsc);
  dueSoon.sort(byReviewDateAsc);
  scheduled.sort(byReviewDateAsc);

  return { overdue, dueSoon, scheduled, unscheduled };
}

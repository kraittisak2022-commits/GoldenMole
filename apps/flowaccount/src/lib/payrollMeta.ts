import type {
  FaEmployee,
  FaWorkLog,
  FaWorkPeriodSummary,
  LedgerPaidBy,
  PayrollPaymentMethod,
} from '../types';
import { countWorkedDays, sumDayAmounts } from './workSchedule';

const META_PREFIX = '__fa_meta__:';
export const DEFAULT_OT_RATE = 100;
export const DEFAULT_NIGHT_RATE = 200;
export const NIGHT_GUARD_EMPLOYEE_ID_PREFIX = 'emp-night-';
export const EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY = '__emp_payment__';

export function isNightGuardOnlyEmployee(emp: Pick<FaEmployee, 'id'>): boolean {
  return emp.id.startsWith(NIGHT_GUARD_EMPLOYEE_ID_PREFIX);
}

export function calcNightAmount(nightCount: number, nightRate: number): number {
  const count = Math.max(0, Number(nightCount) || 0);
  const rate = Math.max(0, Number(nightRate) || 0);
  return round2(count * rate);
}

export function buildFullPeriodNightDays(
  dayNums: number[],
  nightRate: number,
): Record<string, number> {
  const rate = round2(Number(nightRate) > 0 ? Number(nightRate) : DEFAULT_NIGHT_RATE);
  const out: Record<string, number> = {};
  for (const d of dayNums) {
    if (Number.isInteger(d) && d >= 1 && d <= 31) {
      out[String(d)] = rate;
    }
  }
  return out;
}

export function normalizeNightDays(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const dayNum = Number(k);
    const amt = round2(Number(v) || 0);
    if (Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 31 && amt > 0) {
      out[String(dayNum)] = amt;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function summarizeNightDays(
  nightDays: Record<string, number> | undefined,
  nightRate: number,
): { nightCount: number; nightAmount: number } {
  if (!nightDays) return { nightCount: 0, nightAmount: 0 };
  const rate = Number(nightRate) > 0 ? Number(nightRate) : DEFAULT_NIGHT_RATE;
  let nightAmount = 0;
  let nightCount = 0;
  for (const val of Object.values(nightDays)) {
    const amt = Number(val) || 0;
    if (amt <= 0) continue;
    nightAmount += amt;
    nightCount += rate > 0 ? round2(amt / rate) : 1;
  }
  return {
    nightCount: round2(nightCount),
    nightAmount: round2(nightAmount),
  };
}

export function normalizePaidBy(value: unknown): LedgerPaidBy | null {
  return value === 'A' || value === 'B' || value === 'AB' ? value : null;
}

export function normalizePaymentMethod(value: unknown): PayrollPaymentMethod | null {
  return value === 'cash' || value === 'transfer' ? value : null;
}

export function resolvePaymentMethod(
  periodMethod?: PayrollPaymentMethod | null,
  defaultMethod?: PayrollPaymentMethod | null,
): PayrollPaymentMethod | null {
  return normalizePaymentMethod(periodMethod) ?? normalizePaymentMethod(defaultMethod) ?? null;
}

export function parseEmployeePaymentDefault(raw?: string | null): PayrollPaymentMethod | null {
  const text = (raw || '').trim();
  if (!text.startsWith(META_PREFIX)) return normalizePaymentMethod(text);
  try {
    const obj = JSON.parse(text.slice(META_PREFIX.length)) as { paymentMethod?: unknown };
    return normalizePaymentMethod(obj.paymentMethod);
  } catch {
    return null;
  }
}

export function serializeEmployeePaymentDefault(method: PayrollPaymentMethod | null): string {
  const normalized = normalizePaymentMethod(method);
  if (!normalized) return '';
  return `${META_PREFIX}${JSON.stringify({ paymentMethod: normalized })}`;
}

export interface DailyPeriodMeta {
  otHours: number;
  otRate: number;
  otAmount: number;
  nightCount: number;
  nightRate: number;
  nightAmount: number;
  nightDays?: Record<string, number>;
  nightListed?: boolean;
  paidBy?: LedgerPaidBy | null;
  paymentMethod?: PayrollPaymentMethod | null;
  excluded?: boolean;
  note: string;
}

export interface MonthlyPeriodMeta {
  position: string;
  positionAllowance: number;
  otAmount: number;
  otherIncome: number;
  paidBy?: LedgerPaidBy | null;
  paymentMethod?: PayrollPaymentMethod | null;
  /** When true, salary is paid directly outside the company cashbook (จ่ายตรง) so /company-ledger omits it while /ledger keeps full cost. */
  directPaid?: boolean;
  excluded?: boolean;
  note: string;
}

export function monthlyPeriodKey(monthKey: string): string {
  return `${monthKey}:monthly`;
}

/** Returns true when an employee was removed/hidden for a specific pay period only. */
export function isPeriodSummaryExcluded(
  summary?: Pick<FaWorkPeriodSummary, 'notes'> | null,
): boolean {
  const text = (summary?.notes || '').trim();
  if (!text.startsWith(META_PREFIX)) return false;
  try {
    const obj = JSON.parse(text.slice(META_PREFIX.length)) as { excluded?: unknown };
    return obj.excluded === true;
  } catch {
    return false;
  }
}

/**
 * Returns true when a half-period summary has active night-guard participation
 * (recorded nights, night pay, or explicit inclusion in the night-guard roster).
 */
export function hasActiveNightGuardInSummary(
  summary?: Pick<FaWorkPeriodSummary, 'notes'> | null,
): boolean {
  if (!summary) return false;
  const meta = parseDailyPeriodMeta(summary.notes);
  return meta.nightCount > 0 || meta.nightAmount > 0 || meta.nightListed === true;
}

export function parseDailyPeriodMeta(raw?: string | null): DailyPeriodMeta {
  const text = (raw || '').trim();
  if (text.startsWith(META_PREFIX)) {
    try {
      const obj = JSON.parse(text.slice(META_PREFIX.length)) as Partial<DailyPeriodMeta>;
      const otHours = Number(obj.otHours) || 0;
      const otRate = Number(obj.otRate) > 0 ? Number(obj.otRate) : 100;
      const otAmount =
        obj.otAmount != null ? Number(obj.otAmount) || 0 : Math.round(otHours * otRate);
      const nightRate = Number(obj.nightRate) > 0 ? Number(obj.nightRate) : 200;
      const nightDays = normalizeNightDays(obj.nightDays);
      const daySummary = nightDays ? summarizeNightDays(nightDays, nightRate) : null;
      const nightCount =
        obj.nightCount != null
          ? Number(obj.nightCount) || 0
          : daySummary
            ? daySummary.nightCount
            : 0;
      const nightAmount =
        obj.nightAmount != null
          ? Number(obj.nightAmount) || 0
          : daySummary
            ? daySummary.nightAmount
            : Math.round(nightCount * nightRate);
      return {
        otHours,
        otRate,
        otAmount,
        nightCount,
        nightRate,
        nightAmount,
        ...(nightDays ? { nightDays } : {}),
        nightListed: obj.nightListed === true,
        paidBy: normalizePaidBy(obj.paidBy),
        paymentMethod: normalizePaymentMethod(obj.paymentMethod),
        excluded: obj.excluded === true,
        note: String(obj.note || ''),
      };
    } catch {
      // Treat as plain text note
    }
  }
  return {
    otHours: 0,
    otRate: 100,
    otAmount: 0,
    nightCount: 0,
    nightRate: 200,
    nightAmount: 0,
    nightListed: false,
    paidBy: null,
    paymentMethod: null,
    excluded: false,
    note: text,
  };
}

export function serializeDailyPeriodMeta(meta: DailyPeriodMeta): string {
  const paidBy = normalizePaidBy(meta.paidBy);
  const paymentMethod = normalizePaymentMethod(meta.paymentMethod);
  const excluded = meta.excluded === true;
  const nightDays = normalizeNightDays(meta.nightDays);
  const nightListed = meta.nightListed === true;
  const otRate = Number(meta.otRate) > 0 ? Number(meta.otRate) : DEFAULT_OT_RATE;
  const nightRate = Number(meta.nightRate) > 0 ? Number(meta.nightRate) : DEFAULT_NIGHT_RATE;
  const hasExtra =
    meta.otHours !== 0 ||
    meta.otAmount !== 0 ||
    otRate !== DEFAULT_OT_RATE ||
    meta.nightCount !== 0 ||
    meta.nightAmount !== 0 ||
    nightRate !== DEFAULT_NIGHT_RATE ||
    Boolean(nightDays) ||
    nightListed ||
    paidBy !== null ||
    paymentMethod !== null ||
    excluded;
  if (!hasExtra) return meta.note.trim();
  return `${META_PREFIX}${JSON.stringify({
    otHours: Number(meta.otHours) || 0,
    otRate,
    otAmount: Number(meta.otAmount) || 0,
    nightCount: Number(meta.nightCount) || 0,
    nightRate,
    nightAmount: Number(meta.nightAmount) || 0,
    ...(nightDays ? { nightDays } : {}),
    ...(nightListed ? { nightListed: true } : {}),
    ...(paidBy ? { paidBy } : {}),
    ...(paymentMethod ? { paymentMethod } : {}),
    ...(excluded ? { excluded: true } : {}),
    note: meta.note.trim(),
  })}`;
}

export function parseMonthlyPeriodMeta(raw?: string | null): MonthlyPeriodMeta {
  const text = (raw || '').trim();
  if (text.startsWith(META_PREFIX)) {
    try {
      const obj = JSON.parse(text.slice(META_PREFIX.length)) as Partial<MonthlyPeriodMeta>;
      return {
        position: String(obj.position || ''),
        positionAllowance: Number(obj.positionAllowance) || 0,
        otAmount: Number(obj.otAmount) || 0,
        otherIncome: Number(obj.otherIncome) || 0,
        paidBy: normalizePaidBy(obj.paidBy),
        paymentMethod: normalizePaymentMethod(obj.paymentMethod),
        directPaid: obj.directPaid === true,
        excluded: obj.excluded === true,
        note: String(obj.note || ''),
      };
    } catch {
      // Fallback
    }
  }
  return {
    position: '',
    positionAllowance: 0,
    otAmount: 0,
    otherIncome: 0,
    paidBy: null,
    paymentMethod: null,
    directPaid: false,
    excluded: false,
    note: text,
  };
}

export function serializeMonthlyPeriodMeta(meta: MonthlyPeriodMeta): string {
  const paidBy = normalizePaidBy(meta.paidBy);
  const paymentMethod = normalizePaymentMethod(meta.paymentMethod);
  const directPaid = meta.directPaid === true;
  const excluded = meta.excluded === true;
  return `${META_PREFIX}${JSON.stringify({
    position: meta.position.trim(),
    positionAllowance: Number(meta.positionAllowance) || 0,
    otAmount: Number(meta.otAmount) || 0,
    otherIncome: Number(meta.otherIncome) || 0,
    ...(paidBy ? { paidBy } : {}),
    ...(paymentMethod ? { paymentMethod } : {}),
    ...(directPaid ? { directPaid: true } : {}),
    ...(excluded ? { excluded: true } : {}),
    note: meta.note.trim(),
  })}`;
}

export function isLeaveLog(log?: FaWorkLog | null): boolean {
  if (!log) return false;
  return (Number(log.amount) || 0) <= 0 && log.notes.trim() === 'ลา';
}

export function countLeaveDays(logs: FaWorkLog[]): number {
  return logs.filter(isLeaveLog).length;
}

export interface DailyPeriodTotals {
  workedDays: number;
  leaveDays: number;
  regularWage: number;
  otHours: number;
  otAmount: number;
  nightCount: number;
  nightAmount: number;
  specialAmount: number;
  /** Total gross earnings (company labor cost before deducting advances). */
  totalEarnings: number;
  advanceAmount: number;
  /** Net cash remaining to pay on payday (totalEarnings - advanceAmount). */
  netPay: number;
}

export function calcDailyPeriodTotals(input: {
  logs: FaWorkLog[];
  meta: DailyPeriodMeta;
  specialAmount: number;
  advanceAmount: number;
}): DailyPeriodTotals {
  const workedDays = round2(countWorkedDays(input.logs));
  const leaveDays = countLeaveDays(input.logs);
  const regularWage = round2(sumDayAmounts(input.logs));
  const otAmount = round2(Number(input.meta.otAmount) || 0);
  const nightAmount = round2(Number(input.meta.nightAmount) || 0);
  const specialAmount = round2(Number(input.specialAmount) || 0);
  const advanceAmount = round2(Number(input.advanceAmount) || 0);
  const totalEarnings = round2(regularWage + otAmount + nightAmount + specialAmount);
  const netPay = round2(totalEarnings - advanceAmount);
  return {
    workedDays,
    leaveDays,
    regularWage,
    otHours: Number(input.meta.otHours) || 0,
    otAmount,
    nightCount: Number(input.meta.nightCount) || 0,
    nightAmount,
    specialAmount,
    totalEarnings,
    advanceAmount,
    netPay,
  };
}

/**
 * Computes totals for a worker removed from the daytime work roster (`excluded: true`)
 * in this period while remaining in the independent night-guard table.
 */
export function calcNightGuardOnlyTotals(
  meta: DailyPeriodMeta,
  advanceAmount = 0,
): DailyPeriodTotals {
  const nightAmount = round2(Number(meta.nightAmount) || 0);
  const advance = round2(Number(advanceAmount) || 0);
  return {
    workedDays: 0,
    leaveDays: 0,
    regularWage: 0,
    otHours: 0,
    otAmount: 0,
    nightCount: Number(meta.nightCount) || 0,
    nightAmount,
    specialAmount: 0,
    totalEarnings: nightAmount,
    advanceAmount: advance,
    netPay: round2(nightAmount - advance),
  };
}

export interface MonthlyPeriodTotals {
  basePay: number;
  positionAllowance: number;
  otAmount: number;
  otherIncome: number;
  totalEarnings: number;
  advanceAmount: number;
  netPay: number;
}

export function calcMonthlyPeriodTotals(input: {
  basePay: number;
  meta: MonthlyPeriodMeta;
  specialAmount?: number;
  advanceAmount: number;
}): MonthlyPeriodTotals {
  const basePay = round2(Number(input.basePay) || 0);
  const positionAllowance = round2(Number(input.meta.positionAllowance) || 0);
  const otAmount = round2(Number(input.meta.otAmount) || 0);
  const otherIncome = round2((Number(input.meta.otherIncome) || 0) + (Number(input.specialAmount) || 0));
  const totalEarnings = round2(basePay + positionAllowance + otAmount + otherIncome);
  const advanceAmount = round2(Number(input.advanceAmount) || 0);
  const netPay = round2(totalEarnings - advanceAmount);
  return {
    basePay,
    positionAllowance,
    otAmount,
    otherIncome,
    totalEarnings,
    advanceAmount,
    netPay,
  };
}

export interface MonthlyPaidBySummary {
  A: number;
  B: number;
  AB: number;
  unset: number;
  shareA: number;
  shareB: number;
  netA: number;
  netB: number;
  netAB: number;
  netUnset: number;
  shareNetA: number;
  shareNetB: number;
  countA: number;
  countB: number;
  countAB: number;
  countUnset: number;
}

export function summarizeMonthlyPaidBy(
  rows: Array<{ paidBy?: LedgerPaidBy | null; totalEarnings: number; netPay: number }>,
): MonthlyPaidBySummary {
  let A = 0;
  let B = 0;
  let AB = 0;
  let unset = 0;
  let netA = 0;
  let netB = 0;
  let netAB = 0;
  let netUnset = 0;
  let countA = 0;
  let countB = 0;
  let countAB = 0;
  let countUnset = 0;

  for (const r of rows) {
    const earnings = Number(r.totalEarnings) || 0;
    const net = Number(r.netPay) || 0;
    if (r.paidBy === 'A') {
      A += earnings;
      netA += net;
      countA += 1;
    } else if (r.paidBy === 'B') {
      B += earnings;
      netB += net;
      countB += 1;
    } else if (r.paidBy === 'AB') {
      AB += earnings;
      netAB += net;
      countAB += 1;
    } else {
      unset += earnings;
      netUnset += net;
      countUnset += 1;
    }
  }

  return {
    A: round2(A),
    B: round2(B),
    AB: round2(AB),
    unset: round2(unset),
    shareA: round2(A + AB / 2),
    shareB: round2(B + AB / 2),
    netA: round2(netA),
    netB: round2(netB),
    netAB: round2(netAB),
    netUnset: round2(netUnset),
    shareNetA: round2(netA + netAB / 2),
    shareNetB: round2(netB + netAB / 2),
    countA,
    countB,
    countAB,
    countUnset,
  };
}

export interface PayrollPaymentEntry {
  key: string;
  employeeId: string;
  name: string;
  groupLabel: string;
  periodKind: 'daily' | 'monthly';
  paymentMethod: PayrollPaymentMethod | null;
  totalEarnings: number;
  advanceAmount: number;
  netPay: number;
  paid: boolean;
}

export interface PayrollPaymentMethodBucket {
  count: number;
  totalEarnings: number;
  totalAdvances: number;
  totalNetPay: number;
  paidCount: number;
  unpaidCount: number;
  unpaidNetPay: number;
  items: PayrollPaymentEntry[];
}

export interface PayrollPaymentMethodSummary {
  cash: PayrollPaymentMethodBucket;
  transfer: PayrollPaymentMethodBucket;
  unset: PayrollPaymentMethodBucket;
  grandCount: number;
  grandEarnings: number;
  grandAdvances: number;
  grandNetPay: number;
}

function createEmptyPaymentBucket(): PayrollPaymentMethodBucket {
  return {
    count: 0,
    totalEarnings: 0,
    totalAdvances: 0,
    totalNetPay: 0,
    paidCount: 0,
    unpaidCount: 0,
    unpaidNetPay: 0,
    items: [],
  };
}

function finalizePaymentBucket(b: PayrollPaymentMethodBucket): PayrollPaymentMethodBucket {
  return {
    ...b,
    totalEarnings: round2(b.totalEarnings),
    totalAdvances: round2(b.totalAdvances),
    totalNetPay: round2(b.totalNetPay),
    unpaidNetPay: round2(b.unpaidNetPay),
  };
}

export function summarizePayrollPaymentMethods(
  entries: readonly PayrollPaymentEntry[],
): PayrollPaymentMethodSummary {
  const cash = createEmptyPaymentBucket();
  const transfer = createEmptyPaymentBucket();
  const unset = createEmptyPaymentBucket();

  for (const item of entries) {
    const method = normalizePaymentMethod(item.paymentMethod);
    const target = method === 'cash' ? cash : method === 'transfer' ? transfer : unset;
    const earnings = Number(item.totalEarnings) || 0;
    const advances = Number(item.advanceAmount) || 0;
    const net = Number(item.netPay) || 0;

    target.count += 1;
    target.totalEarnings += earnings;
    target.totalAdvances += advances;
    target.totalNetPay += net;
    if (item.paid) {
      target.paidCount += 1;
    } else {
      target.unpaidCount += 1;
      target.unpaidNetPay += net;
    }
    target.items.push({
      ...item,
      paymentMethod: method,
      totalEarnings: round2(earnings),
      advanceAmount: round2(advances),
      netPay: round2(net),
    });
  }

  const finalCash = finalizePaymentBucket(cash);
  const finalTransfer = finalizePaymentBucket(transfer);
  const finalUnset = finalizePaymentBucket(unset);

  return {
    cash: finalCash,
    transfer: finalTransfer,
    unset: finalUnset,
    grandCount: finalCash.count + finalTransfer.count + finalUnset.count,
    grandEarnings: round2(
      finalCash.totalEarnings + finalTransfer.totalEarnings + finalUnset.totalEarnings,
    ),
    grandAdvances: round2(
      finalCash.totalAdvances + finalTransfer.totalAdvances + finalUnset.totalAdvances,
    ),
    grandNetPay: round2(
      finalCash.totalNetPay + finalTransfer.totalNetPay + finalUnset.totalNetPay,
    ),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

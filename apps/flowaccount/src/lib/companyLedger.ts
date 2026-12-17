import type { FaLedgerEntry } from '../types';
import { isDerivedExcavatorEntry, isDerivedTruckPaidEntry } from './excavatorLedger';
import { isMonthKey, shiftMonth } from './ledgerMonth';
import {
  isAccruedPayerName,
  isUnpaidPayerAdvance,
  resolveLedgerEntryPayer,
  type LedgerPayerResolveContext,
} from './ledgerPayer';
import {
  isDerivedPayrollEntry,
  isDerivedSalaryAdvanceEntry,
} from './payrollLedger';

export interface FaCompanyLedgerClosing {
  monthKey: string;
  openingOverride: number | null;
  openingCashBalance?: number | null;
  actualCashBalance: number | null;
  closedAt: string | null;
  closedBy: string | null;
  closedOpeningBalance: number | null;
  closedIncome: number | null;
  closedExpense: number | null;
  closedClosingBalance: number | null;
  notes: string;
  updatedAt?: string;
}

export type CompanyCashOrigin =
  | 'income'
  | 'company_direct'
  | 'reimbursement_repaid'
  | 'payroll'
  | 'salary_advance'
  | 'fleet';

export const COMPANY_CASH_ORIGIN_LABEL: Record<CompanyCashOrigin, string> = {
  income: 'รายรับเข้าบัญชี',
  company_direct: 'บริษัทจ่ายเอง',
  reimbursement_repaid: 'จ่ายคืนสำรองจ่าย',
  payroll: 'เงินเดือน (จ่ายแล้ว)',
  salary_advance: 'คนงานเบิก',
  fleet: 'ต้นทุนรถ (จ่ายแล้ว)',
};

export interface CompanyCashClassification {
  included: boolean;
  origin: CompanyCashOrigin | null;
  payerName: string | null;
}

export interface CompanyPassbookRow {
  entry: FaLedgerEntry;
  origin: CompanyCashOrigin;
  payerName: string | null;
  signedAmount: number;
  runningBalance: number;
}

export interface CompanyMonthSummary {
  monthKey: string;
  openingBalance: number;
  openingSource: 'initial' | 'carried' | 'manual';
  autoCarriedOpening: number;
  income: number;
  expense: number;
  monthlyNet: number;
  availableFunds: number;
  closingBalance: number;
  entryCount: number;
  incomeCount: number;
  expenseCount: number;
  excludedAdvanceCount: number;
  excludedAdvanceAmount: number;
  closing: FaCompanyLedgerClosing | null;
  isClosed: boolean;
  /** Live recalculated closingBalance minus snapshot closedClosingBalance (0 when matching or open). */
  snapshotDrift: number;
  /** actualCashBalance minus live closingBalance (null when not yet reconciled). */
  cashVariance: number | null;
  rows: CompanyPassbookRow[];
}

export interface CompanyLedgerTimeline {
  months: CompanyMonthSummary[];
  byMonth: Map<string, CompanyMonthSummary>;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function classifyCompanyCashEntry(
  entry: Pick<FaLedgerEntry, 'id' | 'entryType' | 'source' | 'sourceId' | 'description'>,
  payerContext?: LedgerPayerResolveContext,
): CompanyCashClassification {
  if (entry.entryType === 'income') {
    return { included: true, origin: 'income', payerName: null };
  }

  const payer = resolveLedgerEntryPayer(entry, payerContext);
  if (payer && isAccruedPayerName(payer.payerName)) {
    return {
      included: false,
      origin: null,
      payerName: payer.payerName,
    };
  }
  if (isUnpaidPayerAdvance(entry, payerContext)) {
    return {
      included: false,
      origin: null,
      payerName: payer?.payerName || null,
    };
  }

  if (isDerivedSalaryAdvanceEntry(entry)) {
    return { included: true, origin: 'salary_advance', payerName: null };
  }
  if (entry.source === 'payroll') {
    return { included: true, origin: 'payroll', payerName: null };
  }
  if (entry.source === 'fleet') {
    return { included: true, origin: 'fleet', payerName: null };
  }
  if (entry.source === 'reimbursement' || payer) {
    return {
      included: true,
      origin: 'reimbursement_repaid',
      payerName: payer?.payerName || null,
    };
  }
  return { included: true, origin: 'company_direct', payerName: null };
}

function compareEntriesChronological(a: FaLedgerEntry, b: FaLedgerEntry): number {
  const dateDiff = a.date.localeCompare(b.date);
  if (dateDiff !== 0) return dateDiff;
  // Income before expense on the same date so intraday running balance reflects incoming funds first
  if (a.entryType !== b.entryType) {
    return a.entryType === 'income' ? -1 : 1;
  }
  const aDerived =
    isDerivedPayrollEntry(a) || isDerivedExcavatorEntry(a) || isDerivedTruckPaidEntry(a) ? 1 : 0;
  const bDerived =
    isDerivedPayrollEntry(b) || isDerivedExcavatorEntry(b) || isDerivedTruckPaidEntry(b) ? 1 : 0;
  if (aDerived !== bDerived) return aDerived - bDerived;
  const createdDiff = (a.createdAt || '').localeCompare(b.createdAt || '');
  if (createdDiff !== 0) return createdDiff;
  return a.id.localeCompare(b.id);
}

function enumerateContiguousMonths(startMonth: string, endMonth: string): string[] {
  if (!isMonthKey(startMonth) || !isMonthKey(endMonth) || startMonth > endMonth) {
    return isMonthKey(endMonth) ? [endMonth] : [];
  }
  const result: string[] = [];
  let cursor = startMonth;
  let guard = 0;
  while (cursor <= endMonth && guard < 240) {
    result.push(cursor);
    cursor = shiftMonth(cursor, 1);
    guard += 1;
  }
  return result;
}

/** First month tracked in the company cashbook (/company-ledger); excludes older September 2569 payroll advances. */
export const COMPANY_LEDGER_START_MONTH_KEY = '2026-10';

export function buildCompanyLedgerTimeline(input: {
  entries: FaLedgerEntry[];
  payerContext?: LedgerPayerResolveContext;
  closings?: FaCompanyLedgerClosing[];
  targetMonthKey?: string;
  extraMonthKeys?: string[];
  minMonthKey?: string;
  currentMonth: string;
}): CompanyLedgerTimeline {
  const {
    entries,
    payerContext,
    closings = [],
    targetMonthKey,
    extraMonthKeys = [],
    minMonthKey,
    currentMonth,
  } = input;

  const validMinMonth = minMonthKey && isMonthKey(minMonthKey) ? minMonthKey : null;
  const effectiveCurrentMonth =
    validMinMonth && currentMonth < validMinMonth ? validMinMonth : currentMonth;
  const effectiveTargetMonthKey =
    validMinMonth && targetMonthKey && targetMonthKey < validMinMonth
      ? validMinMonth
      : targetMonthKey;

  const closingByMonth = new Map<string, FaCompanyLedgerClosing>();
  for (const c of closings) {
    if (isMonthKey(c.monthKey) && (!validMinMonth || c.monthKey >= validMinMonth)) {
      closingByMonth.set(c.monthKey, c);
    }
  }

  const candidateMonths: string[] = [];
  if (validMinMonth) candidateMonths.push(validMinMonth);
  if (isMonthKey(effectiveCurrentMonth)) candidateMonths.push(effectiveCurrentMonth);
  if (effectiveTargetMonthKey && isMonthKey(effectiveTargetMonthKey)) {
    candidateMonths.push(effectiveTargetMonthKey);
  }
  for (const m of extraMonthKeys) {
    if (isMonthKey(m) && (!validMinMonth || m >= validMinMonth)) {
      candidateMonths.push(m);
    }
  }

  const entriesByMonth = new Map<string, FaLedgerEntry[]>();
  for (const entry of entries) {
    const mKey = (entry.date || '').slice(0, 7);
    if (!isMonthKey(mKey)) continue;
    if (validMinMonth && mKey < validMinMonth) continue;
    candidateMonths.push(mKey);
    const list = entriesByMonth.get(mKey);
    if (list) list.push(entry);
    else entriesByMonth.set(mKey, [entry]);
  }

  for (const c of closingByMonth.values()) {
    candidateMonths.push(c.monthKey);
    if (c.closedAt) {
      candidateMonths.push(shiftMonth(c.monthKey, 1));
    }
  }

  candidateMonths.sort((a, b) => a.localeCompare(b));
  const minMonth = candidateMonths[0] || effectiveCurrentMonth;
  const maxMonth = candidateMonths[candidateMonths.length - 1] || effectiveCurrentMonth;
  const monthKeys = enumerateContiguousMonths(minMonth, maxMonth);

  const months: CompanyMonthSummary[] = [];
  const byMonth = new Map<string, CompanyMonthSummary>();
  let previousClosing: number | null = null;

  for (const monthKey of monthKeys) {
    const closing = closingByMonth.get(monthKey) ?? null;
    const autoCarriedOpening = previousClosing !== null ? previousClosing : 0;
    const hasManualOpening = closing?.openingOverride != null;
    const openingBalance = hasManualOpening
      ? round2(Number(closing!.openingOverride))
      : autoCarriedOpening;
    const openingSource: CompanyMonthSummary['openingSource'] = hasManualOpening
      ? 'manual'
      : previousClosing !== null
        ? 'carried'
        : 'initial';

    const rawMonthEntries = (entriesByMonth.get(monthKey) || [])
      .slice()
      .sort(compareEntriesChronological);

    let income = 0;
    let expense = 0;
    let incomeCount = 0;
    let expenseCount = 0;
    let excludedAdvanceCount = 0;
    let excludedAdvanceAmount = 0;
    let running = openingBalance;
    const rows: CompanyPassbookRow[] = [];

    for (const entry of rawMonthEntries) {
      const amt = round2(Number(entry.amount) || 0);
      const cls = classifyCompanyCashEntry(entry, payerContext);
      if (!cls.included || !cls.origin) {
        excludedAdvanceCount += 1;
        excludedAdvanceAmount = round2(excludedAdvanceAmount + amt);
        continue;
      }

      const signedAmount = entry.entryType === 'income' ? amt : -amt;
      if (entry.entryType === 'income') {
        income = round2(income + amt);
        incomeCount += 1;
      } else {
        expense = round2(expense + amt);
        expenseCount += 1;
      }

      running = round2(running + signedAmount);
      rows.push({
        entry,
        origin: cls.origin,
        payerName: cls.payerName,
        signedAmount,
        runningBalance: running,
      });
    }

    const availableFunds = round2(openingBalance + income);
    const monthlyNet = round2(income - expense);
    const closingBalance = round2(openingBalance + income - expense);
    const isClosed = Boolean(closing?.closedAt);
    const snapshotDrift =
      isClosed && closing?.closedClosingBalance != null
        ? round2(closingBalance - Number(closing.closedClosingBalance))
        : 0;
    const cashVariance =
      closing?.actualCashBalance != null
        ? round2(Number(closing.actualCashBalance) - closingBalance)
        : null;

    const summary: CompanyMonthSummary = {
      monthKey,
      openingBalance,
      openingSource,
      autoCarriedOpening,
      income,
      expense,
      monthlyNet,
      availableFunds,
      closingBalance,
      entryCount: rows.length,
      incomeCount,
      expenseCount,
      excludedAdvanceCount,
      excludedAdvanceAmount,
      closing,
      isClosed,
      snapshotDrift,
      cashVariance,
      rows,
    };

    months.push(summary);
    byMonth.set(monthKey, summary);
    previousClosing = closingBalance;
  }

  return { months, byMonth };
}

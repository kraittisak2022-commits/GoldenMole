import type {
  FaCategory,
  FaEmployee,
  FaLedgerEntry,
  FaWorkLog,
  FaWorkPeriodSummary,
  LedgerPaidBy,
} from '../types';
import { formatMoney, LEDGER_PAID_BY_LABEL } from '../types';
import { isMonthKey } from './ledgerMonth';
import {
  calcDailyPeriodTotals,
  calcMonthlyPeriodTotals,
  isPeriodSummaryExcluded,
  monthlyPeriodKey,
  normalizePaidBy,
  parseDailyPeriodMeta,
  parseMonthlyPeriodMeta,
  serializeDailyPeriodMeta,
  serializeMonthlyPeriodMeta,
} from './payrollMeta';
import { dateForDay, daysForHalf, daysInMonth, periodKey, type PayHalf } from './workSchedule';

export const SALARY_CATEGORY_ID = 'cat-salary';
export const PAYROLL_LEDGER_ID_PREFIX = 'payroll-live-';
export const PAYROLL_LEDGER_SOURCE_PREFIX = 'payroll-live:';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isDerivedPayrollEntry(
  entry: Pick<FaLedgerEntry, 'id' | 'source' | 'sourceId'>,
): boolean {
  return (
    entry.source === 'payroll' &&
    (entry.id.startsWith(PAYROLL_LEDGER_ID_PREFIX) ||
      (entry.sourceId || '').startsWith(PAYROLL_LEDGER_SOURCE_PREFIX))
  );
}

export function resolveSalaryCategoryId(
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[],
): string {
  if (!categories?.length) return SALARY_CATEGORY_ID;
  if (categories.some((c) => c.id === SALARY_CATEGORY_ID)) return SALARY_CATEGORY_ID;
  const activeByName = categories.find((c) => !c.archived && c.name.trim() === 'เงินเดือน');
  if (activeByName) return activeByName.id;
  const anyByName = categories.find((c) => c.name.trim() === 'เงินเดือน');
  if (anyByName) return anyByName.id;
  return SALARY_CATEGORY_ID;
}

export function collectPayrollMonthKeys(
  workLogs: Pick<FaWorkLog, 'workDate'>[],
  periodSummaries: Pick<FaWorkPeriodSummary, 'periodKey'>[],
): string[] {
  const months = new Set<string>();
  for (const log of workLogs) {
    const m = log.workDate.slice(0, 7);
    if (isMonthKey(m)) months.add(m);
  }
  for (const summary of periodSummaries) {
    const m = summary.periodKey.split(':')[0] || '';
    if (isMonthKey(m)) months.add(m);
  }
  return [...months].sort((a, b) => b.localeCompare(a));
}

export function buildPayrollLedgerEntries(input: {
  employees: FaEmployee[];
  workLogs: FaWorkLog[];
  periodSummaries: FaWorkPeriodSummary[];
  categories?: FaCategory[];
  monthKey?: string;
}): FaLedgerEntry[] {
  const { employees, workLogs, periodSummaries, categories } = input;
  const salaryCategoryId = resolveSalaryCategoryId(categories);

  const activeDaily = employees.filter((e) => !e.inactive && e.type === 'daily');
  const activeMonthly = employees.filter((e) => !e.inactive && e.type === 'monthly');

  const summaryMap = new Map<string, FaWorkPeriodSummary>();
  for (const s of periodSummaries) {
    summaryMap.set(`${s.periodKey}|${s.employeeId}`, s);
  }

  const logsByEmpMonth = new Map<string, FaWorkLog[]>();
  for (const log of workLogs) {
    const m = log.workDate.slice(0, 7);
    if (!isMonthKey(m)) continue;
    const key = `${log.employeeId}|${m}`;
    const list = logsByEmpMonth.get(key);
    if (list) list.push(log);
    else logsByEmpMonth.set(key, [log]);
  }

  const monthKeys =
    input.monthKey && isMonthKey(input.monthKey)
      ? [input.monthKey]
      : collectPayrollMonthKeys(workLogs, periodSummaries);

  const entries: FaLedgerEntry[] = [];

  for (const mKey of monthKeys) {
    const lastDay = daysInMonth(mKey) || 30;
    const endOfMonthDate = dateForDay(mKey, lastDay);
    const p1Date = dateForDay(mKey, Math.min(15, lastDay));

    // 1. Monthly permanent employees (dated end-of-month, split by paidBy when assigned)
    const monthlyItems: Array<{ name: string; paidBy: LedgerPaidBy | null; amount: number }> = [];
    const mPeriodKey = monthlyPeriodKey(mKey);
    for (const emp of activeMonthly) {
      const sumRow = summaryMap.get(`${mPeriodKey}|${emp.id}`);
      if (isPeriodSummaryExcluded(sumRow)) continue;
      const empMonthLogs = logsByEmpMonth.get(`${emp.id}|${mKey}`);
      const hasMonthLog = !!empMonthLogs?.length;
      if (!sumRow && !hasMonthLog) continue;

      const meta = parseMonthlyPeriodMeta(sumRow?.notes);
      const t = calcMonthlyPeriodTotals({
        basePay: emp.basePay,
        meta,
        specialAmount: sumRow?.specialAmount || 0,
        advanceAmount: 0,
      });
      if (t.totalEarnings > 0) {
        monthlyItems.push({
          name: emp.name,
          paidBy: meta.paidBy ?? null,
          amount: t.totalEarnings,
        });
      }
    }

    if (monthlyItems.length > 0) {
      const hasAssignedParty = monthlyItems.some((item) => item.paidBy !== null);
      if (!hasAssignedParty) {
        const monthlyEarnings = round2(monthlyItems.reduce((s, item) => s + item.amount, 0));
        if (monthlyEarnings > 0) {
          entries.push({
            id: `${PAYROLL_LEDGER_ID_PREFIX}${mKey}-monthly`,
            date: endOfMonthDate,
            description: `เงินเดือนพนักงานประจำรายเดือน · ${monthlyItems.length} คน`,
            categoryId: salaryCategoryId,
            entryType: 'expense',
            quantity: Math.max(1, monthlyItems.length),
            amount: monthlyEarnings,
            paidBy: null,
            source: 'payroll',
            sourceId: `${PAYROLL_LEDGER_SOURCE_PREFIX}${mKey}:monthly`,
            createdBy: 'payroll',
          });
        }
      } else {
        const partyOrder: Array<LedgerPaidBy | null> = ['A', 'B', 'AB', null];
        for (const party of partyOrder) {
          const group = monthlyItems.filter((item) => item.paidBy === party);
          if (group.length === 0) continue;
          const groupAmount = round2(group.reduce((s, item) => s + item.amount, 0));
          if (groupAmount <= 0) continue;
          const suffix = party ?? 'unset';
          const partyLabel = party ? `ฝ่าย ${LEDGER_PAID_BY_LABEL[party]}` : 'ไม่ระบุฝ่าย';
          const namesText = group.map((item) => item.name).join(', ');
          entries.push({
            id: `${PAYROLL_LEDGER_ID_PREFIX}${mKey}-monthly-${suffix}`,
            date: endOfMonthDate,
            description: `เงินเดือนพนักงานประจำรายเดือน (${partyLabel}) · ${group.length} คน (${namesText})`,
            categoryId: salaryCategoryId,
            entryType: 'expense',
            quantity: Math.max(1, group.length),
            amount: groupAmount,
            paidBy: party,
            source: 'payroll',
            sourceId: `${PAYROLL_LEDGER_SOURCE_PREFIX}${mKey}:monthly:${suffix}`,
            createdBy: 'payroll',
          });
        }
      }
    }

    // 2. Daily workers & drivers: P2 (16-end) then P1 (1-15) so entries are newest-date-first
    const buildDailyBucket = (half: PayHalf, date: string, label: string) => {
      const pKey = periodKey(mKey, half);
      const dateSet = new Set(daysForHalf(mKey, half).map((d) => dateForDay(mKey, d)));
      const items: Array<{ paidBy: LedgerPaidBy | null; workDays: number; amount: number }> = [];

      for (const emp of activeDaily) {
        const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
        if (isPeriodSummaryExcluded(sumRow)) continue;
        const empMonthLogs = logsByEmpMonth.get(`${emp.id}|${mKey}`) || [];
        const empLogs = empMonthLogs.filter((l) => dateSet.has(l.workDate));
        if (!empLogs.length && !sumRow) continue;

        const meta = parseDailyPeriodMeta(sumRow?.notes);
        const t = calcDailyPeriodTotals({
          logs: empLogs,
          meta,
          specialAmount: sumRow?.specialAmount || 0,
          advanceAmount: 0,
        });
        if (t.totalEarnings > 0) {
          items.push({
            paidBy: meta.paidBy ?? null,
            workDays: t.workedDays,
            amount: t.totalEarnings,
          });
        }
      }

      for (const emp of activeMonthly) {
        const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
        if (!sumRow || isPeriodSummaryExcluded(sumRow)) continue;
        const meta = parseDailyPeriodMeta(sumRow.notes);
        const nightAmount = round2(Number(meta.nightAmount) || 0);
        if (nightAmount > 0) {
          items.push({
            paidBy: meta.paidBy ?? null,
            workDays: 0,
            amount: nightAmount,
          });
        }
      }

      if (items.length === 0) return;

      const hasAssignedParty = items.some((item) => item.paidBy !== null);
      if (!hasAssignedParty) {
        const totalEarnings = round2(items.reduce((s, item) => s + item.amount, 0));
        const workDays = round2(items.reduce((s, item) => s + item.workDays, 0));
        if (totalEarnings <= 0) return;

        const daySuffix = workDays > 0 ? ` (${formatMoney(workDays)} วัน)` : '';
        entries.push({
          id: `${PAYROLL_LEDGER_ID_PREFIX}${mKey}-${half}`,
          date,
          description: `${label} · ${items.length} คน${daySuffix}`,
          categoryId: salaryCategoryId,
          entryType: 'expense',
          quantity: Math.max(1, items.length),
          amount: totalEarnings,
          paidBy: null,
          source: 'payroll',
          sourceId: `${PAYROLL_LEDGER_SOURCE_PREFIX}${mKey}:${half}`,
          createdBy: 'payroll',
        });
        return;
      }

      const partyOrder: Array<LedgerPaidBy | null> = ['A', 'B', 'AB', null];
      const activeGroups = partyOrder
        .map((party) => ({
          party,
          group: items.filter((item) => item.paidBy === party),
        }))
        .filter((g) => g.group.length > 0);
      const multipleGroups = activeGroups.length > 1;

      for (const { party, group } of activeGroups) {
        const totalEarnings = round2(group.reduce((s, item) => s + item.amount, 0));
        const workDays = round2(group.reduce((s, item) => s + item.workDays, 0));
        if (totalEarnings <= 0) continue;

        const suffix = party ?? 'unset';
        const partyTag = multipleGroups
          ? ` (${party ? `ฝ่าย ${LEDGER_PAID_BY_LABEL[party]}` : 'ไม่ระบุฝ่าย'})`
          : '';
        const daySuffix = workDays > 0 ? ` (${formatMoney(workDays)} วัน)` : '';
        entries.push({
          id: `${PAYROLL_LEDGER_ID_PREFIX}${mKey}-${half}-${suffix}`,
          date,
          description: `${label}${partyTag} · ${group.length} คน${daySuffix}`,
          categoryId: salaryCategoryId,
          entryType: 'expense',
          quantity: Math.max(1, group.length),
          amount: totalEarnings,
          paidBy: party,
          source: 'payroll',
          sourceId: `${PAYROLL_LEDGER_SOURCE_PREFIX}${mKey}:${half}:${suffix}`,
          createdBy: 'payroll',
        });
      }
    };

    buildDailyBucket('16-end', endOfMonthDate, `ค่าแรงคนงานรายวัน งวดที่ 2 (16–${lastDay})`);
    buildDailyBucket('1-15', p1Date, 'ค่าแรงคนงานรายวัน งวดที่ 1 (1–15)');
  }

  return entries;
}

export function mergeLedgerWithPayroll(
  ledgerEntries: FaLedgerEntry[],
  payrollEntries: FaLedgerEntry[],
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[],
): FaLedgerEntry[] {
  const baseEntries = ledgerEntries.filter((e) => !isDerivedPayrollEntry(e));
  const salaryCategoryId = categories ? resolveSalaryCategoryId(categories) : null;
  const alignedPayroll = salaryCategoryId
    ? payrollEntries.map((e) =>
        e.categoryId === salaryCategoryId ? e : { ...e, categoryId: salaryCategoryId },
      )
    : payrollEntries;
  return [...baseEntries, ...alignedPayroll].sort((a, b) => b.date.localeCompare(a.date));
}

export interface PayrollLedgerTarget {
  monthKey: string;
  bucket: 'monthly' | PayHalf;
  party: LedgerPaidBy | null;
}

export function parsePayrollLedgerSourceId(
  sourceId?: string | null,
): PayrollLedgerTarget | null {
  const raw = (sourceId || '').trim();
  if (!raw.startsWith(PAYROLL_LEDGER_SOURCE_PREFIX)) return null;
  const parts = raw.slice(PAYROLL_LEDGER_SOURCE_PREFIX.length).split(':');
  const [monthKey, bucket, partyRaw] = parts;
  if (!monthKey || !isMonthKey(monthKey)) return null;
  if (bucket !== 'monthly' && bucket !== '1-15' && bucket !== '16-end') return null;

  let party: LedgerPaidBy | null = null;
  if (partyRaw && partyRaw !== 'unset') {
    const normalized = normalizePaidBy(partyRaw);
    if (!normalized) return null;
    party = normalized;
  }

  return { monthKey, bucket, party };
}

export interface PayrollPaidBySummaryUpdate {
  id?: string;
  periodKey: string;
  employeeId: string;
  paid: boolean;
  specialAmount: number;
  advanceAmount: number;
  notes: string;
}

export function buildPayrollPaidBySummaryUpdates(input: {
  target: PayrollLedgerTarget;
  nextPaidBy: LedgerPaidBy | null;
  employees: FaEmployee[];
  workLogs: FaWorkLog[];
  periodSummaries: FaWorkPeriodSummary[];
}): PayrollPaidBySummaryUpdate[] {
  const { target, employees, workLogs, periodSummaries } = input;
  const nextPaidBy = normalizePaidBy(input.nextPaidBy);
  const summaryMap = new Map<string, FaWorkPeriodSummary>();
  for (const s of periodSummaries) {
    summaryMap.set(`${s.periodKey}|${s.employeeId}`, s);
  }

  const updates: PayrollPaidBySummaryUpdate[] = [];

  if (target.bucket === 'monthly') {
    const mPeriodKey = monthlyPeriodKey(target.monthKey);
    const activeMonthly = employees.filter((e) => !e.inactive && e.type === 'monthly');
    for (const emp of activeMonthly) {
      const sumRow = summaryMap.get(`${mPeriodKey}|${emp.id}`);
      if (isPeriodSummaryExcluded(sumRow)) continue;
      const hasMonthLog = workLogs.some(
        (l) => l.employeeId === emp.id && l.workDate.startsWith(target.monthKey),
      );
      if (!sumRow && !hasMonthLog) continue;

      const meta = parseMonthlyPeriodMeta(sumRow?.notes);
      const t = calcMonthlyPeriodTotals({
        basePay: emp.basePay,
        meta,
        specialAmount: sumRow?.specialAmount || 0,
        advanceAmount: 0,
      });
      if (t.totalEarnings <= 0) continue;
      if ((meta.paidBy ?? null) !== target.party) continue;

      updates.push({
        id: sumRow?.id,
        periodKey: mPeriodKey,
        employeeId: emp.id,
        paid: sumRow?.paid ?? false,
        specialAmount: sumRow?.specialAmount ?? 0,
        advanceAmount: sumRow?.advanceAmount ?? 0,
        notes: serializeMonthlyPeriodMeta({ ...meta, paidBy: nextPaidBy }),
      });
    }
    return updates;
  }

  const pKey = periodKey(target.monthKey, target.bucket);
  const dateSet = new Set(
    daysForHalf(target.monthKey, target.bucket).map((d) => dateForDay(target.monthKey, d)),
  );
  const activeDaily = employees.filter((e) => !e.inactive && e.type === 'daily');

  for (const emp of activeDaily) {
    const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
    if (isPeriodSummaryExcluded(sumRow)) continue;
    const empLogs = workLogs.filter((l) => l.employeeId === emp.id && dateSet.has(l.workDate));
    if (!empLogs.length && !sumRow) continue;

    const meta = parseDailyPeriodMeta(sumRow?.notes);
    const t = calcDailyPeriodTotals({
      logs: empLogs,
      meta,
      specialAmount: sumRow?.specialAmount || 0,
      advanceAmount: 0,
    });
    if (t.totalEarnings <= 0) continue;
    if ((meta.paidBy ?? null) !== target.party) continue;

    updates.push({
      id: sumRow?.id,
      periodKey: pKey,
      employeeId: emp.id,
      paid: sumRow?.paid ?? false,
      specialAmount: sumRow?.specialAmount ?? 0,
      advanceAmount: sumRow?.advanceAmount ?? 0,
      notes: serializeDailyPeriodMeta({ ...meta, paidBy: nextPaidBy }),
    });
  }

  const activeMonthly = employees.filter((e) => !e.inactive && e.type === 'monthly');
  for (const emp of activeMonthly) {
    const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
    if (!sumRow || isPeriodSummaryExcluded(sumRow)) continue;
    const meta = parseDailyPeriodMeta(sumRow.notes);
    const nightAmount = round2(Number(meta.nightAmount) || 0);
    if (nightAmount <= 0) continue;
    if ((meta.paidBy ?? null) !== target.party) continue;

    updates.push({
      id: sumRow.id,
      periodKey: pKey,
      employeeId: emp.id,
      paid: sumRow.paid,
      specialAmount: sumRow.specialAmount,
      advanceAmount: sumRow.advanceAmount,
      notes: serializeDailyPeriodMeta({ ...meta, paidBy: nextPaidBy }),
    });
  }

  return updates;
}

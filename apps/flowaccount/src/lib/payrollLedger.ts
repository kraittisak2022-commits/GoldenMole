import type {
  FaCategory,
  FaEmployee,
  FaEmployeeSalaryReview,
  FaLedgerEntry,
  FaSalaryAdvance,
  FaWorkLog,
  FaWorkPeriodSummary,
  LedgerPaidBy,
  PaymentChannel,
  PayrollPaymentMethod,
} from '../types';
import { formatMoney, LEDGER_PAID_BY_LABEL } from '../types';
import {
  formatThaiShortPeriodRange,
  isMonthKey,
  resolvePayCyclePaymentDate,
  type PayCycleDateMode,
} from './ledgerMonth';
import { resolveEmployeeBasePayForMonth } from './salaryReviews';
import {
  calcDailyPeriodTotals,
  calcMonthlyPeriodTotals,
  calcNightGuardOnlyTotals,
  EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
  isNightGuardOnlyEmployee,
  isPeriodSummaryExcluded,
  monthlyPeriodKey,
  normalizePaidBy,
  parseDailyPeriodMeta,
  parseEmployeePaymentDefault,
  parseMonthlyPeriodMeta,
  resolvePaymentMethod,
  serializeDailyPeriodMeta,
  serializeMonthlyPeriodMeta,
} from './payrollMeta';
import { dateForDay, daysForHalf, daysInMonth, periodKey, type PayHalf } from './workSchedule';

export const SALARY_CATEGORY_ID = 'cat-salary';
export const PAYROLL_LEDGER_ID_PREFIX = 'payroll-live-';
export const PAYROLL_LEDGER_SOURCE_PREFIX = 'payroll-live:';
export const SALARY_ADVANCE_LEDGER_ID_PREFIX = 'salary-advance-live-';
export const SALARY_ADVANCE_LEDGER_SOURCE_PREFIX = 'salary-advance-live:';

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

export function isDerivedSalaryAdvanceEntry(
  entry: Pick<FaLedgerEntry, 'id' | 'source' | 'sourceId'>,
): boolean {
  return (
    entry.source === 'payroll' &&
    (entry.id.startsWith(SALARY_ADVANCE_LEDGER_ID_PREFIX) ||
      (entry.sourceId || '').startsWith(SALARY_ADVANCE_LEDGER_SOURCE_PREFIX))
  );
}

export interface SalaryAdvanceLedgerTarget {
  advanceId: string;
  employeeId: string;
  monthKey: string;
}

export function parseSalaryAdvanceLedgerSourceId(
  sourceId?: string | null,
): SalaryAdvanceLedgerTarget | null {
  const raw = (sourceId || '').trim();
  if (!raw.startsWith(SALARY_ADVANCE_LEDGER_SOURCE_PREFIX)) return null;
  const parts = raw.slice(SALARY_ADVANCE_LEDGER_SOURCE_PREFIX.length).split(':');
  if (parts.length < 3) return null;
  const monthKey = parts[parts.length - 1] || '';
  const employeeId = parts[parts.length - 2] || '';
  const advanceId = parts.slice(0, -2).join(':').trim();
  if (!advanceId || !employeeId || !isMonthKey(monthKey)) return null;
  return { advanceId, employeeId, monthKey };
}

function inferSalaryAdvancePaymentChannel(adv: Pick<FaSalaryAdvance, 'paymentChannel' | 'notes'>): PaymentChannel | null {
  if (adv.paymentChannel === 'cash' || adv.paymentChannel === 'bank') {
    return adv.paymentChannel;
  }
  if ((adv.notes || '').includes('เงินสด')) {
    return 'cash';
  }
  return null;
}

function formatSalaryAdvanceDescription(name: string, notes?: string): string {
  const cleanName = name.trim() || 'คนงาน';
  const note = (notes || '').trim();
  if (!note) return `เบิกล่วงหน้า · ${cleanName}`;
  const isBoilerplate =
    note.startsWith('เบิกเงินล่วงหน้า') ||
    note.startsWith('เบิกล่วงหน้า') ||
    note.startsWith('หักเบิกล่วงหน้า') ||
    note.startsWith('คำขอเบิกเงิน');
  if (isBoilerplate) return `เบิกล่วงหน้า · ${cleanName}`;
  return `เบิกล่วงหน้า · ${cleanName} (${note})`;
}

export function buildSalaryAdvanceLedgerEntries(input: {
  advances: FaSalaryAdvance[];
  employees?: FaEmployee[];
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[];
  monthKey?: string;
  excludeMonthly?: boolean;
}): FaLedgerEntry[] {
  const { advances, employees = [], categories, monthKey, excludeMonthly = false } = input;
  const salaryCategoryId = resolveSalaryCategoryId(categories);
  const empById = new Map(employees.map((e) => [e.id, e]));

  const entries: FaLedgerEntry[] = [];
  for (const adv of advances) {
    const amount = round2(Number(adv.amount) || 0);
    if (amount <= 0 || !adv.advanceDate) continue;
    const emp = empById.get(adv.employeeId);
    if (excludeMonthly && emp?.type === 'monthly') continue;
    const mKey = adv.advanceDate.slice(0, 7);
    if (!isMonthKey(mKey)) continue;
    if (monthKey && mKey !== monthKey) continue;

    const name = emp?.name || adv.employeeName || adv.employeeId;
    entries.push({
      id: `${SALARY_ADVANCE_LEDGER_ID_PREFIX}${adv.id}`,
      date: adv.advanceDate,
      description: formatSalaryAdvanceDescription(name, adv.notes),
      categoryId: salaryCategoryId,
      entryType: 'expense',
      quantity: 1,
      amount,
      paidBy: null,
      paymentChannel: inferSalaryAdvancePaymentChannel(adv),
      source: 'payroll',
      sourceId: `${SALARY_ADVANCE_LEDGER_SOURCE_PREFIX}${adv.id}:${adv.employeeId}:${mKey}`,
      createdBy: 'salary_advance',
      createdAt: adv.createdAt,
    });
  }
  return entries;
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

export interface PayrollChannelSplit {
  cashAmount: number;
  bankAmount: number;
  cashCount: number;
  bankCount: number;
}

export interface BuildPayrollLedgerInput {
  employees: FaEmployee[];
  workLogs: FaWorkLog[];
  periodSummaries: FaWorkPeriodSummary[];
  salaryAdvances?: FaSalaryAdvance[];
  salaryReviews?: FaEmployeeSalaryReview[];
  categories?: FaCategory[];
  monthKey?: string;
  /** When true, only include employees whose period summary is marked paid (รับแล้ว). */
  paidOnly?: boolean;
  /** When true, omit monthly employees marked directPaid (จ่ายตรง) from the company cashbook. */
  excludeDirectPaid?: boolean;
  /** When true, deduct salaryAdvances from payday payroll totals (netPay) so advances shown on advanceDate never double-count. */
  deductAdvances?: boolean;
  /** When true, deduct salaryAdvances from daily + daily_driver payday totals (netPay) while keeping monthly staff at gross totalEarnings. */
  deductDailyAdvances?: boolean;
  /** When true, also emit individual worker advance rows from salaryAdvances on their exact advanceDate. */
  includeAdvances?: boolean;
  /** When true, also include daily_driver employees in daily payday totals (for cashbook where fleet uses rentalOnly: true). */
  includeDrivers?: boolean;
  /** When true, combine all monthly permanent staff into one single row regardless of paidBy party (for cashbook). */
  combineMonthly?: boolean;
  /** 'work_period' (default: 15th & end-of-month) or 'payment_date' (16th & 1st of next month). */
  dateMode?: PayCycleDateMode;
}

function summarizeChannelSplit(
  items: ReadonlyArray<{ paymentMethod: PayrollPaymentMethod | null; amount: number }>,
  totalAmount: number,
): PayrollChannelSplit {
  let cashRaw = 0;
  let cashCount = 0;
  let bankCount = 0;
  for (const item of items) {
    if (item.paymentMethod === 'cash') {
      cashRaw += item.amount;
      cashCount += 1;
    } else {
      bankCount += 1;
    }
  }
  const cashAmount = round2(cashRaw);
  const bankAmount = round2(totalAmount - cashAmount);
  return { cashAmount, bankAmount, cashCount, bankCount };
}

export function buildPayrollLedgerWithChannelSplits(input: BuildPayrollLedgerInput): {
  entries: FaLedgerEntry[];
  channelSplits: Map<string, PayrollChannelSplit>;
} {
  const {
    employees,
    workLogs,
    periodSummaries,
    salaryAdvances = [],
    salaryReviews = [],
    categories,
    paidOnly = false,
    excludeDirectPaid = false,
    deductAdvances = false,
    deductDailyAdvances = false,
    includeAdvances = false,
    includeDrivers = false,
    combineMonthly = false,
    dateMode = 'work_period',
  } = input;
  const shouldDeductDailyAdvances = deductAdvances || deductDailyAdvances;
  const salaryCategoryId = resolveSalaryCategoryId(categories);

  const activeDaily = employees.filter(
    (e) => !e.inactive && (e.type === 'daily' || (includeDrivers && e.type === 'daily_driver')),
  );
  const activeMonthly = employees.filter((e) => !e.inactive && e.type === 'monthly');

  const summaryMap = new Map<string, FaWorkPeriodSummary>();
  const paymentDefaultByEmployee = new Map<string, PayrollPaymentMethod>();
  for (const s of periodSummaries) {
    summaryMap.set(`${s.periodKey}|${s.employeeId}`, s);
    if (s.periodKey === EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY) {
      const def = parseEmployeePaymentDefault(s.notes);
      if (def) paymentDefaultByEmployee.set(s.employeeId, def);
    }
  }

  const advancesByEmpMonth = new Map<string, number>();
  const advancesByEmpDate = new Map<string, number>();
  if ((deductAdvances || deductDailyAdvances) && salaryAdvances.length > 0) {
    for (const adv of salaryAdvances) {
      const amt = round2(Number(adv.amount) || 0);
      if (amt <= 0 || !adv.advanceDate) continue;
      const mKey = adv.advanceDate.slice(0, 7);
      if (!isMonthKey(mKey)) continue;
      const mMapKey = `${adv.employeeId}|${mKey}`;
      advancesByEmpMonth.set(mMapKey, round2((advancesByEmpMonth.get(mMapKey) || 0) + amt));
      const dMapKey = `${adv.employeeId}|${adv.advanceDate}`;
      advancesByEmpDate.set(dMapKey, round2((advancesByEmpDate.get(dMapKey) || 0) + amt));
    }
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
  const channelSplits = new Map<string, PayrollChannelSplit>();

  for (const mKey of monthKeys) {
    const lastDay = daysInMonth(mKey) || 30;
    const isPaymentDate = dateMode === 'payment_date';
    const monthlyDate = isPaymentDate
      ? resolvePayCyclePaymentDate(mKey, 'monthly')
      : dateForDay(mKey, lastDay);
    const p1Date = isPaymentDate
      ? resolvePayCyclePaymentDate(mKey, '1-15')
      : dateForDay(mKey, Math.min(15, lastDay));
    const p2Date = isPaymentDate
      ? resolvePayCyclePaymentDate(mKey, '16-end')
      : dateForDay(mKey, lastDay);
    const monthlyPeriodTag = isPaymentDate
      ? ` (${formatThaiShortPeriodRange(mKey, 1, lastDay)})`
      : '';

    // 1. Monthly permanent employees (dated end-of-month or 1st of next month, split by paidBy when assigned)
    const monthlyItems: Array<{
      name: string;
      paidBy: LedgerPaidBy | null;
      paymentMethod: PayrollPaymentMethod | null;
      amount: number;
    }> = [];
    const mPeriodKey = monthlyPeriodKey(mKey);
    for (const emp of activeMonthly) {
      const sumRow = summaryMap.get(`${mPeriodKey}|${emp.id}`);
      if (isPeriodSummaryExcluded(sumRow)) continue;
      if (paidOnly && !sumRow?.paid) continue;
      const empMonthLogs = logsByEmpMonth.get(`${emp.id}|${mKey}`);
      const hasMonthLog = !!empMonthLogs?.length;
      if (!sumRow && !hasMonthLog) continue;

      const meta = parseMonthlyPeriodMeta(sumRow?.notes);
      if (excludeDirectPaid && meta.directPaid) continue;
      const monthlyAdvance = deductAdvances
        ? advancesByEmpMonth.get(`${emp.id}|${mKey}`) || 0
        : 0;
      const t = calcMonthlyPeriodTotals({
        basePay: resolveEmployeeBasePayForMonth(emp, mKey, salaryReviews),
        meta,
        specialAmount: sumRow?.specialAmount || 0,
        advanceAmount: monthlyAdvance,
      });
      const payoutAmount = deductAdvances ? Math.max(0, round2(t.netPay)) : t.totalEarnings;
      if (payoutAmount > 0) {
        monthlyItems.push({
          name: emp.name,
          paidBy: meta.paidBy ?? null,
          paymentMethod: resolvePaymentMethod(
            meta.paymentMethod,
            paymentDefaultByEmployee.get(emp.id),
          ),
          amount: payoutAmount,
        });
      }
    }

    if (monthlyItems.length > 0) {
      const hasAssignedParty = monthlyItems.some((item) => item.paidBy !== null);
      if (combineMonthly || !hasAssignedParty) {
        const monthlyEarnings = round2(monthlyItems.reduce((s, item) => s + item.amount, 0));
        if (monthlyEarnings > 0) {
          const assignedParties = new Set(
            monthlyItems.map((item) => item.paidBy).filter((p): p is LedgerPaidBy => p !== null),
          );
          const unifiedPaidBy =
            combineMonthly && assignedParties.size === 1 ? [...assignedParties][0] : null;
          const namesSuffix = combineMonthly
            ? ` (${monthlyItems.map((item) => item.name).join(', ')})`
            : '';
          const entryId = `${PAYROLL_LEDGER_ID_PREFIX}${mKey}-monthly`;
          entries.push({
            id: entryId,
            date: monthlyDate,
            description: `เงินเดือนพนักงานประจำรายเดือน${monthlyPeriodTag} · ${monthlyItems.length} คน${namesSuffix}`,
            categoryId: salaryCategoryId,
            entryType: 'expense',
            quantity: Math.max(1, monthlyItems.length),
            amount: monthlyEarnings,
            paidBy: unifiedPaidBy,
            source: 'payroll',
            sourceId: `${PAYROLL_LEDGER_SOURCE_PREFIX}${mKey}:monthly`,
            createdBy: 'payroll',
          });
          channelSplits.set(entryId, summarizeChannelSplit(monthlyItems, monthlyEarnings));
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
          const entryId = `${PAYROLL_LEDGER_ID_PREFIX}${mKey}-monthly-${suffix}`;
          entries.push({
            id: entryId,
            date: monthlyDate,
            description: `เงินเดือนพนักงานประจำรายเดือน${monthlyPeriodTag} (${partyLabel}) · ${group.length} คน (${namesText})`,
            categoryId: salaryCategoryId,
            entryType: 'expense',
            quantity: Math.max(1, group.length),
            amount: groupAmount,
            paidBy: party,
            source: 'payroll',
            sourceId: `${PAYROLL_LEDGER_SOURCE_PREFIX}${mKey}:monthly:${suffix}`,
            createdBy: 'payroll',
          });
          channelSplits.set(entryId, summarizeChannelSplit(group, groupAmount));
        }
      }
    }

    // 2. Daily workers & drivers: P2 (16-end) then P1 (1-15) so entries are newest-date-first
    const buildDailyBucket = (half: PayHalf, date: string, label: string) => {
      const pKey = periodKey(mKey, half);
      const dateSet = new Set(daysForHalf(mKey, half).map((d) => dateForDay(mKey, d)));
      const items: Array<{
        paidBy: LedgerPaidBy | null;
        paymentMethod: PayrollPaymentMethod | null;
        workDays: number;
        amount: number;
        /** Advance (เบิก) actually deducted from this worker's payout. */
        advance: number;
      }> = [];

      for (const emp of activeDaily) {
        const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
        const dayExcluded = isPeriodSummaryExcluded(sumRow);
        if (dayExcluded && isNightGuardOnlyEmployee(emp)) continue;
        if (paidOnly && !sumRow?.paid) continue;
        const meta = parseDailyPeriodMeta(sumRow?.notes);
        if (dayExcluded && round2(Number(meta.nightAmount) || 0) <= 0) continue;
        const empMonthLogs = dayExcluded ? [] : logsByEmpMonth.get(`${emp.id}|${mKey}`) || [];
        const empLogs = dayExcluded ? [] : empMonthLogs.filter((l) => dateSet.has(l.workDate));
        if (!empLogs.length && !sumRow) continue;

        let halfAdvance = 0;
        if (shouldDeductDailyAdvances && salaryAdvances.length > 0) {
          for (const dStr of dateSet) {
            halfAdvance = round2(halfAdvance + (advancesByEmpDate.get(`${emp.id}|${dStr}`) || 0));
          }
        }
        const t = dayExcluded
          ? calcNightGuardOnlyTotals(meta, halfAdvance)
          : calcDailyPeriodTotals({
              logs: empLogs,
              meta,
              specialAmount: sumRow?.specialAmount || 0,
              advanceAmount: halfAdvance,
            });
        const payoutAmount = shouldDeductDailyAdvances
          ? Math.max(0, round2(t.netPay))
          : t.totalEarnings;
        if (payoutAmount > 0) {
          items.push({
            paidBy: meta.paidBy ?? null,
            paymentMethod: resolvePaymentMethod(
              meta.paymentMethod,
              paymentDefaultByEmployee.get(emp.id),
            ),
            workDays: t.workedDays,
            amount: payoutAmount,
            advance: shouldDeductDailyAdvances
              ? Math.max(0, round2(t.totalEarnings - payoutAmount))
              : 0,
          });
        }
      }

      for (const emp of activeMonthly) {
        const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
        if (!sumRow || isPeriodSummaryExcluded(sumRow)) continue;
        if (paidOnly && !sumRow.paid) continue;
        const meta = parseDailyPeriodMeta(sumRow.notes);
        const nightAmount = round2(Number(meta.nightAmount) || 0);
        if (nightAmount > 0) {
          items.push({
            paidBy: meta.paidBy ?? null,
            paymentMethod: resolvePaymentMethod(
              meta.paymentMethod,
              paymentDefaultByEmployee.get(emp.id),
            ),
            workDays: 0,
            amount: nightAmount,
            advance: 0,
          });
        }
      }

      if (items.length === 0) return;

      const advanceTag = (group: ReadonlyArray<{ advance: number }>) => {
        const deducted = round2(group.reduce((s, item) => s + item.advance, 0));
        return deducted > 0 ? ` · หักเบิก ${formatMoney(deducted)}` : '';
      };

      const hasAssignedParty = items.some((item) => item.paidBy !== null);
      if (includeDrivers || !hasAssignedParty) {
        const totalEarnings = round2(items.reduce((s, item) => s + item.amount, 0));
        if (totalEarnings <= 0) return;

        const assignedParties = new Set(
          items.map((item) => item.paidBy).filter((p): p is LedgerPaidBy => p !== null),
        );
        const unifiedPaidBy = assignedParties.size === 1 ? [...assignedParties][0] : null;
        const entryId = `${PAYROLL_LEDGER_ID_PREFIX}${mKey}-${half}`;
        entries.push({
          id: entryId,
          date,
          description: `${label} · ${items.length} คน${advanceTag(items)}`,
          categoryId: salaryCategoryId,
          entryType: 'expense',
          quantity: Math.max(1, items.length),
          amount: totalEarnings,
          paidBy: unifiedPaidBy,
          source: 'payroll',
          sourceId: `${PAYROLL_LEDGER_SOURCE_PREFIX}${mKey}:${half}`,
          createdBy: 'payroll',
        });
        channelSplits.set(entryId, summarizeChannelSplit(items, totalEarnings));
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
        if (totalEarnings <= 0) continue;

        const suffix = party ?? 'unset';
        const partyTag = multipleGroups
          ? ` (${party ? `ฝ่าย ${LEDGER_PAID_BY_LABEL[party]}` : 'ไม่ระบุฝ่าย'})`
          : '';
        const entryId = `${PAYROLL_LEDGER_ID_PREFIX}${mKey}-${half}-${suffix}`;
        entries.push({
          id: entryId,
          date,
          description: `${label}${partyTag} · ${group.length} คน${advanceTag(group)}`,
          categoryId: salaryCategoryId,
          entryType: 'expense',
          quantity: Math.max(1, group.length),
          amount: totalEarnings,
          paidBy: party,
          source: 'payroll',
          sourceId: `${PAYROLL_LEDGER_SOURCE_PREFIX}${mKey}:${half}:${suffix}`,
          createdBy: 'payroll',
        });
        channelSplits.set(entryId, summarizeChannelSplit(group, totalEarnings));
      }
    };

    const dailyTitle = includeDrivers ? 'ค่าแรงคนงาน+คนขับ+คนนอน' : 'ค่าแรงคนงานรายวัน';
    const p2Label = isPaymentDate
      ? `${dailyTitle} งวดที่ 2 (${formatThaiShortPeriodRange(mKey, 16, lastDay)})`
      : `${dailyTitle} งวดที่ 2 (16–${lastDay})`;
    const p1Label = isPaymentDate
      ? `${dailyTitle} งวดที่ 1 (${formatThaiShortPeriodRange(mKey, 1, Math.min(15, lastDay))})`
      : `${dailyTitle} งวดที่ 1 (1–15)`;

    buildDailyBucket('16-end', p2Date, p2Label);
    buildDailyBucket('1-15', p1Date, p1Label);
  }

  if (includeAdvances && salaryAdvances.length > 0) {
    entries.push(
      ...buildSalaryAdvanceLedgerEntries({
        advances: salaryAdvances,
        employees,
        categories,
        monthKey: input.monthKey,
        excludeMonthly: !deductAdvances && deductDailyAdvances,
      }),
    );
  }

  return { entries, channelSplits };
}

export function buildPayrollLedgerEntries(input: BuildPayrollLedgerInput): FaLedgerEntry[] {
  return buildPayrollLedgerWithChannelSplits(input).entries;
}

export function mergeLedgerWithPayroll(
  ledgerEntries: FaLedgerEntry[],
  payrollEntries: FaLedgerEntry[],
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[],
): FaLedgerEntry[] {
  const baseEntries = ledgerEntries.filter(
    (e) => !isDerivedPayrollEntry(e) && !isDerivedSalaryAdvanceEntry(e),
  );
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
  salaryReviews?: FaEmployeeSalaryReview[];
  includeDrivers?: boolean;
  paidOnly?: boolean;
}): PayrollPaidBySummaryUpdate[] {
  const {
    target,
    employees,
    workLogs,
    periodSummaries,
    salaryReviews = [],
    includeDrivers = false,
    paidOnly = false,
  } = input;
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
      if (paidOnly && !sumRow?.paid) continue;
      const hasMonthLog = workLogs.some(
        (l) => l.employeeId === emp.id && l.workDate.startsWith(target.monthKey),
      );
      if (!sumRow && !hasMonthLog) continue;

      const meta = parseMonthlyPeriodMeta(sumRow?.notes);
      const t = calcMonthlyPeriodTotals({
        basePay: resolveEmployeeBasePayForMonth(emp, target.monthKey, salaryReviews),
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
  const activeDaily = employees.filter(
    (e) => !e.inactive && (e.type === 'daily' || (includeDrivers && e.type === 'daily_driver')),
  );

  for (const emp of activeDaily) {
    const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
    const dayExcluded = isPeriodSummaryExcluded(sumRow);
    if (dayExcluded && isNightGuardOnlyEmployee(emp)) continue;
    if (paidOnly && !sumRow?.paid) continue;
    const meta = parseDailyPeriodMeta(sumRow?.notes);
    if (dayExcluded && round2(Number(meta.nightAmount) || 0) <= 0) continue;
    const empLogs = dayExcluded
      ? []
      : workLogs.filter((l) => l.employeeId === emp.id && dateSet.has(l.workDate));
    if (!empLogs.length && !sumRow) continue;

    const t = dayExcluded
      ? calcNightGuardOnlyTotals(meta, 0)
      : calcDailyPeriodTotals({
          logs: empLogs,
          meta,
          specialAmount: sumRow?.specialAmount || 0,
          advanceAmount: 0,
        });
    if (t.totalEarnings <= 0) continue;
    if (!includeDrivers && (meta.paidBy ?? null) !== target.party) continue;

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
    if (paidOnly && !sumRow.paid) continue;
    const meta = parseDailyPeriodMeta(sumRow.notes);
    const nightAmount = round2(Number(meta.nightAmount) || 0);
    if (nightAmount <= 0) continue;
    if (!includeDrivers && (meta.paidBy ?? null) !== target.party) continue;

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

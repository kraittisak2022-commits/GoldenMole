import { listEmployees } from './employees';
import { listSalaryAdvances } from './salaryAdvances';
import { listEmployeeSalaryReviews } from './salaryReviews';
import { listWorkLogs } from './workLogs';
import { listAllWorkPeriodSummaries, upsertWorkPeriodSummaries } from './workPeriodSummaries';
import type { PayCycleDateMode } from '../lib/ledgerMonth';
import {
  buildPayrollLedgerWithChannelSplits,
  buildPayrollPaidBySummaryUpdates,
  parsePayrollLedgerSourceId,
  type PayrollChannelSplit,
} from '../lib/payrollLedger';
import type {
  FaCategory,
  FaEmployeeSalaryReview,
  FaLedgerEntry,
  FaSalaryAdvance,
  LedgerPaidBy,
} from '../types';

export async function listPayrollLedgerWithChannelSplits(opts?: {
  categories?: FaCategory[];
  paidOnly?: boolean;
  excludeDirectPaid?: boolean;
  deductAdvances?: boolean;
  deductDailyAdvances?: boolean;
  includeAdvances?: boolean;
  includeDrivers?: boolean;
  combineMonthly?: boolean;
  dateMode?: PayCycleDateMode;
}): Promise<{
  entries: FaLedgerEntry[];
  channelSplits: Map<string, PayrollChannelSplit>;
}> {
  const needAdvances = Boolean(
    opts?.deductAdvances || opts?.deductDailyAdvances || opts?.includeAdvances,
  );
  const [employees, workLogs, periodSummaries, salaryAdvances, salaryReviews] = await Promise.all([
    listEmployees(),
    listWorkLogs(),
    listAllWorkPeriodSummaries(),
    needAdvances ? listSalaryAdvances().catch(() => [] as FaSalaryAdvance[]) : Promise.resolve([] as FaSalaryAdvance[]),
    listEmployeeSalaryReviews().catch(() => [] as FaEmployeeSalaryReview[]),
  ]);
  return buildPayrollLedgerWithChannelSplits({
    employees,
    workLogs,
    periodSummaries,
    salaryAdvances,
    salaryReviews,
    categories: opts?.categories,
    paidOnly: opts?.paidOnly,
    excludeDirectPaid: opts?.excludeDirectPaid,
    deductAdvances: opts?.deductAdvances,
    deductDailyAdvances: opts?.deductDailyAdvances,
    includeAdvances: opts?.includeAdvances,
    includeDrivers: opts?.includeDrivers,
    combineMonthly: opts?.combineMonthly,
    dateMode: opts?.dateMode,
  });
}

export async function listPayrollLedgerEntries(opts?: {
  categories?: FaCategory[];
  paidOnly?: boolean;
  excludeDirectPaid?: boolean;
  deductAdvances?: boolean;
  deductDailyAdvances?: boolean;
  includeAdvances?: boolean;
  includeDrivers?: boolean;
  combineMonthly?: boolean;
  dateMode?: PayCycleDateMode;
}): Promise<FaLedgerEntry[]> {
  const result = await listPayrollLedgerWithChannelSplits(opts);
  return result.entries;
}

export async function updatePayrollLedgerPaidBy(
  entry: Pick<FaLedgerEntry, 'sourceId' | 'paidBy'>,
  nextPaidBy: LedgerPaidBy | null,
  opts?: { includeDrivers?: boolean; paidOnly?: boolean },
): Promise<void> {
  const target = parsePayrollLedgerSourceId(entry.sourceId);
  if (!target) throw new Error('ไม่สามารถระบุงวดเงินเดือนของรายการนี้ได้');

  const [employees, workLogs, periodSummaries] = await Promise.all([
    listEmployees(),
    listWorkLogs({ monthKey: target.monthKey }),
    listAllWorkPeriodSummaries(),
  ]);

  const updates = buildPayrollPaidBySummaryUpdates({
    target,
    nextPaidBy,
    employees,
    workLogs,
    periodSummaries,
    includeDrivers: opts?.includeDrivers,
    paidOnly: opts?.paidOnly,
  });

  await upsertWorkPeriodSummaries(updates);
}

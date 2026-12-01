import { listEmployees } from './employees';
import { listWorkLogs } from './workLogs';
import { listAllWorkPeriodSummaries, upsertWorkPeriodSummaries } from './workPeriodSummaries';
import {
  buildPayrollLedgerEntries,
  buildPayrollPaidBySummaryUpdates,
  parsePayrollLedgerSourceId,
} from '../lib/payrollLedger';
import type { FaCategory, FaLedgerEntry, LedgerPaidBy } from '../types';

export async function listPayrollLedgerEntries(opts?: {
  categories?: FaCategory[];
}): Promise<FaLedgerEntry[]> {
  const [employees, workLogs, periodSummaries] = await Promise.all([
    listEmployees(),
    listWorkLogs(),
    listAllWorkPeriodSummaries(),
  ]);
  return buildPayrollLedgerEntries({
    employees,
    workLogs,
    periodSummaries,
    categories: opts?.categories,
  });
}

export async function updatePayrollLedgerPaidBy(
  entry: Pick<FaLedgerEntry, 'sourceId' | 'paidBy'>,
  nextPaidBy: LedgerPaidBy | null,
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
  });

  await upsertWorkPeriodSummaries(updates);
}

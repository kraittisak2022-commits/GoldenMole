import { listEmployees } from './employees';
import { listFleetAssets } from './fleetAssets';
import { listFleetLogs, upsertFleetLog } from './fleetLogs';
import { listAllWorkPeriodSummaries } from './workPeriodSummaries';
import {
  buildExcavatorLedgerEntries,
  parseExcavatorLedgerSourceId,
} from '../lib/excavatorLedger';
import { encodeFleetLogMeta, getFleetLogHalf, getFleetLogMonth, parseFleetLogMeta } from '../lib/fleetMeta';
import type { FaCategory, FaLedgerEntry, LedgerPaidBy } from '../types';

export async function listExcavatorLedgerEntries(opts?: {
  categories?: FaCategory[];
}): Promise<FaLedgerEntry[]> {
  const [fleetAssets, fleetLogs, employees, periodSummaries] = await Promise.all([
    listFleetAssets({ includeInactive: true }),
    listFleetLogs(),
    listEmployees({ includeInactive: true }),
    listAllWorkPeriodSummaries(),
  ]);
  return buildExcavatorLedgerEntries({
    fleetAssets,
    fleetLogs,
    employees,
    periodSummaries,
    categories: opts?.categories,
  });
}

export async function updateExcavatorLedgerPaidBy(
  entry: Pick<FaLedgerEntry, 'sourceId' | 'paidBy'>,
  nextPaidBy: LedgerPaidBy | null,
): Promise<void> {
  const target = parseExcavatorLedgerSourceId(entry.sourceId);
  if (!target) throw new Error('ไม่สามารถระบุรถขุดและเดือนของรายการนี้ได้');

  const logs = await listFleetLogs();
  const matching = logs.filter((log) => {
    if (log.assetId !== target.assetId || getFleetLogMonth(log) !== target.monthKey) return false;
    if (target.half && getFleetLogHalf(log) !== target.half) return false;
    return parseFleetLogMeta(log.driverName).kind === 'excavator_daily';
  });

  for (const log of matching) {
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'excavator_daily') continue;
    await upsertFleetLog({
      id: log.id,
      workDate: log.workDate,
      assetId: log.assetId,
      driverName: encodeFleetLogMeta({
        ...meta,
        paidBy: nextPaidBy,
      }),
      workDays: log.workDays,
      otAmount: log.otAmount,
      incomeAmount: log.incomeAmount,
      totalCost: log.totalCost,
      dailyRateSnapshot: log.dailyRateSnapshot,
      assetNameSnapshot: log.assetNameSnapshot,
    });
  }
}

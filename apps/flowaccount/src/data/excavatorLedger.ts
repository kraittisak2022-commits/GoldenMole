import { listEmployees } from './employees';
import { listFleetAssets } from './fleetAssets';
import { listFleetLogs, upsertFleetLog } from './fleetLogs';
import { listAllWorkPeriodSummaries } from './workPeriodSummaries';
import {
  buildExcavatorLedgerEntries,
  buildPaidTruckRentalLedgerEntries,
  buildTruckRentalLedgerEntries,
  parseExcavatorLedgerSourceId,
  parsePaidTruckLedgerSourceId,
  parseTruckTripLedgerSourceId,
} from '../lib/excavatorLedger';
import { encodeFleetLogMeta, getFleetLogHalf, getFleetLogMonth, parseFleetLogMeta } from '../lib/fleetMeta';
import type { PayCycleDateMode } from '../lib/ledgerMonth';
import type { FaCategory, FaLedgerEntry, LedgerPaidBy } from '../types';

export async function listExcavatorLedgerEntries(opts?: {
  categories?: FaCategory[];
  paidOnly?: boolean;
  includePaidTrucks?: boolean;
  includeAllTrucks?: boolean;
  excludeDirectPaidRental?: boolean;
  rentalOnly?: boolean;
  compactLabel?: boolean;
  dateMode?: PayCycleDateMode;
}): Promise<FaLedgerEntry[]> {
  const [fleetAssets, fleetLogs, employees, periodSummaries] = await Promise.all([
    listFleetAssets({ includeInactive: true }),
    listFleetLogs(),
    listEmployees({ includeInactive: true }),
    listAllWorkPeriodSummaries(),
  ]);
  const excavatorEntries = buildExcavatorLedgerEntries({
    fleetAssets,
    fleetLogs,
    employees,
    periodSummaries,
    categories: opts?.categories,
    paidOnly: opts?.paidOnly,
    excludeDirectPaidRental: opts?.excludeDirectPaidRental,
    rentalOnly: opts?.rentalOnly,
    compactLabel: opts?.compactLabel,
    dateMode: opts?.dateMode,
  });
  if (opts?.includeAllTrucks) {
    const truckEntries = buildTruckRentalLedgerEntries({
      fleetAssets,
      fleetLogs,
      categories: opts?.categories,
      paidOnly: opts?.paidOnly ?? false,
      includeTrips: true,
      compactLabel: opts?.compactLabel,
      dateMode: opts?.dateMode,
    });
    return [...excavatorEntries, ...truckEntries].sort((a, b) => b.date.localeCompare(a.date));
  }
  if (!opts?.includePaidTrucks) return excavatorEntries;
  const paidTruckEntries = buildPaidTruckRentalLedgerEntries({
    fleetAssets,
    fleetLogs,
    categories: opts?.categories,
    compactLabel: opts?.compactLabel,
    dateMode: opts?.dateMode,
  });
  return [...excavatorEntries, ...paidTruckEntries].sort((a, b) => b.date.localeCompare(a.date));
}

export async function updateExcavatorLedgerPaidBy(
  entry: Pick<FaLedgerEntry, 'sourceId' | 'paidBy'>,
  nextPaidBy: LedgerPaidBy | null,
): Promise<void> {
  const excTarget = parseExcavatorLedgerSourceId(entry.sourceId);
  if (excTarget) {
    const logs = await listFleetLogs();
    const matching = logs.filter((log) => {
      if (log.assetId !== excTarget.assetId || getFleetLogMonth(log) !== excTarget.monthKey) {
        return false;
      }
      if (excTarget.half && getFleetLogHalf(log) !== excTarget.half) return false;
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
    return;
  }

  const truckDailyTarget = parsePaidTruckLedgerSourceId(entry.sourceId);
  if (truckDailyTarget) {
    const logs = await listFleetLogs();
    const matching = logs.filter((log) => {
      if (log.assetId !== truckDailyTarget.assetId || getFleetLogMonth(log) !== truckDailyTarget.monthKey) {
        return false;
      }
      if (truckDailyTarget.half && getFleetLogHalf(log) !== truckDailyTarget.half) {
        return false;
      }
      return parseFleetLogMeta(log.driverName).kind === 'truck_daily';
    });

    for (const log of matching) {
      const meta = parseFleetLogMeta(log.driverName);
      if (meta.kind !== 'truck_daily') continue;
      await upsertFleetLog({
        id: log.id,
        workDate: log.workDate,
        assetId: log.assetId,
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: meta.truckType,
          paid: meta.paid,
          ...(nextPaidBy ? { paidBy: nextPaidBy } : {}),
          ...(meta.billingMode ? { billingMode: meta.billingMode } : {}),
          ...(meta.hours ? { hours: meta.hours } : {}),
          ...(meta.hourlyRate ? { hourlyRate: meta.hourlyRate } : {}),
          ...(meta.manualAdjusted ? { manualAdjusted: true } : {}),
          note: meta.note,
        }),
        workDays: log.workDays,
        otAmount: log.otAmount,
        incomeAmount: log.incomeAmount,
        totalCost: log.totalCost,
        dailyRateSnapshot: log.dailyRateSnapshot,
        assetNameSnapshot: log.assetNameSnapshot,
      });
    }
    return;
  }

  const truckTripTarget = parseTruckTripLedgerSourceId(entry.sourceId);
  if (truckTripTarget) {
    const logs = await listFleetLogs();
    const targetLog = logs.find((log) => log.id === truckTripTarget.logId);
    if (!targetLog) return;
    const meta = parseFleetLogMeta(targetLog.driverName);
    if (meta.kind !== 'truck_trip') return;
    await upsertFleetLog({
      id: targetLog.id,
      workDate: targetLog.workDate,
      assetId: targetLog.assetId,
      driverName: encodeFleetLogMeta({
        kind: 'truck_trip',
        periodKey: meta.periodKey,
        truckType: meta.truckType,
        driver: meta.driver,
        route: meta.route,
        advance: meta.advance,
        ...(nextPaidBy ? { paidBy: nextPaidBy } : {}),
        note: meta.note,
      }),
      workDays: targetLog.workDays,
      otAmount: targetLog.otAmount,
      incomeAmount: targetLog.incomeAmount,
      totalCost: targetLog.totalCost,
      dailyRateSnapshot: targetLog.dailyRateSnapshot,
      assetNameSnapshot: targetLog.assetNameSnapshot,
    });
    return;
  }

  throw new Error('ไม่สามารถระบุรถและเดือนของรายการนี้ได้');
}

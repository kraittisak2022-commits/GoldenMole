import type {
  FaCategory,
  FaEmployee,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaWorkPeriodSummary,
  LedgerPaidBy,
} from '../types';
import { formatMoney } from '../types';
import { buildExcavatorMonthlySummary, collectOverviewExcavators } from './excavatorSummary';
import {
  getFleetLogHalf,
  getFleetLogMonth,
  getTruckBillingCycle,
  parseFleetLogMeta,
} from './fleetMeta';
import {
  formatThaiShortPeriodRange,
  isMonthKey,
  resolvePayCyclePaymentDate,
  type PayCycleDateMode,
} from './ledgerMonth';
import { dateForDay, daysInMonth, type PayHalf } from './workSchedule';

export const EXCAVATOR_COST_CATEGORY_ID = 'cat-excavator-cost';
export const EXCAVATOR_COST_CATEGORY_NAME = 'ต้นทุนรถขุด';
export const SHIPPING_CATEGORY_ID = 'cat-shipping';
export const SHIPPING_CATEGORY_NAME = 'ค่าขนส่ง';
export const EXCAVATOR_LEDGER_ID_PREFIX = 'excavator-live-';
export const EXCAVATOR_LEDGER_SOURCE_PREFIX = 'excavator-live:';
export const TRUCK_PAID_LEDGER_ID_PREFIX = 'truck-paid-live-';
export const TRUCK_PAID_LEDGER_SOURCE_PREFIX = 'truck-paid-live:';
export const TRUCK_TRIP_LEDGER_ID_PREFIX = 'truck-trip-live-';
export const TRUCK_TRIP_LEDGER_SOURCE_PREFIX = 'truck-trip-live:';

export function isDerivedTruckPaidEntry(
  entry: Pick<FaLedgerEntry, 'id' | 'source' | 'sourceId'>,
): boolean {
  return (
    entry.source === 'fleet' &&
    (entry.id.startsWith(TRUCK_PAID_LEDGER_ID_PREFIX) ||
      (entry.sourceId || '').startsWith(TRUCK_PAID_LEDGER_SOURCE_PREFIX))
  );
}

export function isDerivedTruckTripEntry(
  entry: Pick<FaLedgerEntry, 'id' | 'source' | 'sourceId'>,
): boolean {
  return (
    entry.source === 'fleet' &&
    (entry.id.startsWith(TRUCK_TRIP_LEDGER_ID_PREFIX) ||
      (entry.sourceId || '').startsWith(TRUCK_TRIP_LEDGER_SOURCE_PREFIX))
  );
}

export function isDerivedExcavatorEntry(
  entry: Pick<FaLedgerEntry, 'id' | 'source' | 'sourceId'>,
): boolean {
  return (
    entry.source === 'fleet' &&
    (entry.id.startsWith(EXCAVATOR_LEDGER_ID_PREFIX) ||
      (entry.sourceId || '').startsWith(EXCAVATOR_LEDGER_SOURCE_PREFIX))
  );
}

export function isDerivedFleetEntry(
  entry: Pick<FaLedgerEntry, 'id' | 'source' | 'sourceId'>,
): boolean {
  return (
    isDerivedExcavatorEntry(entry) ||
    isDerivedTruckPaidEntry(entry) ||
    isDerivedTruckTripEntry(entry)
  );
}

export function isExcavatorPeriodPaid(
  fleetLogs: FaFleetLog[],
  monthKey: string,
  assetId: string,
  half?: PayHalf,
): boolean {
  let count = 0;
  let paidCount = 0;
  for (const log of fleetLogs) {
    if (log.assetId !== assetId || getFleetLogMonth(log) !== monthKey) continue;
    if (half && getFleetLogHalf(log) !== half) continue;
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'excavator_daily') continue;
    count += 1;
    if (meta.paid) paidCount += 1;
  }
  return count > 0 && paidCount === count;
}

export function isExcavatorPeriodRentalDirectPaid(
  fleetLogs: FaFleetLog[],
  monthKey: string,
  assetId: string,
  half?: PayHalf,
): boolean {
  let count = 0;
  let directCount = 0;
  for (const log of fleetLogs) {
    if (log.assetId !== assetId || getFleetLogMonth(log) !== monthKey) continue;
    if (half && getFleetLogHalf(log) !== half) continue;
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'excavator_daily') continue;
    count += 1;
    if (meta.rentalDirectPaid) directCount += 1;
  }
  return count > 0 && directCount === count;
}

export function resolveExcavatorCategoryId(
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[],
): string {
  if (!categories?.length) return EXCAVATOR_COST_CATEGORY_ID;
  if (categories.some((c) => c.id === EXCAVATOR_COST_CATEGORY_ID)) {
    return EXCAVATOR_COST_CATEGORY_ID;
  }
  const activeByName = categories.find(
    (c) => !c.archived && c.name.trim() === EXCAVATOR_COST_CATEGORY_NAME,
  );
  if (activeByName) return activeByName.id;
  const anyByName = categories.find((c) => c.name.trim() === EXCAVATOR_COST_CATEGORY_NAME);
  if (anyByName) return anyByName.id;
  return EXCAVATOR_COST_CATEGORY_ID;
}

export function resolveShippingCategoryId(
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[],
): string {
  if (!categories?.length) return SHIPPING_CATEGORY_ID;
  if (categories.some((c) => c.id === SHIPPING_CATEGORY_ID)) {
    return SHIPPING_CATEGORY_ID;
  }
  const activeByName = categories.find(
    (c) => !c.archived && c.name.trim() === SHIPPING_CATEGORY_NAME,
  );
  if (activeByName) return activeByName.id;
  const anyByName = categories.find((c) => c.name.trim() === SHIPPING_CATEGORY_NAME);
  if (anyByName) return anyByName.id;
  return SHIPPING_CATEGORY_ID;
}

export function collectExcavatorMonthKeys(fleetLogs: FaFleetLog[]): string[] {
  const months = new Set<string>();
  for (const log of fleetLogs) {
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'excavator_daily') continue;
    const m = getFleetLogMonth(log);
    if (isMonthKey(m)) months.add(m);
  }
  return [...months].sort((a, b) => b.localeCompare(a));
}

export interface ExcavatorLedgerTarget {
  monthKey: string;
  assetId: string;
  half?: PayHalf;
}

export function parseExcavatorLedgerSourceId(
  sourceId?: string | null,
): ExcavatorLedgerTarget | null {
  const raw = (sourceId || '').trim();
  if (!raw.startsWith(EXCAVATOR_LEDGER_SOURCE_PREFIX)) return null;
  const rest = raw.slice(EXCAVATOR_LEDGER_SOURCE_PREFIX.length);
  const sepIdx = rest.indexOf(':');
  if (sepIdx <= 0) return null;
  const monthKey = rest.slice(0, sepIdx);
  const tail = rest.slice(sepIdx + 1).trim();
  if (!isMonthKey(monthKey) || !tail) return null;

  const secondSepIdx = tail.indexOf(':');
  if (secondSepIdx > 0) {
    const maybeHalf = tail.slice(0, secondSepIdx);
    const assetId = tail.slice(secondSepIdx + 1).trim();
    if ((maybeHalf === '1-15' || maybeHalf === '16-end') && assetId) {
      return { monthKey, half: maybeHalf, assetId };
    }
  }

  return { monthKey, assetId: tail };
}

export interface PaidTruckLedgerTarget {
  monthKey: string;
  half?: PayHalf;
  assetId: string;
}

export function parsePaidTruckLedgerSourceId(
  sourceId?: string | null,
): PaidTruckLedgerTarget | null {
  const raw = (sourceId || '').trim();
  if (!raw.startsWith(TRUCK_PAID_LEDGER_SOURCE_PREFIX)) return null;
  const rest = raw.slice(TRUCK_PAID_LEDGER_SOURCE_PREFIX.length);
  const firstSep = rest.indexOf(':');
  if (firstSep <= 0) return null;
  const monthKey = rest.slice(0, firstSep);
  const tail = rest.slice(firstSep + 1);
  if (!isMonthKey(monthKey) || !tail) return null;
  const secondSep = tail.indexOf(':');
  if (secondSep > 0) {
    const maybeHalf = tail.slice(0, secondSep);
    const assetId = tail.slice(secondSep + 1).trim();
    if (!assetId) return null;
    if (maybeHalf === '1-15' || maybeHalf === '16-end') {
      return { monthKey, half: maybeHalf, assetId };
    }
    if (maybeHalf === 'monthly') {
      return { monthKey, assetId };
    }
    return null;
  }
  return { monthKey, assetId: tail.trim() };
}

export interface TruckTripLedgerTarget {
  logId: string;
}

export function parseTruckTripLedgerSourceId(
  sourceId?: string | null,
): TruckTripLedgerTarget | null {
  const raw = (sourceId || '').trim();
  if (!raw.startsWith(TRUCK_TRIP_LEDGER_SOURCE_PREFIX)) return null;
  const logId = raw.slice(TRUCK_TRIP_LEDGER_SOURCE_PREFIX.length).trim();
  return logId ? { logId } : null;
}

export function resolveExcavatorMachinePaidBy(
  fleetLogs: FaFleetLog[],
  monthKey: string,
  assetId: string,
  half?: PayHalf,
): LedgerPaidBy | null {
  const assigned = new Set<LedgerPaidBy>();
  for (const log of fleetLogs) {
    if (log.assetId !== assetId || getFleetLogMonth(log) !== monthKey) continue;
    if (half && getFleetLogHalf(log) !== half) continue;
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'excavator_daily') continue;
    if (meta.paidBy) assigned.add(meta.paidBy);
  }
  if (assigned.size === 1) return [...assigned][0];
  return null;
}

/**
 * Builds monthly per-machine cost ledger entries from excavator_daily fleet logs.
 * Includes machine rental + driver wage + driver OT (since daily_driver is excluded from Payroll)
 * and marks source='fleet' so Dashboard MonthlyOverview never double-counts into general expenses.
 */
export function buildExcavatorLedgerEntries(input: {
  fleetAssets: FaFleetAsset[];
  fleetLogs: FaFleetLog[];
  employees?: FaEmployee[];
  periodSummaries?: FaWorkPeriodSummary[];
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[];
  monthKey?: string;
  /** When true, only include machine periods explicitly marked paid (จ่ายแล้ว). */
  paidOnly?: boolean;
  /** When true, completely omit periods marked rentalDirectPaid (จ่ายตรง) from the cashbook. */
  excludeDirectPaidRental?: boolean;
  /** When true, emit only net vehicle rental payable (excluding driver wage and driver OT, which are paid via payroll). */
  rentalOnly?: boolean;
  /** When true, omit day count and breakdown suffix from the description (for compact cashbook display). */
  compactLabel?: boolean;
  /** 'work_period' (default: 15th & end-of-month) or 'payment_date' (16th & 1st of next month). */
  dateMode?: PayCycleDateMode;
}): FaLedgerEntry[] {
  const {
    fleetAssets,
    fleetLogs,
    employees = [],
    periodSummaries = [],
    categories,
    paidOnly = false,
    excludeDirectPaidRental = false,
    rentalOnly = false,
    compactLabel = false,
    dateMode = 'work_period',
  } = input;
  const excavatorCategoryId = resolveExcavatorCategoryId(categories);

  const monthKeys =
    input.monthKey && isMonthKey(input.monthKey)
      ? [input.monthKey]
      : collectExcavatorMonthKeys(fleetLogs);

  const entries: FaLedgerEntry[] = [];

  for (const mKey of monthKeys) {
    const monthExcLogs = fleetLogs.filter((l) => {
      if (getFleetLogMonth(l) !== mKey) return false;
      const kind = parseFleetLogMeta(l.driverName).kind;
      return kind === 'excavator_daily' || kind === 'excavator_owner_advance';
    });
    if (!monthExcLogs.some((l) => parseFleetLogMeta(l.driverName).kind === 'excavator_daily')) {
      continue;
    }

    const excavators = collectOverviewExcavators(fleetAssets, monthExcLogs);
    const summary = buildExcavatorMonthlySummary({
      monthKey: mKey,
      excavators,
      fleetLogs: monthExcLogs,
      employees,
      periodSummaries,
    });

    const lastDay = daysInMonth(mKey) || 30;
    const isPaymentDate = dateMode === 'payment_date';
    const monthlyDate = isPaymentDate
      ? resolvePayCyclePaymentDate(mKey, 'monthly')
      : dateForDay(mKey, lastDay);
    const monthlyPeriodTag = isPaymentDate
      ? ` (${formatThaiShortPeriodRange(mKey, 1, lastDay)})`
      : '';

    for (const machine of summary.machines) {
      if (machine.overviewTotal <= 0 && machine.driverTotal + machine.driverOtAmount <= 0) continue;
      const driverPart =
        machine.driverName && machine.driverName !== '—' && machine.driverName !== '-'
          ? `คนขับ: ${machine.driverName}`
          : '';

      if (machine.billingCycle === 'half_month') {
        const periods = [
          {
            breakdown: machine.p1,
            date: isPaymentDate
              ? resolvePayCyclePaymentDate(mKey, '1-15')
              : dateForDay(mKey, 15),
            label: isPaymentDate
              ? `งวด ${formatThaiShortPeriodRange(mKey, 1, Math.min(15, lastDay))}`
              : 'งวด 1–15',
          },
          {
            breakdown: machine.p2,
            date: isPaymentDate
              ? resolvePayCyclePaymentDate(mKey, '16-end')
              : dateForDay(mKey, lastDay),
            label: isPaymentDate
              ? `งวด ${formatThaiShortPeriodRange(mKey, 16, lastDay)}`
              : `งวด 16–${lastDay}`,
          },
        ] as const;

        for (const { breakdown, date, label } of periods) {
          const entryAmount = rentalOnly ? breakdown.netRentalPayable : breakdown.combinedTotal;
          if (entryAmount <= 0) continue;
          if (
            paidOnly &&
            !isExcavatorPeriodPaid(monthExcLogs, mKey, machine.asset.id, breakdown.half)
          ) {
            continue;
          }
          if (
            excludeDirectPaidRental &&
            isExcavatorPeriodRentalDirectPaid(
              monthExcLogs,
              mKey,
              machine.asset.id,
              breakdown.half,
            )
          ) {
            continue;
          }

          const costParts: string[] = [];
          if (breakdown.netRentalPayable > 0 || breakdown.rentalTotal > 0) {
            costParts.push(
              breakdown.ownerAdvanceTotal > 0
                ? `ค่าเช่าสุทธิ ${formatMoney(breakdown.netRentalPayable)} (หักสำรองจ่าย ${formatMoney(breakdown.ownerAdvanceTotal)})`
                : `ค่าเช่า ${formatMoney(breakdown.rentalTotal)}`,
            );
          }
          if (!rentalOnly) {
            if (breakdown.driverTotal > 0) costParts.push(`ค่าคนขับ ${formatMoney(breakdown.driverTotal)}`);
            if (breakdown.driverOtAmount > 0) costParts.push(`OT ${formatMoney(breakdown.driverOtAmount)}`);
          }
          const detailText = [costParts.join(' + '), rentalOnly ? '' : driverPart]
            .filter(Boolean)
            .join(' · ');
          const detailSuffix = detailText ? ` (${detailText})` : '';
          const paidBy = resolveExcavatorMachinePaidBy(
            monthExcLogs,
            mKey,
            machine.asset.id,
            breakdown.half,
          );
          const titlePrefix = rentalOnly ? 'ค่าเช่ารถขุด' : 'ต้นทุนรถขุด';

          entries.push({
            id: `${EXCAVATOR_LEDGER_ID_PREFIX}${mKey}-${breakdown.half}-${machine.asset.id}`,
            date,
            description: compactLabel
              ? `${titlePrefix} ${machine.asset.name} (${label})`
              : `${titlePrefix} ${machine.asset.name} (${label}) · ${formatMoney(breakdown.workedDays)} วัน${detailSuffix}`,
            categoryId: excavatorCategoryId,
            entryType: 'expense',
            quantity: breakdown.workedDays > 0 ? breakdown.workedDays : 1,
            amount: entryAmount,
            paidBy,
            source: 'fleet',
            sourceId: `${EXCAVATOR_LEDGER_SOURCE_PREFIX}${mKey}:${breakdown.half}:${machine.asset.id}`,
            createdBy: 'fleet',
          });
        }
        continue;
      }

      const entryAmount = rentalOnly ? machine.netRentalPayable : machine.overviewTotal;
      if (entryAmount <= 0) continue;
      if (paidOnly && !isExcavatorPeriodPaid(monthExcLogs, mKey, machine.asset.id)) {
        continue;
      }
      if (
        excludeDirectPaidRental &&
        isExcavatorPeriodRentalDirectPaid(monthExcLogs, mKey, machine.asset.id)
      ) {
        continue;
      }

      const costParts: string[] = [];
      if (machine.netRentalPayable > 0 || machine.rentalTotal > 0) {
        costParts.push(
          machine.ownerAdvanceTotal > 0
            ? `ค่าเช่าสุทธิ ${formatMoney(machine.netRentalPayable)} (หักสำรองจ่าย ${formatMoney(machine.ownerAdvanceTotal)})`
            : `ค่าเช่า ${formatMoney(machine.rentalTotal)}`,
        );
      }
      if (!rentalOnly) {
        if (machine.driverTotal > 0) costParts.push(`ค่าคนขับ ${formatMoney(machine.driverTotal)}`);
        if (machine.driverOtAmount > 0) costParts.push(`OT ${formatMoney(machine.driverOtAmount)}`);
      }
      const detailText = [costParts.join(' + '), rentalOnly ? '' : driverPart]
        .filter(Boolean)
        .join(' · ');
      const detailSuffix = detailText ? ` (${detailText})` : '';
      const paidBy = resolveExcavatorMachinePaidBy(monthExcLogs, mKey, machine.asset.id);
      const titlePrefix = rentalOnly ? 'ค่าเช่ารถขุด' : 'ต้นทุนรถขุด';

      entries.push({
        id: `${EXCAVATOR_LEDGER_ID_PREFIX}${mKey}-${machine.asset.id}`,
        date: monthlyDate,
        description: compactLabel
          ? `${titlePrefix} ${machine.asset.name}${monthlyPeriodTag}`
          : `${titlePrefix} ${machine.asset.name}${monthlyPeriodTag} · ${formatMoney(machine.workedDays)} วัน${detailSuffix}`,
        categoryId: excavatorCategoryId,
        entryType: 'expense',
        quantity: machine.workedDays > 0 ? machine.workedDays : 1,
        amount: entryAmount,
        paidBy,
        source: 'fleet',
        sourceId: `${EXCAVATOR_LEDGER_SOURCE_PREFIX}${mKey}:${machine.asset.id}`,
        createdBy: 'fleet',
      });
    }
  }

  return entries;
}

/**
 * Builds half-month daily-rental dump truck entries (truck_daily) and optional per-trip entries (truck_trip).
 * When `paidOnly` is true, only includes `truck_daily` periods where every log is marked paid (`รับเงินแล้ว`).
 */
export function buildTruckRentalLedgerEntries(input: {
  fleetAssets: FaFleetAsset[];
  fleetLogs: FaFleetLog[];
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[];
  monthKey?: string;
  paidOnly?: boolean;
  includeTrips?: boolean;
  compactLabel?: boolean;
  dateMode?: PayCycleDateMode;
}): FaLedgerEntry[] {
  const {
    fleetAssets,
    fleetLogs,
    categories,
    paidOnly = false,
    includeTrips = false,
    compactLabel = false,
    dateMode = 'work_period',
  } = input;
  const isPaymentDate = dateMode === 'payment_date';
  const assetNameById = new Map(fleetAssets.map((a) => [a.id, a.name]));
  const fleetCategoryId = resolveExcavatorCategoryId(categories);
  const shippingCategoryId = resolveShippingCategoryId(categories);

  const grouped = new Map<
    string,
    {
      monthKey: string;
      half?: PayHalf;
      assetId: string;
      assetName: string;
      totalLogs: number;
      paidLogs: number;
      paidBySet: Set<LedgerPaidBy>;
      workDays: number;
      hourlyHours: number;
      totalCost: number;
    }
  >();

  const entries: FaLedgerEntry[] = [];

  for (const log of fleetLogs) {
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind === 'truck_daily') {
      const mKey = getFleetLogMonth(log);
      if (!isMonthKey(mKey)) continue;
      if (input.monthKey && mKey !== input.monthKey) continue;
      const assetName = assetNameById.get(log.assetId) || log.assetNameSnapshot || log.assetId;
      const billingCycle = getTruckBillingCycle({ id: log.assetId, name: assetName });
      const half = billingCycle === 'monthly' ? undefined : getFleetLogHalf(log);
      const bucketTag = half ?? 'monthly';
      const key = `${mKey}|${bucketTag}|${log.assetId}`;
      const existing = grouped.get(key) || {
        monthKey: mKey,
        half,
        assetId: log.assetId,
        assetName,
        totalLogs: 0,
        paidLogs: 0,
        paidBySet: new Set<LedgerPaidBy>(),
        workDays: 0,
        hourlyHours: 0,
        totalCost: 0,
      };
      existing.totalLogs += 1;
      if (meta.paid) existing.paidLogs += 1;
      if (meta.paidBy) existing.paidBySet.add(meta.paidBy);
      existing.workDays = Math.round((existing.workDays + (Number(log.workDays) || 0)) * 100) / 100;
      if (meta.billingMode === 'hourly' && meta.hours && meta.hours > 0) {
        existing.hourlyHours = Math.round((existing.hourlyHours + meta.hours) * 100) / 100;
      }
      existing.totalCost = Math.round((existing.totalCost + (Number(log.totalCost) || 0)) * 100) / 100;
      grouped.set(key, existing);
      continue;
    }

    if (includeTrips && meta.kind === 'truck_trip') {
      const mKey = getFleetLogMonth(log);
      if (!isMonthKey(mKey)) continue;
      if (input.monthKey && mKey !== input.monthKey) continue;
      const tripCost = Math.round((Number(log.totalCost) || 0) * 100) / 100;
      if (tripCost <= 0) continue;
      const assetName = assetNameById.get(log.assetId) || log.assetNameSnapshot || log.assetId;
      const trips = Math.round((Number(log.workDays) || 0) * 100) / 100;
      const routeSuffix = meta.route.trim() ? ` (${meta.route.trim()})` : '';
      const countSuffix = trips > 0 ? ` · ${formatMoney(trips)} เที่ยว` : '';
      entries.push({
        id: `${TRUCK_TRIP_LEDGER_ID_PREFIX}${log.id}`,
        date: log.workDate,
        description: `ค่ารถดั๊มรายเที่ยว ${assetName}${routeSuffix}${countSuffix}`,
        categoryId: shippingCategoryId,
        entryType: 'expense',
        quantity: trips > 0 ? trips : 1,
        amount: tripCost,
        paidBy: meta.paidBy ?? null,
        source: 'fleet',
        sourceId: `${TRUCK_TRIP_LEDGER_SOURCE_PREFIX}${log.id}`,
        createdBy: 'fleet',
      });
    }
  }

  for (const group of grouped.values()) {
    if (group.totalLogs === 0 || group.totalCost <= 0) continue;
    if (paidOnly && group.paidLogs !== group.totalLogs) continue;
    const lastDay = daysInMonth(group.monthKey) || 30;
    const cycleKey = group.half ?? 'monthly';
    const date = isPaymentDate
      ? resolvePayCyclePaymentDate(group.monthKey, cycleKey)
      : group.half === '1-15'
        ? dateForDay(group.monthKey, 15)
        : dateForDay(group.monthKey, lastDay);
    const periodLabel = group.half
      ? isPaymentDate
        ? group.half === '1-15'
          ? `งวด ${formatThaiShortPeriodRange(group.monthKey, 1, Math.min(15, lastDay))}`
          : `งวด ${formatThaiShortPeriodRange(group.monthKey, 16, lastDay)}`
        : group.half === '1-15'
          ? 'งวด 1–15'
          : `งวด 16–${lastDay}`
      : isPaymentDate
        ? formatThaiShortPeriodRange(group.monthKey, 1, lastDay)
        : `ทั้งเดือน 1–${lastDay}`;
    const paidBy = group.paidBySet.size === 1 ? [...group.paidBySet][0] : null;
    const durationPart =
      group.workDays > 0 && group.hourlyHours > 0
        ? `${formatMoney(group.workDays)} วัน + ${formatMoney(group.hourlyHours)} ชม.`
        : group.hourlyHours > 0
          ? `${formatMoney(group.hourlyHours)} ชม.`
          : `${formatMoney(group.workDays)} วัน`;
    entries.push({
      id: `${TRUCK_PAID_LEDGER_ID_PREFIX}${group.monthKey}-${cycleKey}-${group.assetId}`,
      date,
      description: compactLabel
        ? `ค่าเช่ารถ ${group.assetName} (${periodLabel})`
        : `ค่าเช่ารถดั๊ม ${group.assetName} (${periodLabel}) · ${durationPart}`,
      categoryId: fleetCategoryId,
      entryType: 'expense',
      quantity: group.workDays > 0 ? group.workDays : 1,
      amount: group.totalCost,
      paidBy,
      source: 'fleet',
      sourceId: `${TRUCK_PAID_LEDGER_SOURCE_PREFIX}${group.monthKey}:${cycleKey}:${group.assetId}`,
      createdBy: 'fleet',
    });
  }

  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Builds paid half-month rental ledger entries for daily-rental trucks (truck_daily)
 * where every log for that truck in that period is marked paid (`รับเงินแล้ว`).
 */
export function buildPaidTruckRentalLedgerEntries(input: {
  fleetAssets: FaFleetAsset[];
  fleetLogs: FaFleetLog[];
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[];
  monthKey?: string;
  compactLabel?: boolean;
  dateMode?: PayCycleDateMode;
}): FaLedgerEntry[] {
  return buildTruckRentalLedgerEntries({
    ...input,
    paidOnly: true,
    includeTrips: false,
  });
}

export function mergeLedgerWithExcavator(
  ledgerEntries: FaLedgerEntry[],
  excavatorEntries: FaLedgerEntry[],
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[],
): FaLedgerEntry[] {
  const baseEntries = ledgerEntries.filter((e) => !isDerivedFleetEntry(e));
  const excavatorCategoryId = categories ? resolveExcavatorCategoryId(categories) : null;
  const shippingCategoryId = categories ? resolveShippingCategoryId(categories) : null;
  const aligned =
    excavatorCategoryId || shippingCategoryId
      ? excavatorEntries.map((e) => {
          const targetCategoryId = isDerivedTruckTripEntry(e)
            ? shippingCategoryId
            : excavatorCategoryId;
          if (!targetCategoryId || e.categoryId === targetCategoryId) return e;
          return { ...e, categoryId: targetCategoryId };
        })
      : excavatorEntries;
  return [...baseEntries, ...aligned].sort((a, b) => b.date.localeCompare(a.date));
}

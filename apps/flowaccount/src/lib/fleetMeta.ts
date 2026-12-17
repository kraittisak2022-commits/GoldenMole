import type { FaFleetAsset, FaFleetLog, LedgerPaidBy } from '../types';
import type { PayHalf } from './workSchedule';

const FLEET_PREFIX = '__fa_fleet__:';

function normalizePaidBy(value: unknown): LedgerPaidBy | null {
  if (value === 'A' || value === 'B' || value === 'AB') return value;
  return null;
}

export type FleetAssetCategory = 'truck' | 'excavator' | 'general';

export type TruckDailyBillingMode = 'daily' | 'half_day' | 'hourly';

export type FleetLogMeta =
  | {
      kind: 'truck_daily';
      truckType: string;
      paid?: boolean;
      paidBy?: LedgerPaidBy | null;
      billingMode?: TruckDailyBillingMode;
      /** Worked hours when billingMode === 'hourly' (e.g. รถเสีย คิดรายชั่วโมง). */
      hours?: number;
      /** Hourly rental rate (baht/hour) when billingMode === 'hourly'. */
      hourlyRate?: number;
      /** True when user manually edited this cell so GoldenMole auto-sync preserves it. */
      manualAdjusted?: boolean;
      note?: string;
    }
  | {
      kind: 'truck_trip';
      periodKey: string;
      truckType: string;
      driver: string;
      route: string;
      advance: number;
      paidBy?: LedgerPaidBy | null;
      note?: string;
    }
  | {
      kind: 'excavator_daily';
      driver: string;
      /** Reference daily driver wage displayed beside machine rental — NOT added into fleet totalCost so Payroll is never double-counted. */
      driverWage: number;
      paidBy?: LedgerPaidBy | null;
      paid?: boolean;
      /** When true, machine cost is paid directly outside the company cashbook (e.g. พี่กั้งจ่ายตรง) so /company-ledger omits the entry completely. */
      rentalDirectPaid?: boolean;
      note?: string;
    }
  | {
      kind: 'excavator_owner_advance';
      description: string;
      ledgerEntryId?: string | null;
      note?: string;
    }
  | {
      kind: 'general';
      driver: string;
    };

export function classifyFleetAsset(asset: Pick<FaFleetAsset, 'id' | 'name'>): FleetAssetCategory {
  if (asset.id.startsWith('fleet-truck-')) return 'truck';
  if (asset.id.startsWith('fleet-exc-')) return 'excavator';
  return 'general';
}

export function getTruckTypeLabel(asset: Pick<FaFleetAsset, 'id' | 'name' | 'dailyRate'>): string {
  if (asset.name.includes('สิบล้อ') || asset.id.includes('10w') || asset.dailyRate >= 5000) {
    return 'รถสิบล้อ';
  }
  return 'รถหกล้อ';
}

export function encodeFleetLogMeta(meta: Exclude<FleetLogMeta, { kind: 'general' }>): string {
  return `${FLEET_PREFIX}${JSON.stringify(meta)}`;
}

export function parseFleetLogMeta(raw?: string | null): FleetLogMeta {
  const text = (raw || '').trim();
  if (text.startsWith(FLEET_PREFIX)) {
    try {
      const obj = JSON.parse(text.slice(FLEET_PREFIX.length)) as FleetLogMeta;
      if (obj && typeof obj === 'object' && 'kind' in obj) {
        if (obj.kind === 'truck_daily') {
          const paidBy = normalizePaidBy(obj.paidBy);
          const rawMode = obj.billingMode;
          const billingMode: TruckDailyBillingMode | undefined =
            rawMode === 'daily' || rawMode === 'half_day' || rawMode === 'hourly'
              ? rawMode
              : undefined;
          const hours = Number(obj.hours);
          const hourlyRate = Number(obj.hourlyRate);
          return {
            kind: 'truck_daily',
            truckType: String(obj.truckType || 'รถหกล้อ'),
            paid: !!obj.paid,
            ...(paidBy ? { paidBy } : {}),
            ...(billingMode ? { billingMode } : {}),
            ...(Number.isFinite(hours) && hours > 0 ? { hours } : {}),
            ...(Number.isFinite(hourlyRate) && hourlyRate > 0 ? { hourlyRate } : {}),
            ...(obj.manualAdjusted ? { manualAdjusted: true } : {}),
            note: String(obj.note || ''),
          };
        }
        if (obj.kind === 'truck_trip') {
          const paidBy = normalizePaidBy(obj.paidBy);
          return {
            kind: 'truck_trip',
            periodKey: String(obj.periodKey || ''),
            truckType: String(obj.truckType || 'รถหกล้อ'),
            driver: String(obj.driver || ''),
            route: String(obj.route || ''),
            advance: Number(obj.advance) || 0,
            ...(paidBy ? { paidBy } : {}),
            note: String(obj.note || ''),
          };
        }
        if (obj.kind === 'excavator_daily') {
          return {
            kind: 'excavator_daily',
            driver: String(obj.driver || ''),
            driverWage: Number(obj.driverWage) || 0,
            paidBy: normalizePaidBy(obj.paidBy),
            paid: !!obj.paid,
            ...(obj.rentalDirectPaid ? { rentalDirectPaid: true } : {}),
            note: String(obj.note || ''),
          };
        }
        if (obj.kind === 'excavator_owner_advance') {
          return {
            kind: 'excavator_owner_advance',
            description: String(obj.description || '').trim(),
            ledgerEntryId:
              typeof obj.ledgerEntryId === 'string' && obj.ledgerEntryId.trim()
                ? obj.ledgerEntryId.trim()
                : null,
            note: String(obj.note || ''),
          };
        }
      }
    } catch {
      // Fallback
    }
  }
  return { kind: 'general', driver: text };
}

/** Month YYYY-MM that a fleet log belongs to (uses periodKey for truck_trip). */
export function getFleetLogMonth(log: FaFleetLog): string {
  const meta = parseFleetLogMeta(log.driverName);
  if (meta.kind === 'truck_trip' && /^\d{4}-\d{2}:/.test(meta.periodKey)) {
    return meta.periodKey.slice(0, 7);
  }
  return log.workDate.slice(0, 7);
}

/** Pay half ('1-15' | '16-end') that a fleet log belongs to. */
export function getFleetLogHalf(log: FaFleetLog): PayHalf {
  const meta = parseFleetLogMeta(log.driverName);
  if (meta.kind === 'truck_trip' && meta.periodKey.includes(':')) {
    return meta.periodKey.endsWith(':1-15') ? '1-15' : '16-end';
  }
  const day = Number(log.workDate.slice(8, 10)) || 1;
  return day <= 15 ? '1-15' : '16-end';
}

export function getFleetLogPeriodKey(log: FaFleetLog): string {
  return `${getFleetLogMonth(log)}:${getFleetLogHalf(log)}`;
}

export function displayFleetDriver(log: FaFleetLog): string {
  const meta = parseFleetLogMeta(log.driverName);
  if (meta.kind === 'truck_trip') return meta.driver || '—';
  if (meta.kind === 'excavator_daily') return meta.driver || '—';
  if (meta.kind === 'excavator_owner_advance') return meta.description || '—';
  if (meta.kind === 'truck_daily') return meta.truckType;
  return meta.driver || '—';
}

export type TruckBillingCycle = 'monthly' | 'half_month';

/**
 * Determines whether a daily-rental dump truck is settled once per full month or per half-month.
 * รถนายกพนม (fleet-truck-nayokphanom) is billed as a single combined full-month total.
 */
export function getTruckBillingCycle(
  asset: Pick<FaFleetAsset, 'id' | 'name'>,
): TruckBillingCycle {
  if (asset.id === 'fleet-truck-nayokphanom') return 'monthly';
  const name = (asset.name || '').trim();
  if (name.includes('นายกพนม')) return 'monthly';
  return 'half_month';
}

/** Standard default hourly rental rate (8-hour workday basis) when switching a truck day to hourly billing. */
export function defaultTruckHourlyRate(dailyRate: number): number {
  const safe = Math.max(0, Number(dailyRate) || 0);
  return Math.round((safe / 8) * 100) / 100;
}

/** Resolves effective billing mode for a truck_daily log (with backwards compatibility for legacy 0.5-day logs). */
export function resolveTruckDailyBillingMode(
  log: Pick<FaFleetLog, 'workDays' | 'driverName'>,
): TruckDailyBillingMode {
  const meta = parseFleetLogMeta(log.driverName);
  if (meta.kind === 'truck_daily') {
    if (meta.billingMode === 'hourly' || meta.billingMode === 'half_day' || meta.billingMode === 'daily') {
      return meta.billingMode;
    }
    if ((meta.hours ?? 0) > 0) return 'hourly';
  }
  const days = Number(log.workDays) || 0;
  if (days > 0 && days <= 0.5) return 'half_day';
  return 'daily';
}

function formatCompactHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Formats per-day custom notes and breakdown/hourly details across a truck's logs
 * without letting the legacy 'จ่ายแล้ว' paid tag hide real breakdown/work notes.
 */
export function formatTruckDailyNoteSummary(logs: FaFleetLog[]): string {
  const sorted = [...logs].sort(
    (a, b) => a.workDate.localeCompare(b.workDate) || a.id.localeCompare(b.id),
  );
  const parts: string[] = [];
  let hasPaidMarker = false;

  for (const log of sorted) {
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'truck_daily') continue;
    const mode = resolveTruckDailyBillingMode(log);
    const rawNote = (meta.note || '').trim();
    if (meta.paid || rawNote === 'จ่ายแล้ว') hasPaidMarker = true;
    const customNote = rawNote === 'จ่ายแล้ว' ? '' : rawNote;
    const dayNum = Number(log.workDate.slice(8, 10));
    const dayPrefix = Number.isInteger(dayNum) && dayNum > 0 ? `วันที่ ${dayNum}: ` : '';

    if (mode === 'hourly') {
      const hrsText =
        meta.hours && meta.hours > 0 ? `${formatCompactHours(meta.hours)} ชม.` : 'รายชั่วโมง';
      parts.push(
        customNote ? `${dayPrefix}${customNote} (${hrsText})` : `${dayPrefix}รถเสีย/รายชั่วโมง (${hrsText})`,
      );
    } else if (customNote) {
      parts.push(`${dayPrefix}${customNote}`);
    }
  }

  if (parts.length > 0) return parts.join(' · ');
  return hasPaidMarker ? 'จ่ายแล้ว' : '';
}

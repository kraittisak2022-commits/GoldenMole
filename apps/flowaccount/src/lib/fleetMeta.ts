import type { FaFleetAsset, FaFleetLog, LedgerPaidBy } from '../types';
import type { PayHalf } from './workSchedule';

const FLEET_PREFIX = '__fa_fleet__:';

function normalizePaidBy(value: unknown): LedgerPaidBy | null {
  if (value === 'A' || value === 'B' || value === 'AB') return value;
  return null;
}

export type FleetAssetCategory = 'truck' | 'excavator' | 'general';

export type FleetLogMeta =
  | {
      kind: 'truck_daily';
      truckType: string;
      paid?: boolean;
      note?: string;
    }
  | {
      kind: 'truck_trip';
      periodKey: string;
      truckType: string;
      driver: string;
      route: string;
      advance: number;
      note?: string;
    }
  | {
      kind: 'excavator_daily';
      driver: string;
      /** Reference daily driver wage displayed beside machine rental — NOT added into fleet totalCost so Payroll is never double-counted. */
      driverWage: number;
      paidBy?: LedgerPaidBy | null;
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
          return {
            kind: 'truck_daily',
            truckType: String(obj.truckType || 'รถหกล้อ'),
            paid: !!obj.paid,
            note: String(obj.note || ''),
          };
        }
        if (obj.kind === 'truck_trip') {
          return {
            kind: 'truck_trip',
            periodKey: String(obj.periodKey || ''),
            truckType: String(obj.truckType || 'รถหกล้อ'),
            driver: String(obj.driver || ''),
            route: String(obj.route || ''),
            advance: Number(obj.advance) || 0,
            note: String(obj.note || ''),
          };
        }
        if (obj.kind === 'excavator_daily') {
          return {
            kind: 'excavator_daily',
            driver: String(obj.driver || ''),
            driverWage: Number(obj.driverWage) || 0,
            paidBy: normalizePaidBy(obj.paidBy),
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
  if (meta.kind === 'truck_daily') return meta.truckType;
  return meta.driver || '—';
}

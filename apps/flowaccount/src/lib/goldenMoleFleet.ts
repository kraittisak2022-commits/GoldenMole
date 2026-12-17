import type { FaEmployee, FaFleetAsset, FaFleetLog, LedgerPaidBy } from '../types';
import {
  isExcavatorPeriodPaid,
  isExcavatorPeriodRentalDirectPaid,
  resolveExcavatorMachinePaidBy,
} from './excavatorLedger';
import {
  DEFAULT_DRIVER_BY_ASSET,
  getExcavatorBillingCycle,
  normalizeDriverName,
} from './excavatorSummary';
import {
  classifyFleetAsset,
  encodeFleetLogMeta,
  getFleetLogMonth,
  getTruckTypeLabel,
  parseFleetLogMeta,
} from './fleetMeta';
import {
  GOLDENMOLE_SEPT_PARTIAL_MONTH_KEY,
  matchGoldenMoleEmployees,
  type GoldenMoleEmployeeRow,
  type GoldenMoleSyncMode,
} from './goldenMolePayroll';
import { isMonthKey } from './ledgerMonth';

export const GOLDENMOLE_FLEET_SYNC_MIN_MONTH_KEY = '2026-11';
export const GM_FLEET_LOG_ID_PREFIX = 'flog-gm-';
export const GM_TRUCK_ASSET_ID_PREFIX = 'fleet-truck-gm-';
export const GM_EXCAVATOR_ASSET_ID_PREFIX = 'fleet-exc-gm-';

export type GoldenMoleVehicleUsageKind = 'macro' | 'dump_trip' | 'hire';

export interface GoldenMoleVehicleRow {
  id: string;
  name?: string | null;
  default_driver_id?: string | null;
  sort_order?: number | null;
}

export interface GoldenMoleFleetTxRow {
  id: string;
  date: string;
  created_at?: string | null;
  type?: string | null;
  category?: string | null;
  sub_category?: string | null;
  description?: string | null;
  amount?: number | string | null;
  vehicle_id?: string | null;
  vehicle_name?: string | null;
  driver_id?: string | null;
  driver_name?: string | null;
  driver_wage?: number | string | null;
  vehicle_wage?: number | string | null;
  work_type?: string | null;
  work_details?: string | null;
  trip_billing_mode?: string | null;
  per_car_trips?: number | string | null;
  trip_count?: number | string | null;
  per_car_cubic?: number | string | null;
  total_cubic?: number | string | null;
}

export interface UpsertFleetLogPayload {
  id: string;
  workDate: string;
  assetId: string;
  driverName: string;
  workDays: number;
  totalCost: number;
  dailyRateSnapshot: number;
  assetNameSnapshot: string;
}

export interface GoldenMoleFleetSyncStats {
  monthKey: string;
  truckDayRecords: number;
  excavatorDayRecords: number;
  activeTruckCount: number;
  activeExcavatorCount: number;
  createdAssetCount: number;
}

export interface GoldenMoleFleetMonthSyncPlan {
  newAssets: FaFleetAsset[];
  logsToUpsert: UpsertFleetLogPayload[];
  logIdsToDelete: string[];
  stats: GoldenMoleFleetSyncStats;
}

/** Explicit alias groups between main-web vehicle names and FlowAccount fleet asset names */
const KNOWN_VEHICLE_ALIAS_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ['รถดั๊มลุงศักดิ์ 2', 'รถดั้มลุงศักดิ์ 2', 'รถดรัมลุงศักดิ์ 2', 'รถลุงศักดิ์1', 'รถลุงศักดิ์ 1'],
  ['รถดั๊มลุงศักดิ์', 'รถดั้มลุงศักดิ์', 'รถดรัมลุงศักดิ์', 'รถลุงศักดิ์'],
  ['รถสิบล้อนายกพนม', 'รถ 10 ล้อนายกพนม', 'รถนายกพนม'],
  ['รถดั๊มพี่โก', 'รถดั้มพี่โก', 'รถดรัมพี่โก', 'รถพี่โก'],
  ['รถดั๊มโอเว่น', 'รถดั้มโอเว่น', 'รถดรัมโอเว่น', 'รถโอเว่น'],
  ['รถดั๊มโอ๊ต', 'รถดั้มโอ๊ต', 'รถดรัมโอ๊ต', 'รถโอ๊ต'],
];

const TRUCK_PREFIXES = [
  'รถดรัม',
  'รถดั๊ม',
  'รถดั้ม',
  'รถสิบล้อ',
  'รถ10ล้อ',
  'รถหกล้อ',
  'รถ6ล้อ',
  'สิบล้อ',
  '10ล้อ',
  'หกล้อ',
  '6ล้อ',
  'ดรัม',
  'ดั๊ม',
  'ดั้ม',
  'รถ',
];

const EXCAVATOR_PREFIXES = ['รถแม็คโคร', 'รถแมคโคร', 'แม็คโคร', 'แมคโคร', 'รถขุด'];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function compactText(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

const VEHICLE_ALIAS_LOOKUP = (() => {
  const map = new Map<string, string[]>();
  for (const group of KNOWN_VEHICLE_ALIAS_GROUPS) {
    const norm = group.map((g) => compactText(g)).filter(Boolean);
    for (const item of norm) {
      map.set(item, norm);
    }
  }
  return map;
})();

export function canSyncGoldenMoleFleetMonth(monthKey: string): boolean {
  return (
    isMonthKey(monthKey) &&
    (monthKey >= GOLDENMOLE_FLEET_SYNC_MIN_MONTH_KEY ||
      monthKey === GOLDENMOLE_SEPT_PARTIAL_MONTH_KEY)
  );
}

export function isGoldenMoleFleetLogId(id: string): boolean {
  return id.startsWith(GM_FLEET_LOG_ID_PREFIX);
}

function normalizeDateYmd(raw?: string | null): string {
  const s = String(raw ?? '').trim();
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function looksLikeCatalogVehicleId(raw?: string | null): boolean {
  const s = (raw ?? '').trim().toLowerCase();
  return s.startsWith('v_') && s.length >= 4;
}

function makeVehicleId(name: string): string {
  const key = name.trim();
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
  }
  return `v_${Math.abs(hash).toString(16)}`;
}

function findVehicleCatalogRow(
  raw: string,
  catalog: GoldenMoleVehicleRow[],
): GoldenMoleVehicleRow | undefined {
  const key = raw.trim();
  if (!key || catalog.length === 0) return undefined;
  const lower = key.toLowerCase();
  const exact = catalog.find((row) => {
    const name = String(row.name ?? '').trim();
    return (
      row.id === key ||
      name === key ||
      row.id.toLowerCase() === lower ||
      name.toLowerCase() === lower
    );
  });
  if (exact) return exact;
  return catalog.find((row) => {
    const name = String(row.name ?? '').trim();
    if (!name) return false;
    const hashed = makeVehicleId(name);
    return hashed === key || hashed.toLowerCase() === lower;
  });
}

export function resolveGoldenMoleVehicleLabel(
  tx: Pick<GoldenMoleFleetTxRow, 'vehicle_id' | 'vehicle_name'>,
  catalog: GoldenMoleVehicleRow[] = [],
): string {
  const name = String(tx.vehicle_name ?? '').trim();
  if (name && !looksLikeCatalogVehicleId(name)) return name;

  const id = String(tx.vehicle_id ?? '').trim();
  if (!id) return name;

  const hit = findVehicleCatalogRow(id, catalog) ?? (name ? findVehicleCatalogRow(name, catalog) : undefined);
  if (hit?.name?.trim()) return hit.name.trim();

  if (name) return name;
  return id;
}

export function isMacroVehicleLabel(raw?: string | null): boolean {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return false;
  return (
    s.includes('แม็คโคร') ||
    s.includes('แมคโคร') ||
    s.includes('excavator') ||
    s.includes('backhoe')
  );
}

function isCountRecordVehicleRow(tx: GoldenMoleFleetTxRow): boolean {
  if (tx.category !== 'DailyLog') return false;
  if (String(tx.sub_category ?? '').trim().toLowerCase() !== 'vehicletrip') return false;
  return !String(tx.description ?? '').includes('ทรายที่ล้างที่บ้าน');
}

function transactionCountsAsVehicleTripMenu(
  tx: GoldenMoleFleetTxRow,
  resolvedLabel: string,
): boolean {
  const subRaw = String(tx.sub_category ?? '').trim();
  if (tx.category === 'Vehicle') {
    if (isMacroVehicleLabel(resolvedLabel || tx.vehicle_id)) return false;
    const amount = Number(tx.amount || 0);
    const vehicleWage = Number(tx.vehicle_wage ?? 0);
    if (amount > 0 || vehicleWage > 0) return false;
    return true;
  }
  if (tx.category !== 'DailyLog') return false;
  if (subRaw.toLowerCase() === 'sand') return false;
  if (String(tx.description ?? '').includes('ทรายที่ล้างที่บ้าน')) return false;
  if (subRaw.toLowerCase() !== 'vehicletrip') return false;
  const hasVid = Boolean(
    String(tx.vehicle_id ?? '').trim() ||
      String(tx.vehicle_name ?? '').trim() ||
      String(tx.driver_id ?? '').trim(),
  );
  if (!hasVid) return false;
  const mode = String(tx.trip_billing_mode ?? '').trim().toLowerCase();
  const isLumpSum = mode === 'lumpsum' || mode === 'เหมา';
  if (isLumpSum) {
    const cubic = Number(tx.per_car_cubic ?? tx.total_cubic ?? 0);
    return cubic > 0;
  }
  const trips = Number(tx.per_car_trips ?? tx.trip_count ?? 0);
  return trips > 0;
}

function countsAsWizardVehicleUsageRecord(
  tx: GoldenMoleFleetTxRow,
  resolvedLabel: string,
): boolean {
  return (
    tx.category === 'Vehicle' &&
    !isMacroVehicleLabel(resolvedLabel || tx.vehicle_id) &&
    !transactionCountsAsVehicleTripMenu(tx, resolvedLabel)
  );
}

/**
 * Classifies a GoldenMole `transactions` row identically to
 * `https://www.goldenmole.pro/` → รายงาน > รายงานการใช้รถ (`vehicleUsageReport.ts`).
 */
export function classifyGoldenMoleVehicleUsageRow(
  tx: GoldenMoleFleetTxRow,
  catalog: GoldenMoleVehicleRow[] = [],
): GoldenMoleVehicleUsageKind | null {
  const label = resolveGoldenMoleVehicleLabel(tx, catalog);
  if (tx.category === 'Vehicle' && isMacroVehicleLabel(label || tx.vehicle_id)) {
    return 'macro';
  }
  if (isCountRecordVehicleRow(tx)) {
    if (isMacroVehicleLabel(label || tx.vehicle_id)) return null;
    const hasVehicleOrDriver = Boolean(
      String(tx.vehicle_id ?? '').trim() ||
        String(tx.vehicle_name ?? '').trim() ||
        String(tx.driver_id ?? '').trim(),
    );
    if (!hasVehicleOrDriver) return null;
    return 'dump_trip';
  }
  if (transactionCountsAsVehicleTripMenu(tx, label)) return 'dump_trip';
  if (countsAsWizardVehicleUsageRecord(tx, label)) return 'hire';
  return null;
}

function isTenWheelLabel(raw?: string | null): boolean {
  const compact = compactText(raw);
  return compact.includes('สิบล้อ') || compact.includes('10ล้อ');
}

function isSixWheelOrDumpLabel(raw?: string | null): boolean {
  const compact = compactText(raw);
  return (
    compact.includes('หกล้อ') ||
    compact.includes('6ล้อ') ||
    compact.includes('ดั๊ม') ||
    compact.includes('ดั้ม') ||
    compact.includes('ดรัม') ||
    compact.includes('dump')
  );
}

function truckWheelClass(label: string, dailyRate?: number): '10w' | '6w' | 'unknown' {
  if (isTenWheelLabel(label)) return '10w';
  if (isSixWheelOrDumpLabel(label)) return '6w';
  if (typeof dailyRate === 'number' && dailyRate >= 5000) return '10w';
  return 'unknown';
}

function stripLeadingPrefixes(compact: string, prefixes: string[]): string {
  let rest = compact;
  let stripped = true;
  while (stripped) {
    stripped = false;
    for (const prefix of prefixes) {
      if (rest.startsWith(prefix) && rest.length - prefix.length >= 2) {
        rest = rest.slice(prefix.length);
        stripped = true;
        break;
      }
    }
  }
  return rest;
}

function extractParenTokens(label: string): string[] {
  const out: string[] = [];
  for (const match of label.matchAll(/[(\uff08]([^)\uff09]+)[)\uff09]/g)) {
    const inner = compactText(match[1]);
    if (inner.length >= 3) out.push(inner);
  }
  return out;
}

function sortCanonicalAssets(assets: FaFleetAsset[]): FaFleetAsset[] {
  return [...assets].sort((a, b) => {
    if (a.inactive !== b.inactive) return a.inactive ? 1 : -1;
    const aGm = a.id.startsWith(GM_TRUCK_ASSET_ID_PREFIX) || a.id.startsWith(GM_EXCAVATOR_ASSET_ID_PREFIX);
    const bGm = b.id.startsWith(GM_TRUCK_ASSET_ID_PREFIX) || b.id.startsWith(GM_EXCAVATOR_ASSET_ID_PREFIX);
    if (aGm !== bGm) return aGm ? 1 : -1;
    return a.id.localeCompare(b.id);
  });
}

function cleanExcavatorDisplayName(label: string): string {
  return label.replace(/^\s*(?:รถ)?แม[็็]?คโคร\s*/i, '').trim() || label.trim();
}

function makeAssetSlug(vehicleId: string, label: string): string {
  const cleanId = vehicleId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  if (cleanId && cleanId.length >= 3) return cleanId;
  return makeVehicleId(label);
}

/**
 * Matches a main-web vehicle label to an existing FlowAccount `fa_fleet_assets` row.
 */
export function matchGoldenMoleVehicleToAsset(
  vehicleLabel: string,
  kind: GoldenMoleVehicleUsageKind,
  faAssets: FaFleetAsset[],
  gmVehicleId?: string | null,
): FaFleetAsset | null {
  const label = vehicleLabel.trim();
  if (!label) return null;

  const targetClass = kind === 'macro' ? 'excavator' : 'truck';
  const candidates = sortCanonicalAssets(faAssets).filter(
    (a) => classifyFleetAsset(a) === targetClass,
  );
  if (candidates.length === 0) return null;

  // 1. Direct deterministic GM asset ID match
  const slug = makeAssetSlug(String(gmVehicleId ?? ''), label);
  const directId = `${targetClass === 'excavator' ? GM_EXCAVATOR_ASSET_ID_PREFIX : GM_TRUCK_ASSET_ID_PREFIX}${slug}`;
  const directHit = candidates.find((a) => a.id === directId);
  if (directHit) return directHit;

  const labelCompact = compactText(label);

  // 2. Exact compact name match
  const exactHit = candidates.find((a) => compactText(a.name) === labelCompact);
  if (exactHit) return exactHit;

  // 3. Explicit alias table match (handles รถดั๊มลุงศักดิ์ 2 <-> รถลุงศักดิ์1, etc.)
  const aliases = VEHICLE_ALIAS_LOOKUP.get(labelCompact);
  if (aliases) {
    const aliasSet = new Set(aliases);
    const aliasHit = candidates.find((a) => aliasSet.has(compactText(a.name)));
    if (aliasHit) return aliasHit;
  }

  // 4. Class-specific normalized matching
  if (targetClass === 'excavator') {
    const strippedLabel = stripLeadingPrefixes(labelCompact, EXCAVATOR_PREFIXES);
    const strippedHit = candidates.find(
      (a) => stripLeadingPrefixes(compactText(a.name), EXCAVATOR_PREFIXES) === strippedLabel,
    );
    if (strippedHit) return strippedHit;

    // Parenthesized nickname match e.g. (น้องโกลเด้น), (พี่เดอะฮัก), (ไททัน)
    const labelParens = extractParenTokens(label);
    if (labelParens.length > 0) {
      const parenHit = candidates.find((a) => {
        const assetParens = extractParenTokens(a.name);
        return labelParens.some((p) => assetParens.includes(p));
      });
      if (parenHit) return parenHit;
    }
    return null;
  }

  // Truck matching: guard wheel-class compatibility so 6-wheel รถดั๊มนายกพนม
  // never collides with 10-wheel รถนายกพนม (6,000/day).
  const srcWheel = truckWheelClass(label);
  const srcStem = stripLeadingPrefixes(labelCompact, TRUCK_PREFIXES);
  if (!srcStem) return null;

  for (const asset of candidates) {
    const dstWheel = truckWheelClass(asset.name, asset.dailyRate);
    if (srcWheel !== 'unknown' && dstWheel !== 'unknown' && srcWheel !== dstWheel) {
      continue;
    }
    const dstStem = stripLeadingPrefixes(compactText(asset.name), TRUCK_PREFIXES);
    if (dstStem && dstStem === srcStem) {
      return asset;
    }
  }

  return null;
}

function resolvePriorExcavatorPaidBy(
  existingFleetLogs: FaFleetLog[],
  monthKey: string,
  assetId: string,
): LedgerPaidBy | null {
  // 1. If target month already has excavator_daily logs for this machine, preserve its paidBy (including explicit null)
  const hasCurrentMonthLogs = existingFleetLogs.some(
    (log) =>
      log.assetId === assetId &&
      getFleetLogMonth(log) === monthKey &&
      parseFleetLogMeta(log.driverName).kind === 'excavator_daily',
  );
  if (hasCurrentMonthLogs) {
    return resolveExcavatorMachinePaidBy(existingFleetLogs, monthKey, assetId);
  }

  // 2. Carry forward from the latest prior month, or fall back to earliest subsequent month when backfilling
  const priorMonths = new Set<string>();
  const subsequentMonths = new Set<string>();
  for (const log of existingFleetLogs) {
    if (log.assetId !== assetId) continue;
    const m = getFleetLogMonth(log);
    if (!isMonthKey(m) || m === monthKey) continue;
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind === 'excavator_daily' && meta.paidBy) {
      if (m < monthKey) priorMonths.add(m);
      else subsequentMonths.add(m);
    }
  }
  const sortedPrior = [...priorMonths].sort((a, b) => b.localeCompare(a));
  for (const m of sortedPrior) {
    const inherited = resolveExcavatorMachinePaidBy(existingFleetLogs, m, assetId);
    if (inherited) return inherited;
  }
  const sortedSubsequent = [...subsequentMonths].sort((a, b) => a.localeCompare(b));
  for (const m of sortedSubsequent) {
    const inherited = resolveExcavatorMachinePaidBy(existingFleetLogs, m, assetId);
    if (inherited) return inherited;
  }
  return null;
}

function resolveRegularExcavatorDriver(input: {
  asset: FaFleetAsset;
  gmVehicle?: GoldenMoleVehicleRow;
  matchedEmpByGmId: Map<string, FaEmployee>;
  gmEmpById: Map<string, GoldenMoleEmployeeRow>;
  faEmployees: FaEmployee[];
}): { driverName: string; driverRate: number } {
  const { asset, gmVehicle, matchedEmpByGmId, gmEmpById, faEmployees } = input;

  // 1. Known FlowAccount default driver mapping, refreshed with live fa_employees basePay
  const defaults = DEFAULT_DRIVER_BY_ASSET[asset.id];
  if (defaults) {
    const targetName = normalizeDriverName(defaults.driver);
    const faEmp =
      faEmployees.find(
        (e) => !e.inactive && e.type === 'daily_driver' && normalizeDriverName(e.name) === targetName,
      ) || faEmployees.find((e) => !e.inactive && normalizeDriverName(e.name) === targetName);
    return {
      driverName: faEmp?.name || defaults.driver,
      driverRate: faEmp && faEmp.basePay > 0 ? faEmp.basePay : defaults.driverRate,
    };
  }

  // 2. Main-web vehicle catalog default_driver_id
  const defaultDrvId = String(gmVehicle?.default_driver_id ?? '').trim();
  if (defaultDrvId) {
    const matchedFa = matchedEmpByGmId.get(defaultDrvId);
    if (matchedFa) {
      return {
        driverName: matchedFa.name,
        driverRate: matchedFa.basePay > 0 ? matchedFa.basePay : 700,
      };
    }
    const gmEmp = gmEmpById.get(defaultDrvId);
    if (gmEmp) {
      const name = String(gmEmp.nickname || gmEmp.name || '').trim();
      const wage = Math.max(0, Number(gmEmp.base_wage) || 0);
      return { driverName: name || '—', driverRate: wage || 700 };
    }
  }

  return { driverName: '—', driverRate: 700 };
}

function resolveTxDriverDisplayName(input: {
  tx: GoldenMoleFleetTxRow;
  matchedEmpByGmId: Map<string, FaEmployee>;
  gmEmpById: Map<string, GoldenMoleEmployeeRow>;
}): { name: string; rate: number } {
  const drvId = String(input.tx.driver_id ?? '').trim();
  if (drvId) {
    const faEmp = input.matchedEmpByGmId.get(drvId);
    if (faEmp) {
      return { name: faEmp.name, rate: faEmp.basePay > 0 ? faEmp.basePay : 0 };
    }
    const gmEmp = input.gmEmpById.get(drvId);
    if (gmEmp) {
      return {
        name: String(gmEmp.nickname || gmEmp.name || '').trim(),
        rate: Math.max(0, Number(gmEmp.base_wage) || 0),
      };
    }
  }
  return {
    name: String(input.tx.driver_name ?? '').trim(),
    rate: Math.max(0, Number(input.tx.driver_wage) || 0),
  };
}

interface ResolvedCell {
  kind: 'truck_daily' | 'excavator_daily';
  workDate: string;
  asset: FaFleetAsset;
  workDays: number;
  totalCost: number;
  dailyRateSnapshot: number;
  excavatorDriver?: string;
  excavatorDriverWage?: number;
  substituteDriverNote?: string;
}

export function buildGoldenMoleFleetMonthSyncPlan(input: {
  monthKey: string;
  gmVehicles: GoldenMoleVehicleRow[];
  gmEmployees: GoldenMoleEmployeeRow[];
  faAssets: FaFleetAsset[];
  faEmployees: FaEmployee[];
  transactions: GoldenMoleFleetTxRow[];
  existingFleetLogs: FaFleetLog[];
  mode?: GoldenMoleSyncMode;
}): GoldenMoleFleetMonthSyncPlan {
  const { monthKey } = input;
  const mode: GoldenMoleSyncMode = input.mode || 'auto';

  if (!canSyncGoldenMoleFleetMonth(monthKey)) {
    return {
      newAssets: [],
      logsToUpsert: [],
      logIdsToDelete: [],
      stats: {
        monthKey,
        truckDayRecords: 0,
        excavatorDayRecords: 0,
        activeTruckCount: 0,
        activeExcavatorCount: 0,
        createdAssetCount: 0,
      },
    };
  }

  const gmEmpById = new Map<string, GoldenMoleEmployeeRow>();
  for (const gm of input.gmEmployees) {
    const id = String(gm.id ?? '').trim();
    if (id) gmEmpById.set(id, gm);
  }

  const { matchedByGmId: matchedEmpByGmId } = matchGoldenMoleEmployees(
    input.gmEmployees,
    input.faEmployees,
  );

  const newAssets: FaFleetAsset[] = [];
  const workingAssets: FaFleetAsset[] = [...input.faAssets];

  const resolveOrCreateAsset = (
    tx: GoldenMoleFleetTxRow,
    label: string,
    kind: GoldenMoleVehicleUsageKind,
  ): { asset: FaFleetAsset; gmVehicle?: GoldenMoleVehicleRow } => {
    const gmVehicle =
      findVehicleCatalogRow(String(tx.vehicle_id ?? '').trim(), input.gmVehicles) ||
      findVehicleCatalogRow(label, input.gmVehicles);

    const existing = matchGoldenMoleVehicleToAsset(
      label,
      kind,
      workingAssets,
      gmVehicle?.id || tx.vehicle_id,
    );
    if (existing) {
      return { asset: existing, gmVehicle };
    }

    const isExcavator = kind === 'macro';
    const slug = makeAssetSlug(gmVehicle?.id || String(tx.vehicle_id ?? ''), label);
    const id = `${isExcavator ? GM_EXCAVATOR_ASSET_ID_PREFIX : GM_TRUCK_ASSET_ID_PREFIX}${slug}`;
    const explicitRate = Math.max(0, Number(tx.vehicle_wage) || 0, Number(tx.amount) || 0);
    const defaultRate = isExcavator
      ? explicitRate
      : explicitRate > 0
        ? explicitRate
        : isTenWheelLabel(label)
          ? 6000
          : 3000;

    const created: FaFleetAsset = {
      id,
      name: isExcavator ? cleanExcavatorDisplayName(label) : label.trim(),
      dailyRate: round2(defaultRate),
      inactive: false,
    };
    newAssets.push(created);
    workingAssets.push(created);
    return { asset: created, gmVehicle };
  };

  // Deduplicate transactions per (kind, assetId, workDate)
  const resolvedCells = new Map<string, ResolvedCell>();
  const isSeptPartial = monthKey === GOLDENMOLE_SEPT_PARTIAL_MONTH_KEY;

  for (const tx of input.transactions) {
    const workDate = normalizeDateYmd(tx.date);
    if (!workDate || !workDate.startsWith(monthKey)) continue;

    const usageKind = classifyGoldenMoleVehicleUsageRow(tx, input.gmVehicles);
    if (!usageKind) continue;

    const label = resolveGoldenMoleVehicleLabel(tx, input.gmVehicles);
    if (!label) continue;

    // For 2026-09: trucks & half-month excavators sync only 16–30 Sep; monthly excavators sync full 1–30 Sep
    if (isSeptPartial && workDate < '2026-09-16') {
      if (usageKind !== 'macro') continue;
      if (getExcavatorBillingCycle({ id: '', name: label }, monthKey) === 'half_month') continue;
    }

    const { asset, gmVehicle } = resolveOrCreateAsset(tx, label, usageKind);
    if (
      isSeptPartial &&
      workDate < '2026-09-16' &&
      getExcavatorBillingCycle(asset, monthKey) === 'half_month'
    ) {
      continue;
    }
    const workDays = tx.work_type === 'HalfDay' ? 0.5 : 1;

    if (usageKind === 'macro') {
      const regularDriver = resolveRegularExcavatorDriver({
        asset,
        gmVehicle,
        matchedEmpByGmId,
        gmEmpById,
        faEmployees: input.faEmployees,
      });
      const txDriver = resolveTxDriverDisplayName({ tx, matchedEmpByGmId, gmEmpById });

      const driverName =
        regularDriver.driverName !== '—'
          ? regularDriver.driverName
          : txDriver.name || '—';
      const driverRate =
        regularDriver.driverName !== '—'
          ? regularDriver.driverRate
          : txDriver.rate || regularDriver.driverRate;

      const isSubstitute =
        Boolean(txDriver.name) &&
        driverName !== '—' &&
        normalizeDriverName(txDriver.name) !== normalizeDriverName(driverName);

      const rentalCost = round2(asset.dailyRate * workDays);
      const driverWage = round2(driverRate * workDays);

      const cellKey = `excavator_daily|${asset.id}|${workDate}`;
      const prev = resolvedCells.get(cellKey);
      if (!prev || workDays > prev.workDays || rentalCost > prev.totalCost) {
        resolvedCells.set(cellKey, {
          kind: 'excavator_daily',
          workDate,
          asset,
          workDays: round4(workDays),
          totalCost: rentalCost,
          dailyRateSnapshot: asset.dailyRate,
          excavatorDriver: driverName,
          excavatorDriverWage: driverWage,
          substituteDriverNote: isSubstitute ? `ขับแทน: ${txDriver.name}` : '',
        });
      }
      continue;
    }

    // Truck usage (`dump_trip` or `hire`) -> FlowAccount `truck_daily`
    const explicitHireAmount =
      usageKind === 'hire'
        ? Math.max(0, Number(tx.amount) || 0, Number(tx.vehicle_wage) || 0)
        : 0;
    const totalCost =
      explicitHireAmount > 0 ? round2(explicitHireAmount) : round2(asset.dailyRate * workDays);
    const rateSnapshot =
      explicitHireAmount > 0 && workDays > 0
        ? round2(explicitHireAmount / workDays)
        : asset.dailyRate;

    const cellKey = `truck_daily|${asset.id}|${workDate}`;
    const prev = resolvedCells.get(cellKey);
    if (!prev || workDays > prev.workDays || totalCost > prev.totalCost) {
      resolvedCells.set(cellKey, {
        kind: 'truck_daily',
        workDate,
        asset,
        workDays: round4(workDays),
        totalCost,
        dailyRateSnapshot: rateSnapshot,
      });
    }
  }

  // Index existing target-month logs (truck_daily & excavator_daily only — never touch truck_trip or general)
  const existingMonthCellMap = new Map<string, FaFleetLog>();
  for (const log of input.existingFleetLogs) {
    if (getFleetLogMonth(log) !== monthKey) continue;
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'truck_daily' && meta.kind !== 'excavator_daily') continue;
    const key = `${meta.kind}|${log.assetId}|${log.workDate}`;
    const prev = existingMonthCellMap.get(key);
    // Prefer manual log over GM log if duplicates ever existed
    if (!prev || (isGoldenMoleFleetLogId(prev.id) && !isGoldenMoleFleetLogId(log.id))) {
      existingMonthCellMap.set(key, log);
    }
  }

  // Pre-compute inherited paidBy per excavator asset
  const paidByCache = new Map<string, LedgerPaidBy | null>();
  const getExcavatorPaidBy = (assetId: string): LedgerPaidBy | null => {
    if (!paidByCache.has(assetId)) {
      paidByCache.set(
        assetId,
        resolvePriorExcavatorPaidBy(input.existingFleetLogs, monthKey, assetId),
      );
    }
    return paidByCache.get(assetId) ?? null;
  };

  const logsToUpsert: UpsertFleetLogPayload[] = [];
  const activeTruckIds = new Set<string>();
  const activeExcavatorIds = new Set<string>();
  let truckDayRecords = 0;
  let excavatorDayRecords = 0;

  for (const [cellKey, cell] of resolvedCells.entries()) {
    if (cell.kind === 'truck_daily') {
      truckDayRecords += 1;
      activeTruckIds.add(cell.asset.id);
    } else {
      excavatorDayRecords += 1;
      activeExcavatorIds.add(cell.asset.id);
    }

    const existing = existingMonthCellMap.get(cellKey);
    const existingMeta = existing ? parseFleetLogMeta(existing.driverName) : null;
    const isManualAdjustedTruck =
      existingMeta?.kind === 'truck_daily' && Boolean(existingMeta.manualAdjusted);
    if (mode === 'auto' && existing && (!isGoldenMoleFleetLogId(existing.id) || isManualAdjustedTruck)) {
      continue;
    }

    let encodedDriverName: string;
    if (cell.kind === 'truck_daily') {
      const prevTruckMeta = existingMeta?.kind === 'truck_daily' ? existingMeta : null;
      encodedDriverName = encodeFleetLogMeta({
        kind: 'truck_daily',
        truckType: getTruckTypeLabel(cell.asset),
        paid: prevTruckMeta?.paid ?? false,
        ...(prevTruckMeta?.paidBy ? { paidBy: prevTruckMeta.paidBy } : {}),
        ...(cell.workDays > 0 && cell.workDays <= 0.5 ? { billingMode: 'half_day' } : {}),
        note: prevTruckMeta?.note ?? '',
      });
    } else {
      const prevExcMeta = existingMeta?.kind === 'excavator_daily' ? existingMeta : null;
      const paidBy = prevExcMeta?.paidBy ?? getExcavatorPaidBy(cell.asset.id);
      const targetHalf =
        getExcavatorBillingCycle(cell.asset, monthKey) === 'half_month'
          ? Number(cell.workDate.slice(8, 10)) <= 15
            ? '1-15'
            : '16-end'
          : undefined;
      const paid = prevExcMeta
        ? Boolean(prevExcMeta.paid)
        : isExcavatorPeriodPaid(input.existingFleetLogs, monthKey, cell.asset.id, targetHalf);
      const rentalDirectPaid = prevExcMeta
        ? Boolean(prevExcMeta.rentalDirectPaid)
        : isExcavatorPeriodRentalDirectPaid(
            input.existingFleetLogs,
            monthKey,
            cell.asset.id,
            targetHalf,
          );
      const preservedNote =
        prevExcMeta?.note && !prevExcMeta.note.startsWith('ขับแทน:')
          ? prevExcMeta.note
          : cell.substituteDriverNote || '';
      encodedDriverName = encodeFleetLogMeta({
        kind: 'excavator_daily',
        driver: cell.excavatorDriver || '—',
        driverWage: cell.excavatorDriverWage ?? 0,
        paidBy,
        paid,
        ...(rentalDirectPaid ? { rentalDirectPaid: true } : {}),
        note: preservedNote,
      });
    }

    const idPrefix =
      cell.kind === 'truck_daily'
        ? `${GM_FLEET_LOG_ID_PREFIX}td-`
        : `${GM_FLEET_LOG_ID_PREFIX}exc-`;
    const targetId = existing?.id || `${idPrefix}${cell.workDate}-${cell.asset.id}`;

    const unchanged =
      existing &&
      existing.id === targetId &&
      existing.workDate === cell.workDate &&
      existing.assetId === cell.asset.id &&
      round4(existing.workDays) === cell.workDays &&
      round2(existing.totalCost) === cell.totalCost &&
      round2(existing.dailyRateSnapshot) === round2(cell.dailyRateSnapshot) &&
      existing.assetNameSnapshot.trim() === cell.asset.name.trim() &&
      existing.driverName.trim() === encodedDriverName.trim();

    if (!unchanged) {
      logsToUpsert.push({
        id: targetId,
        workDate: cell.workDate,
        assetId: cell.asset.id,
        driverName: encodedDriverName,
        workDays: cell.workDays,
        totalCost: cell.totalCost,
        dailyRateSnapshot: cell.dailyRateSnapshot,
        assetNameSnapshot: cell.asset.name,
      });
    }
  }

  // Delete stale GM-synced fleet logs if removed on main web (never delete manual logs or truck_trip/general)
  const logIdsToDelete: string[] = [];
  for (const log of input.existingFleetLogs) {
    if (!isGoldenMoleFleetLogId(log.id)) continue;
    if (getFleetLogMonth(log) !== monthKey) continue;
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'truck_daily' && meta.kind !== 'excavator_daily') continue;
    if (mode === 'auto' && meta.kind === 'truck_daily' && meta.manualAdjusted) continue;
    const key = `${meta.kind}|${log.assetId}|${log.workDate}`;
    if (!resolvedCells.has(key)) {
      logIdsToDelete.push(log.id);
    }
  }

  return {
    newAssets,
    logsToUpsert,
    logIdsToDelete,
    stats: {
      monthKey,
      truckDayRecords,
      excavatorDayRecords,
      activeTruckCount: activeTruckIds.size,
      activeExcavatorCount: activeExcavatorIds.size,
      createdAssetCount: newAssets.length,
    },
  };
}

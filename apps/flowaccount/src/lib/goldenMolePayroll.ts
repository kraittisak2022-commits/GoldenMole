import type {
  EmployeeType,
  FaEmployee,
  FaSalaryAdvance,
  FaWorkLog,
  FaWorkPeriodSummary,
} from '../types';
import { isMonthKey } from './ledgerMonth';
import {
  calcNightAmount,
  DEFAULT_NIGHT_RATE,
  DEFAULT_OT_RATE,
  isPeriodSummaryExcluded,
  monthlyPeriodKey,
  parseDailyPeriodMeta,
  parseMonthlyPeriodMeta,
  serializeDailyPeriodMeta,
  serializeMonthlyPeriodMeta,
} from './payrollMeta';
import { periodKey, type PayHalf } from './workSchedule';

export const GOLDENMOLE_SYNC_MIN_MONTH_KEY = '2026-11';
export const GOLDENMOLE_SEPT_PARTIAL_MONTH_KEY = '2026-09';
export const GM_WORK_LOG_ID_PREFIX = 'wlog-gm-';
export const GM_ADVANCE_ID_PREFIX = 'adv-gm-';
export const GM_EMPLOYEE_ID_PREFIX = 'emp-gm-';
export const GM_SUMMARY_ID_PREFIX = 'wps-gm-';

export function canSyncGoldenMolePayrollMonth(monthKey: string): boolean {
  return (
    isMonthKey(monthKey) &&
    (monthKey >= GOLDENMOLE_SYNC_MIN_MONTH_KEY || monthKey === GOLDENMOLE_SEPT_PARTIAL_MONTH_KEY)
  );
}

export type GoldenMoleSyncMode = 'auto' | 'force';

export interface GoldenMoleSalaryHistoryItem {
  date?: string | null;
  oldWage?: number | null;
  newWage?: number | null;
}

export interface GoldenMoleEmployeeRow {
  id: string;
  name?: string | null;
  nickname?: string | null;
  type?: string | null;
  base_wage?: number | string | null;
  position?: string | null;
  positions?: unknown;
  inactive?: boolean | null;
  salary_history?: GoldenMoleSalaryHistoryItem[] | null;
}

export interface GoldenMolePayrollTxRow {
  id: string;
  date: string;
  created_at?: string | null;
  type?: string | null;
  category?: string | null;
  sub_category?: string | null;
  description?: string | null;
  amount?: number | string | null;
  employee_id?: string | null;
  employee_ids?: string[] | null;
  driver_id?: string | null;
  driver_name?: string | null;
  driver_wage?: number | string | null;
  vehicle_id?: string | null;
  vehicle_name?: string | null;
  labor_status?: string | null;
  work_type?: string | null;
  work_type_by_employee?: Record<string, string> | null;
  ot_amount?: number | string | null;
  ot_hours?: number | string | null;
  ot_description?: string | null;
  advance_amount?: number | string | null;
  special_amount?: number | string | null;
  leave_reason?: string | null;
  leave_days?: number | string | null;
}

export interface UpsertWorkLogPayload {
  id: string;
  workDate: string;
  employeeId: string;
  workDays: number;
  amount: number;
  otAmount: number;
  notes: string;
}

export interface UpsertPeriodSummaryPayload {
  id?: string;
  periodKey: string;
  employeeId: string;
  paid: boolean;
  specialAmount: number;
  advanceAmount: number;
  notes: string;
}

export interface UpsertSalaryAdvancePayload {
  id: string;
  advanceDate: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  notes: string;
}

export interface GoldenMoleSyncStats {
  monthKey: string;
  matchedEmployeeCount: number;
  activeEmployeeCount: number;
  workedDayRecords: number;
  leaveDayRecords: number;
  advanceRecords: number;
  monthlySeededCount: number;
}

export interface GoldenMoleMonthSyncPlan {
  newEmployees: FaEmployee[];
  workLogsToUpsert: UpsertWorkLogPayload[];
  workLogIdsToDelete: string[];
  summariesToUpsert: UpsertPeriodSummaryPayload[];
  advancesToUpsert: UpsertSalaryAdvancePayload[];
  stats: GoldenMoleSyncStats;
}

const KNOWN_ALIAS_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ['อาวยุทร', 'อายุทร'],
  ['ทองดี', 'ลุงดี', 'ลุงทองดี'],
  ['อาวบูรณ์', 'อาบูรณ์', 'นนทวัฒน์'],
  ['ลุงดิษ', 'ลุงดิษฐ์', 'ประดิษฐ์'],
  ['พี่หรั่ง', 'พี่ฝรั่ง', 'หรั่ง'],
  ['อ้ายนิก', 'พี่นิก', 'นิก'],
  ['พี่โอเว่น', 'โอเว่น', 'ภานุวัฒน์'],
  ['พี่นุ', 'นุ', 'อนุชา'],
  ['น้องโจว์', 'โจว์'],
  ['พี่เยม', 'สุธิราช'],
  ['พี่สายัญ', 'สายัญ'],
];

const ALIAS_LOOKUP = (() => {
  const map = new Map<string, string[]>();
  for (const group of KNOWN_ALIAS_GROUPS) {
    const normalizedGroup = group.map((g) => cleanPersonText(g)).filter(Boolean);
    for (const item of normalizedGroup) {
      map.set(item, normalizedGroup);
    }
  }
  return map;
})();

const SAND_YARD_COMPACT = new Set(['พนักงานท่าทราย', 'พนักงานทำทราย', 'ท่าทราย', 'พนักงานร่อนทราย']);
const MACRO_DRIVER_COMPACT = new Set(['คนขับรถแม็คโคร', 'คนขับรถแมคโคร']);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function isGoldenMoleWorkLogId(id: string): boolean {
  return id.startsWith(GM_WORK_LOG_ID_PREFIX);
}

export function isGoldenMoleAdvanceId(id: string): boolean {
  return id.startsWith(GM_ADVANCE_ID_PREFIX);
}

function cleanPersonText(raw?: string | null): string {
  return String(raw ?? '')
    .replace(/พี่่นิก/g, 'พี่นิก')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLeadingHonorific(clean: string): string {
  const stripped = clean.replace(/^(?:คุณ|นาย|นางสาว|นาง|พี่|น้อง|อ้าย)\s*/, '').trim();
  return stripped.length >= 2 ? stripped : '';
}

function buildLookupKeys(raw?: string | null): string[] {
  const clean = cleanPersonText(raw);
  if (!clean) return [];
  const out = new Set<string>([clean]);
  const aliases = ALIAS_LOOKUP.get(clean);
  if (aliases) {
    for (const a of aliases) out.add(a);
  }
  const stem = stripLeadingHonorific(clean);
  if (stem) {
    out.add(stem);
    const stemAliases = ALIAS_LOOKUP.get(stem);
    if (stemAliases) {
      for (const a of stemAliases) out.add(a);
    }
  }
  return [...out];
}

function coercePositions(positions: unknown, position?: string | null): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (!v) return;
    if (Array.isArray(v)) {
      v.forEach(push);
      return;
    }
    if (typeof v === 'string') {
      const trimmed = v.trim();
      if (!trimmed) return;
      if (trimmed.startsWith('[')) {
        try {
          push(JSON.parse(trimmed));
          return;
        } catch {
          // keep literal
        }
      }
      trimmed
        .split(/[,;/|、]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => out.push(s));
    }
  };
  push(positions);
  push(position);
  return out;
}

function isNightWatchRole(gm: GoldenMoleEmployeeRow): boolean {
  const rawLabel = `${gm.nickname || ''} ${gm.name || ''}`;
  if (/\(\s*นอน\s*\)/.test(rawLabel)) return true;
  const pos = coercePositions(gm.positions, gm.position).map((p) => p.replace(/\s+/g, ''));
  return pos.length > 0 && pos.every((p) => p === 'เฝ้ากลางคืน');
}

function classifyGmEmployeeType(gm: GoldenMoleEmployeeRow): {
  type: EmployeeType;
  eligibleForAutoCreate: boolean;
} {
  const rawType = String(gm.type ?? '').trim().toLowerCase();
  if (rawType === 'monthly' || rawType === 'รายเดือน') {
    return { type: 'monthly', eligibleForAutoCreate: false };
  }
  const compactPositions = coercePositions(gm.positions, gm.position).map((p) =>
    p.replace(/\s+/g, ''),
  );
  const isMacro = compactPositions.some((p) => MACRO_DRIVER_COMPACT.has(p));
  const isSand = compactPositions.some((p) => SAND_YARD_COMPACT.has(p));
  if (isMacro && !isSand) {
    return { type: 'daily_driver', eligibleForAutoCreate: true };
  }
  if (isSand || isMacro) {
    return { type: 'daily', eligibleForAutoCreate: true };
  }
  return { type: 'daily', eligibleForAutoCreate: false };
}

function sortCanonicalFaEmployees(employees: FaEmployee[]): FaEmployee[] {
  return [...employees].sort((a, b) => {
    if (a.inactive !== b.inactive) return a.inactive ? 1 : -1;
    const aOct = a.id.startsWith('emp-oct-');
    const bOct = b.id.startsWith('emp-oct-');
    if (aOct !== bOct) return aOct ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}

export function matchGoldenMoleEmployees(
  gmEmployees: GoldenMoleEmployeeRow[],
  faEmployees: FaEmployee[],
  activeGmIds?: ReadonlySet<string>,
): {
  matchedByGmId: Map<string, FaEmployee>;
  nightWatchGmIds: Set<string>;
  newEmployees: FaEmployee[];
} {
  const sortedFa = sortCanonicalFaEmployees(faEmployees);
  const faById = new Map(sortedFa.map((e) => [e.id, e]));
  const faByKey = new Map<string, FaEmployee>();

  for (const emp of sortedFa) {
    for (const key of buildLookupKeys(emp.name)) {
      if (!faByKey.has(key)) {
        faByKey.set(key, emp);
      }
    }
  }

  const matchedByGmId = new Map<string, FaEmployee>();
  const nightWatchGmIds = new Set<string>();
  const newEmployees: FaEmployee[] = [];

  for (const gm of gmEmployees) {
    const gmId = String(gm.id ?? '').trim();
    if (!gmId) continue;

    if (isNightWatchRole(gm)) {
      nightWatchGmIds.add(gmId);
    }

    const directId = `${GM_EMPLOYEE_ID_PREFIX}${gmId}`;
    if (faById.has(directId)) {
      matchedByGmId.set(gmId, faById.get(directId)!);
      continue;
    }

    const candidateKeys = [
      ...buildLookupKeys(gm.nickname),
      ...buildLookupKeys(gm.name),
    ];

    let found: FaEmployee | undefined;
    for (const key of candidateKeys) {
      const hit = faByKey.get(key);
      if (hit) {
        found = hit;
        break;
      }
    }

    if (found) {
      matchedByGmId.set(gmId, found);
      continue;
    }

    if (
      !gm.inactive &&
      !nightWatchGmIds.has(gmId) &&
      activeGmIds?.has(gmId)
    ) {
      const classified = classifyGmEmployeeType(gm);
      if (classified.eligibleForAutoCreate) {
        const displayName = cleanPersonText(gm.nickname) || cleanPersonText(gm.name) || gmId;
        const created: FaEmployee = {
          id: directId,
          name: displayName,
          type: classified.type,
          basePay: Math.max(0, Number(gm.base_wage) || 0),
          inactive: false,
        };
        newEmployees.push(created);
        faById.set(created.id, created);
        matchedByGmId.set(gmId, created);
      }
    }
  }

  return { matchedByGmId, nightWatchGmIds, newEmployees };
}

function normalizeDateYmd(raw?: string | null): string {
  const s = String(raw ?? '').trim();
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function parseTimestampMs(raw?: string | null): number {
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

function collectTxEmployeeIds(tx: GoldenMolePayrollTxRow): string[] {
  const set = new Set<string>();
  if (Array.isArray(tx.employee_ids)) {
    for (const id of tx.employee_ids) {
      const clean = String(id ?? '').trim();
      if (clean) set.add(clean);
    }
  }
  const single = String(tx.employee_id ?? '').trim();
  if (single) set.add(single);
  return [...set];
}

function isLeaveTx(tx: GoldenMolePayrollTxRow): boolean {
  if (tx.category === 'Leave' || tx.type === 'Leave') return true;
  const status = String(tx.labor_status ?? '').trim().toLowerCase();
  return tx.category === 'Labor' && (status === 'leave' || status === 'sick' || status === 'personal');
}

function isLaborWorkTx(tx: GoldenMolePayrollTxRow): boolean {
  if (tx.category !== 'Labor') return false;
  if (isLeaveTx(tx)) return false;
  const sub = String(tx.sub_category ?? '').trim();
  const status = String(tx.labor_status ?? '').trim();
  return sub === 'Attendance' || status === 'Work';
}

function isLaborOtTx(tx: GoldenMolePayrollTxRow): boolean {
  if (tx.category !== 'Labor') return false;
  return String(tx.sub_category ?? '').trim() === 'OT' || String(tx.labor_status ?? '').trim() === 'OT';
}

function isLaborAdvanceTx(tx: GoldenMolePayrollTxRow): boolean {
  if (tx.category !== 'Labor') return false;
  return (
    String(tx.sub_category ?? '').trim() === 'Advance' ||
    String(tx.labor_status ?? '').trim() === 'Advance' ||
    Number(tx.advance_amount) > 0
  );
}

function workFractionForGmEmployee(tx: GoldenMolePayrollTxRow, gmId: string): number {
  const byEmp = tx.work_type_by_employee;
  if (byEmp && typeof byEmp === 'object' && gmId in byEmp) {
    return byEmp[gmId] === 'HalfDay' ? 0.5 : 1;
  }
  return tx.work_type === 'HalfDay' ? 0.5 : 1;
}

function resolveGmDailyWage(gm: GoldenMoleEmployeeRow | undefined, date: string): number {
  if (!gm) return 0;
  const base = Number(gm.base_wage) || 0;
  const isMonthly = String(gm.type ?? '').trim().toLowerCase() === 'monthly';
  const history = Array.isArray(gm.salary_history)
    ? gm.salary_history
        .filter((h) => Boolean(h?.date))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    : [];
  if (history.length === 0) {
    return isMonthly ? round2(base / 30) : base;
  }
  let wage = Number(history[0].oldWage) || base;
  for (const h of history) {
    if (String(h.date) <= date) wage = Number(h.newWage) || wage;
    else break;
  }
  return isMonthly ? round2(wage / 30) : wage;
}

function resolveEffectiveDailyRate(
  faEmp: FaEmployee,
  gmEmp: GoldenMoleEmployeeRow | undefined,
  date: string,
): number {
  if (faEmp.basePay > 0) return faEmp.basePay;
  return resolveGmDailyWage(gmEmp, date);
}

function halfForDate(date: string): PayHalf {
  const day = Number(date.slice(8, 10)) || 1;
  return day <= 15 ? '1-15' : '16-end';
}

interface DaySignal {
  laborFraction: number;
  laborTs: number;
  vehicleFraction: number;
  vehicleTs: number;
  hasLeave: boolean;
  leaveTs: number;
  gmEmp?: GoldenMoleEmployeeRow;
}

interface PeriodExtraAccumulator {
  otHours: number;
  otAmount: number;
  specialAmount: number;
  nightDates: Set<string>;
  nightRate: number;
}

export function buildGoldenMoleMonthSyncPlan(input: {
  monthKey: string;
  gmEmployees: GoldenMoleEmployeeRow[];
  faEmployees: FaEmployee[];
  transactions: GoldenMolePayrollTxRow[];
  existingWorkLogs: FaWorkLog[];
  existingMonthSummaries: FaWorkPeriodSummary[];
  allPeriodSummaries: FaWorkPeriodSummary[];
  existingAdvances: FaSalaryAdvance[];
  mode?: GoldenMoleSyncMode;
}): GoldenMoleMonthSyncPlan {
  const { monthKey } = input;
  const mode: GoldenMoleSyncMode = input.mode || 'auto';

  if (!canSyncGoldenMolePayrollMonth(monthKey)) {
    return {
      newEmployees: [],
      workLogsToUpsert: [],
      workLogIdsToDelete: [],
      summariesToUpsert: [],
      advancesToUpsert: [],
      stats: {
        monthKey,
        matchedEmployeeCount: 0,
        activeEmployeeCount: 0,
        workedDayRecords: 0,
        leaveDayRecords: 0,
        advanceRecords: 0,
        monthlySeededCount: 0,
      },
    };
  }

  const isSecondHalfOnlyMonth = monthKey === GOLDENMOLE_SEPT_PARTIAL_MONTH_KEY;
  const isAllowedSyncDate = (ymd: string): boolean =>
    ymd.startsWith(monthKey) && (!isSecondHalfOnlyMonth || halfForDate(ymd) === '16-end');

  const gmById = new Map<string, GoldenMoleEmployeeRow>();
  for (const gm of input.gmEmployees) {
    const id = String(gm.id ?? '').trim();
    if (id) gmById.set(id, gm);
  }

  // First pass: discover which GM employee IDs appear in transactions affecting this month
  const activeGmIds = new Set<string>();
  for (const tx of input.transactions) {
    const baseDate = normalizeDateYmd(tx.date);
    if (!baseDate) continue;
    if (isLeaveTx(tx)) {
      const span = Math.max(1, Math.ceil(Number(tx.leave_days ?? 1)));
      let touchesMonth = false;
      for (let i = 0; i < span; i += 1) {
        if (isAllowedSyncDate(addDaysYmd(baseDate, i))) {
          touchesMonth = true;
          break;
        }
      }
      if (touchesMonth) {
        collectTxEmployeeIds(tx).forEach((id) => activeGmIds.add(id));
      }
      continue;
    }
    if (!isAllowedSyncDate(baseDate)) continue;
    if (tx.category === 'Labor') {
      collectTxEmployeeIds(tx).forEach((id) => activeGmIds.add(id));
    } else if (tx.category === 'Vehicle' && tx.driver_id) {
      activeGmIds.add(String(tx.driver_id).trim());
    }
  }

  const { matchedByGmId, nightWatchGmIds, newEmployees } = matchGoldenMoleEmployees(
    input.gmEmployees,
    input.faEmployees,
    activeGmIds,
  );

  const allFaEmployees = [...input.faEmployees, ...newEmployees];
  const faById = new Map(allFaEmployees.map((e) => [e.id, e]));

  const daySignals = new Map<string, DaySignal>();
  const periodExtras = new Map<string, PeriodExtraAccumulator>();
  const monthlyExtras = new Map<string, { otAmount: number; specialAmount: number }>();
  const advancesMap = new Map<string, UpsertSalaryAdvancePayload>();
  const activeFaEmpIds = new Set<string>();

  const getSignal = (faEmpId: string, date: string, gmEmp?: GoldenMoleEmployeeRow): DaySignal => {
    const key = `${faEmpId}|${date}`;
    let cur = daySignals.get(key);
    if (!cur) {
      cur = {
        laborFraction: 0,
        laborTs: 0,
        vehicleFraction: 0,
        vehicleTs: 0,
        hasLeave: false,
        leaveTs: 0,
        gmEmp,
      };
      daySignals.set(key, cur);
    } else if (!cur.gmEmp && gmEmp) {
      cur.gmEmp = gmEmp;
    }
    return cur;
  };

  const getPeriodExtra = (pKey: string, faEmpId: string): PeriodExtraAccumulator => {
    const key = `${pKey}|${faEmpId}`;
    let cur = periodExtras.get(key);
    if (!cur) {
      cur = { otHours: 0, otAmount: 0, specialAmount: 0, nightDates: new Set(), nightRate: 0 };
      periodExtras.set(key, cur);
    }
    return cur;
  };

  for (const tx of input.transactions) {
    const baseDate = normalizeDateYmd(tx.date);
    if (!baseDate) continue;
    const ts = parseTimestampMs(tx.created_at);

    // 1. Leave (single or multi-day, including cross-month spans)
    if (isLeaveTx(tx)) {
      const empIds = collectTxEmployeeIds(tx);
      const span = Math.max(1, Math.ceil(Number(tx.leave_days ?? 1)));
      for (let offset = 0; offset < span; offset += 1) {
        const d = addDaysYmd(baseDate, offset);
        if (!isAllowedSyncDate(d)) continue;
        for (const gmId of empIds) {
          if (nightWatchGmIds.has(gmId)) continue;
          const faEmp = matchedByGmId.get(gmId);
          if (!faEmp || faEmp.type === 'monthly') continue;
          activeFaEmpIds.add(faEmp.id);
          const sig = getSignal(faEmp.id, d, gmById.get(gmId));
          sig.hasLeave = true;
          sig.leaveTs = Math.max(sig.leaveTs, ts);
        }
      }
      continue;
    }

    if (!isAllowedSyncDate(baseDate)) continue;

    // 2. Labor Attendance (+ optional special_amount or night-watch role)
    if (isLaborWorkTx(tx)) {
      const empIds = collectTxEmployeeIds(tx);
      const specialPerEmp = Math.max(0, Number(tx.special_amount) || 0);
      const pKey = periodKey(monthKey, halfForDate(baseDate));

      for (const gmId of empIds) {
        const faEmp = matchedByGmId.get(gmId);
        if (!faEmp) continue;
        const gmEmp = gmById.get(gmId);

        if (nightWatchGmIds.has(gmId)) {
          if (faEmp.type !== 'monthly') {
            const extra = getPeriodExtra(pKey, faEmp.id);
            extra.nightDates.add(baseDate);
            if (Number(gmEmp?.base_wage) > 0) extra.nightRate = Number(gmEmp?.base_wage);
            activeFaEmpIds.add(faEmp.id);
          }
          continue;
        }

        if (faEmp.type === 'monthly') {
          if (specialPerEmp > 0) {
            const cur = monthlyExtras.get(faEmp.id) || { otAmount: 0, specialAmount: 0 };
            cur.specialAmount = round2(cur.specialAmount + specialPerEmp);
            monthlyExtras.set(faEmp.id, cur);
          }
          activeFaEmpIds.add(faEmp.id);
          continue;
        }

        activeFaEmpIds.add(faEmp.id);
        const fraction = workFractionForGmEmployee(tx, gmId);
        const sig = getSignal(faEmp.id, baseDate, gmEmp);
        sig.laborFraction = Math.max(sig.laborFraction, fraction);
        sig.laborTs = Math.max(sig.laborTs, ts);

        if (specialPerEmp > 0) {
          const extra = getPeriodExtra(pKey, faEmp.id);
          extra.specialAmount = round2(extra.specialAmount + specialPerEmp);
        }
      }
      continue;
    }

    // 3. Macro / Excavator Vehicle Driver Attendance
    if (tx.category === 'Vehicle' && tx.driver_id) {
      const gmId = String(tx.driver_id).trim();
      if (!gmId || nightWatchGmIds.has(gmId)) continue;
      const faEmp = matchedByGmId.get(gmId);
      if (!faEmp || faEmp.type === 'monthly') continue;

      activeFaEmpIds.add(faEmp.id);
      const fraction = tx.work_type === 'HalfDay' ? 0.5 : 1;
      const sig = getSignal(faEmp.id, baseDate, gmById.get(gmId));
      sig.vehicleFraction = Math.max(sig.vehicleFraction, fraction);
      sig.vehicleTs = Math.max(sig.vehicleTs, ts);
      continue;
    }

    // 4. Labor OT
    if (isLaborOtTx(tx)) {
      const empIds = collectTxEmployeeIds(tx);
      if (empIds.length === 0) continue;
      const hours = Math.max(0, Number(tx.ot_hours) || 0);
      const rateOrAmt = Math.max(0, Number(tx.ot_amount) || 0);
      const totalAmt = Math.max(0, Number(tx.amount) || 0);
      const perPersonAmt =
        hours > 0 && rateOrAmt > 0
          ? round2(hours * rateOrAmt)
          : totalAmt > 0
            ? round2(totalAmt / empIds.length)
            : round2(rateOrAmt);
      const pKey = periodKey(monthKey, halfForDate(baseDate));

      for (const gmId of empIds) {
        const faEmp = matchedByGmId.get(gmId);
        if (!faEmp) continue;
        activeFaEmpIds.add(faEmp.id);
        if (faEmp.type === 'monthly') {
          const cur = monthlyExtras.get(faEmp.id) || { otAmount: 0, specialAmount: 0 };
          cur.otAmount = round2(cur.otAmount + perPersonAmt);
          monthlyExtras.set(faEmp.id, cur);
        } else {
          const extra = getPeriodExtra(pKey, faEmp.id);
          extra.otHours = round2(extra.otHours + hours);
          extra.otAmount = round2(extra.otAmount + perPersonAmt);
        }
      }
      continue;
    }

    // 5. Salary Advances
    if (isLaborAdvanceTx(tx)) {
      const empIds = collectTxEmployeeIds(tx);
      if (empIds.length === 0) continue;
      const explicitAdv = Math.max(0, Number(tx.advance_amount) || 0);
      const totalAmt = Math.max(0, Number(tx.amount) || 0);
      const perPersonAdv =
        explicitAdv > 0 ? round2(explicitAdv) : round2(totalAmt / empIds.length);
      if (perPersonAdv <= 0) continue;

      for (const gmId of empIds) {
        const faEmp = matchedByGmId.get(gmId);
        if (!faEmp) continue;
        activeFaEmpIds.add(faEmp.id);
        const advId = `${GM_ADVANCE_ID_PREFIX}${tx.id}-${faEmp.id}`;
        advancesMap.set(advId, {
          id: advId,
          advanceDate: baseDate,
          employeeId: faEmp.id,
          employeeName: faEmp.name,
          amount: perPersonAdv,
          notes: String(tx.description ?? '').trim() || 'ดึงจากเมนูค่าแรง/ลา เว็บหลัก',
        });
      }
    }
  }

  // Track existing month summaries & per-period exclusions before resolving logs/summaries
  const existingMonthSumMap = new Map<string, FaWorkPeriodSummary>();
  const excludedPeriodEmpKeys = new Set<string>();
  for (const s of input.existingMonthSummaries) {
    const k = `${s.periodKey}|${s.employeeId}`;
    existingMonthSumMap.set(k, s);
    if (isPeriodSummaryExcluded(s)) excludedPeriodEmpKeys.add(k);
  }

  // Resolve daily work_logs vs existingWorkLogs
  const existingLogMap = new Map<string, FaWorkLog>();
  for (const log of input.existingWorkLogs) {
    if (!log.workDate.startsWith(monthKey)) continue;
    existingLogMap.set(`${log.employeeId}|${log.workDate}`, log);
  }

  const resolvedCellKeys = new Set<string>();
  const workLogsToUpsert: UpsertWorkLogPayload[] = [];
  let workedDayRecords = 0;
  let leaveDayRecords = 0;

  for (const [key, sig] of daySignals.entries()) {
    const [faEmpId, workDate] = key.split('|');
    const faEmp = faById.get(faEmpId);
    if (!faEmp || faEmp.type === 'monthly') continue;
    if (excludedPeriodEmpKeys.has(`${periodKey(monthKey, halfForDate(workDate))}|${faEmpId}`)) {
      continue;
    }

    let resolved: { workDays: number; amount: number; notes: string } | null = null;

    if (sig.hasLeave) {
      const recheckedInLater = sig.laborFraction > 0 && sig.laborTs > sig.leaveTs + 5_000;
      if (recheckedInLater) {
        const rate = resolveEffectiveDailyRate(faEmp, sig.gmEmp, workDate);
        resolved = {
          workDays: round4(sig.laborFraction),
          amount: round2(rate * sig.laborFraction),
          notes: '',
        };
      } else {
        resolved = { workDays: 1, amount: 0, notes: 'ลา' };
      }
    } else {
      const fraction = Math.max(sig.laborFraction, sig.vehicleFraction);
      if (fraction > 0) {
        const rate = resolveEffectiveDailyRate(faEmp, sig.gmEmp, workDate);
        resolved = {
          workDays: round4(fraction),
          amount: round2(rate * fraction),
          notes: '',
        };
      }
    }

    if (!resolved) continue;
    resolvedCellKeys.add(key);

    if (resolved.notes === 'ลา') leaveDayRecords += 1;
    else workedDayRecords += 1;

    const existing = existingLogMap.get(key);
    if (mode === 'auto' && existing && !isGoldenMoleWorkLogId(existing.id)) {
      continue;
    }

    const targetId = existing?.id || `${GM_WORK_LOG_ID_PREFIX}${workDate}-${faEmpId}`;
    const unchanged =
      existing &&
      existing.id === targetId &&
      round2(existing.amount) === resolved.amount &&
      round4(existing.workDays) === resolved.workDays &&
      existing.notes.trim() === resolved.notes;

    if (!unchanged) {
      workLogsToUpsert.push({
        id: targetId,
        workDate,
        employeeId: faEmpId,
        workDays: resolved.workDays,
        amount: resolved.amount,
        otAmount: 0,
        notes: resolved.notes,
      });
    }
  }

  // Delete stale GM-synced work logs if removed on main web (skip excluded periods to preserve restore data)
  const workLogIdsToDelete: string[] = [];
  for (const [key, existing] of existingLogMap.entries()) {
    if (!isGoldenMoleWorkLogId(existing.id)) continue;
    if (
      excludedPeriodEmpKeys.has(
        `${periodKey(monthKey, halfForDate(existing.workDate))}|${existing.employeeId}`,
      )
    ) {
      continue;
    }
    if (!resolvedCellKeys.has(key)) {
      workLogIdsToDelete.push(existing.id);
    }
  }

  // Merge period summaries (daily halves + monthly carry-forward)
  const summariesToUpsert: UpsertPeriodSummaryPayload[] = [];

  for (const [key, extra] of periodExtras.entries()) {
    if (excludedPeriodEmpKeys.has(key)) continue;
    const [pKey, faEmpId] = key.split('|');
    const gmNightCount = extra.nightDates.size;
    if (
      extra.otHours <= 0 &&
      extra.otAmount <= 0 &&
      extra.specialAmount <= 0 &&
      gmNightCount <= 0
    ) {
      continue;
    }

    const existing = existingMonthSumMap.get(key);
    const curMeta = parseDailyPeriodMeta(existing?.notes);

    const nextOtHours =
      mode === 'force' || curMeta.otHours === 0 ? extra.otHours : curMeta.otHours;
    const nextOtAmount =
      mode === 'force' || curMeta.otAmount === 0 ? extra.otAmount : curMeta.otAmount;
    const nextOtRate =
      nextOtHours > 0 && nextOtAmount > 0
        ? round2(nextOtAmount / nextOtHours)
        : curMeta.otRate || DEFAULT_OT_RATE;

    const shouldApplyGmNights = gmNightCount > 0 && (mode === 'force' || curMeta.nightCount === 0);
    const nextNightCount = shouldApplyGmNights ? gmNightCount : curMeta.nightCount;
    const nextNightRate = shouldApplyGmNights
      ? extra.nightRate || curMeta.nightRate || DEFAULT_NIGHT_RATE
      : curMeta.nightRate;
    const nextNightAmount = shouldApplyGmNights
      ? calcNightAmount(nextNightCount, nextNightRate)
      : curMeta.nightAmount;

    const nextSpecial =
      extra.specialAmount > 0 && (mode === 'force' || (existing?.specialAmount || 0) === 0)
        ? extra.specialAmount
        : existing?.specialAmount || 0;

    const nextNotes = serializeDailyPeriodMeta({
      otHours: nextOtHours,
      otRate: nextOtRate,
      otAmount: nextOtAmount,
      nightCount: nextNightCount,
      nightRate: nextNightRate,
      nightAmount: nextNightAmount,
      ...(curMeta.nightDays ? { nightDays: curMeta.nightDays } : {}),
      ...(curMeta.nightListed ? { nightListed: true } : {}),
      paidBy: curMeta.paidBy ?? null,
      paymentMethod: curMeta.paymentMethod ?? null,
      note: curMeta.note,
    });

    const unchanged =
      existing &&
      round2(existing.specialAmount) === round2(nextSpecial) &&
      existing.notes.trim() === nextNotes.trim();

    if (!unchanged) {
      summariesToUpsert.push({
        id: existing?.id || `${GM_SUMMARY_ID_PREFIX}${pKey.replace(':', '-')}-${faEmpId}`,
        periodKey: pKey,
        employeeId: faEmpId,
        paid: existing?.paid ?? false,
        specialAmount: nextSpecial,
        advanceAmount: existing?.advanceAmount ?? 0,
        notes: nextNotes,
      });
    }
  }

  // Monthly employees carry-forward for `${monthKey}:monthly`
  const mPeriodKey = monthlyPeriodKey(monthKey);
  const activeMonthlyEmployees = allFaEmployees.filter((e) => !e.inactive && e.type === 'monthly');
  let monthlySeededCount = 0;

  for (const emp of activeMonthlyEmployees) {
    const existing = existingMonthSumMap.get(`${mPeriodKey}|${emp.id}`);
    if (isPeriodSummaryExcluded(existing)) continue;
    const gmExtra = monthlyExtras.get(emp.id);

    if (!existing) {
      const priorMonthly = input.allPeriodSummaries
        .filter(
          (s) =>
            s.employeeId === emp.id &&
            s.periodKey.endsWith(':monthly') &&
            s.periodKey < mPeriodKey,
        )
        .sort((a, b) => b.periodKey.localeCompare(a.periodKey))[0];

      const subsequentMonthly = !priorMonthly
        ? input.allPeriodSummaries
            .filter(
              (s) =>
                s.employeeId === emp.id &&
                s.periodKey.endsWith(':monthly') &&
                s.periodKey > mPeriodKey,
            )
            .sort((a, b) => a.periodKey.localeCompare(b.periodKey))[0]
        : undefined;

      const refMonthly = priorMonthly ?? subsequentMonthly;
      const refMeta = parseMonthlyPeriodMeta(refMonthly?.notes);
      const inheritExcluded = !priorMonthly && Boolean(subsequentMonthly && isPeriodSummaryExcluded(subsequentMonthly));
      const seededNotes = serializeMonthlyPeriodMeta({
        position: refMeta.position,
        positionAllowance: refMeta.positionAllowance,
        otAmount: gmExtra?.otAmount || 0,
        otherIncome: gmExtra?.specialAmount || 0,
        paidBy: refMeta.paidBy ?? null,
        paymentMethod: refMeta.paymentMethod ?? null,
        ...(refMeta.directPaid ? { directPaid: true } : {}),
        ...(inheritExcluded ? { excluded: true } : {}),
        note: '',
      });

      summariesToUpsert.push({
        id: `${GM_SUMMARY_ID_PREFIX}${monthKey}-monthly-${emp.id}`,
        periodKey: mPeriodKey,
        employeeId: emp.id,
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: seededNotes,
      });
      if (!inheritExcluded) monthlySeededCount += 1;
      continue;
    }

    if (gmExtra && (gmExtra.otAmount > 0 || gmExtra.specialAmount > 0)) {
      const curMeta = parseMonthlyPeriodMeta(existing.notes);
      const nextOt = mode === 'force' || curMeta.otAmount === 0 ? gmExtra.otAmount : curMeta.otAmount;
      const nextOther =
        mode === 'force' || curMeta.otherIncome === 0 ? gmExtra.specialAmount : curMeta.otherIncome;
      const nextNotes = serializeMonthlyPeriodMeta({
        ...curMeta,
        otAmount: nextOt,
        otherIncome: nextOther,
      });
      if (nextNotes.trim() !== existing.notes.trim()) {
        summariesToUpsert.push({
          id: existing.id,
          periodKey: mPeriodKey,
          employeeId: emp.id,
          paid: existing.paid,
          specialAmount: existing.specialAmount,
          advanceAmount: existing.advanceAmount,
          notes: nextNotes,
        });
      }
    }
  }

  // Filter advances against existingAdvances so unchanged rows aren't re-upserted unnecessarily
  const existingAdvById = new Map(input.existingAdvances.map((a) => [a.id, a]));
  const advancesToUpsert: UpsertSalaryAdvancePayload[] = [];
  for (const adv of advancesMap.values()) {
    const existing = existingAdvById.get(adv.id);
    const unchanged =
      existing &&
      existing.advanceDate === adv.advanceDate &&
      existing.employeeId === adv.employeeId &&
      round2(existing.amount) === round2(adv.amount) &&
      existing.notes.trim() === adv.notes.trim();
    if (!unchanged) {
      advancesToUpsert.push(adv);
    }
  }

  return {
    newEmployees,
    workLogsToUpsert,
    workLogIdsToDelete,
    summariesToUpsert,
    advancesToUpsert,
    stats: {
      monthKey,
      matchedEmployeeCount: matchedByGmId.size,
      activeEmployeeCount: activeFaEmpIds.size,
      workedDayRecords,
      leaveDayRecords,
      advanceRecords: advancesMap.size,
      monthlySeededCount,
    },
  };
}

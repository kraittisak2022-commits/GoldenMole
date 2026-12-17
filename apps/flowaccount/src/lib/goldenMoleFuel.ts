import type { FaLedgerEntry, LedgerPaidBy } from '../types';
import {
  encodeFuelMeta,
  formatFuelDescription,
  FUEL_CATEGORY_ID,
  isFuelEntry,
  parseFuelMeta,
} from './fuelMeta';
import type { GoldenMoleSyncMode } from './goldenMolePayroll';
import { isMonthKey } from './ledgerMonth';
import { applyPayerToSourceId, parseManualPayerFromSourceId } from './ledgerPayer';

export const GOLDENMOLE_FUEL_SALES_MONTH_KEY = '2026-10';
export const GOLDENMOLE_FUEL_SYNC_MIN_MONTH_KEY = '2026-11';
export const GM_FUEL_LEDGER_ID_PREFIX = 'led-gm-fuel-';
export const GM_FUEL_DEFAULT_VENDOR = 'รับเข้าถังหลัก (เว็บหลัก)';

export function isGoldenMoleFuelSalesMonth(monthKey: string): boolean {
  return isMonthKey(monthKey) && monthKey >= GOLDENMOLE_FUEL_SALES_MONTH_KEY;
}

export function canSyncGoldenMoleFuelPurchasesMonth(monthKey: string): boolean {
  return isMonthKey(monthKey) && monthKey >= GOLDENMOLE_FUEL_SYNC_MIN_MONTH_KEY;
}

export function isGoldenMoleFuelLedgerId(id: string): boolean {
  return id.startsWith(GM_FUEL_LEDGER_ID_PREFIX);
}

export type GoldenMoleFuelCategory = 'mayor_withdraw' | 'mayor_truck';

export const GOLDENMOLE_FUEL_CATEGORY_LABEL: Record<GoldenMoleFuelCategory, string> = {
  mayor_withdraw: 'นายกเบิก',
  mayor_truck: 'รถสิบล้อ(นายก)',
};

export interface GoldenMoleFuelDbRow {
  id: string;
  date: string;
  type: string;
  category: string;
  sub_category?: string | null;
  description?: string | null;
  amount?: number | string | null;
  vehicle_id?: string | null;
  vehicle_name?: string | null;
  quantity?: number | string | null;
  unit?: string | null;
  unit_price?: number | string | null;
  work_type?: string | null;
  work_details?: string | null;
  fuel_type?: string | null;
  fuel_movement?: string | null;
  fuel_tank?: string | null;
  created_at?: string | null;
}

export interface GoldenMoleVehicleRow {
  id: string;
  name: string;
}

export interface GoldenMoleFuelRecord {
  id: string;
  date: string;
  time: string;
  category: GoldenMoleFuelCategory;
  fuelType: 'Diesel' | 'Benzine';
  fuelTypeLabel: string;
  subjectLabel: string;
  liters: number;
  amount: number;
  unitPrice: number | null;
  description: string;
}

export interface FuelPurchasePricePoint {
  date: string;
  fuelType: 'Diesel' | 'Benzine';
  pricePerLiter: number;
}

export interface FuelSaleOverride {
  txId: string;
  pricePerLiter: number | null;
  amount: number | null;
}

export type FuelSalePriceSource = 'manual' | 'goldenmole' | 'auto' | 'none';

export interface FuelSaleItem {
  record: GoldenMoleFuelRecord;
  pricePerLiter: number | null;
  amount: number;
  priceSource: FuelSalePriceSource;
  referenceDate: string | null;
  autoPricePerLiter: number | null;
  autoReferenceDate: string | null;
}

export interface FuelSalesSummary {
  count: number;
  totalLiters: number;
  totalAmount: number;
  avgPricePerLiter: number;
  mayorWithdrawCount: number;
  mayorWithdrawLiters: number;
  mayorWithdrawAmount: number;
  mayorTruckCount: number;
  mayorTruckLiters: number;
  mayorTruckAmount: number;
}

const FUEL_STOCK_IN_SUB = 'StockIn';
const FUEL_TRANSFER_SUB = 'Transfer';
const FUEL_ADJUST_SUB = 'Adjust';
const FUEL_SAND_SIEVE_SUB = 'SandSieve';
const MAYOR_WITHDRAW_LABEL = 'นายกเบิก';
const MAYOR_TRUCK_COMPACT = 'รถสิบล้อ(นายก)';
const LITERS_PER_GALLON = 3.785411784;
const RECORDER_SUFFIX = /\s*\(ผู้กรอก:[^)]+\)\s*$/;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeDate(raw?: string | null): string {
  const s = String(raw ?? '').trim();
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function inferMovement(row: GoldenMoleFuelDbRow): 'stock_in' | 'stock_out' {
  const sub = String(row.sub_category ?? '').trim();
  if (sub === FUEL_STOCK_IN_SUB) return 'stock_in';
  if (sub === FUEL_ADJUST_SUB) return 'stock_out';
  if (row.fuel_movement === 'stock_in' || row.fuel_movement === 'stock_out') {
    return row.fuel_movement;
  }
  return String(row.vehicle_id ?? '').trim() ? 'stock_out' : 'stock_in';
}

function looksLikeCatalogVehicleId(raw?: string | null): boolean {
  const s = String(raw ?? '').trim().toLowerCase();
  return s.startsWith('v_') && s.length >= 4;
}

function compactText(raw?: string | null): string {
  return String(raw ?? '').replace(/\s+/g, '').trim();
}

function resolveVehicleLabel(
  row: GoldenMoleFuelDbRow,
  catalog: GoldenMoleVehicleRow[] = [],
): string {
  const name = String(row.vehicle_name ?? '').trim();
  if (name && !looksLikeCatalogVehicleId(name)) return name;

  const id = String(row.vehicle_id ?? '').trim();
  if (id) {
    const lower = id.toLowerCase();
    const hit = catalog.find(
      (v) =>
        v.id === id ||
        v.name === id ||
        v.id.toLowerCase() === lower ||
        v.name.toLowerCase() === lower,
    );
    if (hit?.name) return hit.name.trim();
    return id;
  }

  return name;
}

function rowToLiters(row: GoldenMoleFuelDbRow): number {
  const q = Number(row.quantity) || 0;
  if (!q) return 0;
  const u = String(row.unit ?? 'L').trim().toLowerCase();
  if (u === 'gallon' || u === 'แกลลอน') return round2(q * LITERS_PER_GALLON);
  return round2(q);
}

function formatHourMinute24(hour: number, minute: number): string {
  const h = ((hour % 24) + 24) % 24;
  const m = Math.min(59, Math.max(0, minute));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parseTyped24h(details: string): string | null {
  const ampm = details.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm|ก่อนเที่ยง|หลังเที่ยง)$/i);
  if (ampm) {
    let hour = Number(ampm[1]);
    const minute = Number(ampm[2]);
    if (hour > 12 || minute > 59) return null;
    const mark = ampm[3].toLowerCase();
    if (mark === 'pm' || mark === 'หลังเที่ยง') hour = (hour % 12) + 12;
    else hour = hour % 12;
    return formatHourMinute24(hour, minute);
  }
  const typed = details.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/);
  if (!typed) return null;
  const hour = Number(typed[1]);
  const minute = Number(typed[2]);
  if (hour > 23 || minute > 59) return null;
  return formatHourMinute24(hour, minute);
}

function formatBangkok24h(ms: number): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return '';
  return formatHourMinute24(hour === 24 ? 0 : hour, minute);
}

function extractRecordedTime(row: GoldenMoleFuelDbRow): string {
  const details = String(row.work_details ?? '').replace(RECORDER_SUFFIX, '').trim();
  const typed = parseTyped24h(details);
  if (typed) return typed;
  const created = row.created_at ? Date.parse(row.created_at) : NaN;
  if (Number.isNaN(created)) return '';
  return formatBangkok24h(created);
}

function compareClockTime(a: string, b: string): number {
  const left = /^\d{2}:\d{2}$/.test(a) ? a : '';
  const right = /^\d{2}:\d{2}$/.test(b) ? b : '';
  if (left && right) return left.localeCompare(right);
  if (left) return -1;
  if (right) return 1;
  return 0;
}

/**
 * Classifies a GoldenMole `transactions` row for FlowAccount fuel sales out:
 * - `mayor_withdraw`: นายกเบิก (`work_type === 'mayor'` or label `นายกเบิก`)
 * - `mayor_truck`: รถสิบล้อ(นายก)
 * Excludes main-tank StockIn, Transfer, Adjust, SandSieve, excavators, and other vehicles.
 */
export function classifyGoldenMoleFuelRow(
  row: GoldenMoleFuelDbRow,
  catalog: GoldenMoleVehicleRow[] = [],
): GoldenMoleFuelCategory | null {
  if (row.category !== 'Fuel' || row.type !== 'Expense') return null;

  const sub = String(row.sub_category ?? '').trim();
  const movement = inferMovement(row);
  const workType = String(row.work_type ?? '').trim().toLowerCase();

  if (
    sub === FUEL_STOCK_IN_SUB ||
    sub === FUEL_TRANSFER_SUB ||
    sub === FUEL_ADJUST_SUB ||
    sub === FUEL_SAND_SIEVE_SUB ||
    movement === 'stock_in'
  ) {
    return null;
  }

  const vehicleLabel = resolveVehicleLabel(row, catalog);
  const compactVehicle = compactText(vehicleLabel);

  if (compactVehicle === MAYOR_TRUCK_COMPACT) {
    return 'mayor_truck';
  }

  if (workType === 'mayor' || compactVehicle === MAYOR_WITHDRAW_LABEL) {
    return 'mayor_withdraw';
  }

  return null;
}

export function transformGoldenMoleFuelRows(
  rows: GoldenMoleFuelDbRow[],
  catalog: GoldenMoleVehicleRow[] = [],
  monthKey: string = GOLDENMOLE_FUEL_SALES_MONTH_KEY,
): GoldenMoleFuelRecord[] {
  const out: GoldenMoleFuelRecord[] = [];
  for (const row of rows) {
    const category = classifyGoldenMoleFuelRow(row, catalog);
    if (!category) continue;
    const date = normalizeDate(row.date);
    if (!date) continue;
    if (monthKey && !date.startsWith(monthKey)) continue;

    const fuelType: 'Diesel' | 'Benzine' = row.fuel_type === 'Benzine' ? 'Benzine' : 'Diesel';
    const fuelTypeLabel = fuelType === 'Benzine' ? 'เบนซิน' : 'ดีเซล';
    const subjectLabel =
      category === 'mayor_withdraw'
        ? MAYOR_WITHDRAW_LABEL
        : resolveVehicleLabel(row, catalog) || MAYOR_TRUCK_COMPACT;
    const unitPriceRaw = row.unit_price != null && row.unit_price !== '' ? Number(row.unit_price) : NaN;

    out.push({
      id: row.id,
      date,
      time: extractRecordedTime(row),
      category,
      fuelType,
      fuelTypeLabel,
      subjectLabel,
      liters: rowToLiters(row),
      amount: Number(row.amount) || 0,
      unitPrice: Number.isFinite(unitPriceRaw) && unitPriceRaw > 0 ? round2(unitPriceRaw) : null,
      description: String(row.description ?? '').trim(),
    });
  }

  out.sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    const byTime = compareClockTime(a.time, b.time);
    if (byTime !== 0) return byTime;
    return a.id.localeCompare(b.id);
  });

  return out;
}

function extractLegacyLitersFromDescription(description: string): number | null {
  const match = description.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:ลิตร|L(?![A-Za-z0-9]))/i);
  if (!match) return null;
  const parsed = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function classifyLedgerFuelType(fuelType: string, description: string): 'Diesel' | 'Benzine' | null {
  const combined = `${fuelType} ${description}`.trim();
  if (/ไฮดรอลิก|น้ำมันเครื่อง|หล่อลื่น|จาระบี/i.test(combined)) return null;
  if (/เบนซิน|แก๊สโซฮอล์|benzine/i.test(combined)) return 'Benzine';
  if (/ดีเซล|diesel/i.test(combined)) return 'Diesel';
  if (fuelType.trim() === 'น้ำมัน' || /น้ำมัน/i.test(description)) return 'Diesel';
  return null;
}

/**
 * Builds a chronological purchase price-per-liter timeline per fuel type from accounting ledger entries.
 */
export function buildFuelPurchasePriceTimeline(
  ledgerEntries: FaLedgerEntry[],
): FuelPurchasePricePoint[] {
  const ledgerAgg = new Map<string, { date: string; fuelType: 'Diesel' | 'Benzine'; liters: number; amount: number }>();

  for (const entry of ledgerEntries) {
    if (!isFuelEntry(entry) || !entry.date || !(Number(entry.amount) > 0)) continue;
    const meta = parseFuelMeta(entry);
    const liters = meta.liters ?? extractLegacyLitersFromDescription(entry.description);
    if (liters == null || liters <= 0) continue;
    const fuelType = classifyLedgerFuelType(meta.fuelType, entry.description);
    if (!fuelType) continue;
    const key = `${entry.date}|${fuelType}`;
    const prev = ledgerAgg.get(key) || { date: entry.date, fuelType, liters: 0, amount: 0 };
    prev.liters += liters;
    prev.amount += Number(entry.amount) || 0;
    ledgerAgg.set(key, prev);
  }

  const out: FuelPurchasePricePoint[] = [];
  for (const agg of ledgerAgg.values()) {
    if (agg.liters <= 0 || agg.amount <= 0) continue;
    out.push({
      date: agg.date,
      fuelType: agg.fuelType,
      pricePerLiter: round2(agg.amount / agg.liters),
    });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || a.fuelType.localeCompare(b.fuelType));
}

function findLatestPurchasePrice(
  timeline: FuelPurchasePricePoint[],
  date: string,
  fuelType: 'Diesel' | 'Benzine',
): FuelPurchasePricePoint | null {
  let latest: FuelPurchasePricePoint | null = null;
  for (const point of timeline) {
    if (point.fuelType !== fuelType) continue;
    if (point.date <= date) {
      latest = point;
    } else {
      break;
    }
  }
  return latest;
}

/**
 * Turns นายกเบิก and รถสิบล้อ(นายก) records into fuel-sale items with resolved
 * price/liter and amount (manual override -> GoldenMole amount -> latest purchase price).
 */
export function resolveFuelSales(
  records: GoldenMoleFuelRecord[],
  timeline: FuelPurchasePricePoint[],
  overrides: Record<string, FuelSaleOverride> = {},
): FuelSaleItem[] {
  const sales: FuelSaleItem[] = [];

  for (const record of records) {
    const latest = findLatestPurchasePrice(timeline, record.date, record.fuelType);
    const autoPricePerLiter = latest ? latest.pricePerLiter : null;
    const autoReferenceDate = latest ? latest.date : null;

    const ov = overrides[record.id];
    const hasManualPrice = ov?.pricePerLiter != null && Number.isFinite(ov.pricePerLiter) && ov.pricePerLiter >= 0;
    const hasManualAmount = ov?.amount != null && Number.isFinite(ov.amount) && ov.amount >= 0;

    if (hasManualPrice || hasManualAmount) {
      let pricePerLiter: number | null;
      let amount: number;
      if (hasManualPrice && hasManualAmount) {
        pricePerLiter = round2(ov.pricePerLiter!);
        amount = round2(ov.amount!);
      } else if (hasManualPrice) {
        pricePerLiter = round2(ov.pricePerLiter!);
        amount = round2(pricePerLiter * record.liters);
      } else {
        amount = round2(ov.amount!);
        pricePerLiter = record.liters > 0 ? round2(amount / record.liters) : null;
      }
      sales.push({
        record,
        pricePerLiter,
        amount,
        priceSource: 'manual',
        referenceDate: null,
        autoPricePerLiter,
        autoReferenceDate,
      });
      continue;
    }

    if (record.amount > 0 || (record.unitPrice != null && record.unitPrice > 0)) {
      const amount =
        record.amount > 0
          ? round2(record.amount)
          : round2((record.unitPrice || 0) * record.liters);
      const pricePerLiter =
        record.unitPrice != null && record.unitPrice > 0
          ? round2(record.unitPrice)
          : record.liters > 0
            ? round2(amount / record.liters)
            : null;
      sales.push({
        record,
        pricePerLiter,
        amount,
        priceSource: 'goldenmole',
        referenceDate: record.date,
        autoPricePerLiter,
        autoReferenceDate,
      });
      continue;
    }

    if (autoPricePerLiter != null) {
      sales.push({
        record,
        pricePerLiter: autoPricePerLiter,
        amount: round2(autoPricePerLiter * record.liters),
        priceSource: 'auto',
        referenceDate: autoReferenceDate,
        autoPricePerLiter,
        autoReferenceDate,
      });
      continue;
    }

    sales.push({
      record,
      pricePerLiter: null,
      amount: 0,
      priceSource: 'none',
      referenceDate: null,
      autoPricePerLiter: null,
      autoReferenceDate: null,
    });
  }

  return sales;
}

export function summarizeFuelSales(sales: FuelSaleItem[]): FuelSalesSummary {
  let totalLiters = 0;
  let totalAmount = 0;
  let mayorWithdrawCount = 0;
  let mayorWithdrawLiters = 0;
  let mayorWithdrawAmount = 0;
  let mayorTruckCount = 0;
  let mayorTruckLiters = 0;
  let mayorTruckAmount = 0;

  for (const s of sales) {
    totalLiters += s.record.liters;
    totalAmount += s.amount;
    if (s.record.category === 'mayor_withdraw') {
      mayorWithdrawCount += 1;
      mayorWithdrawLiters += s.record.liters;
      mayorWithdrawAmount += s.amount;
    } else if (s.record.category === 'mayor_truck') {
      mayorTruckCount += 1;
      mayorTruckLiters += s.record.liters;
      mayorTruckAmount += s.amount;
    }
  }

  const roundedLiters = round2(totalLiters);
  const roundedAmount = round2(totalAmount);

  return {
    count: sales.length,
    totalLiters: roundedLiters,
    totalAmount: roundedAmount,
    avgPricePerLiter: roundedLiters > 0 && roundedAmount > 0 ? round2(roundedAmount / roundedLiters) : 0,
    mayorWithdrawCount,
    mayorWithdrawLiters: round2(mayorWithdrawLiters),
    mayorWithdrawAmount: round2(mayorWithdrawAmount),
    mayorTruckCount,
    mayorTruckLiters: round2(mayorTruckLiters),
    mayorTruckAmount: round2(mayorTruckAmount),
  };
}

export interface UpsertFuelLedgerPayload {
  id: string;
  date: string;
  description: string;
  categoryId: string;
  entryType: 'expense';
  quantity: number;
  amount: number;
  paidBy: LedgerPaidBy | null;
  source: 'manual';
  sourceId: string;
  createdBy: string;
}

export interface GoldenMoleFuelPurchaseSyncStats {
  monthKey: string;
  stockInRecords: number;
  totalLiters: number;
  unpricedRecords: number;
}

export interface GoldenMoleFuelPurchaseSyncPlan {
  entriesToUpsert: UpsertFuelLedgerPayload[];
  entryIdsToDelete: string[];
  stats: GoldenMoleFuelPurchaseSyncStats;
}

export const GM_FUEL_MIN_UNPRICED_STOCK_IN_LITERS = 50;

export function isGoldenMoleFuelStockInRow(row: GoldenMoleFuelDbRow): boolean {
  if (row.category !== 'Fuel' || row.type !== 'Expense') return false;
  if (String(row.sub_category ?? '').trim() !== FUEL_STOCK_IN_SUB) return false;
  const liters = rowToLiters(row);
  if (liters <= 0) return false;
  const hasPrice = Number(row.amount) > 0 || Number(row.unit_price) > 0;
  if (!hasPrice && liters < GM_FUEL_MIN_UNPRICED_STOCK_IN_LITERS) return false;
  return true;
}

function resolvePriorFuelPaidBy(
  existingLedgerEntries: FaLedgerEntry[],
  monthKey: string,
): LedgerPaidBy | null {
  const priorMonths = new Set<string>();
  for (const entry of existingLedgerEntries) {
    if (!isFuelEntry(entry) || !entry.paidBy) continue;
    const m = entry.date.slice(0, 7);
    if (isMonthKey(m) && m < monthKey) priorMonths.add(m);
  }
  const sortedPrior = [...priorMonths].sort((a, b) => b.localeCompare(a));
  for (const m of sortedPrior) {
    const assigned = new Set<LedgerPaidBy>();
    for (const entry of existingLedgerEntries) {
      if (!isFuelEntry(entry) || !entry.date.startsWith(m) || !entry.paidBy) continue;
      assigned.add(entry.paidBy);
    }
    if (assigned.size === 1) return [...assigned][0];
  }
  return null;
}

/**
 * Plans idempotent sync of GoldenMole main-tank `StockIn` fuel deliveries into FlowAccount
 * `fa_ledger_entries` (`cat-fuel`) for months >= 2026-11.
 * - Never touches months < 2026-11.
 * - Preserves accountant-edited vendor, amount, paidBy, and payer even in force mode when
 *   main-web StockIn has amount = 0.
 * - Avoids duplicating manual fuel bills that already match (date, liters, fuelType).
 * - Never deletes stale synced entries once a real invoice amount (> 0) has been entered.
 */
export function buildGoldenMoleFuelPurchaseSyncPlan(input: {
  monthKey: string;
  transactions: GoldenMoleFuelDbRow[];
  existingLedgerEntries: FaLedgerEntry[];
  mode?: GoldenMoleSyncMode;
}): GoldenMoleFuelPurchaseSyncPlan {
  const { monthKey } = input;
  const mode: GoldenMoleSyncMode = input.mode || 'auto';

  if (!canSyncGoldenMoleFuelPurchasesMonth(monthKey)) {
    return {
      entriesToUpsert: [],
      entryIdsToDelete: [],
      stats: {
        monthKey,
        stockInRecords: 0,
        totalLiters: 0,
        unpricedRecords: 0,
      },
    };
  }

  const stockInRows = input.transactions
    .filter((row) => isGoldenMoleFuelStockInRow(row) && normalizeDate(row.date).startsWith(monthKey))
    .sort((a, b) => normalizeDate(a.date).localeCompare(normalizeDate(b.date)) || a.id.localeCompare(b.id));

  const existingById = new Map<string, FaLedgerEntry>();
  const manualMonthEntries: FaLedgerEntry[] = [];
  for (const entry of input.existingLedgerEntries) {
    existingById.set(entry.id, entry);
    if (
      isFuelEntry(entry) &&
      entry.date.startsWith(monthKey) &&
      !isGoldenMoleFuelLedgerId(entry.id)
    ) {
      manualMonthEntries.push(entry);
    }
  }

  const defaultPaidBy = resolvePriorFuelPaidBy(input.existingLedgerEntries, monthKey);

  const entriesToUpsert: UpsertFuelLedgerPayload[] = [];
  const activeSyncedIds = new Set<string>();
  let totalLiters = 0;
  let unpricedRecords = 0;

  for (const row of stockInRows) {
    const date = normalizeDate(row.date);
    const liters = rowToLiters(row);
    const fuelTypeLabel = row.fuel_type === 'Benzine' ? 'เบนซิน' : 'ดีเซล';
    const rawAmount = Number(row.amount) || 0;
    const rawUnitPrice = Number(row.unit_price) || 0;
    const gmAmount =
      rawAmount > 0
        ? round2(rawAmount)
        : rawUnitPrice > 0 && liters > 0
          ? round2(rawUnitPrice * liters)
          : 0;

    totalLiters += liters;
    const targetId = `${GM_FUEL_LEDGER_ID_PREFIX}${row.id}`;
    activeSyncedIds.add(targetId);

    const existing = existingById.get(targetId);

    // Avoid duplicating an existing manual fuel bill with identical date, liters, and fuel type
    if (!existing) {
      const duplicateManual = manualMonthEntries.some((m) => {
        if (m.date !== date) return false;
        const mMeta = parseFuelMeta(m);
        if (mMeta.liters == null || Math.abs(mMeta.liters - liters) > 0.01) return false;
        const mType = classifyLedgerFuelType(mMeta.fuelType, m.description);
        const rowType = row.fuel_type === 'Benzine' ? 'Benzine' : 'Diesel';
        return mType === rowType;
      });
      if (duplicateManual) {
        continue;
      }
    }

    if (existing) {
      const existingMeta = parseFuelMeta(existing);
      const userEditedVendor =
        Boolean(existingMeta.vendor) && existingMeta.vendor !== GM_FUEL_DEFAULT_VENDOR;
      const userEditedAmount = Number(existing.amount) > 0;
      const userEdited = userEditedVendor || userEditedAmount;

      if (mode === 'auto' && userEdited) {
        if (Number(existing.amount) <= 0) unpricedRecords += 1;
        continue;
      }

      const nextVendor = userEditedVendor ? existingMeta.vendor : GM_FUEL_DEFAULT_VENDOR;
      const nextFuelType = userEdited ? existingMeta.fuelType || fuelTypeLabel : fuelTypeLabel;
      const nextLiters = userEdited && existingMeta.liters ? existingMeta.liters : liters;
      const nextAmount =
        gmAmount > 0 && (mode === 'force' || !userEditedAmount)
          ? gmAmount
          : userEditedAmount
            ? round2(Number(existing.amount))
            : gmAmount;
      const nextPaidBy = existing.paidBy ?? defaultPaidBy;
      const existingPayer = parseManualPayerFromSourceId(existing.sourceId);
      const meta = { vendor: nextVendor, fuelType: nextFuelType, liters: nextLiters };
      const nextSourceId = applyPayerToSourceId(encodeFuelMeta(meta), existingPayer) || encodeFuelMeta(meta);
      const nextDescription = formatFuelDescription(meta);

      if (nextAmount <= 0) unpricedRecords += 1;

      const unchanged =
        existing.date === date &&
        existing.description.trim() === nextDescription.trim() &&
        existing.categoryId === FUEL_CATEGORY_ID &&
        existing.entryType === 'expense' &&
        round2(existing.quantity) === round2(nextLiters) &&
        round2(existing.amount) === round2(nextAmount) &&
        (existing.paidBy ?? null) === (nextPaidBy ?? null) &&
        (existing.sourceId || '').trim() === nextSourceId.trim();

      if (!unchanged) {
        entriesToUpsert.push({
          id: targetId,
          date,
          description: nextDescription,
          categoryId: FUEL_CATEGORY_ID,
          entryType: 'expense',
          quantity: nextLiters,
          amount: nextAmount,
          paidBy: nextPaidBy,
          source: 'manual',
          sourceId: nextSourceId,
          createdBy: existing.createdBy || 'goldenmole',
        });
      }
      continue;
    }

    if (gmAmount <= 0) unpricedRecords += 1;
    const meta = { vendor: GM_FUEL_DEFAULT_VENDOR, fuelType: fuelTypeLabel, liters };
    entriesToUpsert.push({
      id: targetId,
      date,
      description: formatFuelDescription(meta),
      categoryId: FUEL_CATEGORY_ID,
      entryType: 'expense',
      quantity: liters,
      amount: gmAmount,
      paidBy: defaultPaidBy,
      source: 'manual',
      sourceId: encodeFuelMeta(meta),
      createdBy: 'goldenmole',
    });
  }

  // Delete stale unpriced GM fuel entries removed from main web (never delete priced bills!)
  const entryIdsToDelete: string[] = [];
  for (const entry of input.existingLedgerEntries) {
    if (!isGoldenMoleFuelLedgerId(entry.id)) continue;
    if (!isFuelEntry(entry) || !entry.date.startsWith(monthKey)) continue;
    if (activeSyncedIds.has(entry.id)) continue;
    if (Number(entry.amount) > 0) continue;
    entryIdsToDelete.push(entry.id);
  }

  return {
    entriesToUpsert,
    entryIdsToDelete,
    stats: {
      monthKey,
      stockInRecords: stockInRows.length,
      totalLiters: round2(totalLiters),
      unpricedRecords,
    },
  };
}

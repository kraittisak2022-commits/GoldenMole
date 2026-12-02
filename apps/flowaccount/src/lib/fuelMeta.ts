import type { FaLedgerEntry } from '../types';
import { formatLedgerEntryDescription, type LedgerPayerResolveContext } from './ledgerPayer';

export const FUEL_CATEGORY_ID = 'cat-fuel';
const FUEL_PREFIX = 'fuel:';

export interface FuelMeta {
  vendor: string;
  fuelType: string;
  /** Null when volume in liters was not recorded (e.g. lump-sum pump fill). */
  liters: number | null;
}

export function encodeFuelMeta(meta: FuelMeta): string {
  return `${FUEL_PREFIX}${JSON.stringify({
    vendor: meta.vendor.trim(),
    fuelType: meta.fuelType.trim(),
    liters: meta.liters != null && Number(meta.liters) > 0 ? Number(meta.liters) : null,
  })}`;
}

export function parseFuelMeta(
  entry: Pick<FaLedgerEntry, 'description' | 'quantity' | 'sourceId'> &
    Partial<Pick<FaLedgerEntry, 'id' | 'source'>>,
  payerContext?: LedgerPayerResolveContext,
): FuelMeta {
  const displayDescription =
    entry.source === 'reimbursement'
      ? formatLedgerEntryDescription(
          {
            id: entry.id || '',
            source: entry.source,
            sourceId: entry.sourceId ?? null,
            description: entry.description,
          },
          payerContext,
        )
      : (entry.description || '').trim();

  if (entry.sourceId && entry.sourceId.startsWith(FUEL_PREFIX)) {
    try {
      const parsed = JSON.parse(entry.sourceId.slice(FUEL_PREFIX.length)) as Partial<FuelMeta>;
      const liters = parsed.liters != null && Number(parsed.liters) > 0 ? Number(parsed.liters) : null;
      return {
        vendor: String(parsed.vendor || displayDescription || '').trim(),
        fuelType: String(parsed.fuelType || 'น้ำมัน').trim(),
        liters,
      };
    } catch {
      // Fall back below
    }
  }
  return {
    vendor: displayDescription,
    fuelType: 'น้ำมัน',
    liters: entry.quantity > 1 ? entry.quantity : null,
  };
}

export function formatFuelDescription(meta: FuelMeta): string {
  const vendor = meta.vendor.trim();
  const fuelType = meta.fuelType.trim();
  if (!fuelType) return vendor;
  if (vendor.includes(fuelType)) return vendor;
  return `${vendor} (${fuelType})`;
}

export function isFuelEntry(entry: Pick<FaLedgerEntry, 'categoryId' | 'entryType'>): boolean {
  return entry.entryType === 'expense' && entry.categoryId === FUEL_CATEGORY_ID;
}

export interface FuelSummary {
  count: number;
  totalLiters: number;
  totalAmount: number;
  avgPricePerLiter: number;
}

export function summarizeFuelEntries(entries: FaLedgerEntry[]): FuelSummary {
  const fuelRows = entries.filter(isFuelEntry);
  let totalLiters = 0;
  let totalAmount = 0;
  let pricedLiters = 0;
  let pricedAmount = 0;
  for (const row of fuelRows) {
    const meta = parseFuelMeta(row);
    const amt = Number(row.amount) || 0;
    if (meta.liters != null && meta.liters > 0) {
      totalLiters += meta.liters;
      if (amt > 0) {
        pricedLiters += meta.liters;
        pricedAmount += amt;
      }
    }
    totalAmount += amt;
  }
  return {
    count: fuelRows.length,
    totalLiters: round2(totalLiters),
    totalAmount: round2(totalAmount),
    avgPricePerLiter: pricedLiters > 0 ? round2(pricedAmount / pricedLiters) : 0,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

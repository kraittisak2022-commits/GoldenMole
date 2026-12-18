import { loadQuantity, type Load } from '../calc/trips';
import type { BadgeTone } from '../components/ui/Badge';
import type { WizardState } from '../pages/new-order/wizardState';
import { defaultPaidNow, driverFeeKey } from '../pages/new-order/wizardState';
import type { Customer, Order, OrderItem, Quotation, TruckSize } from '../types';
import { digitsOnly, shiftIsoDate, toIsoDate } from './format';

export type QuotationFilter = 'all' | 'open' | 'approved' | 'ordered' | 'expired' | 'cancelled';

export const QUOTATION_FILTERS: { id: QuotationFilter; label: string }[] = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'open', label: 'เปิดอยู่' },
  { id: 'approved', label: 'อนุมัติแล้ว' },
  { id: 'ordered', label: 'เปิดออเดอร์แล้ว' },
  { id: 'expired', label: 'หมดอายุ' },
  { id: 'cancelled', label: 'ยกเลิก' },
];

export function defaultValidUntil(quotationDate?: string | null, days = 30): string {
  return shiftIsoDate(quotationDate || toIsoDate(), days);
}

export function isQuotationExpired(q: Pick<Quotation, 'validUntil' | 'status'>, today = toIsoDate()): boolean {
  if (q.status === 'ordered' || q.status === 'cancelled' || !q.validUntil) return false;
  return q.validUntil < today;
}

export function quotationBadge(
  q: Pick<Quotation, 'status' | 'validUntil'>,
  today = toIsoDate(),
): { tone: BadgeTone; label: string } {
  if (q.status === 'cancelled') return { tone: 'danger', label: 'ยกเลิก' };
  if (q.status === 'ordered') return { tone: 'success', label: 'เปิดออเดอร์แล้ว' };
  if (isQuotationExpired(q, today)) return { tone: 'warning', label: 'หมดอายุ' };
  if (q.status === 'approved') return { tone: 'info', label: 'อนุมัติแล้ว' };
  return { tone: 'neutral', label: 'เปิดอยู่' };
}

export function matchesQuotationFilter(
  q: Pick<Quotation, 'status' | 'validUntil'>,
  f: QuotationFilter,
  today = toIsoDate(),
): boolean {
  if (f === 'cancelled') return q.status === 'cancelled';
  if (q.status === 'cancelled') return f === 'all';
  switch (f) {
    case 'open':
      return q.status === 'open' && !isQuotationExpired(q, today);
    case 'approved':
      return q.status === 'approved' && !isQuotationExpired(q, today);
    case 'ordered':
      return q.status === 'ordered';
    case 'expired':
      return isQuotationExpired(q, today);
    default:
      return true;
  }
}

export function matchesQuotationSearch(
  q: Pick<Quotation, 'quotationNo' | 'customer' | 'customerAliases' | 'items'>,
  query: string,
): boolean {
  const s = query.trim().toLowerCase();
  if (!s) return true;
  const digits = digitsOnly(s);
  return (
    q.customer.name.toLowerCase().includes(s) ||
    (q.customerAliases ?? []).some((a) => a.toLowerCase().includes(s)) ||
    q.quotationNo.toLowerCase().includes(s) ||
    q.items.some((it) => it.name.toLowerCase().includes(s)) ||
    (digits.length >= 3 && digitsOnly(q.customer.phone).includes(digits))
  );
}

/**
 * Reconstructs per-product loads from flat items.
 * When `preserveBulkZeroTrips` is true (an order/quotation saved with `trips === 0` in lump-sum mode),
 * keeps direct cubic quantities (`perTrip: 0, trips: 0, quantity`) instead of splitting into truck trips.
 */
export function deriveLoadsFromItems(
  items: Pick<OrderItem, 'productId' | 'quantity'>[],
  truckSize: TruckSize | null,
  preserveBulkZeroTrips = false,
): Record<string, Load> {
  const totals = new Map<string, number>();
  for (const it of items) {
    if (!it.productId || !(it.quantity > 0)) continue;
    totals.set(it.productId, Math.round(((totals.get(it.productId) ?? 0) + it.quantity) * 10) / 10);
  }
  const cap = truckSize === 3 ? 3 : 5;
  const out: Record<string, Load> = {};
  for (const [productId, qty] of totals) {
    if (preserveBulkZeroTrips) {
      out[productId] = { perTrip: 0, trips: 0, quantity: qty };
      continue;
    }
    const trips = Math.max(1, Math.ceil(qty / cap));
    const perTrip = Math.round((qty / trips) * 100) / 100;
    out[productId] = { perTrip, trips };
  }
  return out;
}

function customerFromDoc(
  doc: Pick<Quotation, 'customerId' | 'customer' | 'customerAliases' | 'zoneId' | 'pinLat' | 'pinLng' | 'paymentMethod' | 'createdAt'>,
): Customer {
  return {
    id: doc.customerId,
    name: doc.customer.name,
    aliases: doc.customerAliases ?? [],
    phone: doc.customer.phone,
    address: doc.customer.address,
    zoneId: doc.zoneId,
    taxId: doc.customer.taxId,
    lat: doc.pinLat,
    lng: doc.pinLng,
    isCredit: doc.paymentMethod === 'credit',
    note: '',
    createdAt: doc.createdAt,
  };
}

function unitDiscountsOf(items: OrderItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const it of items) {
    if (it.productId && (it.discountPerUnit ?? 0) > 0) {
      out[it.productId] = it.discountPerUnit!;
    }
  }
  return out;
}

function pullCommonFields(
  doc: Pick<
    Quotation,
    | 'source'
    | 'customerId'
    | 'customer'
    | 'customerAliases'
    | 'fulfillment'
    | 'deliveryAddress'
    | 'pinLat'
    | 'pinLng'
    | 'zoneId'
    | 'roadDistanceKm'
    | 'truckSize'
    | 'trips'
    | 'driverId'
    | 'driverWage'
    | 'driverWageManual'
    | 'feePerCubic'
    | 'feePerTrip'
    | 'remoteSurcharge'
    | 'deliveryDiscount'
    | 'discountType'
    | 'discountValue'
    | 'paymentMethod'
    | 'note'
    | 'createdAt'
    | 'items'
  >,
  loads: Record<string, Load>,
): Partial<WizardState> {
  const delivery = doc.fulfillment === 'delivery';
  const truckSize: TruckSize = doc.truckSize ?? 5;
  const manualDriverFee =
    delivery && doc.driverWageManual
      ? {
          perTrip: doc.trips > 0 ? Math.round((doc.driverWage / doc.trips) * 100) / 100 : doc.driverWage,
          key: driverFeeKey({ zoneId: doc.zoneId, truckSize }),
        }
      : null;

  return {
    source: doc.source,
    customer: customerFromDoc(doc),
    loads,
    fulfillment: doc.fulfillment,
    deliveryAddress: delivery ? doc.deliveryAddress : '',
    pin: delivery && doc.pinLat != null && doc.pinLng != null ? { lat: doc.pinLat, lng: doc.pinLng } : null,
    zoneId: delivery ? doc.zoneId : null,
    tambonMethod: delivery && doc.zoneId ? 'manual' : null,
    roadDistanceKm: delivery ? doc.roadDistanceKm : null,
    roadDistanceByRoad: delivery && doc.roadDistanceKm != null,
    truckSize,
    truckTouched: delivery && doc.truckSize != null,
    trips: delivery ? doc.trips : 0,
    feePerCubic: delivery ? doc.feePerCubic : 0,
    feePerTrip: delivery ? doc.feePerTrip : 0,
    feeTouched: true,
    remoteSurcharge: delivery ? doc.remoteSurcharge : 0,
    deliveryDiscount: delivery ? doc.deliveryDiscount : 0,
    driverId: delivery ? doc.driverId : null,
    driverTruckSize: delivery && doc.driverId ? truckSize : null,
    driverConfirmed: false,
    driverFeeEdit: manualDriverFee,
    unitDiscounts: unitDiscountsOf(doc.items),
    discountType: doc.discountType,
    discountValue: doc.discountValue,
    paymentMethod: doc.paymentMethod,
    paidNow: doc.paymentMethod ? defaultPaidNow(doc.paymentMethod) : false,
    note: doc.note,
  };
}

/** Copies fields from a quotation into wizard state. Always sets feeTouched=true so StepDelivery preserves quoted fees. */
export function pullFieldsFromQuotation(q: Quotation): Partial<WizardState> {
  const hasSavedLoads = q.loads && Object.values(q.loads).some((l) => loadQuantity(l) > 0);
  const preserveBulk = q.fulfillment === 'delivery' && q.trips === 0;
  const loads = hasSavedLoads ? { ...q.loads } : deriveLoadsFromItems(q.items, q.truckSize, preserveBulk);
  return pullCommonFields(q, loads);
}

/** Copies fields from an order into wizard state. Always sets feeTouched=true so StepDelivery preserves quoted fees. */
export function pullFieldsFromOrder(o: Order): Partial<WizardState> {
  const preserveBulk = o.fulfillment === 'delivery' && o.trips === 0;
  const loads = deriveLoadsFromItems(o.items, o.truckSize, preserveBulk);
  return pullCommonFields(o, loads);
}

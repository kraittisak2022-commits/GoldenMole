import { lineAmount, unitPriceFor } from '../../calc/pricing';
import { loadQuantity, totalTrips, truckFits, truckForLoads, type Load } from '../../calc/trips';
import type { OrderDraft } from '../../data/orders';
import type { Customer, DiscountType, Fulfillment, OrderItem, OrderSource, PaymentMethod, Product, TruckSize } from '../../types';

export interface WizardState {
  source: OrderSource | null;
  /** YYYY-MM-DD; '' means today. */
  orderDate: string;
  customer: Customer | null;
  loads: Record<string, Load>;
  fulfillment: Fulfillment | null;
  deliveryAddress: string;
  pin: { lat: number; lng: number } | null;
  zoneId: string | null;
  tambonMethod: 'exact' | 'nearest' | 'manual' | null;
  outsideDistrict: boolean;
  roadDistanceKm: number | null;
  /** roadDistanceKm is the driving distance from the main road; false = still the straight-line estimate. */
  roadDistanceByRoad: boolean;
  roadLabel: string;
  truckSize: TruckSize;
  truckTouched: boolean;
  trips: number;
  /** Tambon delivery fee per คิว ordered. */
  feePerCubic: number;
  /** Distance surcharge per trip. */
  feePerTrip: number;
  /** Either fee was typed in, so the suggestion no longer overwrites them. */
  feeTouched: boolean;
  remoteSurcharge: number;
  /** ส่วนลดค่าส่ง in baht. */
  deliveryDiscount: number;
  driverId: string | null;
  driverTruckSize: TruckSize | null;
  driverConfirmed: boolean;
  /** Driver pay per trip typed in by the admin, for the tambon + truck size it was typed for ([driverFeeKey]). */
  driverFeeEdit: { perTrip: number; key: string } | null;
  /** ส่วนลดบาทต่อคิว by product id. */
  unitDiscounts: Record<string, number>;
  discountType: DiscountType;
  discountValue: number;
  paymentMethod: PaymentMethod | null;
  paidNow: boolean;
  note: string;
  quotationId: string | null;
  quotationNo: string | null;
  /** Unit price overrides (e.g. pulled from a quotation or order) keyed by product id. */
  priceOverrides: Record<string, number>;
  /** Extra / non-catalog items (e.g. items without productId) pulled from a quotation or order. */
  extraItems: OrderItem[];
}

/** sessionStorage key of the in-progress wizard. */
export const DRAFT_KEY = 'stone_sand_new_order_v7';

/**
 * มารับเอง / จัดส่ง is chosen before the products so they show the right price. The delivery details
 * need the loads and the customer, so they get their own step after both.
 */
export const ALL_STEPS = [
  { key: 'source', label: 'ประเภท' },
  { key: 'fulfillment', label: 'รับสินค้า' },
  { key: 'products', label: 'สินค้า' },
  { key: 'customer', label: 'ลูกค้า' },
  { key: 'delivery', label: 'จัดส่ง' },
  { key: 'summary', label: 'สรุป' },
  { key: 'confirm', label: 'ยืนยัน' },
] as const;

export type WizardStep = (typeof ALL_STEPS)[number];
export type StepKey = WizardStep['key'];

/** Pickup orders skip the delivery step. Steps before it keep their index either way. */
export function wizardSteps(fulfillment: Fulfillment | null): readonly WizardStep[] {
  return fulfillment === 'pickup' ? ALL_STEPS.filter((s) => s.key !== 'delivery') : ALL_STEPS;
}

export const stepIndex = (key: StepKey, fulfillment: Fulfillment | null): number =>
  wizardSteps(fulfillment).findIndex((s) => s.key === key);

export const initialWizardState: WizardState = {
  source: null,
  orderDate: '',
  customer: null,
  loads: {},
  fulfillment: null,
  deliveryAddress: '',
  pin: null,
  zoneId: null,
  tambonMethod: null,
  outsideDistrict: false,
  roadDistanceKm: null,
  roadDistanceByRoad: false,
  roadLabel: '',
  truckSize: 5,
  truckTouched: false,
  trips: 0,
  feePerCubic: 0,
  feePerTrip: 0,
  feeTouched: false,
  remoteSurcharge: 0,
  deliveryDiscount: 0,
  driverId: null,
  driverTruckSize: null,
  driverConfirmed: false,
  driverFeeEdit: null,
  unitDiscounts: {},
  discountType: 'baht',
  discountValue: 0,
  paymentMethod: null,
  paidNow: false,
  note: '',
  quotationId: null,
  quotationNo: null,
  priceOverrides: {},
  extraItems: [],
};

export function buildItems(
  products: Product[],
  quantities: Record<string, number>,
  unitDiscounts: Record<string, number> = {},
  fulfillment: Fulfillment | null = null,
  priceOverrides: Record<string, number> = {},
  extraItems: OrderItem[] = [],
): OrderItem[] {
  const catalogItems = products
    .filter((p) => (quantities[p.id] || 0) > 0)
    .map((p) => {
      const unitPrice = priceOverrides[p.id] ?? unitPriceFor(p, fulfillment);
      return {
        productId: p.id,
        name: p.name,
        unit: p.unit,
        unitPrice,
        quantity: quantities[p.id],
        amount: lineAmount(unitPrice, quantities[p.id]),
        discountPerUnit: Math.min(Math.max(0, unitDiscounts[p.id] || 0), unitPrice),
      };
    });
  const extras = extraItems
    .filter((it) => it.quantity > 0)
    .map((it) => ({
      ...it,
      amount: lineAmount(it.unitPrice, it.quantity),
      discountPerUnit: Math.min(Math.max(0, it.discountPerUnit || 0), Math.max(0, it.unitPrice)),
    }));
  return [...catalogItems, ...extras];
}

export function totalQuantity(quantities: Record<string, number>): number {
  return Object.values(quantities).reduce((s, q) => s + (q > 0 ? q : 0), 0);
}

export function quantitiesOf(loads: Record<string, Load>): Record<string, number> {
  return Object.fromEntries(Object.entries(loads).map(([id, l]) => [id, loadQuantity(l)]));
}

/** True when products have cubic quantity entered directly (ซื้อขายแบบเหมา) with zero truck trips. */
export function isBulkOrder(s: Pick<WizardState, 'loads' | 'extraItems'>): boolean {
  const hasProducts =
    totalQuantity(quantitiesOf(s.loads)) > 0 || (s.extraItems?.some((it) => it.quantity > 0) ?? false);
  return hasProducts && totalTrips(Object.values(s.loads)) === 0;
}

/**
 * Keeps the delivery step in line with the products step: trips are the trips entered per product,
 * and the truck (and selected driver's truck) must carry the largest คิวต่อเที่ยว.
 */
export function withDeliveryPlan(s: WizardState): WizardState {
  const loads = Object.values(s.loads);
  const trips = totalTrips(loads);
  const keepTruck = s.truckTouched && truckFits(s.truckSize, loads);
  const truckSize = keepTruck ? s.truckSize : truckForLoads(loads);
  const dropDriver = !!s.driverId && s.driverTruckSize != null && !truckFits(s.driverTruckSize, loads);

  if (trips === s.trips && truckSize === s.truckSize && keepTruck === s.truckTouched && !dropDriver) return s;
  return {
    ...s,
    trips,
    truckSize,
    truckTouched: keepTruck,
    ...(dropDriver ? { driverId: null, driverTruckSize: null, driverConfirmed: false } : {}),
  };
}

/** Error message for the step, or '' when the step is complete. */
export function validateStep(step: number, s: WizardState): string {
  switch (wizardSteps(s.fulfillment)[step]?.key) {
    case 'source':
      return s.source ? '' : 'เลือกประเภทออเดอร์';
    case 'fulfillment':
      return s.fulfillment ? '' : 'เลือกว่ามารับเองหรือจัดส่ง';
    case 'products':
      return totalQuantity(quantitiesOf(s.loads)) > 0 || (s.extraItems?.some((it) => it.quantity > 0) ?? false)
        ? ''
        : 'เลือกสินค้าอย่างน้อย 1 รายการ';
    case 'customer':
      return s.customer ? '' : 'เลือกหรือเพิ่มลูกค้าก่อน';
    case 'delivery':
      if (!s.pin && !s.deliveryAddress.trim()) return 'ปักหมุดหรือใส่ที่อยู่จัดส่ง';
      if (!s.zoneId) return 'เลือกตำบลที่จัดส่ง';
      if (!isBulkOrder(s) && !s.driverId) return 'เลือกคนขับ';
      if (s.driverId && !s.driverConfirmed) return 'ยืนยันว่ารถเข้าหน้างานได้และมีคิวว่าง';
      return '';
    case 'summary':
      return s.paymentMethod ? '' : 'เลือกวิธีชำระเงิน';
    default:
      return '';
  }
}

export const driverFeeKey = (s: Pick<WizardState, 'zoneId' | 'truckSize'>): string => `${s.zoneId ?? ''}|${s.truckSize}`;

/** The driver pay per trip the admin typed in, while the tambon and truck size are still the ones it was typed for. */
export function editedDriverFee(s: Pick<WizardState, 'zoneId' | 'truckSize' | 'driverFeeEdit'>): number | null {
  return s.driverFeeEdit && s.driverFeeEdit.key === driverFeeKey(s) ? s.driverFeeEdit.perTrip : null;
}

export function defaultPaidNow(method: PaymentMethod): boolean {
  return method === 'cash' || method === 'transfer';
}

export function toDraft(s: WizardState, products: Product[], driverFeePerTrip: number): OrderDraft {
  if (!s.source || !s.customer || !s.fulfillment || !s.paymentMethod) throw new Error('ข้อมูลออเดอร์ยังไม่ครบ');
  const delivery = s.fulfillment === 'delivery';
  const hasTrips = s.trips > 0;
  const manualFee = editedDriverFee(s);
  return {
    source: s.source,
    orderDate: s.orderDate || null,
    customer: s.customer,
    items: buildItems(products, quantitiesOf(s.loads), s.unitDiscounts, s.fulfillment, s.priceOverrides, s.extraItems),
    fulfillment: s.fulfillment,
    deliveryAddress: s.deliveryAddress,
    pinLat: s.pin?.lat ?? null,
    pinLng: s.pin?.lng ?? null,
    zoneId: s.zoneId,
    roadDistanceKm: s.roadDistanceKm,
    truckSize: delivery ? (hasTrips || s.driverId ? s.truckSize : null) : null,
    trips: delivery ? s.trips : 0,
    driverId: delivery ? s.driverId : null,
    feePerCubic: s.feePerCubic,
    feePerTrip: delivery && hasTrips ? s.feePerTrip : 0,
    remoteSurcharge: s.remoteSurcharge,
    deliveryDiscount: delivery ? s.deliveryDiscount : 0,
    discountType: s.discountType,
    discountValue: s.discountValue,
    paymentMethod: s.paymentMethod,
    paidNow: s.paymentMethod === 'credit' ? false : s.paidNow,
    driverWage: delivery && s.driverId ? (hasTrips ? driverFeePerTrip * s.trips : (manualFee ?? 0)) : 0,
    driverWageManual: delivery && !!s.driverId && manualFee != null,
    note: s.note,
    quotationId: s.quotationId,
  };
}

import { lineAmount, unitPriceFor } from '../../calc/pricing';
import type { Load } from '../../calc/trips';
import type { QuotationDraft } from '../../data/quotations';
import { toIsoDate } from '../../lib/format';
import { defaultValidUntil, pullFieldsFromOrder, pullFieldsFromQuotation } from '../../lib/quotationLink';
import type { Customer, Fulfillment, Order, OrderItem, OrderSource, Product, Quotation } from '../../types';
import {
  editedDriverFee,
  initialWizardState,
  quantitiesOf,
  stepIndex,
  totalQuantity,
  withDeliveryPlan,
  wizardSteps,
  type StepKey,
  type WizardState,
  type WizardStep,
} from '../new-order/wizardState';

/** sessionStorage key of the in-progress quotation wizard. */
export const QUOTE_DRAFT_KEY = 'stone_sand_new_quotation_v1';

export interface QuotationWizardState extends WizardState {
  validUntil: string;
  priceOverrides: Record<string, number>;
  extraItems: OrderItem[];
  fromOrderId: string | null;
  fromOrderNo: string | null;
  linkOrderOnSave: boolean;
}

export const initialQuotationWizardState: QuotationWizardState = {
  ...initialWizardState,
  validUntil: defaultValidUntil('', 30),
  priceOverrides: {},
  extraItems: [],
  fromOrderId: null,
  fromOrderNo: null,
  linkOrderOnSave: false,
};

export function quotationSteps(fulfillment: Fulfillment | null): readonly WizardStep[] {
  return wizardSteps(fulfillment);
}

export const quotationStepIndex = (key: StepKey, fulfillment: Fulfillment | null): number =>
  stepIndex(key, fulfillment);

export function withQuotationDeliveryPlan(s: QuotationWizardState): QuotationWizardState {
  return withDeliveryPlan(s) as QuotationWizardState;
}

/** Error message for the quotation step, or '' when the step is complete. */
export function validateQuotationStep(step: number, state: QuotationWizardState): string {
  switch (quotationSteps(state.fulfillment)[step]?.key) {
    case 'source': {
      if (!state.source) return 'เลือกประเภทใบเสนอราคา';
      const issueDate = state.orderDate || toIsoDate();
      if (state.validUntil && state.validUntil < issueDate) {
        return 'วันยืนราคาต้องไม่ก่อนวันที่ออกใบเสนอราคา';
      }
      return '';
    }
    case 'fulfillment':
      return state.fulfillment ? '' : 'เลือกว่ามารับเองหรือจัดส่ง';
    case 'products':
      return totalQuantity(quantitiesOf(state.loads)) > 0 || state.extraItems.length > 0
        ? ''
        : 'เลือกสินค้าอย่างน้อย 1 รายการ';
    case 'customer':
      return state.customer ? '' : 'เลือกหรือเพิ่มลูกค้าก่อน';
    case 'delivery':
      if (!state.pin && !state.deliveryAddress.trim()) return 'ปักหมุดหรือใส่ที่อยู่จัดส่ง';
      if (!state.zoneId) return 'เลือกตำบลที่จัดส่ง';
      return '';
    case 'summary':
      return '';
    default:
      return '';
  }
}

export function buildQuotationItems(
  products: Product[],
  quantities: Record<string, number>,
  unitDiscounts: Record<string, number> = {},
  fulfillment: Fulfillment | null = null,
  priceOverrides: Record<string, number> = {},
  extraItems: OrderItem[] = [],
): OrderItem[] {
  const catalogItems: OrderItem[] = products
    .filter((p) => (quantities[p.id] || 0) > 0)
    .map((p) => {
      const unitPrice = priceOverrides[p.id] != null ? priceOverrides[p.id] : unitPriceFor(p, fulfillment);
      const quantity = quantities[p.id];
      return {
        productId: p.id,
        name: p.name,
        unit: p.unit,
        unitPrice,
        quantity,
        amount: lineAmount(unitPrice, quantity),
        discountPerUnit: Math.min(Math.max(0, unitDiscounts[p.id] || 0), unitPrice),
      };
    });

  const extra = extraItems
    .filter((it) => it.quantity > 0)
    .map((it) => ({
      ...it,
      amount: lineAmount(it.unitPrice, it.quantity),
      discountPerUnit: Math.min(Math.max(0, it.discountPerUnit || 0), it.unitPrice),
    }));

  return [...catalogItems, ...extra];
}

export function toQuotationDraft(
  state: QuotationWizardState,
  products: Product[],
  driverFeePerTrip: number,
): QuotationDraft {
  if (!state.source || !state.customer || !state.fulfillment) {
    throw new Error('ข้อมูลใบเสนอราคายังไม่ครบ');
  }
  const delivery = state.fulfillment === 'delivery';
  const hasTrips = state.trips > 0;
  const manualFee = editedDriverFee(state);
  return {
    source: state.source,
    quotationDate: state.orderDate || null,
    validUntil: state.validUntil || null,
    customer: state.customer,
    items: buildQuotationItems(
      products,
      quantitiesOf(state.loads),
      state.unitDiscounts,
      state.fulfillment,
      state.priceOverrides,
      state.extraItems,
    ),
    loads: state.loads,
    fulfillment: state.fulfillment,
    deliveryAddress: delivery ? state.deliveryAddress : '',
    pinLat: delivery ? (state.pin?.lat ?? null) : null,
    pinLng: delivery ? (state.pin?.lng ?? null) : null,
    zoneId: delivery ? state.zoneId : null,
    roadDistanceKm: delivery ? state.roadDistanceKm : null,
    truckSize: delivery ? (hasTrips || state.driverId ? state.truckSize : null) : null,
    trips: delivery ? state.trips : 0,
    driverId: delivery ? state.driverId : null,
    driverWage: delivery && state.driverId ? (hasTrips ? driverFeePerTrip * state.trips : (manualFee ?? 0)) : 0,
    driverWageManual: delivery && !!state.driverId && manualFee != null,
    feePerCubic: delivery ? state.feePerCubic : 0,
    feePerTrip: delivery && hasTrips ? state.feePerTrip : 0,
    remoteSurcharge: delivery ? state.remoteSurcharge : 0,
    deliveryDiscount: delivery ? state.deliveryDiscount : 0,
    discountType: state.discountType,
    discountValue: state.discountValue,
    paymentMethod: state.paymentMethod,
    note: state.note,
    linkOrderId: state.linkOrderOnSave ? state.fromOrderId : null,
  };
}

export interface PullQuotationOptions {
  products: Product[];
  liveCustomer?: Customer | null;
  lockedSource?: OrderSource | null;
  linkOrder?: boolean;
}

function extractItemOverrides(
  items: OrderItem[],
  products: Product[],
  fulfillment: Fulfillment,
  loads: Record<string, Load>,
  unitDiscounts: Record<string, number>,
): {
  priceOverrides: Record<string, number>;
  extraItems: OrderItem[];
  loads: Record<string, Load>;
  unitDiscounts: Record<string, number>;
} {
  const productById = new Map(products.map((p) => [p.id, p]));
  const priceOverrides: Record<string, number> = {};
  const extraItems: OrderItem[] = [];
  const nextLoads = { ...loads };
  const nextDiscounts = { ...unitDiscounts };

  for (const it of items) {
    if (!(it.quantity > 0)) continue;
    const prod = it.productId ? productById.get(it.productId) : undefined;
    if (!prod || !prod.active) {
      if (it.productId) {
        delete nextLoads[it.productId];
        delete nextDiscounts[it.productId];
      }
      extraItems.push({ ...it });
      continue;
    }
    if (it.unitPrice !== unitPriceFor(prod, fulfillment)) {
      priceOverrides[prod.id] = it.unitPrice;
    }
  }

  return { priceOverrides, extraItems, loads: nextLoads, unitDiscounts: nextDiscounts };
}

export function applyPulledOrderToQuotation(
  order: Order,
  opts: PullQuotationOptions,
): QuotationWizardState {
  const pulled = pullFieldsFromOrder(order);
  const { priceOverrides, extraItems, loads, unitDiscounts } = extractItemOverrides(
    order.items,
    opts.products,
    order.fulfillment,
    pulled.loads ?? {},
    pulled.unitDiscounts ?? {},
  );
  const unlinkedOrder = !order.quotationId;
  return withQuotationDeliveryPlan({
    ...initialQuotationWizardState,
    ...pulled,
    source: opts.lockedSource ?? order.source,
    orderDate: '',
    validUntil: defaultValidUntil('', 30),
    customer: opts.liveCustomer ?? pulled.customer ?? null,
    loads,
    unitDiscounts,
    paidNow: false,
    priceOverrides,
    extraItems,
    fromOrderId: unlinkedOrder ? order.id : null,
    fromOrderNo: unlinkedOrder ? order.orderNo : null,
    linkOrderOnSave: unlinkedOrder && !!opts.linkOrder,
  });
}

export function applyPulledQuotationToQuotation(
  quotation: Quotation,
  opts: Omit<PullQuotationOptions, 'linkOrder'>,
): QuotationWizardState {
  const pulled = pullFieldsFromQuotation(quotation);
  const { priceOverrides, extraItems, loads, unitDiscounts } = extractItemOverrides(
    quotation.items,
    opts.products,
    quotation.fulfillment,
    pulled.loads ?? {},
    pulled.unitDiscounts ?? {},
  );
  return withQuotationDeliveryPlan({
    ...initialQuotationWizardState,
    ...pulled,
    source: opts.lockedSource ?? quotation.source,
    orderDate: '',
    validUntil: defaultValidUntil('', 30),
    customer: opts.liveCustomer ?? pulled.customer ?? null,
    loads,
    unitDiscounts,
    paidNow: false,
    priceOverrides,
    extraItems,
    fromOrderId: null,
    fromOrderNo: null,
    linkOrderOnSave: false,
  });
}

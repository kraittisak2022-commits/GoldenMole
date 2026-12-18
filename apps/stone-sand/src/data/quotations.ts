import { lineAmount } from '../calc/pricing';
import { parseAliases } from '../lib/customerSearch';
import { supabase } from '../lib/supabase';
import type {
  Customer,
  DiscountType,
  Fulfillment,
  LinkedQuotationOrder,
  Order,
  OrderItem,
  OrderSource,
  PaymentMethod,
  Quotation,
  QuotationStatus,
  TruckSize,
} from '../types';
import { normalizeDeliveryStatus } from '../types';
import { toSnapshot } from './customers';
import { draftTotals, getOrder } from './orders';
import { scoped } from './sourceScope';

const num = (v: unknown) => (v == null ? 0 : Number(v));
const numOrNull = (v: unknown) => (v == null ? null : Number(v));

const QUOTATION_SELECT =
  '*, items:ss_quotation_items(*), cust:ss_customers(aliases),' +
  ' orders:ss_orders!ss_orders_quotation_id_fkey(id, order_no, order_date, total, payment_status, delivery_status, cancelled)';

function mapItem(row: any): OrderItem {
  return {
    id: row.id,
    productId: row.product_id,
    name: row.name,
    unit: row.unit,
    unitPrice: num(row.unit_price),
    quantity: num(row.quantity),
    amount: num(row.amount),
    discountPerUnit: num(row.discount_per_unit),
  };
}

function mapLinkedOrder(row: any): LinkedQuotationOrder {
  return {
    id: row.id,
    orderNo: row.order_no,
    orderDate: row.order_date,
    total: num(row.total),
    paymentStatus: row.payment_status,
    deliveryStatus: normalizeDeliveryStatus(row.delivery_status),
    cancelled: !!row.cancelled,
  };
}

function parseQuotationStatus(raw: unknown): QuotationStatus {
  return raw === 'approved' || raw === 'ordered' || raw === 'cancelled' ? raw : 'open';
}

export function mapQuotation(row: any): Quotation {
  const items = Array.isArray(row.items) ? [...row.items] : [];
  items.sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const rawOrders = Array.isArray(row.orders) ? [...row.orders] : [];
  rawOrders.sort((a: any, b: any) => String(a.order_date || '').localeCompare(String(b.order_date || '')));
  const loads =
    row.loads && typeof row.loads === 'object' && !Array.isArray(row.loads)
      ? (row.loads as Record<string, { perTrip: number; trips: number; quantity?: number }>)
      : {};

  return {
    id: row.id,
    quotationNo: row.quotation_no,
    source: row.source === 'pit' ? 'pit' : 'shop',
    quotationDate: row.quotation_date,
    validUntil: row.valid_until ?? null,
    customerId: row.customer_id,
    customer: {
      name: row.customer_snapshot?.name || '',
      phone: row.customer_snapshot?.phone || '',
      address: row.customer_snapshot?.address || '',
      taxId: row.customer_snapshot?.taxId || '',
    },
    customerAliases: parseAliases(row.cust?.aliases || ''),
    fulfillment: row.fulfillment,
    deliveryAddress: row.delivery_address || '',
    pinLat: row.pin_lat ?? null,
    pinLng: row.pin_lng ?? null,
    zoneId: row.zone_id ?? null,
    roadDistanceKm: numOrNull(row.road_distance_km),
    truckSize: row.truck_size ?? null,
    trips: num(row.trips),
    driverId: row.driver_id ?? null,
    driverWage: num(row.driver_wage),
    driverWageManual: row.driver_wage_manual === true,
    feePerCubic: num(row.fee_per_cubic),
    feePerTrip: num(row.fee_per_trip),
    remoteSurcharge: num(row.remote_surcharge),
    deliveryDiscount: num(row.delivery_discount),
    discountType: row.discount_type === 'percent' ? 'percent' : 'baht',
    discountValue: num(row.discount_value),
    subtotal: num(row.subtotal),
    deliveryTotal: num(row.delivery_total),
    discountAmount: num(row.discount_amount),
    total: num(row.total),
    paymentMethod: row.payment_method ?? null,
    loads,
    status: parseQuotationStatus(row.status),
    note: row.note || '',
    verifyToken: row.verify_token,
    statusLog: Array.isArray(row.status_log) ? row.status_log : [],
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
    items: items.map(mapItem),
    orders: rawOrders.map(mapLinkedOrder),
  };
}

export interface ListQuotationsOptions {
  from?: string;
  to?: string;
  customerId?: string;
  source?: OrderSource;
  statuses?: QuotationStatus[];
  limit?: number;
}

export async function listQuotations(opts: ListQuotationsOptions = {}): Promise<Quotation[]> {
  let q = scoped(supabase.from('ss_quotations').select(QUOTATION_SELECT))
    .order('quotation_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 500);
  if (opts.from) q = q.gte('quotation_date', opts.from);
  if (opts.to) q = q.lte('quotation_date', opts.to);
  if (opts.customerId) q = q.eq('customer_id', opts.customerId);
  if (opts.source) q = q.eq('source', opts.source);
  if (opts.statuses?.length) q = q.in('status', opts.statuses);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data || []).map(mapQuotation);
}

export async function getQuotation(id: string): Promise<Quotation | null> {
  const { data, error } = await scoped(supabase.from('ss_quotations').select(QUOTATION_SELECT))
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapQuotation(data) : null;
}

export interface QuotationDraft {
  source: OrderSource;
  /** YYYY-MM-DD; null lets the database use today (Bangkok). */
  quotationDate: string | null;
  validUntil: string | null;
  customer: Customer;
  items: OrderItem[];
  loads?: Record<string, { perTrip: number; trips: number; quantity?: number }>;
  fulfillment: Fulfillment;
  deliveryAddress: string;
  pinLat: number | null;
  pinLng: number | null;
  zoneId: string | null;
  roadDistanceKm: number | null;
  truckSize: TruckSize | null;
  trips: number;
  driverId: string | null;
  driverWage: number;
  driverWageManual: boolean;
  feePerCubic: number;
  feePerTrip: number;
  remoteSurcharge: number;
  deliveryDiscount: number;
  discountType: DiscountType;
  discountValue: number;
  paymentMethod: PaymentMethod | null;
  note: string;
  linkOrderId?: string | null;
}

function mapItemRows(items: OrderItem[]) {
  return items
    .filter((it) => it.quantity > 0)
    .map((it) => ({
      product_id: it.productId,
      name: it.name,
      unit: it.unit,
      unit_price: it.unitPrice,
      quantity: it.quantity,
      amount: it.amount || lineAmount(it.unitPrice, it.quantity),
      discount_per_unit: it.discountPerUnit || 0,
    }));
}

async function rpcQuotation(fn: string, args: Record<string, unknown>, notFoundMsg = 'ไม่พบใบเสนอราคา'): Promise<Quotation> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  const quotation = await getQuotation((data as any).id);
  if (!quotation) throw new Error(notFoundMsg);
  return quotation;
}

export async function createQuotation(d: QuotationDraft, by: string): Promise<Quotation> {
  const totals = draftTotals(d);
  const delivery = d.fulfillment === 'delivery';
  const quotation = {
    source: d.source,
    quotation_date: d.quotationDate,
    valid_until: d.validUntil,
    customer_id: d.customer.id,
    customer_snapshot: toSnapshot(d.customer),
    fulfillment: d.fulfillment,
    delivery_address: delivery ? d.deliveryAddress.trim() : '',
    pin_lat: delivery ? d.pinLat : null,
    pin_lng: delivery ? d.pinLng : null,
    zone_id: delivery ? d.zoneId : null,
    road_distance_km: delivery ? d.roadDistanceKm : null,
    truck_size: delivery ? d.truckSize : null,
    trips: delivery ? d.trips : 0,
    driver_id: delivery ? d.driverId : null,
    driver_wage: delivery && d.driverId ? d.driverWage : 0,
    driver_wage_manual: delivery && !!d.driverId && d.driverWageManual,
    fee_per_cubic: delivery ? d.feePerCubic : 0,
    fee_per_trip: delivery ? d.feePerTrip : 0,
    remote_surcharge: delivery ? d.remoteSurcharge : 0,
    delivery_discount: totals.deliveryDiscount,
    discount_type: d.discountType,
    discount_value: d.discountValue,
    subtotal: totals.subtotal,
    delivery_total: totals.deliveryTotal,
    discount_amount: totals.discountAmount,
    total: totals.total,
    payment_method: d.paymentMethod,
    loads: d.loads ?? {},
    note: d.note.trim(),
    link_order_id: d.linkOrderId ?? null,
  };
  return rpcQuotation(
    'ss_create_quotation',
    { p_quotation: quotation, p_items: mapItemRows(d.items), p_by: by },
    'บันทึกใบเสนอราคาแล้วแต่โหลดข้อมูลไม่ได้',
  );
}

export interface QuotationEdit {
  quotationDate: string;
  validUntil: string | null;
  customer?: Customer;
  fulfillment?: Fulfillment;
  items: OrderItem[];
  loads?: Record<string, { perTrip: number; trips: number; quantity?: number }>;
  deliveryAddress: string;
  pinLat?: number | null;
  pinLng?: number | null;
  zoneId?: string | null;
  roadDistanceKm?: number | null;
  truckSize: TruckSize | null;
  trips: number;
  driverId?: string | null;
  driverWage?: number;
  driverWageManual?: boolean;
  feePerCubic: number;
  feePerTrip: number;
  remoteSurcharge: number;
  deliveryDiscount: number;
  discountType: DiscountType;
  discountValue: number;
  paymentMethod: PaymentMethod | null;
  note: string;
}

export async function updateQuotation(current: Quotation, e: QuotationEdit, by: string): Promise<Quotation> {
  const items = e.items.filter((it) => it.quantity > 0);
  const fulfillment = e.fulfillment ?? current.fulfillment;
  const delivery = fulfillment === 'delivery';
  const totals = draftTotals({ ...e, items, fulfillment });
  const driverId = delivery ? (e.driverId !== undefined ? e.driverId : current.driverId) : null;
  const quotation = {
    quotation_date: e.quotationDate,
    valid_until: e.validUntil,
    ...(e.customer ? { customer_id: e.customer.id, customer_snapshot: toSnapshot(e.customer) } : {}),
    fulfillment,
    delivery_address: delivery ? e.deliveryAddress.trim() : '',
    pin_lat: delivery ? (e.pinLat !== undefined ? e.pinLat : current.pinLat) : null,
    pin_lng: delivery ? (e.pinLng !== undefined ? e.pinLng : current.pinLng) : null,
    zone_id: delivery ? (e.zoneId !== undefined ? e.zoneId : current.zoneId) : null,
    road_distance_km: delivery ? (e.roadDistanceKm !== undefined ? e.roadDistanceKm : current.roadDistanceKm) : null,
    truck_size: delivery ? e.truckSize : null,
    trips: delivery ? e.trips : 0,
    driver_id: driverId,
    driver_wage: delivery && driverId ? (e.driverWage ?? current.driverWage) : 0,
    driver_wage_manual: delivery && !!driverId ? (e.driverWageManual ?? !!current.driverWageManual) : false,
    fee_per_cubic: delivery ? e.feePerCubic : 0,
    fee_per_trip: delivery ? e.feePerTrip : 0,
    remote_surcharge: delivery ? e.remoteSurcharge : 0,
    delivery_discount: totals.deliveryDiscount,
    discount_type: e.discountType,
    discount_value: e.discountValue,
    subtotal: totals.subtotal,
    delivery_total: totals.deliveryTotal,
    discount_amount: totals.discountAmount,
    total: totals.total,
    payment_method: e.paymentMethod,
    loads: e.loads ?? current.loads,
    note: e.note.trim(),
  };
  const rows = items.map((it) => ({
    product_id: it.productId,
    name: it.name,
    unit: it.unit,
    unit_price: it.unitPrice,
    quantity: it.quantity,
    amount: lineAmount(it.unitPrice, it.quantity),
    discount_per_unit: it.discountPerUnit || 0,
  }));
  return rpcQuotation('ss_update_quotation', {
    p_quotation_id: current.id,
    p_quotation: quotation,
    p_items: rows,
    p_by: by,
  });
}

export const setQuotationStatus = (id: string, status: QuotationStatus, by: string): Promise<Quotation> =>
  rpcQuotation('ss_set_quotation_status', { p_quotation_id: id, p_status: status, p_by: by });

export async function deleteQuotation(id: string): Promise<void> {
  const { error } = await supabase.rpc('ss_delete_quotation', { p_quotation_id: id });
  if (error) throw new Error(error.message);
}

export async function linkOrderQuotation(orderId: string, quotationId: string | null, by: string): Promise<Order> {
  const { error } = await supabase.rpc('ss_link_order_quotation', {
    p_order_id: orderId,
    p_quotation_id: quotationId,
    p_by: by,
  });
  if (error) throw new Error(error.message);
  const order = await getOrder(orderId);
  if (!order) throw new Error('ไม่พบออเดอร์');
  return order;
}

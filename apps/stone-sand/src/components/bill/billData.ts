import { lineDiscount, round2, totalCubic } from '../../calc/pricing';
import type { DocKind } from '../../lib/format';
import { formatNumber } from '../../lib/format';
import {
  type CustomerSnapshot,
  type Driver,
  type Order,
  type OrderItem,
  type PaymentMethod,
  type Quotation,
  type Statement,
  type Zone,
} from '../../types';

export interface BillLine {
  date?: string;
  description: string;
  detail?: string;
  quantity?: number;
  unit?: string;
  unitPrice?: number;
  /** Baht off this line (discount per unit × quantity); [amount] is before it. */
  discount?: number;
  discountPerUnit?: number;
  amount: number;
}

export interface BillData {
  kind: DocKind;
  docNo: string;
  refs: { label: string; value: string }[];
  period?: { from: string; to: string };
  date: string;
  validUntil?: string | null;
  customer: CustomerSnapshot;
  delivery?: { address: string; zone: string; truck: string; driver: string };
  lines: BillLine[];
  /** Product lines plus delivery before discount. */
  gross: number;
  discountLabel?: string;
  discountAmount: number;
  total: number;
  paymentMethod?: PaymentMethod;
  paid: boolean;
  paidAt?: string | null;
  /** Received so far on a document that is not fully paid yet. */
  paidAmount?: number;
  /** Pre-filled date under the signatures; blank lines when unset. */
  signDate?: string;
  note?: string;
  cancelled: boolean;
  verifyToken: string;
  issuedBy?: string | null;
}

interface LineSource {
  items: OrderItem[];
  fulfillment: 'pickup' | 'delivery';
  deliveryAddress: string;
  zoneId: string | null;
  truckSize: 3 | 5 | null;
  trips: number;
  feePerCubic: number;
  feePerTrip: number;
  remoteSurcharge: number;
  deliveryDiscount: number;
  discountType: 'baht' | 'percent';
  discountValue: number;
  discountAmount: number;
}

function buildDocumentLines(src: LineSource, zone?: Zone, driver?: Driver) {
  const lines: BillLine[] = src.items.map((it) => {
    const off = lineDiscount(it.unitPrice, it.quantity, it.discountPerUnit);
    return {
      description: it.name,
      quantity: it.quantity,
      unit: it.unit,
      unitPrice: it.unitPrice,
      discount: off || undefined,
      discountPerUnit: off ? it.discountPerUnit : undefined,
      amount: it.amount,
    };
  });
  const itemDiscount = src.items.reduce((s, it) => s + lineDiscount(it.unitPrice, it.quantity, it.discountPerUnit), 0);
  const billDiscountPart = src.discountAmount - itemDiscount - src.deliveryDiscount > 0.004;
  if (src.fulfillment === 'delivery' && (src.trips > 0 || src.feePerCubic > 0 || src.remoteSurcharge > 0)) {
    const zoneFee = `ค่าขนส่ง${zone ? ` ต.${zone.name}` : ''}`;
    const truck = src.truckSize && src.trips > 0 ? `รถ ${src.truckSize} คิว` : undefined;
    if (src.feePerCubic > 0) {
      const cubic = totalCubic(src.items);
      lines.push({ description: zoneFee, quantity: cubic, unit: 'คิว', unitPrice: src.feePerCubic, amount: round2(src.feePerCubic * cubic) });
    }
    if (src.trips > 0 && (src.feePerTrip > 0 || !(src.feePerCubic > 0))) {
      lines.push({
        description: src.feePerCubic > 0 ? 'ค่าขนส่งเพิ่มตามระยะทาง' : zoneFee,
        detail: truck,
        quantity: src.trips,
        unit: 'เที่ยว',
        unitPrice: src.feePerTrip,
        amount: src.feePerTrip * src.trips,
      });
    }
    if (src.remoteSurcharge > 0) {
      const surchargeLabel =
        src.trips === 0 && !(src.feePerCubic > 0) ? `ค่าขนส่งเหมา${zone ? ` ต.${zone.name}` : ''}` : 'ค่าขนส่งเพิ่ม (พื้นที่ห่างไกล)';
      lines.push({ description: surchargeLabel, amount: src.remoteSurcharge });
    }
  }

  const delivery =
    src.fulfillment === 'delivery'
      ? {
          address: src.deliveryAddress,
          zone: zone?.name ?? '',
          truck: src.trips > 0 && src.truckSize ? `รถ ${src.truckSize} คิว × ${src.trips} เที่ยว` : src.trips === 0 ? 'เหมาจำนวนคิว' : '',
          driver: driver?.name ?? '',
        }
      : undefined;

  const discountLabel = src.discountAmount
    ? [
        itemDiscount ? 'ส่วนลด' : '',
        src.deliveryDiscount ? 'ส่วนลดค่าส่ง' : '',
        billDiscountPart ? `ส่วนลด${src.discountType === 'percent' ? ` ${formatNumber(src.discountValue)}% (ค่าสินค้า)` : ''}` : '',
      ]
        .filter(Boolean)
        .join(' + ')
    : undefined;

  return { lines, delivery, discountLabel };
}

export function billFromOrder(o: Order, kind: 'delivery' | 'receipt', zone?: Zone, driver?: Driver): BillData {
  const { lines, delivery, discountLabel } = buildDocumentLines(o, zone, driver);

  const refs: BillData['refs'] = [];
  if (kind === 'receipt') refs.push({ label: 'อ้างอิงใบส่งของ', value: o.orderNo });
  else if (o.receiptNo) refs.push({ label: 'ใบเสร็จ', value: o.receiptNo });
  if (o.quotationNo) refs.push({ label: 'อ้างอิงใบเสนอราคา', value: o.quotationNo });

  return {
    kind,
    docNo: kind === 'receipt' && o.receiptNo ? o.receiptNo : o.orderNo,
    refs,
    date: kind === 'receipt' && o.paidAt ? o.paidAt : o.orderDate,
    customer: o.customer,
    delivery,
    lines,
    gross: o.subtotal + o.deliveryTotal,
    discountLabel,
    discountAmount: o.discountAmount,
    total: o.total,
    paymentMethod: o.paymentMethod,
    paid: o.paymentStatus === 'paid',
    paidAt: o.paidAt,
    signDate: kind === 'delivery' ? (o.deliveredAt ?? o.orderDate) : undefined,
    note: o.note,
    cancelled: o.cancelled,
    verifyToken: o.verifyToken,
    issuedBy: o.createdBy,
  };
}

export function billFromQuotation(q: Quotation, zone?: Zone, driver?: Driver): BillData {
  const { lines, delivery, discountLabel } = buildDocumentLines(q, zone, driver);
  const activeOrderNos = (q.orders ?? []).filter((o) => !o.cancelled).map((o) => o.orderNo);
  const refs: BillData['refs'] = activeOrderNos.length
    ? [{ label: 'อ้างอิงออเดอร์', value: activeOrderNos.join(', ') }]
    : [];

  return {
    kind: 'quotation',
    docNo: q.quotationNo,
    refs,
    date: q.quotationDate,
    validUntil: q.validUntil,
    customer: q.customer,
    delivery,
    lines,
    gross: q.subtotal + q.deliveryTotal,
    discountLabel,
    discountAmount: q.discountAmount,
    total: q.total,
    paymentMethod: q.paymentMethod ?? undefined,
    paid: false,
    signDate: q.quotationDate,
    note: q.note,
    cancelled: q.status === 'cancelled',
    verifyToken: q.verifyToken,
    issuedBy: q.createdBy,
  };
}

export function billFromStatement(s: Statement, orders: Order[]): BillData {
  const lines: BillLine[] = orders.map((o) => ({
    description: `${o.orderNo}${o.receiptNo ? ` / ${o.receiptNo}` : ''}`,
    detail: [
      o.items.map((it) => `${it.name} ${formatNumber(it.quantity)} ${it.unit}`).join(', '),
      o.fulfillment === 'delivery' ? (o.trips > 0 ? `ส่ง ${o.trips} เที่ยว` : 'จัดส่ง (เหมา)') : 'มารับเอง',
    ].join(' · '),
    date: o.orderDate,
    amount: o.total,
  }));
  const total = orders.reduce((sum, o) => sum + o.total, 0);
  return {
    kind: 'statement',
    docNo: s.statementNo,
    refs: [],
    period: { from: s.periodFrom, to: s.periodTo },
    date: s.createdAt,
    customer: s.customer,
    lines,
    gross: total,
    discountAmount: 0,
    total: s.total,
    paymentMethod: s.paymentMethod ?? undefined,
    paid: s.status === 'cleared',
    paidAt: s.clearedAt,
    paidAmount: s.status === 'cleared' ? 0 : s.paidAmount,
    note: s.note,
    cancelled: false,
    verifyToken: s.verifyToken,
    issuedBy: s.createdBy,
  };
}

export const PAYMENT_CHOICES: PaymentMethod[] = ['cash', 'transfer', 'cod', 'credit'];

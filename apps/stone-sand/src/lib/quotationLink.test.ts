import { describe, expect, it } from 'vitest';
import type { Order, Quotation } from '../types';
import {
  defaultValidUntil,
  deriveLoadsFromItems,
  isQuotationExpired,
  matchesQuotationFilter,
  matchesQuotationSearch,
  pullFieldsFromOrder,
  pullFieldsFromQuotation,
  QUOTATION_FILTERS,
  quotationBadge,
} from './quotationLink';

const baseQuote: Quotation = {
  id: 'quo-1',
  quotationNo: 'QT2612-0001',
  source: 'shop',
  quotationDate: '2026-12-18',
  validUntil: '2027-01-17',
  customerId: 'cus-1',
  customer: { name: 'สมชาย ใจดี', phone: '0931234567', address: 'วังเหนือ', taxId: '1234567890123' },
  customerAliases: ['เสี่ยบาส'],
  fulfillment: 'delivery',
  deliveryAddress: 'บ้านทุ่งฮั้ว หมู่ 3',
  pinLat: 19.2,
  pinLng: 99.6,
  zoneId: 'thung-hua',
  roadDistanceKm: 6.4,
  truckSize: 5,
  trips: 2,
  driverId: null,
  driverWage: 0,
  driverWageManual: false,
  feePerCubic: 40,
  feePerTrip: 100,
  remoteSurcharge: 50,
  deliveryDiscount: 30,
  discountType: 'baht',
  discountValue: 100,
  subtotal: 4000,
  deliveryTotal: 650,
  discountAmount: 130,
  total: 4520,
  paymentMethod: 'transfer',
  loads: { 'small-stone': { perTrip: 5, trips: 2 } },
  status: 'open',
  note: 'ส่งเช้า',
  verifyToken: 'tok-1',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '2026-12-18T00:00:00Z',
  items: [
    {
      productId: 'small-stone',
      name: 'หินเล็กคละ',
      unit: 'คิว',
      unitPrice: 400,
      quantity: 10,
      amount: 4000,
      discountPerUnit: 15,
    },
  ],
};

const baseOrder: Order = {
  id: 'ord-1',
  orderNo: 'DO2612-0001',
  receiptNo: null,
  source: 'pit',
  orderDate: '2026-12-18',
  customerId: 'cus-1',
  customer: { name: 'สมชาย ใจดี', phone: '0931234567', address: 'วังเหนือ', taxId: '' },
  customerAliases: ['เสี่ยบาส'],
  fulfillment: 'delivery',
  deliveryAddress: 'หน้างาน 2',
  pinLat: 19.1,
  pinLng: 99.5,
  zoneId: 'wang-kaeo',
  roadDistanceKm: 8,
  truckSize: 3,
  trips: 2,
  driverId: 'drv-ko',
  feePerCubic: 50,
  feePerTrip: 120,
  remoteSurcharge: 0,
  discountType: 'percent',
  discountValue: 5,
  subtotal: 1800,
  deliveryTotal: 540,
  deliveryDiscount: 0,
  discountAmount: 90,
  total: 2250,
  paymentMethod: 'cod',
  paymentStatus: 'unpaid',
  paidAt: null,
  deliveryStatus: 'dispatched',
  deliveredAt: null,
  cleared: false,
  clearedAt: null,
  driverWage: 700,
  driverWageManual: true,
  note: 'ด่วน',
  cancelled: false,
  verifyToken: 'tok-o1',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '2026-12-18T00:00:00Z',
  items: [{ productId: 'fill-sand', name: 'ทรายถม', unit: 'คิว', unitPrice: 300, quantity: 6, amount: 1800 }],
};

describe('defaultValidUntil & expiry helpers', () => {
  it('computes +30 days by default and checks expiration accurately', () => {
    expect(defaultValidUntil('2026-12-01')).toBe('2026-12-31');
    expect(defaultValidUntil('2026-12-01', 7)).toBe('2026-12-08');

    expect(isQuotationExpired(baseQuote, '2027-01-17')).toBe(false);
    expect(isQuotationExpired(baseQuote, '2027-01-18')).toBe(true);
    expect(isQuotationExpired({ ...baseQuote, status: 'approved' }, '2027-01-18')).toBe(true);
    expect(isQuotationExpired({ ...baseQuote, status: 'ordered' }, '2027-01-18')).toBe(false);
    expect(isQuotationExpired({ ...baseQuote, status: 'cancelled' }, '2027-01-18')).toBe(false);
    expect(isQuotationExpired({ ...baseQuote, validUntil: null }, '2027-01-18')).toBe(false);
  });

  it('produces badges and filters for every quotation state', () => {
    expect(QUOTATION_FILTERS.map((f) => f.id)).toEqual(['all', 'open', 'approved', 'ordered', 'expired', 'cancelled']);
    expect(quotationBadge(baseQuote, '2026-12-20')).toEqual({ tone: 'neutral', label: 'เปิดอยู่' });
    expect(quotationBadge(baseQuote, '2027-02-01')).toEqual({ tone: 'warning', label: 'หมดอายุ' });
    expect(quotationBadge({ ...baseQuote, status: 'approved' }, '2026-12-20')).toEqual({ tone: 'info', label: 'อนุมัติแล้ว' });
    expect(quotationBadge({ ...baseQuote, status: 'ordered' }, '2027-02-01')).toEqual({ tone: 'success', label: 'เปิดออเดอร์แล้ว' });
    expect(quotationBadge({ ...baseQuote, status: 'cancelled' }, '2027-02-01')).toEqual({ tone: 'danger', label: 'ยกเลิก' });

    expect(matchesQuotationFilter(baseQuote, 'open', '2026-12-20')).toBe(true);
    expect(matchesQuotationFilter(baseQuote, 'open', '2027-02-01')).toBe(false);
    expect(matchesQuotationFilter(baseQuote, 'expired', '2027-02-01')).toBe(true);
    expect(matchesQuotationFilter({ ...baseQuote, status: 'cancelled' }, 'cancelled', '2026-12-20')).toBe(true);
    expect(matchesQuotationFilter({ ...baseQuote, status: 'cancelled' }, 'open', '2026-12-20')).toBe(false);
    expect(matchesQuotationFilter({ ...baseQuote, status: 'cancelled' }, 'all', '2026-12-20')).toBe(true);
  });
});

describe('matchesQuotationSearch', () => {
  it('matches docNo, customer name, aliases, items, and phone digits', () => {
    expect(matchesQuotationSearch(baseQuote, 'qt2612')).toBe(true);
    expect(matchesQuotationSearch(baseQuote, 'สมชาย')).toBe(true);
    expect(matchesQuotationSearch(baseQuote, 'บาส')).toBe(true);
    expect(matchesQuotationSearch(baseQuote, 'หินเล็ก')).toBe(true);
    expect(matchesQuotationSearch(baseQuote, '093-123')).toBe(true);
    expect(matchesQuotationSearch(baseQuote, 'ไม่มี')).toBe(false);
  });
});

describe('deriveLoadsFromItems', () => {
  it('splits quantities into perTrip & trips using truckSize cap', () => {
    expect(deriveLoadsFromItems([{ productId: 'p1', quantity: 10 }], 5)).toEqual({
      p1: { perTrip: 5, trips: 2 },
    });
    expect(deriveLoadsFromItems([{ productId: 'p1', quantity: 6 }], 3)).toEqual({
      p1: { perTrip: 3, trips: 2 },
    });
    expect(deriveLoadsFromItems([{ productId: 'p1', quantity: 2.5 }], 3)).toEqual({
      p1: { perTrip: 2.5, trips: 1 },
    });
    expect(
      deriveLoadsFromItems(
        [
          { productId: 'p1', quantity: 3 },
          { productId: 'p1', quantity: 2 },
          { productId: null, quantity: 4 },
        ],
        5,
      ),
    ).toEqual({
      p1: { perTrip: 5, trips: 1 },
    });
  });
});

describe('pullFieldsFromQuotation & pullFieldsFromOrder', () => {
  it('copies quotation fields and forces feeTouched=true', () => {
    const pulled = pullFieldsFromQuotation(baseQuote);
    expect(pulled.source).toBe('shop');
    expect(pulled.customer?.id).toBe('cus-1');
    expect(pulled.loads).toEqual({ 'small-stone': { perTrip: 5, trips: 2 } });
    expect(pulled.unitDiscounts).toEqual({ 'small-stone': 15 });
    expect(pulled.feePerCubic).toBe(40);
    expect(pulled.feePerTrip).toBe(100);
    expect(pulled.remoteSurcharge).toBe(50);
    expect(pulled.deliveryDiscount).toBe(30);
    expect(pulled.feeTouched).toBe(true);
    expect(pulled.driverId).toBeNull();
    expect(pulled.paidNow).toBe(true);
    expect(pulled.pin).toEqual({ lat: 19.2, lng: 99.6 });
  });

  it('derives loads when quotation loads is empty and copies order fields with manual driver fee', () => {
    const fromEmptyLoads = pullFieldsFromQuotation({ ...baseQuote, loads: {} });
    expect(fromEmptyLoads.loads).toEqual({ 'small-stone': { perTrip: 5, trips: 2 } });

    const pulledOrder = pullFieldsFromOrder(baseOrder);
    expect(pulledOrder.source).toBe('pit');
    expect(pulledOrder.loads).toEqual({ 'fill-sand': { perTrip: 3, trips: 2 } });
    expect(pulledOrder.feeTouched).toBe(true);
    expect(pulledOrder.driverId).toBe('drv-ko');
    expect(pulledOrder.driverFeeEdit).toEqual({ perTrip: 350, key: 'wang-kaeo|3' });
    expect(pulledOrder.paidNow).toBe(false);
  });

  it('preserves 0-trip lump-sum cubic loads when pulling a bulk delivery order or quotation', () => {
    const bulkOrder: Order = {
      ...baseOrder,
      truckSize: null,
      trips: 0,
      feePerTrip: 0,
      driverId: null,
      driverWage: 0,
      driverWageManual: false,
      items: [{ productId: 'fill-sand', name: 'ทรายถม', unit: 'คิว', unitPrice: 300, quantity: 35, amount: 10500 }],
    };
    const pulled = pullFieldsFromOrder(bulkOrder);
    expect(pulled.trips).toBe(0);
    expect(pulled.loads).toEqual({ 'fill-sand': { perTrip: 0, trips: 0, quantity: 35 } });

    const bulkQuote: Quotation = {
      ...baseQuote,
      truckSize: null,
      trips: 0,
      feePerTrip: 0,
      loads: {},
      items: [{ productId: 'small-stone', name: 'หินเล็กคละ', unit: 'คิว', unitPrice: 400, quantity: 50, amount: 20000 }],
    };
    expect(pullFieldsFromQuotation(bulkQuote).loads).toEqual({
      'small-stone': { perTrip: 0, trips: 0, quantity: 50 },
    });
  });
});

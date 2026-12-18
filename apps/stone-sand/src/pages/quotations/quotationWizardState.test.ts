import { describe, expect, it } from 'vitest';
import type { Customer, Order, Product, Quotation } from '../../types';
import {
  applyPulledOrderToQuotation,
  applyPulledQuotationToQuotation,
  buildQuotationItems,
  initialQuotationWizardState,
  QUOTE_DRAFT_KEY,
  quotationStepIndex,
  quotationSteps,
  toQuotationDraft,
  validateQuotationStep,
  withQuotationDeliveryPlan,
  type QuotationWizardState,
} from './quotationWizardState';

const products: Product[] = [
  { id: 'small-stone', name: 'หินเล็กคละ เบอร์ 1-3', category: 'stone', unit: 'คิว', pricePerUnit: 400, pickupPricePerUnit: 300, sortOrder: 1, active: true },
  { id: 'fill-sand', name: 'ทรายถม (ทรายขี้เป็ด)', category: 'sand', unit: 'คิว', pricePerUnit: 220, pickupPricePerUnit: 200, sortOrder: 3, active: true },
];

const customer: Customer = {
  id: 'cus-1',
  name: 'สมชาย',
  aliases: [],
  phone: '0931234567',
  address: 'บ้านทุ่งฮั้ว',
  zoneId: null,
  taxId: '',
  lat: null,
  lng: null,
  isCredit: false,
  note: '',
  createdAt: '',
};

const state = (patch: Partial<QuotationWizardState>): QuotationWizardState => ({
  ...initialQuotationWizardState,
  ...patch,
});

const SOURCE = quotationStepIndex('source', null);
const FULFILLMENT = quotationStepIndex('fulfillment', null);
const PRODUCTS = quotationStepIndex('products', null);
const CUSTOMER = quotationStepIndex('customer', null);
const DELIVERY = quotationStepIndex('delivery', 'delivery');
const SUMMARY_DELIVERY = quotationStepIndex('summary', 'delivery');
const SUMMARY_PICKUP = quotationStepIndex('summary', 'pickup');

describe('quotationWizardState', () => {
  it('defines draft key and step list parity with NewOrderPage', () => {
    expect(QUOTE_DRAFT_KEY).toBe('stone_sand_new_quotation_v1');
    expect(quotationSteps('delivery').map((s) => s.key)).toEqual([
      'source',
      'fulfillment',
      'products',
      'customer',
      'delivery',
      'summary',
      'confirm',
    ]);
    expect(quotationSteps('pickup').map((s) => s.key)).toEqual([
      'source',
      'fulfillment',
      'products',
      'customer',
      'summary',
      'confirm',
    ]);
  });

  it('validates source & validUntil >= quotationDate', () => {
    expect(validateQuotationStep(SOURCE, state({ source: null }))).toMatch(/ประเภท/);
    expect(
      validateQuotationStep(SOURCE, state({ source: 'shop', orderDate: '2026-12-20', validUntil: '2026-12-19' })),
    ).toBe('วันยืนราคาต้องไม่ก่อนวันที่ออกใบเสนอราคา');
    expect(
      validateQuotationStep(SOURCE, state({ source: 'shop', orderDate: '2026-12-20', validUntil: '2026-12-20' })),
    ).toBe('');
    expect(
      validateQuotationStep(SOURCE, state({ source: 'shop', orderDate: '2026-12-20', validUntil: '' })),
    ).toBe('');
  });

  it('allows catalog loads OR extraItems on products step', () => {
    expect(validateQuotationStep(FULFILLMENT, state({ fulfillment: null }))).toMatch(/มารับเองหรือจัดส่ง/);
    expect(validateQuotationStep(FULFILLMENT, state({ fulfillment: 'pickup' }))).toBe('');
    expect(validateQuotationStep(PRODUCTS, state({}))).toMatch(/สินค้า/);
    expect(
      validateQuotationStep(
        PRODUCTS,
        state({
          extraItems: [{ productId: null, name: 'ค่าขนพิเศษ', unit: 'เที่ยว', unitPrice: 500, quantity: 1, amount: 500 }],
        }),
      ),
    ).toBe('');
    expect(validateQuotationStep(CUSTOMER, state({ customer: null }))).toMatch(/ลูกค้า/);
    expect(validateQuotationStep(CUSTOMER, state({ customer }))).toBe('');
  });

  it('makes driver optional on delivery and paymentMethod optional on summary', () => {
    expect(validateQuotationStep(DELIVERY, state({ fulfillment: 'delivery' }))).toBe('ปักหมุดหรือใส่ที่อยู่จัดส่ง');
    expect(
      validateQuotationStep(DELIVERY, state({ fulfillment: 'delivery', deliveryAddress: 'บ้านทุ่งฮั้ว' })),
    ).toBe('เลือกตำบลที่จัดส่ง');
    expect(
      validateQuotationStep(
        DELIVERY,
        state({ fulfillment: 'delivery', deliveryAddress: 'บ้านทุ่งฮั้ว', zoneId: 'thung-hua', driverId: null, driverConfirmed: false }),
      ),
    ).toBe('');
    expect(validateQuotationStep(SUMMARY_DELIVERY, state({ fulfillment: 'delivery', paymentMethod: null }))).toBe('');
    expect(validateQuotationStep(SUMMARY_PICKUP, state({ fulfillment: 'pickup', paymentMethod: null }))).toBe('');
  });

  it('builds items using priceOverrides and appends extraItems', () => {
    const items = buildQuotationItems(
      products,
      { 'small-stone': 5, 'fill-sand': 0 },
      { 'small-stone': 20 },
      'delivery',
      { 'small-stone': 380 },
      [{ productId: null, name: 'หินพิเศษ', unit: 'คิว', unitPrice: 450, quantity: 2, amount: 900, discountPerUnit: 10 }],
    );
    expect(items).toEqual([
      {
        productId: 'small-stone',
        name: 'หินเล็กคละ เบอร์ 1-3',
        unit: 'คิว',
        unitPrice: 380,
        quantity: 5,
        amount: 1900,
        discountPerUnit: 20,
      },
      {
        productId: null,
        name: 'หินพิเศษ',
        unit: 'คิว',
        unitPrice: 450,
        quantity: 2,
        amount: 900,
        discountPerUnit: 10,
      },
    ]);
  });

  it('builds QuotationDraft with optional driver, optional paymentMethod, loads, overrides, and linkOrderId', () => {
    const s = withQuotationDeliveryPlan(
      state({
        source: 'shop',
        orderDate: '2026-12-18',
        validUntil: '2027-01-17',
        customer,
        fulfillment: 'delivery',
        loads: { 'small-stone': { perTrip: 5, trips: 2 } },
        priceOverrides: { 'small-stone': 390 },
        extraItems: [{ productId: null, name: 'รายการพิเศษ', unit: 'รายการ', unitPrice: 300, quantity: 1, amount: 300 }],
        zoneId: 'thung-hua',
        deliveryAddress: 'บ้านทุ่งฮั้ว',
        feePerCubic: 40,
        feePerTrip: 100,
        driverId: null,
        paymentMethod: null,
        fromOrderId: 'ord-1',
        fromOrderNo: 'DO2612-0001',
        linkOrderOnSave: true,
        note: 'ส่งเช้า',
      }),
    );

    const draft = toQuotationDraft(s, products, 500);
    expect(draft.source).toBe('shop');
    expect(draft.quotationDate).toBe('2026-12-18');
    expect(draft.validUntil).toBe('2027-01-17');
    expect(draft.loads).toEqual({ 'small-stone': { perTrip: 5, trips: 2 } });
    expect(draft.items).toHaveLength(2);
    expect(draft.items[0].unitPrice).toBe(390);
    expect(draft.items[1].name).toBe('รายการพิเศษ');
    expect(draft.driverId).toBeNull();
    expect(draft.driverWage).toBe(0);
    expect(draft.paymentMethod).toBeNull();
    expect(draft.linkOrderId).toBe('ord-1');

    const unlinked = toQuotationDraft({ ...s, linkOrderOnSave: false }, products, 500);
    expect(unlinked.linkOrderId).toBeNull();
  });

  it('pulls unlinked order and quotation into QuotationWizardState with priceOverrides and extraItems', () => {
    const order: Order = {
      id: 'ord-1',
      orderNo: 'DO2612-0001',
      receiptNo: null,
      source: 'shop',
      orderDate: '2026-12-10',
      customerId: 'cus-1',
      customer: { name: 'สมชาย', phone: '0931234567', address: 'บ้านทุ่งฮั้ว', taxId: '' },
      fulfillment: 'delivery',
      deliveryAddress: 'หน้างาน 1',
      pinLat: 19.2,
      pinLng: 99.6,
      zoneId: 'thung-hua',
      roadDistanceKm: 4,
      truckSize: 5,
      trips: 2,
      driverId: 'drv-1',
      feePerCubic: 40,
      feePerTrip: 0,
      remoteSurcharge: 0,
      discountType: 'baht',
      discountValue: 0,
      subtotal: 4000,
      deliveryTotal: 400,
      deliveryDiscount: 0,
      discountAmount: 0,
      total: 4400,
      paymentMethod: 'cash',
      paymentStatus: 'paid',
      paidAt: null,
      deliveryStatus: 'delivered',
      deliveredAt: null,
      cleared: true,
      clearedAt: null,
      driverWage: 800,
      note: 'ส่งหน้างาน',
      cancelled: false,
      verifyToken: 'tok-o1',
      statusLog: [],
      createdBy: 'admin',
      createdAt: '',
      items: [
        { productId: 'small-stone', name: 'หินเล็กคละ เบอร์ 1-3', unit: 'คิว', unitPrice: 375, quantity: 10, amount: 3750 },
        { productId: null, name: 'ค่าปั๊ม', unit: 'ครั้ง', unitPrice: 500, quantity: 1, amount: 500 },
      ],
    };

    const pulledOrder = applyPulledOrderToQuotation(order, {
      products,
      liveCustomer: customer,
      linkOrder: true,
    });
    expect(pulledOrder.orderDate).toBe('');
    expect(pulledOrder.priceOverrides).toEqual({ 'small-stone': 375 });
    expect(pulledOrder.extraItems).toHaveLength(1);
    expect(pulledOrder.fromOrderId).toBe('ord-1');
    expect(pulledOrder.fromOrderNo).toBe('DO2612-0001');
    expect(pulledOrder.linkOrderOnSave).toBe(true);

    const linkedOrder = applyPulledOrderToQuotation(
      { ...order, quotationId: 'quo-existing', quotationNo: 'QT2612-0001' },
      { products, linkOrder: true },
    );
    expect(linkedOrder.fromOrderId).toBeNull();
    expect(linkedOrder.fromOrderNo).toBeNull();
    expect(linkedOrder.linkOrderOnSave).toBe(false);

    const quote: Quotation = {
      id: 'quo-1',
      quotationNo: 'QT2612-0001',
      source: 'pit',
      quotationDate: '2026-12-01',
      validUntil: '2026-12-31',
      customerId: 'cus-1',
      customer: { name: 'สมชาย', phone: '0931234567', address: 'บ้านทุ่งฮั้ว', taxId: '' },
      fulfillment: 'pickup',
      deliveryAddress: '',
      pinLat: null,
      pinLng: null,
      zoneId: null,
      roadDistanceKm: null,
      truckSize: null,
      trips: 0,
      driverId: null,
      driverWage: 0,
      feePerCubic: 0,
      feePerTrip: 0,
      remoteSurcharge: 0,
      deliveryDiscount: 0,
      discountType: 'baht',
      discountValue: 0,
      subtotal: 900,
      deliveryTotal: 0,
      discountAmount: 0,
      total: 900,
      paymentMethod: null,
      loads: { 'fill-sand': { perTrip: 3, trips: 1 } },
      status: 'open',
      note: 'มารับเอง',
      verifyToken: 'tok-q1',
      statusLog: [],
      createdBy: 'admin',
      createdAt: '',
      items: [{ productId: 'fill-sand', name: 'ทรายถม (ทรายขี้เป็ด)', unit: 'คิว', unitPrice: 190, quantity: 3, amount: 570 }],
    };

    const pulledQuote = applyPulledQuotationToQuotation(quote, { products, lockedSource: 'shop' });
    expect(pulledQuote.source).toBe('shop');
    expect(pulledQuote.priceOverrides).toEqual({ 'fill-sand': 190 });
    expect(pulledQuote.fromOrderId).toBeNull();
    expect(pulledQuote.linkOrderOnSave).toBe(false);
    expect(pulledQuote.paymentMethod).toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Customer, Quotation } from '../types';
import { setLockedSource } from './sourceScope';

const { rpcMock, fromMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
  },
}));

import {
  createQuotation,
  deleteQuotation,
  getQuotation,
  linkOrderQuotation,
  listQuotations,
  mapQuotation,
  setQuotationStatus,
  updateQuotation,
} from './quotations';

function makeQueryMock(result: { data: unknown; error: { message: string } | null }) {
  const calls: [string, ...unknown[]][] = [];
  const builder: any = {
    calls,
    select: (...args: unknown[]) => {
      calls.push(['select', ...args]);
      return builder;
    },
    eq: (...args: unknown[]) => {
      calls.push(['eq', ...args]);
      return builder;
    },
    is: (...args: unknown[]) => {
      calls.push(['is', ...args]);
      return builder;
    },
    in: (...args: unknown[]) => {
      calls.push(['in', ...args]);
      return builder;
    },
    gte: (...args: unknown[]) => {
      calls.push(['gte', ...args]);
      return builder;
    },
    lte: (...args: unknown[]) => {
      calls.push(['lte', ...args]);
      return builder;
    },
    order: (...args: unknown[]) => {
      calls.push(['order', ...args]);
      return builder;
    },
    limit: (...args: unknown[]) => {
      calls.push(['limit', ...args]);
      return builder;
    },
    maybeSingle: () => {
      calls.push(['maybeSingle']);
      return Promise.resolve(result);
    },
    then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) => Promise.resolve(result).then(resolve, reject),
  };
  return builder;
}

const sampleRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'quo-1',
  quotation_no: 'QT2612-0001',
  source: 'shop',
  quotation_date: '2026-12-18',
  valid_until: '2027-01-17',
  customer_id: 'cus-1',
  customer_snapshot: { name: 'สมชาย', phone: '0931234567', address: 'วังเหนือ', taxId: '' },
  cust: { aliases: 'เสี่ยบาส, บาส' },
  fulfillment: 'delivery',
  delivery_address: 'บ้านทุ่งฮั้ว',
  pin_lat: 19.2,
  pin_lng: 99.6,
  zone_id: 'thung-hua',
  road_distance_km: 4.5,
  truck_size: 5,
  trips: 2,
  driver_id: null,
  driver_wage: 0,
  driver_wage_manual: false,
  fee_per_cubic: 40,
  fee_per_trip: 100,
  remote_surcharge: 50,
  delivery_discount: 20,
  discount_type: 'baht',
  discount_value: 100,
  subtotal: 4000,
  delivery_total: 650,
  discount_amount: 120,
  total: 4530,
  payment_method: null,
  loads: { 'small-stone': { perTrip: 5, trips: 2 } },
  status: 'open',
  note: 'ทดสอบ',
  verify_token: 'tok-q1',
  status_log: [{ at: '2026-12-18T00:00:00Z', by: 'แอดมิน', event: 'created' }],
  created_by: 'แอดมิน',
  created_at: '2026-12-18T00:00:00Z',
  items: [
    {
      id: 'qit-2',
      product_id: 'fill-sand',
      name: 'ทรายถม',
      unit: 'คิว',
      unit_price: 220,
      quantity: 5,
      amount: 1100,
      discount_per_unit: 0,
      sort_order: 2,
    },
    {
      id: 'qit-1',
      product_id: 'small-stone',
      name: 'หินเล็กคละ',
      unit: 'คิว',
      unit_price: 400,
      quantity: 10,
      amount: 4000,
      discount_per_unit: 10,
      sort_order: 1,
    },
  ],
  orders: [
    {
      id: 'ord-1',
      order_no: 'DO2612-0001',
      order_date: '2026-12-19',
      total: 4530,
      payment_status: 'unpaid',
      delivery_status: 'waiting',
      cancelled: false,
    },
  ],
  ...overrides,
});

const customer: Customer = {
  id: 'cus-1',
  name: 'สมชาย',
  aliases: ['เสี่ยบาส'],
  phone: '0931234567',
  address: 'วังเหนือ',
  zoneId: 'thung-hua',
  taxId: '',
  lat: 19.2,
  lng: 99.6,
  isCredit: false,
  note: '',
  createdAt: '',
};

beforeEach(() => {
  rpcMock.mockReset();
  fromMock.mockReset();
});

afterEach(() => {
  setLockedSource(null);
});

describe('mapQuotation', () => {
  it('maps row fields, sorts items by sort_order, and normalizes linked order deliveryStatus', () => {
    const q = mapQuotation(sampleRow());
    expect(q.quotationNo).toBe('QT2612-0001');
    expect(q.customerAliases).toEqual(['เสี่ยบาส', 'บาส']);
    expect(q.driverId).toBeNull();
    expect(q.paymentMethod).toBeNull();
    expect(q.items.map((i) => i.name)).toEqual(['หินเล็กคละ', 'ทรายถม']);
    expect(q.items[0].discountPerUnit).toBe(10);
    expect(q.loads).toEqual({ 'small-stone': { perTrip: 5, trips: 2 } });
    expect(q.orders).toEqual([
      {
        id: 'ord-1',
        orderNo: 'DO2612-0001',
        orderDate: '2026-12-19',
        total: 4530,
        paymentStatus: 'unpaid',
        deliveryStatus: 'dispatched',
        cancelled: false,
      },
    ]);
  });
});

describe('listQuotations & getQuotation', () => {
  it('wraps queries with sourceScope and applies filters', async () => {
    setLockedSource('pit');
    const qBuilder = makeQueryMock({ data: [sampleRow({ source: 'pit' })], error: null });
    fromMock.mockReturnValueOnce(qBuilder);

    const rows = await listQuotations({
      from: '2026-12-01',
      to: '2026-12-31',
      customerId: 'cus-1',
      statuses: ['open', 'approved'],
      limit: 50,
    });

    expect(rows).toHaveLength(1);
    expect(fromMock).toHaveBeenCalledWith('ss_quotations');
    expect(qBuilder.calls).toContainEqual(['eq', 'source', 'pit']);
    expect(qBuilder.calls).toContainEqual(['is', 'demo_session', null]);
    expect(qBuilder.calls).toContainEqual(['gte', 'quotation_date', '2026-12-01']);
    expect(qBuilder.calls).toContainEqual(['lte', 'quotation_date', '2026-12-31']);
    expect(qBuilder.calls).toContainEqual(['eq', 'customer_id', 'cus-1']);
    expect(qBuilder.calls).toContainEqual(['in', 'status', ['open', 'approved']]);
    expect(qBuilder.calls).toContainEqual(['limit', 50]);
  });

  it('fetches a single quotation via scoped maybeSingle', async () => {
    const qBuilder = makeQueryMock({ data: sampleRow(), error: null });
    fromMock.mockReturnValueOnce(qBuilder);
    const q = await getQuotation('quo-1');
    expect(q?.id).toBe('quo-1');
    expect(qBuilder.calls).toContainEqual(['eq', 'id', 'quo-1']);
    expect(qBuilder.calls).toContainEqual(['maybeSingle']);
  });
});

describe('quotation RPC mutations', () => {
  it('creates a quotation with optional driver/paymentMethod and reloads it', async () => {
    rpcMock.mockResolvedValueOnce({ data: { id: 'quo-1' }, error: null });
    fromMock.mockReturnValueOnce(makeQueryMock({ data: sampleRow(), error: null }));

    const created = await createQuotation(
      {
        source: 'shop',
        quotationDate: '2026-12-18',
        validUntil: '2027-01-17',
        customer,
        items: [{ productId: 'small-stone', name: 'หินเล็กคละ', unit: 'คิว', unitPrice: 400, quantity: 10, amount: 4000 }],
        loads: { 'small-stone': { perTrip: 5, trips: 2 } },
        fulfillment: 'delivery',
        deliveryAddress: 'บ้านทุ่งฮั้ว',
        pinLat: 19.2,
        pinLng: 99.6,
        zoneId: 'thung-hua',
        roadDistanceKm: 4.5,
        truckSize: 5,
        trips: 2,
        driverId: null,
        driverWage: 500,
        driverWageManual: true,
        feePerCubic: 40,
        feePerTrip: 100,
        remoteSurcharge: 50,
        deliveryDiscount: 20,
        discountType: 'baht',
        discountValue: 100,
        paymentMethod: null,
        note: 'ทดสอบ',
        linkOrderId: 'ord-9',
      },
      'แอดมิน',
    );

    expect(created.quotationNo).toBe('QT2612-0001');
    expect(rpcMock).toHaveBeenCalledWith(
      'ss_create_quotation',
      expect.objectContaining({
        p_by: 'แอดมิน',
        p_quotation: expect.objectContaining({
          driver_id: null,
          driver_wage: 0,
          driver_wage_manual: false,
          payment_method: null,
          link_order_id: 'ord-9',
          total: 4530,
        }),
      }),
    );
  });

  it('updates a quotation, sets status, deletes, and links/unlinks orders', async () => {
    const current: Quotation = mapQuotation(sampleRow());

    rpcMock.mockResolvedValueOnce({ data: { id: 'quo-1' }, error: null });
    fromMock.mockReturnValueOnce(makeQueryMock({ data: sampleRow({ note: 'ใหม่' }), error: null }));
    const updated = await updateQuotation(
      current,
      {
        quotationDate: '2026-12-18',
        validUntil: '2027-02-01',
        items: current.items,
        deliveryAddress: 'บ้านทุ่งฮั้ว',
        truckSize: 5,
        trips: 2,
        feePerCubic: 40,
        feePerTrip: 100,
        remoteSurcharge: 0,
        deliveryDiscount: 0,
        discountType: 'baht',
        discountValue: 0,
        paymentMethod: 'transfer',
        note: 'ใหม่',
      },
      'แอดมิน',
    );
    expect(updated.note).toBe('ใหม่');
    expect(rpcMock).toHaveBeenLastCalledWith('ss_update_quotation', expect.objectContaining({ p_quotation_id: 'quo-1' }));

    rpcMock.mockResolvedValueOnce({ data: { id: 'quo-1' }, error: null });
    fromMock.mockReturnValueOnce(makeQueryMock({ data: sampleRow({ status: 'approved' }), error: null }));
    const approved = await setQuotationStatus('quo-1', 'approved', 'แอดมิน');
    expect(approved.status).toBe('approved');
    expect(rpcMock).toHaveBeenLastCalledWith('ss_set_quotation_status', {
      p_quotation_id: 'quo-1',
      p_status: 'approved',
      p_by: 'แอดมิน',
    });

    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    await deleteQuotation('quo-1');
    expect(rpcMock).toHaveBeenLastCalledWith('ss_delete_quotation', { p_quotation_id: 'quo-1' });

    rpcMock.mockResolvedValueOnce({ data: { id: 'ord-1' }, error: null });
    fromMock.mockReturnValueOnce(
      makeQueryMock({
        data: {
          id: 'ord-1',
          order_no: 'DO2612-0001',
          receipt_no: null,
          source: 'shop',
          order_date: '2026-12-19',
          customer_id: 'cus-1',
          customer_snapshot: { name: 'สมชาย', phone: '', address: '', taxId: '' },
          fulfillment: 'pickup',
          delivery_address: '',
          pin_lat: null,
          pin_lng: null,
          zone_id: null,
          road_distance_km: null,
          truck_size: null,
          trips: 0,
          driver_id: null,
          fee_per_cubic: 0,
          fee_per_trip: 0,
          remote_surcharge: 0,
          delivery_discount: 0,
          discount_type: 'baht',
          discount_value: 0,
          subtotal: 1000,
          delivery_total: 0,
          discount_amount: 0,
          total: 1000,
          payment_method: 'cash',
          payment_status: 'unpaid',
          paid_at: null,
          delivery_status: 'pickup',
          delivered_at: null,
          cleared: false,
          cleared_at: null,
          driver_wage: 0,
          driver_wage_manual: false,
          note: '',
          cancelled: false,
          verify_token: 'tok-o1',
          status_log: [],
          created_by: null,
          created_at: '',
          items: [],
          quotation_id: 'quo-1',
          quo: { id: 'quo-1', quotation_no: 'QT2612-0001' },
        },
        error: null,
      }),
    );
    const linked = await linkOrderQuotation('ord-1', 'quo-1', 'แอดมิน');
    expect(rpcMock).toHaveBeenLastCalledWith('ss_link_order_quotation', {
      p_order_id: 'ord-1',
      p_quotation_id: 'quo-1',
      p_by: 'แอดมิน',
    });
    expect(linked.quotationId).toBe('quo-1');
    expect(linked.quotationNo).toBe('QT2612-0001');
  });
});

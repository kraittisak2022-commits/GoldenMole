import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Customer, Order, Product, Quotation, Zone } from '../../types';

const {
  getQuotationMock,
  listQuotationsMock,
  getOrderMock,
  listOrdersMock,
  createOrderMock,
  getCustomerMock,
  lockedSourceRef,
} = vi.hoisted(() => ({
  getQuotationMock: vi.fn(),
  listQuotationsMock: vi.fn(),
  getOrderMock: vi.fn(),
  listOrdersMock: vi.fn(),
  createOrderMock: vi.fn(),
  getCustomerMock: vi.fn(),
  lockedSourceRef: { current: null as 'shop' | 'pit' | null },
}));

vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'u1', username: 'admin', displayName: 'แอดมิน', role: 'super_admin' },
    lockedSource: lockedSourceRef.current,
  }),
}));

vi.mock('../../auth/useVisibleSources', () => ({
  useVisibleSources: () => (lockedSourceRef.current ? [lockedSourceRef.current] : ['shop', 'pit']),
}));

const catalogProducts: Product[] = [
  {
    id: 'small-stone',
    name: 'หินเล็กคละ เบอร์ 1-3',
    category: 'stone',
    unit: 'คิว',
    pricePerUnit: 400,
    pickupPricePerUnit: 300,
    sortOrder: 1,
    active: true,
  },
  {
    id: 'fill-sand',
    name: 'ทรายถม',
    category: 'sand',
    unit: 'คิว',
    pricePerUnit: 220,
    pickupPricePerUnit: 200,
    sortOrder: 2,
    active: true,
  },
];

const catalogZones: Zone[] = [
  { id: 'thung-hua', name: 'ทุ่งฮั้ว', feePerCubic: 40, driverFee: 450, driverFee3: 350, sortOrder: 1 },
];

const catalogDrivers = [
  {
    id: 'drv-ko',
    name: 'พี่โก้',
    village: 'ทุ่งฮั้ว',
    routeGroup: 'north' as const,
    truckSize: 5 as const,
    truckCount: 1,
    contacts: [{ label: 'มือถือ', phone: '0811112222' }],
    contactNote: '',
    wagePerTrip: 450,
    active: true,
    sortOrder: 1,
  },
];

vi.mock('../../context/CatalogProvider', () => ({
  useCatalog: () => ({
    products: catalogProducts,
    zones: catalogZones,
    drivers: catalogDrivers,
    settings: {
      company: { nameTh: '', nameEn: '', address: '', taxId: '', phone: '' },
      delivery: { nearKm: 5, customerPerKm: 10, driverPerKm5: 10, driverPerKm3: 10 },
      payment: { promptPayId: '', bankText: '', bankName: '', bankAccountNo: '', bankAccountName: '', qrPayload: '' },
    },
    loading: false,
    error: '',
    zoneById: (id: string | null | undefined) => catalogZones.find((z) => z.id === id),
    driverById: (id: string | null | undefined) => catalogDrivers.find((d) => d.id === id),
  }),
}));

vi.mock('../../data/quotations', () => ({
  getQuotation: getQuotationMock,
  listQuotations: listQuotationsMock,
}));

vi.mock('../../data/orders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../data/orders')>();
  return {
    ...actual,
    getOrder: getOrderMock,
    listOrders: listOrdersMock,
    createOrder: createOrderMock,
  };
});

vi.mock('../../data/customers', () => ({
  getCustomer: getCustomerMock,
  searchCustomers: vi.fn().mockResolvedValue([]),
  saveCustomer: vi.fn(),
}));

vi.mock('../../components/map/DeliveryMap', () => ({
  default: () => <div data-testid="delivery-map" />,
}));

vi.mock('../../lib/roadRoute', () => ({
  fetchRoadRoute: vi.fn().mockResolvedValue(null),
}));

import NewOrderPage from './NewOrderPage';
import { DRAFT_KEY } from './wizardState';

const sampleCustomer: Customer = {
  id: 'cus-1',
  name: 'สมชาย ใจดี',
  aliases: ['เสี่ยบาส'],
  phone: '0931234567',
  address: 'วังเหนือ',
  zoneId: 'thung-hua',
  taxId: '',
  lat: null,
  lng: null,
  isCredit: false,
  note: '',
  createdAt: '',
};

const sampleQuotation = (overrides: Partial<Quotation> = {}): Quotation => ({
  id: 'quo-1',
  quotationNo: 'QT2612-0001',
  source: 'shop',
  quotationDate: '2026-12-18',
  validUntil: '2027-01-17',
  customerId: 'cus-1',
  customer: { name: 'สมชาย ใจดี', phone: '0931234567', address: 'วังเหนือ', taxId: '' },
  customerAliases: ['เสี่ยบาส'],
  fulfillment: 'delivery',
  deliveryAddress: 'บ้านทุ่งฮั้ว หมู่ 3',
  pinLat: 19.2,
  pinLng: 99.6,
  zoneId: 'thung-hua',
  roadDistanceKm: 2.5,
  truckSize: 5,
  trips: 2,
  driverId: 'drv-ko',
  driverWage: 900,
  driverWageManual: false,
  feePerCubic: 55,
  feePerTrip: 120,
  remoteSurcharge: 0,
  deliveryDiscount: 0,
  discountType: 'baht',
  discountValue: 0,
  subtotal: 4200,
  deliveryTotal: 790,
  discountAmount: 0,
  total: 4990,
  paymentMethod: 'cash',
  loads: { 'small-stone': { perTrip: 5, trips: 2 } },
  status: 'open',
  note: 'ส่งเช้า',
  verifyToken: 'tok-q1',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '',
  items: [
    {
      productId: 'small-stone',
      name: 'หินเล็กคละ เบอร์ 1-3',
      unit: 'คิว',
      unitPrice: 370,
      quantity: 10,
      amount: 3700,
      discountPerUnit: 0,
    },
    {
      productId: null,
      name: 'ค่าปั๊มพิเศษ',
      unit: 'เที่ยว',
      unitPrice: 500,
      quantity: 1,
      amount: 500,
      discountPerUnit: 0,
    },
  ],
  ...overrides,
});

const sampleOrder = (overrides: Partial<Order> = {}): Order => ({
  id: 'ord-1',
  orderNo: 'DO2612-0009',
  receiptNo: null,
  source: 'shop',
  orderDate: '2026-12-18',
  customerId: 'cus-1',
  customer: { name: 'สมชาย ใจดี', phone: '0931234567', address: 'วังเหนือ', taxId: '' },
  fulfillment: 'pickup',
  deliveryAddress: '',
  pinLat: null,
  pinLng: null,
  zoneId: null,
  roadDistanceKm: null,
  truckSize: null,
  trips: 0,
  driverId: null,
  feePerCubic: 0,
  feePerTrip: 0,
  remoteSurcharge: 0,
  discountType: 'baht',
  discountValue: 0,
  subtotal: 1500,
  deliveryTotal: 0,
  deliveryDiscount: 0,
  discountAmount: 0,
  total: 1500,
  paymentMethod: 'transfer',
  paymentStatus: 'paid',
  paidAt: null,
  deliveryStatus: 'pickup',
  deliveredAt: null,
  cleared: true,
  clearedAt: null,
  driverWage: 0,
  note: 'รับเอง',
  cancelled: false,
  verifyToken: 'tok-o1',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '',
  items: [
    {
      productId: 'small-stone',
      name: 'หินเล็กคละ เบอร์ 1-3',
      unit: 'คิว',
      unitPrice: 300,
      quantity: 5,
      amount: 1500,
      discountPerUnit: 0,
    },
  ],
  ...overrides,
});

function renderNewOrder(initialEntry = '/new') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/new" element={<NewOrderPage />} />
        <Route path="/bill/order/:id" element={<div>Bill Page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = vi.fn();
  lockedSourceRef.current = null;
  getQuotationMock.mockReset();
  listQuotationsMock.mockReset().mockResolvedValue([]);
  getOrderMock.mockReset();
  listOrdersMock.mockReset().mockResolvedValue([]);
  createOrderMock.mockReset();
  getCustomerMock.mockReset().mockResolvedValue(sampleCustomer);
});

describe('NewOrderPage quotation & order linkage', () => {
  it('loads ?quotation=<id>, preserves priceOverrides & extraItems, skips sessionStorage draft, and submits with quotationId', async () => {
    const user = userEvent.setup();
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ step: 2, state: { source: 'pit' } }));
    const q = sampleQuotation();
    getQuotationMock.mockResolvedValue(q);
    createOrderMock.mockResolvedValue(sampleOrder({ id: 'ord-created', fulfillment: 'pickup', quotationId: q.id, quotationNo: q.quotationNo }));

    renderNewOrder('/new?quotation=quo-1');

    await waitFor(() => {
      expect(screen.getByText('เชื่อมกับใบเสนอราคา QT2612-0001')).toBeInTheDocument();
    });
    expect(document.querySelector('[data-wizard-step="delivery"]')).toBeInTheDocument();
    // Preserves quoted feePerCubic (55) instead of zone default (40)
    expect(screen.getByLabelText(/ค่าส่ง \/ คิว/)).toHaveValue('55');

    // Confirm driver and advance to summary -> confirm -> submit
    await user.click(screen.getByRole('checkbox', { name: /ยืนยันว่ารถ/ }));
    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));
    expect(document.querySelector('[data-wizard-step="summary"]')).toBeInTheDocument();
    expect(screen.getByText('ค่าปั๊มพิเศษ')).toBeInTheDocument();
    expect(screen.getByText('10 คิว × 370 บาท')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));
    expect(document.querySelector('[data-wizard-step="confirm"]')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ยืนยันและออกบิล/ }));

    await waitFor(() => {
      expect(createOrderMock).toHaveBeenCalledTimes(1);
    });
    const [draft] = createOrderMock.mock.calls[0];
    expect(draft.quotationId).toBe('quo-1');
    expect(draft.feePerCubic).toBe(55);
    expect(draft.items).toHaveLength(2);
    expect(draft.items[0]).toMatchObject({ productId: 'small-stone', unitPrice: 370, quantity: 10, amount: 3700 });
    expect(draft.items[1]).toMatchObject({ productId: null, name: 'ค่าปั๊มพิเศษ', unitPrice: 500, quantity: 1, amount: 500 });
  });

  it('picks a quotation from DocumentPickerModal, lets user change or unlink it while keeping filled data', async () => {
    const user = userEvent.setup();
    const q1 = sampleQuotation({ id: 'quo-1', quotationNo: 'QT2612-0001', fulfillment: 'pickup', loads: { 'small-stone': { perTrip: 5, trips: 1 } }, items: [{ productId: 'small-stone', name: 'หินเล็กคละ เบอร์ 1-3', unit: 'คิว', unitPrice: 300, quantity: 5, amount: 1500 }] });
    const q2 = sampleQuotation({ id: 'quo-2', quotationNo: 'QT2612-0002', fulfillment: 'pickup', loads: { 'fill-sand': { perTrip: 3, trips: 1 } }, items: [{ productId: 'fill-sand', name: 'ทรายถม', unit: 'คิว', unitPrice: 200, quantity: 3, amount: 600 }] });
    listQuotationsMock.mockResolvedValue([q1, q2]);
    createOrderMock.mockResolvedValue(sampleOrder({ id: 'ord-new', fulfillment: 'pickup' }));

    renderNewOrder('/new');

    // Open picker from Step 1 quick-action card
    await user.click(screen.getByRole('button', { name: /ดึงข้อมูลจากใบเสนอราคา \/ ออเดอร์เดิม/ }));
    await waitFor(() => {
      expect(screen.getByText(/QT2612-0001/)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /QT2612-0001/ }));
    expect(screen.getByText('เชื่อมกับใบเสนอราคา QT2612-0001')).toBeInTheDocument();
    expect(document.querySelector('[data-wizard-step="summary"]')).toBeInTheDocument();

    // Change linked quotation via quotation-only modal
    await user.click(screen.getByRole('button', { name: 'เปลี่ยน' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'เลือกใบเสนอราคา' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /QT2612-0002/ }));
    expect(screen.getByText('เชื่อมกับใบเสนอราคา QT2612-0002')).toBeInTheDocument();
    expect(screen.getByText('ทรายถม')).toBeInTheDocument();

    // Unlink quotation while keeping filled items and customer
    await user.click(screen.getByRole('button', { name: 'ยกเลิกการเชื่อม' }));
    expect(screen.queryByText(/เชื่อมกับใบเสนอราคา/)).not.toBeInTheDocument();
    expect(screen.getByText('ทรายถม')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));
    await user.click(screen.getByRole('button', { name: /ยืนยันและออกบิล/ }));

    await waitFor(() => {
      expect(createOrderMock).toHaveBeenCalledTimes(1);
    });
    expect(createOrderMock.mock.calls[0][0].quotationId).toBeNull();
    expect(screen.getByText('Bill Page')).toBeInTheDocument();
  });

  it('clones an order from ?fromOrder=<id> without linking quotationId and opens picker on ?pickQuotation=1', async () => {
    getOrderMock.mockResolvedValue(sampleOrder());
    renderNewOrder('/new?fromOrder=ord-1');

    await waitFor(() => {
      expect(document.querySelector('[data-wizard-step="summary"]')).toBeInTheDocument();
    });
    expect(screen.queryByText(/เชื่อมกับใบเสนอราคา/)).not.toBeInTheDocument();
    expect(screen.getByText('หินเล็กคละ เบอร์ 1-3')).toBeInTheDocument();

    listQuotationsMock.mockResolvedValue([sampleQuotation()]);
    renderNewOrder('/new?pickQuotation=1');
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'เลือกใบเสนอราคา' })).toBeInTheDocument();
    });
  });

  it('picks an order from DocumentPickerModal without linking quotationId and clears priceOverrides on manual fulfillment change', async () => {
    const user = userEvent.setup();
    const qCustom = sampleQuotation({
      id: 'quo-custom',
      quotationNo: 'QT2612-0010',
      fulfillment: 'pickup',
      loads: { 'small-stone': { perTrip: 5, trips: 1 } },
      items: [{ productId: 'small-stone', name: 'หินเล็กคละ เบอร์ 1-3', unit: 'คิว', unitPrice: 275, quantity: 5, amount: 1375 }],
    });
    const o1 = sampleOrder({ id: 'ord-pick', orderNo: 'DO2612-0088' });
    listQuotationsMock.mockResolvedValue([qCustom]);
    listOrdersMock.mockResolvedValue([o1]);
    createOrderMock.mockResolvedValue(sampleOrder({ id: 'ord-created-2', fulfillment: 'pickup' }));

    renderNewOrder('/new');

    // Pick quotation with custom unitPrice (275), then navigate back to fulfillment and select pickup manually
    await user.click(screen.getByRole('button', { name: /ดึงใบเสนอราคา \/ ออเดอร์/ }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /QT2612-0010/ })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /QT2612-0010/ }));
    expect(screen.getByText('5 คิว × 275 บาท')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /รับสินค้า/ }));
    await user.click(screen.getByRole('radio', { name: /มารับเอง/ }));
    // Navigate to summary to verify catalog pickup price (300) restored
    await user.click(screen.getByRole('button', { name: /สรุป/ }));
    expect(screen.getByText('5 คิว × 300 บาท')).toBeInTheDocument();

    // Now pick an order via header button -> Orders tab
    await user.click(screen.getByRole('button', { name: /ดึงใบเสนอราคา \/ ออเดอร์/ }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'ออเดอร์' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('tab', { name: 'ออเดอร์' }));
    await user.click(screen.getByRole('button', { name: /DO2612-0088/ }));

    expect(screen.queryByText(/เชื่อมกับใบเสนอราคา/)).not.toBeInTheDocument();
    expect(document.querySelector('[data-wizard-step="summary"]')).toBeInTheDocument();
  });

  it('creates a lump-sum cubic order (กรอกจำนวนคิว เหมา) without entering trips or driver', async () => {
    const user = userEvent.setup();
    const { searchCustomers } = await import('../../data/customers');
    vi.mocked(searchCustomers).mockResolvedValue([sampleCustomer]);
    createOrderMock.mockResolvedValue(
      sampleOrder({
        id: 'ord-bulk',
        fulfillment: 'delivery',
        trips: 0,
        truckSize: null,
        driverId: null,
      }),
    );

    renderNewOrder('/new');

    // Step 1: Source
    await user.click(screen.getByRole('radio', { name: /ร้านวัสดุ/ }));
    // Step 2: Fulfillment -> จัดส่ง
    await user.click(screen.getByRole('radio', { name: /จัดส่ง/ }));
    // Step 3: Products -> switch to กรอกจำนวนคิว (เหมา) and type 25 คิว directly
    await user.click(screen.getByRole('radio', { name: /กรอกจำนวนคิว \(เหมา\)/ }));
    const cubicInput = screen.getByLabelText('จำนวนคิว หินเล็กคละ เบอร์ 1-3');
    await user.clear(cubicInput);
    await user.type(cubicInput, '25');
    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));

    // Step 4: Customer
    await user.type(screen.getByLabelText('ค้นหาลูกค้า'), 'สมชาย');
    await waitFor(() => {
      expect(screen.getByText('สมชาย ใจดี')).toBeInTheDocument();
    });
    await user.click(screen.getByText('สมชาย ใจดี'));

    // Step 5: Delivery (driver optional, enter address + zone + lump-sum delivery surcharge)
    expect(document.querySelector('[data-wizard-step="delivery"]')).toBeInTheDocument();
    expect(screen.getByText(/ซื้อขายแบบเหมา · รวม/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/ที่อยู่จัดส่ง/), 'ไซต์งานหมู่ 5');
    await user.selectOptions(screen.getByLabelText(/ตำบลที่จัดส่ง/), 'thung-hua');
    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));

    // Step 6: Summary -> verify no "0 เที่ยว" text and choose payment method
    expect(document.querySelector('[data-wizard-step="summary"]')).toBeInTheDocument();
    expect(screen.getByText('ซื้อขายแบบเหมา (ไม่ระบุเที่ยวรถ)')).toBeInTheDocument();
    expect(screen.queryByText(/0 เที่ยว/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /โอน/ }));
    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));

    // Step 7: Confirm -> submit and go straight to Bill Page (no driver copy modal since driverId is null)
    expect(document.querySelector('[data-wizard-step="confirm"]')).toBeInTheDocument();
    expect(screen.getByText(/เหมา 25 คิว \(ไม่ระบุเที่ยวรถ\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ยืนยันและออกบิล/ }));

    await waitFor(() => {
      expect(createOrderMock).toHaveBeenCalledTimes(1);
    });
    const [draft] = createOrderMock.mock.calls[0];
    expect(draft.trips).toBe(0);
    expect(draft.truckSize).toBeNull();
    expect(draft.feePerTrip).toBe(0);
    expect(draft.driverId).toBeNull();
    expect(draft.items).toEqual([
      expect.objectContaining({
        productId: 'small-stone',
        quantity: 25,
        unitPrice: 400,
        amount: 10000,
      }),
    ]);
    expect(screen.getByText('Bill Page')).toBeInTheDocument();
  });
});

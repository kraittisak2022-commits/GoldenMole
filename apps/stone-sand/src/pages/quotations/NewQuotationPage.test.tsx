import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Customer, type Driver, type Order, type Product, type Quotation, type Zone } from '../../types';
import { QUOTE_DRAFT_KEY } from './quotationWizardState';

const {
  getOrderMock,
  listOrdersMock,
  getQuotationMock,
  listQuotationsMock,
  createQuotationMock,
  getCustomerMock,
  searchCustomersMock,
} = vi.hoisted(() => ({
  getOrderMock: vi.fn(),
  listOrdersMock: vi.fn(),
  getQuotationMock: vi.fn(),
  listQuotationsMock: vi.fn(),
  createQuotationMock: vi.fn(),
  getCustomerMock: vi.fn(),
  searchCustomersMock: vi.fn(),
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
    name: 'ทรายถม (ทรายขี้เป็ด)',
    category: 'sand',
    unit: 'คิว',
    pricePerUnit: 220,
    pickupPricePerUnit: 200,
    sortOrder: 2,
    active: true,
  },
];

const catalogZones: Zone[] = [
  { id: 'thung-hua', name: 'ทุ่งฮั้ว', feePerCubic: 40, driverFee: 500, driverFee3: 350, sortOrder: 1 },
];

const catalogDrivers: Driver[] = [
  {
    id: 'drv-1',
    name: 'ลุงโก',
    village: 'ทุ่งฮั้ว',
    routeGroup: 'north',
    truckSize: 5,
    truckCount: 1,
    contacts: [{ label: 'มือถือ', phone: '0811112222' }],
    contactNote: '',
    wagePerTrip: 500,
    active: true,
    sortOrder: 1,
  },
];

vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'u1', username: 'admin', displayName: 'แอดมิน', role: 'SuperAdmin', orderSource: null },
    status: 'authenticated',
    isSuperAdmin: true,
    lockedSource: null,
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../../auth/useVisibleSources', () => ({
  useVisibleSources: () => ['shop', 'pit'],
}));

vi.mock('../../context/CatalogProvider', () => ({
  useCatalog: () => ({
    products: catalogProducts,
    zones: catalogZones,
    drivers: catalogDrivers,
    settings: DEFAULT_SETTINGS,
    loading: false,
    error: '',
    reload: vi.fn(),
    zoneById: (id: string | null | undefined) => catalogZones.find((z) => z.id === id),
    zoneByName: (name: string | null | undefined) => catalogZones.find((z) => z.name === name),
    driverById: (id: string | null | undefined) => catalogDrivers.find((d) => d.id === id),
  }),
}));

vi.mock('../../data/orders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../data/orders')>();
  return {
    ...actual,
    getOrder: getOrderMock,
    listOrders: listOrdersMock,
  };
});

vi.mock('../../data/quotations', () => ({
  getQuotation: getQuotationMock,
  listQuotations: listQuotationsMock,
  createQuotation: createQuotationMock,
}));

vi.mock('../../data/customers', () => ({
  getCustomer: getCustomerMock,
  searchCustomers: searchCustomersMock,
  saveCustomer: vi.fn(),
}));

vi.mock('../../components/map/DeliveryMap', () => ({
  default: () => <div data-testid="mock-delivery-map" />,
}));

vi.mock('../../lib/roadRoute', () => ({
  fetchRoadRoute: vi.fn().mockResolvedValue(null),
}));

import NewQuotationPage from './NewQuotationPage';

const sampleCustomer: Customer = {
  id: 'cus-1',
  name: 'สมชาย ใจดี',
  aliases: [],
  phone: '0931234567',
  address: 'บ้านทุ่งฮั้ว',
  zoneId: 'thung-hua',
  taxId: '',
  lat: 19.2,
  lng: 99.6,
  isCredit: false,
  note: '',
  createdAt: '',
};

const sampleOrder: Order = {
  id: 'ord-1',
  orderNo: 'DO2612-0001',
  receiptNo: null,
  source: 'shop',
  orderDate: '2026-12-10',
  customerId: 'cus-1',
  customer: { name: 'สมชาย ใจดี', phone: '0931234567', address: 'บ้านทุ่งฮั้ว', taxId: '' },
  fulfillment: 'delivery',
  deliveryAddress: 'บ้านทุ่งฮั้ว หมู่ 3',
  pinLat: null,
  pinLng: null,
  zoneId: 'thung-hua',
  roadDistanceKm: null,
  truckSize: 5,
  trips: 2,
  driverId: null,
  feePerCubic: 40,
  feePerTrip: 0,
  remoteSurcharge: 0,
  discountType: 'baht',
  discountValue: 0,
  subtotal: 4250,
  deliveryTotal: 400,
  deliveryDiscount: 0,
  discountAmount: 0,
  total: 4650,
  paymentMethod: 'cash',
  paymentStatus: 'paid',
  paidAt: null,
  deliveryStatus: 'delivered',
  deliveredAt: null,
  cleared: true,
  clearedAt: null,
  driverWage: 0,
  note: 'ส่งหน้างาน',
  cancelled: false,
  verifyToken: 'tok-o1',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '',
  items: [
    { productId: 'small-stone', name: 'หินเล็กคละ เบอร์ 1-3', unit: 'คิว', unitPrice: 375, quantity: 10, amount: 3750 },
    { productId: null, name: 'ค่าปั๊มพิเศษ', unit: 'ครั้ง', unitPrice: 500, quantity: 1, amount: 500 },
  ],
};

const sampleQuotation: Quotation = {
  id: 'quo-1',
  quotationNo: 'QT2612-0001',
  source: 'pit',
  quotationDate: '2026-12-15',
  validUntil: '2027-01-14',
  customerId: 'cus-1',
  customer: { name: 'สมชาย ใจดี', phone: '0931234567', address: 'บ้านทุ่งฮั้ว', taxId: '' },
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
  subtotal: 600,
  deliveryTotal: 0,
  discountAmount: 0,
  total: 600,
  paymentMethod: null,
  loads: { 'fill-sand': { perTrip: 3, trips: 1 } },
  status: 'open',
  note: 'มารับเองที่ท่าทราย',
  verifyToken: 'tok-q1',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '',
  items: [
    { productId: 'fill-sand', name: 'ทรายถม (ทรายขี้เป็ด)', unit: 'คิว', unitPrice: 200, quantity: 3, amount: 600 },
  ],
};

function renderPage(initialEntry = '/quotations/new') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/quotations/new" element={<NewQuotationPage />} />
        <Route path="/bill/quotation/:id" element={<div>Quotation Bill Page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = vi.fn();
  getOrderMock.mockReset();
  listOrdersMock.mockReset();
  getQuotationMock.mockReset();
  listQuotationsMock.mockReset();
  createQuotationMock.mockReset();
  getCustomerMock.mockReset();
  searchCustomersMock.mockReset();

  getCustomerMock.mockResolvedValue(sampleCustomer);
  listOrdersMock.mockResolvedValue([sampleOrder]);
  listQuotationsMock.mockResolvedValue([sampleQuotation]);
});

describe('NewQuotationPage', () => {
  it('loads ?fromOrder=..., skips sessionStorage draft, handles optional driver & paymentMethod, and creates linked quotation', async () => {
    const user = userEvent.setup();
    sessionStorage.setItem(
      QUOTE_DRAFT_KEY,
      JSON.stringify({ step: 2, state: { source: 'pit', note: 'stale-draft' } }),
    );
    getOrderMock.mockResolvedValue(sampleOrder);
    createQuotationMock.mockResolvedValue({ ...sampleQuotation, id: 'quo-created' });

    renderPage('/quotations/new?fromOrder=ord-1');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'การจัดส่ง' })).toBeInTheDocument();
    });
    expect(getOrderMock).toHaveBeenCalledWith('ord-1');

    // Driver is optional on quotations — clicking next without selecting a driver succeeds
    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));
    expect(screen.getByRole('heading', { name: 'สรุปยอดและเงื่อนไข' })).toBeInTheDocument();
    expect(screen.getByText('ค่าปั๊มพิเศษ')).toBeInTheDocument();
    expect(screen.getByText(/10 คิว × 375 บาท/)).toBeInTheDocument();
    expect(screen.queryByText('ได้รับเงินแล้ว')).not.toBeInTheDocument();

    // Choose optional "ตามตกลง" payment method
    await user.click(screen.getByRole('radio', { name: /ตามตกลง/ }));
    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));

    expect(screen.getByRole('heading', { name: 'ตรวจสอบใบเสนอราคา' })).toBeInTheDocument();
    expect(screen.getByText('คนขับ: ยังไม่ระบุ (เลือกภายหลังตอนเปิดออเดอร์)')).toBeInTheDocument();
    expect(screen.getByText('ตามตกลง')).toBeInTheDocument();

    const linkCheckbox = screen.getByRole('checkbox', {
      name: /เชื่อมใบเสนอราคานี้กับออเดอร์ DO2612-0001 ทันที/,
    });
    expect(linkCheckbox).not.toBeChecked();
    await user.click(linkCheckbox);

    await user.click(screen.getByRole('button', { name: /บันทึกใบเสนอราคา/ }));

    await waitFor(() => {
      expect(createQuotationMock).toHaveBeenCalledTimes(1);
    });
    const [draft] = createQuotationMock.mock.calls[0];
    expect(draft.driverId).toBeNull();
    expect(draft.paymentMethod).toBeNull();
    expect(draft.linkOrderId).toBe('ord-1');
    expect(draft.items).toHaveLength(2);
    expect(draft.items[0].unitPrice).toBe(375);
    expect(draft.items[1].name).toBe('ค่าปั๊มพิเศษ');

    expect(sessionStorage.getItem(QUOTE_DRAFT_KEY)).toBeNull();
    expect(await screen.findByText('Quotation Bill Page')).toBeInTheDocument();
  });

  it('opens DocumentPickerModal and pulls a quotation with optional paymentMethod', async () => {
    const user = userEvent.setup();
    createQuotationMock.mockResolvedValue({ ...sampleQuotation, id: 'quo-copied' });

    renderPage('/quotations/new');

    expect(screen.getByRole('heading', { name: 'สร้างใบเสนอราคา' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ดึงข้อมูล$/ }));

    await waitFor(() => {
      expect(screen.getByText('QT2612-0001 · 15 ธ.ค. 69')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /สมชาย ใจดี/ }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'สรุปยอดและเงื่อนไข' })).toBeInTheDocument();
    });
    expect(screen.getByRole('radio', { name: /ตามตกลง/ })).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));
    expect(screen.getByRole('heading', { name: 'ตรวจสอบใบเสนอราคา' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /เชื่อมใบเสนอราคานี้กับออเดอร์/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /บันทึกใบเสนอราคา/ }));
    await waitFor(() => {
      expect(createQuotationMock).toHaveBeenCalledTimes(1);
    });
    expect(createQuotationMock.mock.calls[0][0].paymentMethod).toBeNull();
    expect(createQuotationMock.mock.calls[0][0].linkOrderId).toBeNull();
  });

  it('supports ?copy=..., ?linkOrder=..., and validity chips on StepQuotationSource', async () => {
    const user = userEvent.setup();
    getQuotationMock.mockResolvedValue(sampleQuotation);
    createQuotationMock.mockResolvedValue({ ...sampleQuotation, id: 'quo-copy-2' });

    const first = renderPage('/quotations/new?copy=quo-1');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'สรุปยอดและเงื่อนไข' })).toBeInTheDocument();
    });
    expect(getQuotationMock).toHaveBeenCalledWith('quo-1');

    // Edit dates from confirm step to verify validity chips on StepQuotationSource
    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));
    const editButtons = screen.getAllByRole('button', { name: 'แก้ไข' });
    await user.click(editButtons[0]);
    expect(screen.getByRole('heading', { name: 'ประเภทใบเสนอราคา' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ไม่กำหนด' }));
    expect(screen.getByText('ไม่กำหนดวันหมดอายุ')).toBeInTheDocument();
    first.unmount();

    getOrderMock.mockResolvedValue(sampleOrder);
    renderPage('/quotations/new?fromOrder=ord-1&linkOrder=ord-1');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'การจัดส่ง' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));
    await user.click(screen.getByRole('button', { name: /ถัดไป/ }));
    expect(
      screen.getByRole('checkbox', { name: /เชื่อมใบเสนอราคานี้กับออเดอร์ DO2612-0001 ทันที/ }),
    ).toBeChecked();
  });
});

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAsyncCache } from '../../hooks/useAsync';
import { shiftIsoDate, toIsoDate } from '../../lib/format';
import type { Order, Product, Quotation, Zone } from '../../types';

const {
  getQuotationMock,
  updateQuotationMock,
  setQuotationStatusMock,
  deleteQuotationMock,
  linkOrderQuotationMock,
  listOrdersMock,
  useAuthMock,
  useCatalogMock,
} = vi.hoisted(() => ({
  getQuotationMock: vi.fn(),
  updateQuotationMock: vi.fn(),
  setQuotationStatusMock: vi.fn(),
  deleteQuotationMock: vi.fn(),
  linkOrderQuotationMock: vi.fn(),
  listOrdersMock: vi.fn(),
  useAuthMock: vi.fn(),
  useCatalogMock: vi.fn(),
}));

vi.mock('../../data/quotations', () => ({
  getQuotation: getQuotationMock,
  updateQuotation: updateQuotationMock,
  setQuotationStatus: setQuotationStatusMock,
  deleteQuotation: deleteQuotationMock,
  linkOrderQuotation: linkOrderQuotationMock,
  listQuotations: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../data/orders', () => ({
  listOrders: listOrdersMock,
  draftTotals: vi.fn(() => ({
    subtotal: 4000,
    deliveryTotal: 400,
    deliveryDiscount: 0,
    discountAmount: 0,
    total: 4400,
    totalQuantity: 10,
  })),
}));

vi.mock('../../auth/AuthProvider', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../../context/CatalogProvider', () => ({
  useCatalog: useCatalogMock,
}));

vi.mock('../../components/map/DeliveryMap', () => ({
  default: ({ value }: { value: { lat: number; lng: number } | null }) => (
    <div data-testid="delivery-map">{value ? `${value.lat},${value.lng}` : 'no-pin'}</div>
  ),
}));

import QuotationDetailPage from './QuotationDetailPage';

const today = toIsoDate();
const futureDate = shiftIsoDate(today, 30);

const sampleZone: Zone = {
  id: 'z-1',
  name: 'ทุ่งฮั้ว',
  feePerCubic: 40,
  driverFee: 300,
  driverFee3: 250,
  sortOrder: 1,
};

const sampleProduct: Product = {
  id: 'small-stone',
  name: 'หินเล็กคละ',
  category: 'stone',
  unit: 'คิว',
  pricePerUnit: 400,
  pickupPricePerUnit: 350,
  sortOrder: 1,
  active: true,
};

const makeQuotation = (overrides: Partial<Quotation> = {}): Quotation => ({
  id: 'quo-1',
  quotationNo: 'QT2612-0001',
  source: 'shop',
  quotationDate: today,
  validUntil: futureDate,
  customerId: 'cus-1',
  customer: { name: 'สมชาย ใจดี', phone: '0931234567', address: 'วังเหนือ', taxId: '' },
  customerAliases: [],
  fulfillment: 'delivery',
  deliveryAddress: 'บ้านทุ่งฮั้ว',
  pinLat: 19.2,
  pinLng: 99.6,
  zoneId: 'z-1',
  roadDistanceKm: 4.5,
  truckSize: 5,
  trips: 2,
  driverId: null,
  driverWage: 0,
  feePerCubic: 40,
  feePerTrip: 0,
  remoteSurcharge: 0,
  deliveryDiscount: 0,
  discountType: 'baht',
  discountValue: 0,
  subtotal: 4000,
  deliveryTotal: 400,
  discountAmount: 0,
  total: 4400,
  paymentMethod: null,
  loads: { 'small-stone': { perTrip: 5, trips: 2 } },
  status: 'open',
  note: 'ส่งหน้างาน',
  verifyToken: 'tok-q1',
  statusLog: [
    { at: '2026-12-18T01:00:00Z', by: 'แอดมิน', event: 'created' },
    { at: '2026-12-18T02:00:00Z', by: 'แอดมิน', event: 'edited' },
    { at: '2026-12-18T03:00:00Z', by: 'แอดมิน', event: 'status:approved' },
    { at: '2026-12-18T04:00:00Z', by: 'แอดมิน', event: 'ordered:DO2612-0001' },
    { at: '2026-12-18T05:00:00Z', by: 'แอดมิน', event: 'unlinked:DO2612-0001' },
  ],
  createdBy: 'แอดมิน',
  createdAt: '2026-12-18T01:00:00Z',
  items: [{ id: 'qi-1', productId: 'small-stone', name: 'หินเล็กคละ', unit: 'คิว', unitPrice: 400, quantity: 10, amount: 4000 }],
  orders: [],
  ...overrides,
});

const sampleOrder: Order = {
  id: 'ord-9',
  orderNo: 'DO2612-0009',
  receiptNo: null,
  source: 'shop',
  orderDate: today,
  customerId: 'cus-1',
  customer: { name: 'สมชาย ใจดี', phone: '0931234567', address: 'วังเหนือ', taxId: '' },
  fulfillment: 'delivery',
  deliveryAddress: 'บ้านทุ่งฮั้ว',
  pinLat: null,
  pinLng: null,
  zoneId: 'z-1',
  roadDistanceKm: null,
  truckSize: 5,
  trips: 2,
  driverId: null,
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
  paymentStatus: 'unpaid',
  paidAt: null,
  deliveryStatus: 'dispatched',
  deliveredAt: null,
  cleared: false,
  clearedAt: null,
  driverWage: 0,
  note: '',
  cancelled: false,
  verifyToken: 'tok-o9',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '',
  items: [{ productId: 'small-stone', name: 'หินเล็กคละ', unit: 'คิว', unitPrice: 400, quantity: 10, amount: 4000 }],
};

function renderDetail(path = '/quotations/quo-1') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/quotations/:id" element={<QuotationDetailPage />} />
        <Route path="/new" element={<div>New Order Page</div>} />
        <Route path="/quotations" element={<div>Quotations List</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  clearAsyncCache();
  getQuotationMock.mockReset();
  updateQuotationMock.mockReset();
  setQuotationStatusMock.mockReset();
  deleteQuotationMock.mockReset();
  linkOrderQuotationMock.mockReset();
  listOrdersMock.mockReset();

  useAuthMock.mockReturnValue({
    user: { id: 'u1', username: 'admin', displayName: 'แอดมิน', role: 'Admin', orderSource: null },
    status: 'authenticated',
    isSuperAdmin: false,
    lockedSource: null,
    signIn: vi.fn(),
    signOut: vi.fn(),
  });

  useCatalogMock.mockReturnValue({
    products: [sampleProduct],
    zones: [sampleZone],
    drivers: [],
    settings: { company: {}, delivery: {}, payment: {} },
    loading: false,
    error: '',
    reload: vi.fn(),
    zoneById: (id: string | null | undefined) => (id === 'z-1' ? sampleZone : undefined),
    zoneByName: () => undefined,
    driverById: () => undefined,
  });
});

describe('QuotationDetailPage', () => {
  it('renders quotation details, action links, delivery map, and status log timeline', async () => {
    getQuotationMock.mockResolvedValue(makeQuotation());
    renderDetail();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'QT2612-0001' })).toBeInTheDocument();
    });

    expect(screen.getByText('สมชาย ใจดี')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ดูประวัติลูกค้า' })).toHaveAttribute('href', '/customers?open=cus-1');
    expect(screen.getByText('หินเล็กคละ')).toBeInTheDocument();
    expect(screen.getByText('ทุ่งฮั้ว')).toBeInTheDocument();
    expect(screen.getByTestId('delivery-map')).toHaveTextContent('19.2,99.6');

    expect(screen.getByRole('link', { name: /สร้างออเดอร์จากใบเสนอราคานี้/ })).toHaveAttribute(
      'href',
      '/new?quotation=quo-1',
    );
    expect(screen.getByRole('link', { name: /ดู \/ พิมพ์ใบเสนอราคา/ })).toHaveAttribute(
      'href',
      '/bill/quotation/quo-1',
    );
    expect(screen.getByRole('link', { name: /คัดลอก/ })).toHaveAttribute('href', '/quotations/new?copy=quo-1');

    expect(screen.getByText('สร้างใบเสนอราคา')).toBeInTheDocument();
    expect(screen.getByText('แก้ไขใบเสนอราคา')).toBeInTheDocument();
    expect(screen.getByText('สถานะ: อนุมัติแล้ว')).toBeInTheDocument();
    expect(screen.getByText('เชื่อมกับออเดอร์ DO2612-0001')).toBeInTheDocument();
    expect(screen.getByText('ยกเลิกการเชื่อมออเดอร์ DO2612-0001')).toBeInTheDocument();
  });

  it('toggles status between open and approved', async () => {
    const user = userEvent.setup();
    const initial = makeQuotation({ status: 'open' });
    const approved = makeQuotation({ status: 'approved' });
    getQuotationMock.mockResolvedValue(initial);
    setQuotationStatusMock.mockResolvedValue(approved);

    renderDetail();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'QT2612-0001' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('radio', { name: 'อนุมัติแล้ว' }));

    await waitFor(() => {
      expect(setQuotationStatusMock).toHaveBeenCalledWith('quo-1', 'approved', 'แอดมิน');
    });
  });

  it('links an existing order via DocumentPickerModal and unlinks an order', async () => {
    const user = userEvent.setup();
    const initial = makeQuotation({ orders: [], status: 'open' });
    const linked = makeQuotation({
      status: 'ordered',
      orders: [
        {
          id: 'ord-9',
          orderNo: 'DO2612-0009',
          orderDate: today,
          total: 4400,
          paymentStatus: 'unpaid',
          deliveryStatus: 'dispatched',
          cancelled: false,
        },
      ],
    });
    const unlinked = makeQuotation({ orders: [], status: 'open' });

    getQuotationMock.mockResolvedValueOnce(initial).mockResolvedValueOnce(linked).mockResolvedValueOnce(unlinked);
    listOrdersMock.mockResolvedValue([sampleOrder]);
    linkOrderQuotationMock.mockResolvedValue(sampleOrder);

    renderDetail();

    await waitFor(() => {
      expect(screen.getByText('ยังไม่มีออเดอร์ที่เชื่อมโยง')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /เชื่อมกับออเดอร์ที่มีอยู่แล้ว/ }));

    await waitFor(() => {
      expect(listOrdersMock).toHaveBeenCalledWith({
        source: 'shop',
        customerId: undefined,
        limit: 200,
      });
    });

    await user.click(await screen.findByRole('button', { name: /DO2612-0009/ }));

    await waitFor(() => {
      expect(linkOrderQuotationMock).toHaveBeenCalledWith('ord-9', 'quo-1', 'แอดมิน');
    });
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'DO2612-0009' })).toHaveAttribute('href', '/orders/ord-9');
    });
    expect(screen.getByRole('link', { name: /สร้างออเดอร์เพิ่ม/ })).toHaveAttribute('href', '/new?quotation=quo-1');

    // Now unlink the order
    await user.click(screen.getByRole('button', { name: /ยกเลิกการเชื่อม/ }));

    await waitFor(() => {
      expect(linkOrderQuotationMock).toHaveBeenCalledWith('ord-9', null, 'แอดมิน');
    });
    await waitFor(() => {
      expect(screen.getByText('ยังไม่มีออเดอร์ที่เชื่อมโยง')).toBeInTheDocument();
    });
  });

  it('edits quotation via QuotationEditModal and navigates to /new?quotation=...', async () => {
    const user = userEvent.setup();
    const initial = makeQuotation();
    const updated = makeQuotation({ note: 'อัปเดตหมายเหตุ', paymentMethod: 'transfer' });
    getQuotationMock.mockResolvedValue(initial);
    updateQuotationMock.mockResolvedValue(updated);

    renderDetail();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'QT2612-0001' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /แก้ไข/ }));
    expect(screen.getByText('แก้ไขใบเสนอราคา QT2612-0001')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('วิธีชำระเงิน'), 'transfer');
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(updateQuotationMock).toHaveBeenCalledWith(
        initial,
        expect.objectContaining({ paymentMethod: 'transfer' }),
        'แอดมิน',
      );
    });

    await user.click(screen.getByRole('link', { name: /สร้างออเดอร์จากใบเสนอราคานี้/ }));
    expect(screen.getByText('New Order Page')).toBeInTheDocument();
  });

  it('cancels, restores, and deletes a quotation without active linked orders', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const initial = makeQuotation({ orders: [] });
    const cancelled = makeQuotation({ orders: [], status: 'cancelled' });
    const restored = makeQuotation({ orders: [], status: 'open' });

    getQuotationMock.mockResolvedValue(initial);
    setQuotationStatusMock.mockResolvedValueOnce(cancelled).mockResolvedValueOnce(restored);
    deleteQuotationMock.mockResolvedValue(undefined);

    renderDetail();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'QT2612-0001' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /ยกเลิกใบเสนอราคา/ }));
    await waitFor(() => {
      expect(setQuotationStatusMock).toHaveBeenCalledWith('quo-1', 'cancelled', 'แอดมิน');
    });
    expect(screen.getByText('ใบเสนอราคานี้ถูกยกเลิกแล้ว')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /กู้คืนใบเสนอราคา/ }));
    await waitFor(() => {
      expect(setQuotationStatusMock).toHaveBeenCalledWith('quo-1', 'open', 'แอดมิน');
    });

    await user.click(screen.getByRole('button', { name: /ลบใบเสนอราคา/ }));
    await waitFor(() => {
      expect(deleteQuotationMock).toHaveBeenCalledWith('quo-1');
    });
    expect(screen.getByText('Quotations List')).toBeInTheDocument();

    confirmSpy.mockRestore();
  });
});

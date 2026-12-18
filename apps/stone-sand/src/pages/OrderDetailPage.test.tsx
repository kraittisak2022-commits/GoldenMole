import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Order, Quotation } from '../types';

const { getOrderMock, getStatementMock, listQuotationsMock, linkOrderQuotationMock } = vi.hoisted(() => ({
  getOrderMock: vi.fn(),
  getStatementMock: vi.fn(),
  listQuotationsMock: vi.fn(),
  linkOrderQuotationMock: vi.fn(),
}));

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'u1', username: 'admin', displayName: 'แอดมิน', role: 'super_admin' },
    isSuperAdmin: true,
  }),
}));

vi.mock('../context/CatalogProvider', () => ({
  useCatalog: () => ({
    zoneById: () => ({ id: 'thung-hua', name: 'ทุ่งฮั้ว', feePerCubic: 40, driverFee: 450, driverFee3: 350, sortOrder: 1 }),
    driverById: () => undefined,
    drivers: [],
    settings: {
      company: { nameTh: '', nameEn: '', address: '', taxId: '', phone: '' },
      delivery: { nearKm: 5, customerPerKm: 0, driverPerKm5: 0, driverPerKm3: 0 },
      payment: { promptPayId: '', bankText: '', bankName: '', bankAccountNo: '', bankAccountName: '', qrPayload: '' },
    },
  }),
}));

vi.mock('../data/orders', () => ({
  getOrder: getOrderMock,
  markOrderPaid: vi.fn(),
  markOrderUnpaid: vi.fn(),
  setDeliveryStatus: vi.fn(),
  updateOrderFields: vi.fn(),
  deleteOrder: vi.fn(),
}));

vi.mock('../data/statements', () => ({
  getStatement: getStatementMock,
}));

vi.mock('../data/quotations', () => ({
  listQuotations: listQuotationsMock,
  linkOrderQuotation: linkOrderQuotationMock,
}));

vi.mock('../components/map/DeliveryMap', () => ({
  default: () => <div data-testid="delivery-map" />,
}));

vi.mock('../components/OrderEditModal', () => ({
  default: () => null,
}));

import OrderDetailPage from './OrderDetailPage';

const baseOrder = (overrides: Partial<Order> = {}): Order => ({
  id: 'ord-1',
  orderNo: 'DO2612-0001',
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
  paymentMethod: 'cash',
  paymentStatus: 'unpaid',
  paidAt: null,
  deliveryStatus: 'pickup',
  deliveredAt: null,
  cleared: false,
  clearedAt: null,
  driverWage: 0,
  note: '',
  cancelled: false,
  verifyToken: 'tok-o1',
  statusLog: [
    { at: '2026-12-18T01:00:00Z', by: 'แอดมิน', event: 'from_quotation:QT2612-0001' },
    { at: '2026-12-18T02:00:00Z', by: 'แอดมิน', event: 'quotation_linked:QT2612-0001' },
    { at: '2026-12-18T03:00:00Z', by: 'แอดมิน', event: 'quotation_unlinked:QT2612-0001' },
  ],
  createdBy: 'แอดมิน',
  createdAt: '2026-12-18T01:00:00Z',
  items: [{ productId: 'small-stone', name: 'หินเล็กคละ', unit: 'คิว', unitPrice: 300, quantity: 5, amount: 1500 }],
  quotationId: null,
  quotationNo: null,
  ...overrides,
});

const sampleQuotation = (overrides: Partial<Quotation> = {}): Quotation => ({
  id: 'quo-2',
  quotationNo: 'QT2612-0002',
  source: 'shop',
  quotationDate: '2026-12-18',
  validUntil: '2027-01-17',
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
  driverWage: 0,
  feePerCubic: 0,
  feePerTrip: 0,
  remoteSurcharge: 0,
  deliveryDiscount: 0,
  discountType: 'baht',
  discountValue: 0,
  subtotal: 1500,
  deliveryTotal: 0,
  discountAmount: 0,
  total: 1500,
  paymentMethod: 'cash',
  loads: {},
  status: 'open',
  note: '',
  verifyToken: 'tok-q2',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '',
  items: [{ productId: 'small-stone', name: 'หินเล็กคละ', unit: 'คิว', unitPrice: 300, quantity: 5, amount: 1500 }],
  ...overrides,
});

function renderOrderDetail(id = 'ord-1') {
  return render(
    <MemoryRouter initialEntries={[`/orders/${id}`]}>
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getOrderMock.mockReset();
  getStatementMock.mockReset().mockResolvedValue(null);
  listQuotationsMock.mockReset().mockResolvedValue([]);
  linkOrderQuotationMock.mockReset();
});

describe('OrderDetailPage quotation linkage', () => {
  it('displays linked quotation in header, status row, status log, and supports unlinking', async () => {
    const user = userEvent.setup();
    const linked = baseOrder({ quotationId: 'quo-1', quotationNo: 'QT2612-0001' });
    const unlinked = baseOrder({ quotationId: null, quotationNo: null });
    getOrderMock.mockResolvedValue(linked);
    linkOrderQuotationMock.mockResolvedValue(unlinked);

    renderOrderDetail();

    await waitFor(() => {
      expect(screen.getByText('DO2612-0001')).toBeInTheDocument();
    });

    expect(screen.getByText(/· ใบเสนอราคา QT2612-0001/)).toBeInTheDocument();
    expect(screen.getByText('เชื่อมแล้ว')).toBeInTheDocument();

    const quoteLink = screen.getByRole('link', { name: 'QT2612-0001' });
    expect(quoteLink).toHaveAttribute('href', '/quotations/quo-1');
    expect(screen.getByRole('link', { name: /สั่งซ้ำ \/ ดึงไปสร้างออเดอร์ใหม่/ })).toHaveAttribute('href', '/new?fromOrder=ord-1');

    // Status log formatting
    expect(screen.getByText('เปิดออเดอร์จากใบเสนอราคา QT2612-0001')).toBeInTheDocument();
    expect(screen.getByText('เชื่อมใบเสนอราคา QT2612-0001')).toBeInTheDocument();
    expect(screen.getByText('ยกเลิกการเชื่อมใบเสนอราคา QT2612-0001')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'ยกเลิกการเชื่อม' }));
    await waitFor(() => {
      expect(linkOrderQuotationMock).toHaveBeenCalledWith('ord-1', null, 'แอดมิน');
    });
    expect(screen.getByText('ยังไม่เชื่อม')).toBeInTheDocument();
  });

  it('links an unlinked order to a quotation via DocumentPickerModal and shows create-quotation link', async () => {
    const user = userEvent.setup();
    const unlinked = baseOrder();
    const q2 = sampleQuotation();
    const linked = baseOrder({ quotationId: 'quo-2', quotationNo: 'QT2612-0002' });
    getOrderMock.mockResolvedValue(unlinked);
    listQuotationsMock.mockResolvedValue([q2]);
    linkOrderQuotationMock.mockResolvedValue(linked);

    renderOrderDetail();

    await waitFor(() => {
      expect(screen.getByText('ยังไม่เชื่อม')).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: 'ออกใบเสนอราคาจากออเดอร์นี้' })).toHaveAttribute(
      'href',
      '/quotations/new?fromOrder=ord-1&linkOrder=ord-1',
    );

    await user.click(screen.getByRole('button', { name: 'เชื่อมกับใบเสนอราคา' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'เลือกใบเสนอราคา' })).toBeInTheDocument();
    });
    expect(listQuotationsMock).toHaveBeenCalledWith({
      source: 'shop',
      customerId: undefined,
      limit: 200,
    });

    await user.click(screen.getByRole('button', { name: /QT2612-0002/ }));

    await waitFor(() => {
      expect(linkOrderQuotationMock).toHaveBeenCalledWith('ord-1', 'quo-2', 'แอดมิน');
    });
    expect(screen.getByText('เชื่อมแล้ว')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'QT2612-0002' })).toHaveAttribute('href', '/quotations/quo-2');
  });
});

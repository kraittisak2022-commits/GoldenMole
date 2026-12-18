import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAsyncCache } from '../../hooks/useAsync';
import { shiftIsoDate, toIsoDate } from '../../lib/format';
import type { OrderSource, Quotation } from '../../types';

const { listQuotationsMock, useAuthMock } = vi.hoisted(() => ({
  listQuotationsMock: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock('../../data/quotations', () => ({
  listQuotations: listQuotationsMock,
}));

vi.mock('../../auth/AuthProvider', () => ({
  useAuth: useAuthMock,
}));

import QuotationsPage from './QuotationsPage';

const today = toIsoDate();
const futureDate = shiftIsoDate(today, 30);
const pastDate = shiftIsoDate(today, -5);

const makeQuotation = (overrides: Partial<Quotation> = {}): Quotation => ({
  id: 'quo-1',
  quotationNo: 'QT2612-0001',
  source: 'shop',
  quotationDate: today,
  validUntil: futureDate,
  customerId: 'cus-1',
  customer: { name: 'สมชาย ใจดี', phone: '0931234567', address: 'วังเหนือ', taxId: '' },
  customerAliases: ['เสี่ยบาส'],
  fulfillment: 'delivery',
  deliveryAddress: 'บ้านทุ่งฮั้ว',
  pinLat: null,
  pinLng: null,
  zoneId: null,
  roadDistanceKm: null,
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
  loads: {},
  status: 'open',
  note: '',
  verifyToken: 'tok-q1',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '',
  items: [{ productId: 'small-stone', name: 'หินเล็กคละ', unit: 'คิว', unitPrice: 400, quantity: 10, amount: 4000 }],
  orders: [],
  ...overrides,
});

function renderPage(initialEntry = '/quotations') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QuotationsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  clearAsyncCache();
  listQuotationsMock.mockReset();
  useAuthMock.mockReturnValue({
    user: { id: 'u1', username: 'admin', displayName: 'แอดมิน', role: 'Admin', orderSource: null },
    status: 'authenticated',
    isSuperAdmin: false,
    lockedSource: null as OrderSource | null,
    signIn: vi.fn(),
    signOut: vi.fn(),
  });
});

describe('QuotationsPage', () => {
  it('renders rows with status badges, linked order badges, validUntil, and summary totals', async () => {
    const qOpen = makeQuotation();
    const qOrdered = makeQuotation({
      id: 'quo-2',
      quotationNo: 'QT2612-0002',
      source: 'pit',
      customer: { name: 'ร้านสินทวี', phone: '0819998888', address: '', taxId: '' },
      status: 'ordered',
      total: 2500,
      validUntil: null,
      orders: [
        {
          id: 'ord-1',
          orderNo: 'DO2612-0010',
          orderDate: today,
          total: 2500,
          paymentStatus: 'unpaid',
          deliveryStatus: 'dispatched',
          cancelled: false,
        },
      ],
    });
    const qCancelled = makeQuotation({
      id: 'quo-3',
      quotationNo: 'QT2612-0003',
      customer: { name: 'ลูกค้ายกเลิก', phone: '', address: '', taxId: '' },
      status: 'cancelled',
      total: 9999,
    });

    listQuotationsMock.mockResolvedValue([qOpen, qOrdered, qCancelled]);

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('สมชาย ใจดี')).toBeInTheDocument();
    });

    expect(screen.getByRole('heading', { name: 'ใบเสนอราคา' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /สร้างใบเสนอราคา/ })).toHaveAttribute('href', '/quotations/new');
    expect(screen.getByText('3 รายการ')).toBeInTheDocument();
    // Total excludes cancelled (4400 + 2500 = 6900)
    expect(screen.getByText('รวม 6,900.00')).toBeInTheDocument();

    expect(screen.getByText('อ้างอิง DO2612-0010')).toBeInTheDocument();
    expect(screen.getByText('ลูกค้ายกเลิก')).toHaveClass('line-through');

    const firstRow = screen.getByRole('link', { name: /สมชาย ใจดี/ });
    expect(firstRow).toHaveAttribute('href', '/quotations/quo-1');
    expect(within(firstRow).getByText(/ยืนราคาถึง/)).toBeInTheDocument();
  });

  it('filters by status chips, search query, and source toggle', async () => {
    const user = userEvent.setup();
    const qOpen = makeQuotation();
    const qApproved = makeQuotation({
      id: 'quo-2',
      quotationNo: 'QT2612-0002',
      source: 'pit',
      customer: { name: 'บจก. ก่อสร้าง', phone: '0891112222', address: '', taxId: '' },
      customerAliases: ['เสี่ยเอก'],
      status: 'approved',
      total: 3000,
      items: [{ productId: 'fill-sand', name: 'ทรายถม', unit: 'คิว', unitPrice: 300, quantity: 10, amount: 3000 }],
    });
    const qExpired = makeQuotation({
      id: 'quo-3',
      quotationNo: 'QT2612-0003',
      customer: { name: 'หมดอายุแล้ว', phone: '', address: '', taxId: '' },
      status: 'open',
      validUntil: pastDate,
      total: 1000,
    });

    listQuotationsMock.mockResolvedValue([qOpen, qApproved, qExpired]);
    renderPage();

    await waitFor(() => {
      expect(screen.getByText('สมชาย ใจดี')).toBeInTheDocument();
    });

    // Click "อนุมัติแล้ว" filter chip
    const approvedChip = screen.getByRole('button', { name: /อนุมัติแล้ว/ });
    expect(within(approvedChip).getByText('1')).toBeInTheDocument();
    await user.click(approvedChip);
    expect(screen.getByText('บจก. ก่อสร้าง')).toBeInTheDocument();
    expect(screen.queryByText('สมชาย ใจดี')).not.toBeInTheDocument();

    // Click "หมดอายุ" filter chip
    await user.click(screen.getByRole('button', { name: /หมดอายุ/ }));
    expect(screen.getByText('หมดอายุแล้ว')).toBeInTheDocument();
    expect(screen.queryByText('บจก. ก่อสร้าง')).not.toBeInTheDocument();

    // Back to "ทั้งหมด" and filter by SourceToggle ("ท่าทราย")
    await user.click(screen.getByRole('button', { name: /ทั้งหมด/ }));
    await user.click(screen.getByRole('radio', { name: /ท่าทราย/ }));
    expect(screen.getByText('บจก. ก่อสร้าง')).toBeInTheDocument();
    expect(screen.queryByText('สมชาย ใจดี')).not.toBeInTheDocument();

    // Reset source to "ทั้งหมด" and search by alias / item / QT no
    await user.click(screen.getByRole('radio', { name: /ทั้งหมด/ }));
    const search = screen.getByLabelText('ค้นหาใบเสนอราคา');
    await user.type(search, 'QT2612-0001');
    expect(screen.getByText('สมชาย ใจดี')).toBeInTheDocument();
    expect(screen.queryByText('บจก. ก่อสร้าง')).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'ไม่เจอเลย');
    expect(screen.getByText('ไม่พบใบเสนอราคาที่ค้นหา')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'สร้างใบเสนอราคาใหม่' })).toHaveAttribute('href', '/quotations/new');
  });

  it('hides SourceToggle when lockedSource is set', async () => {
    useAuthMock.mockReturnValue({
      user: { id: 'u2', username: 'pit', displayName: 'ท่าทราย', role: 'Admin', orderSource: 'pit' },
      status: 'authenticated',
      isSuperAdmin: false,
      lockedSource: 'pit',
      signIn: vi.fn(),
      signOut: vi.fn(),
    });
    listQuotationsMock.mockResolvedValue([]);

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('ยังไม่มีใบเสนอราคาในช่วงนี้')).toBeInTheDocument();
    });
    expect(screen.queryByRole('radiogroup', { name: 'ประเภทออเดอร์' })).not.toBeInTheDocument();
  });
});

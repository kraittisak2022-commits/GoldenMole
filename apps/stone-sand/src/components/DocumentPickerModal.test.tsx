import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Order, Quotation } from '../types';

const { listQuotationsMock, listOrdersMock } = vi.hoisted(() => ({
  listQuotationsMock: vi.fn(),
  listOrdersMock: vi.fn(),
}));

vi.mock('../data/quotations', () => ({
  listQuotations: listQuotationsMock,
}));

vi.mock('../data/orders', () => ({
  listOrders: listOrdersMock,
}));

import DocumentPickerModal from './DocumentPickerModal';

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
  paymentMethod: 'cash',
  loads: {},
  status: 'open',
  note: '',
  verifyToken: 'tok-q1',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '',
  items: [{ productId: 'small-stone', name: 'หินเล็กคละ', unit: 'คิว', unitPrice: 400, quantity: 10, amount: 4000 }],
  ...overrides,
});

const sampleOrder = (overrides: Partial<Order> = {}): Order => ({
  id: 'ord-1',
  orderNo: 'DO2612-0009',
  receiptNo: null,
  source: 'shop',
  orderDate: '2026-12-18',
  customerId: 'cus-2',
  customer: { name: 'ร้านสินทวี', phone: '0819998888', address: '', taxId: '' },
  customerAliases: ['เจ๊นก'],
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
  subtotal: 1200,
  deliveryTotal: 0,
  deliveryDiscount: 0,
  discountAmount: 0,
  total: 1200,
  paymentMethod: 'cash',
  paymentStatus: 'paid',
  paidAt: null,
  deliveryStatus: 'pickup',
  deliveredAt: null,
  cleared: true,
  clearedAt: null,
  driverWage: 0,
  note: '',
  cancelled: false,
  verifyToken: 'tok-o1',
  statusLog: [],
  createdBy: 'แอดมิน',
  createdAt: '',
  items: [{ productId: 'fill-sand', name: 'ทรายถม', unit: 'คิว', unitPrice: 200, quantity: 6, amount: 1200 }],
  ...overrides,
});

beforeEach(() => {
  listQuotationsMock.mockReset();
  listOrdersMock.mockReset();
});

describe('DocumentPickerModal', () => {
  it('loads quotations & orders, excludes cancelled rows, filters by search, and picks a document', async () => {
    const user = userEvent.setup();
    const q1 = sampleQuotation();
    const qCancelled = sampleQuotation({ id: 'quo-c', quotationNo: 'QT2612-0099', status: 'cancelled' });
    const o1 = sampleOrder();
    const oCancelled = sampleOrder({ id: 'ord-c', orderNo: 'DO2612-0099', cancelled: true });

    listQuotationsMock.mockResolvedValue([q1, qCancelled]);
    listOrdersMock.mockResolvedValue([o1, oCancelled]);

    const onClose = vi.fn();
    const onPickQuotation = vi.fn();
    const onPickOrder = vi.fn();

    render(
      <DocumentPickerModal
        open
        mode="both"
        sourceFilter="shop"
        onClose={onClose}
        onPickQuotation={onPickQuotation}
        onPickOrder={onPickOrder}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('สมชาย ใจดี')).toBeInTheDocument();
    });
    expect(screen.queryByText('QT2612-0099')).not.toBeInTheDocument();
    expect(screen.getByText('หินเล็กคละ 10 คิว')).toBeInTheDocument();
    expect(screen.getByText('4,400.00 บาท')).toBeInTheDocument();

    // Search by item name
    await user.type(screen.getByLabelText('ค้นหาเอกสาร'), 'หินเล็ก');
    expect(screen.getByText('สมชาย ใจดี')).toBeInTheDocument();

    // Switch to orders tab and search by alias
    await user.clear(screen.getByLabelText('ค้นหาเอกสาร'));
    await user.click(screen.getByRole('tab', { name: 'ออเดอร์' }));
    expect(screen.getByText('ร้านสินทวี')).toBeInTheDocument();
    expect(screen.queryByText('DO2612-0099')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('ค้นหาเอกสาร'), 'เจ๊นก');
    await user.click(screen.getByRole('button', { name: /ร้านสินทวี/ }));
    expect(onPickOrder).toHaveBeenCalledWith(o1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('respects quotation-only mode and customerIdFilter', async () => {
    const user = userEvent.setup();
    const q1 = sampleQuotation();
    listQuotationsMock.mockResolvedValue([q1]);

    const onClose = vi.fn();
    const onPickQuotation = vi.fn();

    render(
      <DocumentPickerModal
        open
        mode="quotation-only"
        customerIdFilter="cus-1"
        onClose={onClose}
        onPickQuotation={onPickQuotation}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('สมชาย ใจดี')).toBeInTheDocument();
    });
    expect(listOrdersMock).not.toHaveBeenCalled();
    expect(listQuotationsMock).toHaveBeenCalledWith({
      source: undefined,
      customerId: 'cus-1',
      limit: 200,
    });
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /สมชาย ใจดี/ }));
    expect(onPickQuotation).toHaveBeenCalledWith(q1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

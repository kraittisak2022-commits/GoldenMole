import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FuelSaleOverride, GoldenMoleFuelRecord } from '../lib/goldenMoleFuel';
import type { FaLedgerEntry } from '../types';
import FuelPage from './FuelPage';

const listLedgerEntries = vi.fn();
const saveLedgerEntry = vi.fn();
const deleteLedgerEntry = vi.fn();
const listGoldenMoleFuelRecords = vi.fn();
const syncGoldenMoleFuelPurchasesMonth = vi.fn();
const listFuelSaleOverrides = vi.fn();
const saveFuelSaleOverride = vi.fn();
const deleteFuelSaleOverride = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { username: 'boss', displayName: 'Boss', role: 'SuperAdmin' },
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../data/ledger', () => ({
  listLedgerEntries: (...args: unknown[]) => listLedgerEntries(...args),
  saveLedgerEntry: (...args: unknown[]) => saveLedgerEntry(...args),
  deleteLedgerEntry: (...args: unknown[]) => deleteLedgerEntry(...args),
}));

vi.mock('../data/goldenMoleFuel', async () => {
  const actual = await vi.importActual<typeof import('../lib/goldenMoleFuel')>(
    '../lib/goldenMoleFuel',
  );
  return {
    canSyncGoldenMoleFuelPurchasesMonth: actual.canSyncGoldenMoleFuelPurchasesMonth,
    isGoldenMoleFuelSalesMonth: actual.isGoldenMoleFuelSalesMonth,
    listGoldenMoleFuelRecords: (...args: unknown[]) => listGoldenMoleFuelRecords(...args),
    syncGoldenMoleFuelPurchasesMonth: (...args: unknown[]) =>
      syncGoldenMoleFuelPurchasesMonth(...args),
  };
});

vi.mock('../data/fuelSaleOverrides', () => ({
  listFuelSaleOverrides: (...args: unknown[]) => listFuelSaleOverrides(...args),
  saveFuelSaleOverride: (...args: unknown[]) => saveFuelSaleOverride(...args),
  deleteFuelSaleOverride: (...args: unknown[]) => deleteFuelSaleOverride(...args),
}));

function renderFuelPage(initialEntry = '/fuel?month=2026-10') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <FuelPage />
    </MemoryRouter>,
  );
}

describe('FuelPage October fuel sales out (no main tank)', () => {
  let ledgerDb: FaLedgerEntry[];
  let gmDb: GoldenMoleFuelRecord[];
  let overridesDb: Record<string, FuelSaleOverride>;

  beforeEach(() => {
    ledgerDb = [
      {
        id: 'led-aug-1',
        date: '2026-08-05',
        description: 'น้ำมัน 12,000 ลิตร',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 416280,
        source: 'manual',
        sourceId: null,
      },
      {
        id: 'led-oct-1',
        date: '2026-10-01',
        description: 'คลังน้ำมันลำปาง (ดีเซล)',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 12000,
        amount: 470280, // 39.19 / L
        source: 'manual',
        sourceId: 'fuel:{"vendor":"คลังน้ำมันลำปาง","fuelType":"ดีเซล","liters":12000}',
      },
    ];

    gmDb = [
      {
        id: 'gm-mayor-oct-1',
        date: '2026-10-04',
        time: '14:20',
        category: 'mayor_withdraw',
        fuelType: 'Diesel',
        fuelTypeLabel: 'ดีเซล',
        subjectLabel: 'นายกเบิก',
        liters: 1200,
        amount: 0,
        unitPrice: null,
        description: 'เบิกน้ำมัน: นายกเบิก 1200 ลิตร (ดีเซล · ถังหลัก)',
      },
      {
        id: 'gm-truck-oct-1',
        date: '2026-10-06',
        time: '08:00',
        category: 'mayor_truck',
        fuelType: 'Diesel',
        fuelTypeLabel: 'ดีเซล',
        subjectLabel: 'รถสิบล้อ(นายก)',
        liters: 100,
        amount: 0,
        unitPrice: null,
        description: 'เติมน้ำมันรถยนต์: รถสิบล้อ(นายก) 100 ลิตร (ดีเซล · ถังหลัก)',
      },
    ];

    overridesDb = {};

    listLedgerEntries.mockImplementation(async () => ledgerDb);
    listGoldenMoleFuelRecords.mockImplementation(async () => gmDb);
    syncGoldenMoleFuelPurchasesMonth.mockReset();
    syncGoldenMoleFuelPurchasesMonth.mockResolvedValue({
      synced: true,
      stats: {
        monthKey: '2026-11',
        stockInRecords: 2,
        totalLiters: 16600,
        unpricedRecords: 2,
      },
      upsertedCount: 2,
      deletedCount: 0,
    });
    listFuelSaleOverrides.mockImplementation(async () => ({ ...overridesDb }));
    saveFuelSaleOverride.mockImplementation(
      async (input: { txId: string; pricePerLiter: number | null; amount: number | null }) => {
        const saved: FuelSaleOverride = {
          txId: input.txId,
          pricePerLiter: input.pricePerLiter,
          amount: input.amount,
        };
        overridesDb[input.txId] = saved;
        return saved;
      },
    );
    deleteFuelSaleOverride.mockImplementation(async (txId: string) => {
      delete overridesDb[txId];
    });
    saveLedgerEntry.mockReset();
    deleteLedgerEntry.mockReset();
  });

  it('displays October นายกเบิก and รถสิบล้อ(นายก) fuel sales out with price/liter, amount, net purchase, and no main-tank section', async () => {
    const user = userEvent.setup();
    renderFuelPage('/fuel?month=2026-10');

    await waitFor(() => {
      expect(screen.getByText('คลังน้ำมันลำปาง')).toBeInTheDocument();
      expect(screen.getByText('เบิกน้ำมัน: นายกเบิก 1200 ลิตร (ดีเซล · ถังหลัก)')).toBeInTheDocument();
    });

    // Main-tank section & KPI must be completely removed
    expect(screen.queryByText(/เพิ่มเข้าถังหลัก/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'นำไปบันทึกซื้อ' })).not.toBeInTheDocument();

    // 1,200 L * 39.19 = 47,028 and 100 L * 39.19 = 3,919 -> total sales 50,947
    // Net purchase = 470,280 - 50,947 = 419,333
    expect(screen.getAllByText('ขายน้ำมันออก').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('47,028').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('3,919').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('50,947').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('419,333')).toBeInTheDocument();

    const tablist = screen.getByRole('tablist', { name: 'กรองรายการขายน้ำมันออก' });
    await user.click(within(tablist).getByRole('tab', { name: /รถสิบล้อ\(นายก\)/ }));

    expect(
      screen.getByText('เติมน้ำมันรถยนต์: รถสิบล้อ(นายก) 100 ลิตร (ดีเซล · ถังหลัก)'),
    ).toBeInTheDocument();
    expect(screen.queryByText('เบิกน้ำมัน: นายกเบิก 1200 ลิตร (ดีเซล · ถังหลัก)')).not.toBeInTheDocument();
  });

  it('allows editing sale price/amount per item without writing to fa_ledger_entries and supports resetting to auto price', async () => {
    const user = userEvent.setup();
    renderFuelPage('/fuel?month=2026-10');

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'แก้ราคา' })).toHaveLength(2);
    });

    await user.click(screen.getAllByRole('button', { name: 'แก้ราคา' })[1]);
    const dialog = screen.getByRole('dialog', { name: 'แก้ไขราคาขายน้ำมันออก' });

    const priceInput = within(dialog).getByLabelText('ราคาขาย/ลิตร (บาท)');
    const amountInput = within(dialog).getByLabelText('ยอดเงินขาย (บาท)');
    expect(priceInput).toHaveValue(39.19);
    expect(amountInput).toHaveValue(3919);

    await user.clear(priceInput);
    await user.type(priceInput, '42');
    expect(amountInput).toHaveValue(4200);

    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(saveFuelSaleOverride).toHaveBeenCalledWith({
        txId: 'gm-truck-oct-1',
        pricePerLiter: 42,
        amount: 4200,
        updatedBy: 'boss',
      });
    });
    expect(saveLedgerEntry).not.toHaveBeenCalled();
    expect(screen.getByText('กำหนดเอง')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'แก้ราคา' })[1]);
    const dialog2 = screen.getByRole('dialog', { name: 'แก้ไขราคาขายน้ำมันออก' });
    await user.click(within(dialog2).getByRole('button', { name: 'คืนค่าอัตโนมัติ' }));

    await waitFor(() => {
      expect(deleteFuelSaleOverride).toHaveBeenCalledWith('gm-truck-oct-1');
    });
    expect(screen.queryByText('กำหนดเอง')).not.toBeInTheDocument();
  });

  it('only renders GoldenMole fuel sales section for October (2026-10) and hides it on other months', async () => {
    const user = userEvent.setup();
    renderFuelPage('/fuel?month=2026-08');

    await waitFor(() => {
      expect(screen.getByText('น้ำมัน 12,000 ลิตร')).toBeInTheDocument();
    });

    expect(screen.queryByRole('tablist', { name: 'กรองรายการขายน้ำมันออก' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ดูเดือนตุลาคม 2569' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'ดูเดือนตุลาคม 2569' }));
    await waitFor(() => {
      expect(screen.getByRole('tablist', { name: 'กรองรายการขายน้ำมันออก' })).toBeInTheDocument();
    });
  });

  it('isolates GoldenMole fetch errors on October without breaking the accounting purchases table', async () => {
    listGoldenMoleFuelRecords.mockRejectedValueOnce(new Error('network timeout'));
    renderFuelPage('/fuel?month=2026-10');

    await waitFor(() => {
      expect(screen.getByText('คลังน้ำมันลำปาง')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('network timeout');
    });
  });

  it('auto-syncs November StockIn purchases and sales out directly from the database without a manual sync button', async () => {
    ledgerDb.push({
      id: 'led-gm-fuel-nov-1',
      date: '2026-11-12',
      description: 'รับเข้าถังหลัก (เว็บหลัก) (ดีเซล)',
      categoryId: 'cat-fuel',
      entryType: 'expense',
      quantity: 8600,
      amount: 0,
      paidBy: 'AB',
      source: 'manual',
      sourceId: 'fuel:{"vendor":"รับเข้าถังหลัก (เว็บหลัก)","fuelType":"ดีเซล","liters":8600}',
      createdBy: 'goldenmole',
    });

    listGoldenMoleFuelRecords.mockImplementation(async (mKey?: string) => {
      if (mKey === '2026-11') {
        return [
          {
            id: 'gm-mayor-nov-1',
            date: '2026-11-01',
            time: '10:00',
            category: 'mayor_withdraw',
            fuelType: 'Diesel',
            fuelTypeLabel: 'ดีเซล',
            subjectLabel: 'นายกเบิก',
            liters: 1200,
            amount: 0,
            unitPrice: null,
            description: 'เบิกน้ำมัน: นายกเบิก 1200 ลิตร (ดีเซล · ถังหลัก)',
          },
        ];
      }
      return gmDb;
    });

    renderFuelPage('/fuel?month=2026-11');

    await waitFor(() => {
      expect(syncGoldenMoleFuelPurchasesMonth).toHaveBeenCalledWith('2026-11', { mode: 'auto' });
      expect(listGoldenMoleFuelRecords).toHaveBeenCalledWith('2026-11');
      expect(screen.getByText('รับเข้าถังหลัก (เว็บหลัก)')).toBeInTheDocument();
    });

    expect(
      screen.queryByRole('button', { name: 'ดึงข้อมูลน้ำมันจากเว็บหลัก' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('รอใส่ยอดเงิน')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ใส่ยอดเงิน' })).toBeInTheDocument();
    expect(
      screen.getByText('เบิกน้ำมัน: นายกเบิก 1200 ลิตร (ดีเซล · ถังหลัก)'),
    ).toBeInTheDocument();
  });

  it('keeps the month filter bar mobile-safe without rigid flex-nowrap overflow', async () => {
    renderFuelPage('/fuel?month=2026-10');
    const monthSelect = await screen.findByLabelText('เดือน');
    const row = monthSelect.parentElement;
    expect(row?.className).toContain('flex-wrap');
    expect(row?.className).not.toContain('flex-nowrap');
    expect(monthSelect.className).toContain('min-w-0');
  });

  it('strips เบิกสำรองจ่าย prefix and trailing payer name from reimbursement fuel rows', async () => {
    ledgerDb = [
      {
        id: 'led-reimb-fuel-1',
        date: '2026-12-02',
        description: 'เบิกสำรองจ่าย: ค่าน้ำมันรถยนต์พี่เย็ม (จ่ายเงิดสด 1,000.-) (พี่เยม)',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 1000,
        source: 'reimbursement',
        sourceId: 'reimb-fuel-1',
      },
      {
        id: 'led-reimb-fuel-2',
        date: '2026-12-02',
        description: 'เบิกสำรองจ่าย: ค่าน้ำมันเบนซิน 95 (พี่เยม)',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 500,
        source: 'reimbursement',
        sourceId: 'reimb-fuel-2',
      },
    ];

    renderFuelPage('/fuel?month=2026-12');

    await waitFor(() => {
      expect(screen.getByText('ค่าน้ำมันรถยนต์พี่เย็ม (จ่ายเงิดสด 1,000.-)')).toBeInTheDocument();
      expect(screen.getByText('ค่าน้ำมันเบนซิน 95')).toBeInTheDocument();
    });
    expect(screen.queryByText(/เบิกสำรองจ่าย:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\(พี่เยม\)/)).not.toBeInTheDocument();
  });
});

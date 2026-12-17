import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EXCAVATOR_PARTS_CATEGORY_ID } from '../lib/excavatorSummary';
import { encodeFleetLogMeta } from '../lib/fleetMeta';
import type { FaCategory, FaFleetAsset, FaFleetLog, FaLedgerEntry } from '../types';
import ExcavatorSlipPanel from './ExcavatorSlipPanel';

const EXCAVATORS: FaFleetAsset[] = [
  { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
  { id: 'fleet-exc-titan', name: 'SK200-10 (ไททัน)', dailyRate: 3700, inactive: false },
  { id: 'fleet-exc-sdlg', name: 'พ่อหลวงพูล SDLG (E6210H)', dailyRate: 4000, inactive: false },
];

const CATEGORIES: FaCategory[] = [
  { id: EXCAVATOR_PARTS_CATEGORY_ID, name: 'อะไหล่รถแมคโค', kind: 'expense', sortOrder: 1, archived: false },
];

const LOGS: FaFleetLog[] = [
  {
    id: 'exc-g-01',
    workDate: '2026-12-01',
    assetId: 'fleet-exc-golden',
    driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700, paid: false }),
    workDays: 1,
    otAmount: 0,
    incomeAmount: 0,
    totalCost: 3800,
    dailyRateSnapshot: 3800,
    assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
  },
  {
    id: 'exc-g-02',
    workDate: '2026-12-02',
    assetId: 'fleet-exc-golden',
    driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700, paid: false }),
    workDays: 1,
    otAmount: 0,
    incomeAmount: 0,
    totalCost: 3800,
    dailyRateSnapshot: 3800,
    assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
  },
  {
    id: 'exc-t-01',
    workDate: '2026-12-01',
    assetId: 'fleet-exc-titan',
    driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'โอเว่น', driverWage: 800, paid: false }),
    workDays: 1,
    otAmount: 0,
    incomeAmount: 0,
    totalCost: 3700,
    dailyRateSnapshot: 3700,
    assetNameSnapshot: 'SK200-10 (ไททัน)',
  },
  {
    id: 'exc-sdlg-01',
    workDate: '2026-12-01',
    assetId: 'fleet-exc-sdlg',
    driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'พี่นิก', driverWage: 700, paid: true }),
    workDays: 1,
    otAmount: 0,
    incomeAmount: 0,
    totalCost: 4000,
    dailyRateSnapshot: 4000,
    assetNameSnapshot: 'พ่อหลวงพูล SDLG (E6210H)',
  },
  {
    id: 'exc-sdlg-16',
    workDate: '2026-12-16',
    assetId: 'fleet-exc-sdlg',
    driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'พี่นิก', driverWage: 700, paid: false }),
    workDays: 1,
    otAmount: 0,
    incomeAmount: 0,
    totalCost: 4000,
    dailyRateSnapshot: 4000,
    assetNameSnapshot: 'พ่อหลวงพูล SDLG (E6210H)',
  },
];

const PARTS_LEDGER: FaLedgerEntry[] = [
  {
    id: 'led-part-1',
    date: '2026-12-10',
    description: 'อะไหล่รถแมคโคร',
    categoryId: EXCAVATOR_PARTS_CATEGORY_ID,
    entryType: 'expense',
    quantity: 1,
    amount: 1300,
    source: 'manual',
  },
];

describe('ExcavatorSlipPanel', () => {
  it('renders combined monthly excavator bundle slip with parts deductions and triggers window.print', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <ExcavatorSlipPanel
        monthKey="2026-12"
        monthOptions={['2026-12']}
        onMonthChange={vi.fn()}
        excavators={EXCAVATORS}
        logs={LOGS}
        monthLedgerExpenses={PARTS_LEDGER}
        categories={CATEGORIES}
      />,
    );

    const slip = screen.getByRole('article', { name: 'สลิปรวมค่าเช่ารถแม็คโครรายเดือน' });
    // Golden (2 * 3,800 = 7,600) + Titan (1 * 3,700 = 3,700) = 11,300 rental - 1,300 parts = 10,000 net pay
    expect(within(slip).getByText('SK200-8 (น้องโกลเด้น)')).toBeInTheDocument();
    expect(within(slip).getByText('SK200-10 (ไททัน)')).toBeInTheDocument();
    expect(within(slip).queryByText('พ่อหลวงพูล SDLG (E6210H)')).not.toBeInTheDocument();
    expect(within(slip).getByText(/อะไหล่รถแมคโคร/)).toBeInTheDocument();
    expect(within(slip).getByText('10,000 บาท')).toBeInTheDocument();
    expect(within(slip).getByText(/หนึ่งหมื่นบาทถ้วน/)).toBeInTheDocument();
    expect(within(slip).getByText(/วันที่ 1–2 \(2 วัน\)/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /พิมพ์สลิป/ }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
  });

  it('switches to a half-month machine (พ่อหลวงพูล SDLG) and toggles between Period 1, Period 2, and full month', async () => {
    const user = userEvent.setup();

    render(
      <ExcavatorSlipPanel
        monthKey="2026-12"
        monthOptions={['2026-12']}
        onMonthChange={vi.fn()}
        excavators={EXCAVATORS}
        logs={LOGS}
        monthLedgerExpenses={PARTS_LEDGER}
        categories={CATEGORIES}
      />,
    );

    await user.selectOptions(
      screen.getByLabelText('เลือกรูปแบบสลิป / รถแม็คโคร'),
      'fleet-exc-sdlg',
    );

    const slip = screen.getByRole('article', {
      name: 'สลิปค่าเช่ารถแม็คโคร พ่อหลวงพูล SDLG (E6210H)',
    });
    // Defaults to Period 1 (1–15): 1 day = 4,700 gross - 700 driver = 4,000 net pay, paid = จ่ายแล้ว
    expect(within(slip).getByText(/งวดที่ 1 \(วันที่ 1 – 15 ธันวาคม 2569\)/)).toBeInTheDocument();
    expect(within(slip).getByText('4,000 บาท')).toBeInTheDocument();
    expect(within(slip).getByText('จ่ายแล้ว')).toBeInTheDocument();

    // Switch to full month -> 2 days = 8,000 net pay
    await user.selectOptions(screen.getByLabelText('งวดการจ่าย'), 'monthly');
    expect(within(slip).getByText('8,000 บาท')).toBeInTheDocument();
    expect(within(slip).getByText(/วันที่ 1, 16 \(รวม 2 วัน\)/)).toBeInTheDocument();
  });
});

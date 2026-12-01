import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PayrollPaymentEntry } from '../lib/payrollMeta';
import PayrollPaymentSummaryPanel from './PayrollPaymentSummaryPanel';

const DAILY_ENTRIES: PayrollPaymentEntry[] = [
  {
    key: 'daily:e1',
    employeeId: 'e1',
    name: 'ลุงทองดี',
    groupLabel: 'คนงานรายวัน',
    periodKind: 'daily',
    paymentMethod: 'cash',
    totalEarnings: 7500,
    advanceAmount: 1000,
    netPay: 6500,
    paid: false,
  },
  {
    key: 'daily:e2',
    employeeId: 'e2',
    name: 'วิชัย ขยัน',
    groupLabel: 'คนงานรายวัน',
    periodKind: 'daily',
    paymentMethod: 'transfer',
    totalEarnings: 6000,
    advanceAmount: 0,
    netPay: 6000,
    paid: true,
  },
  {
    key: 'daily:d1',
    employeeId: 'd1',
    name: 'นุ',
    groupLabel: 'คนขับรถรายวัน',
    periodKind: 'daily',
    paymentMethod: null,
    totalEarnings: 9000,
    advanceAmount: 500,
    netPay: 8500,
    paid: false,
  },
  {
    key: 'daily:e-zero',
    employeeId: 'e-zero',
    name: 'คนไม่มีวันทำงาน',
    groupLabel: 'คนงานรายวัน',
    periodKind: 'daily',
    paymentMethod: 'cash',
    totalEarnings: 0,
    advanceAmount: 0,
    netPay: 0,
    paid: false,
  },
];

const MONTHLY_ENTRIES: PayrollPaymentEntry[] = [
  {
    key: 'monthly:m1',
    employeeId: 'm1',
    name: 'สมชาย บริหาร',
    groupLabel: 'ผู้จัดการ',
    periodKind: 'monthly',
    paymentMethod: 'transfer',
    totalEarnings: 35000,
    advanceAmount: 5000,
    netPay: 30000,
    paid: false,
  },
  {
    key: 'monthly:m2',
    employeeId: 'm2',
    name: 'สุดา บัญชี',
    groupLabel: 'บัญชี',
    periodKind: 'monthly',
    paymentMethod: 'cash',
    totalEarnings: 18000,
    advanceAmount: 0,
    netPay: 18000,
    paid: false,
  },
];

describe('PayrollPaymentSummaryPanel', () => {
  it('separates cash, bank transfer, and unset payouts, hides 0-baht rows by default, and allows quick-assigning unset workers', async () => {
    const user = userEvent.setup();
    const onChangePaymentMethod = vi.fn().mockResolvedValue(undefined);
    const onTogglePaid = vi.fn().mockResolvedValue(undefined);
    const onToggleIncludeMonthly = vi.fn();

    render(
      <PayrollPaymentSummaryPanel
        monthKey="2026-10"
        half="1-15"
        dailyEntries={DAILY_ENTRIES}
        monthlyEntries={MONTHLY_ENTRIES}
        includeMonthly={false}
        onToggleIncludeMonthly={onToggleIncludeMonthly}
        busy={false}
        onChangePaymentMethod={onChangePaymentMethod}
        onTogglePaid={onTogglePaid}
      />,
    );

    // Cash table shows ลุงทองดี (6,500) and hides 0-baht worker by default
    const cashTable = screen.getByRole('table', { name: 'ตารางรายการเตรียมเงินสด' });
    expect(within(cashTable).getByText('ลุงทองดี')).toBeInTheDocument();
    expect(within(cashTable).queryByText('คนไม่มีวันทำงาน')).not.toBeInTheDocument();
    expect(within(cashTable).getByText('รวมเตรียมเงินสดทั้งสิ้น (1 รายการ)')).toBeInTheDocument();

    // Transfer table shows วิชัย ขยัน (6,000)
    const transferTable = screen.getByRole('table', { name: 'ตารางรายการเงินโอน' });
    expect(within(transferTable).getByText('วิชัย ขยัน')).toBeInTheDocument();
    expect(within(transferTable).getByText('รวมยอดโอนทั้งสิ้น (1 รายการ)')).toBeInTheDocument();

    // Unset table shows นุ (8,500) with quick-assign buttons
    const unsetTable = screen.getByRole('table', {
      name: 'ตารางรายชื่อที่ยังไม่ระบุช่องทางรับเงิน',
    });
    expect(within(unsetTable).getByText('นุ')).toBeInTheDocument();
    await user.click(within(unsetTable).getByRole('button', { name: 'กำหนด เงินสด ให้ นุ' }));
    expect(onChangePaymentMethod).toHaveBeenCalledWith(
      expect.objectContaining({ employeeId: 'd1', periodKind: 'daily' }),
      'cash',
    );

    // Toggle paid checkbox inside Cash table
    await user.click(within(cashTable).getByLabelText('สถานะจ่ายเงิน ลุงทองดี'));
    expect(onTogglePaid).toHaveBeenCalledWith(
      expect.objectContaining({ employeeId: 'e1' }),
      true,
    );

    // Toggle includeMonthly checkbox
    await user.click(screen.getByLabelText(/รวมเงินเดือนพนักงานประจำ/));
    expect(onToggleIncludeMonthly).toHaveBeenCalledWith(true);
  });

  it('includes monthly staff in cash and transfer totals when includeMonthly is enabled and supports filtering', async () => {
    const user = userEvent.setup();
    render(
      <PayrollPaymentSummaryPanel
        monthKey="2026-10"
        half="16-end"
        dailyEntries={DAILY_ENTRIES}
        monthlyEntries={MONTHLY_ENTRIES}
        includeMonthly={true}
        onToggleIncludeMonthly={vi.fn()}
        busy={false}
        onChangePaymentMethod={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    // Cash = 6,500 (ลุงทองดี) + 18,000 (สุดา) = 24,500 (2 items)
    // Transfer = 6,000 (วิชัย) + 30,000 (สมชาย) = 36,000 (2 items)
    const cashTable = screen.getByRole('table', { name: 'ตารางรายการเตรียมเงินสด' });
    expect(within(cashTable).getByText('รวมเตรียมเงินสดทั้งสิ้น (2 รายการ)')).toBeInTheDocument();
    expect(within(cashTable).getByText('24,500')).toBeInTheDocument();

    const transferTable = screen.getByRole('table', { name: 'ตารางรายการเงินโอน' });
    expect(within(transferTable).getByText('รวมยอดโอนทั้งสิ้น (2 รายการ)')).toBeInTheDocument();
    expect(within(transferTable).getByText('36,000')).toBeInTheDocument();

    // Filter to เงินสด only hides transfer & unset tables
    await user.click(screen.getByRole('button', { name: 'เงินสด (2)' }));
    expect(screen.getByRole('table', { name: 'ตารางรายการเตรียมเงินสด' })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'ตารางรายการเงินโอน' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('table', { name: 'ตารางรายชื่อที่ยังไม่ระบุช่องทางรับเงิน' }),
    ).not.toBeInTheDocument();
  });
});

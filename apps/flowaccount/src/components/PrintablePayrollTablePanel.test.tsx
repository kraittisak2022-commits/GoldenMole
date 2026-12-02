import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PrintablePayrollTablePanel, {
  type PrintableDailyWorkerRow,
  type PrintableMonthlyWorkerRow,
} from './PrintablePayrollTablePanel';

describe('PrintablePayrollTablePanel', () => {
  const dayNums = [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30];

  const dailyRows: PrintableDailyWorkerRow[] = [
    {
      emp: { id: 'w1', name: 'ตาเปลี่ยน', type: 'daily', basePay: 200, inactive: false },
      groupLabel: 'รายวัน',
      basePay: 200,
      dayCells: { 16: '200', 17: '200' },
      workedDays: 15,
      leaveDays: 0,
      regularWage: 3000,
      otHours: 0,
      otAmount: 0,
      nightCount: 15,
      nightAmount: 3000,
      specialAmount: 0,
      totalEarnings: 6000,
      advanceAmount: 0,
      netPay: 6000,
      paymentMethod: 'cash',
      paid: false,
      note: '',
    },
    {
      emp: { id: 'd1', name: 'นุ', type: 'daily_driver', basePay: 650, inactive: false },
      groupLabel: 'คนขับรถ',
      basePay: 650,
      dayCells: { 16: '650', 17: 'ลา' },
      workedDays: 15,
      leaveDays: 1,
      regularWage: 9750,
      otHours: 12,
      otAmount: 1200,
      nightCount: 12,
      nightAmount: 1200,
      specialAmount: 0,
      totalEarnings: 12150,
      advanceAmount: 6000,
      netPay: 6150,
      paymentMethod: 'transfer',
      paid: false,
      note: 'ขับพี่ยักษ์ใหญ่',
    },
    {
      emp: { id: 'emp-night-1', name: 'พ่อนา', type: 'daily', basePay: 0, inactive: false },
      groupLabel: 'เฝ้าท่า',
      basePay: 200,
      dayCells: { 16: '200', 17: '200' },
      workedDays: 0,
      leaveDays: 0,
      regularWage: 0,
      otHours: 0,
      otAmount: 0,
      nightCount: 15,
      nightAmount: 3000,
      specialAmount: 0,
      totalEarnings: 3000,
      advanceAmount: 0,
      netPay: 3000,
      paymentMethod: 'cash',
      paid: false,
      note: '',
    },
    {
      emp: { id: 'w-zero', name: 'คนว่างงาน', type: 'daily', basePay: 500, inactive: false },
      groupLabel: 'รายวัน',
      basePay: 500,
      dayCells: {},
      workedDays: 0,
      leaveDays: 0,
      regularWage: 0,
      otHours: 0,
      otAmount: 0,
      nightCount: 0,
      nightAmount: 0,
      specialAmount: 0,
      totalEarnings: 0,
      advanceAmount: 0,
      netPay: 0,
      paymentMethod: null,
      paid: false,
      note: '',
    },
  ];

  const monthlyRows: PrintableMonthlyWorkerRow[] = [
    {
      emp: { id: 'm1', name: 'พี่เยม', type: 'monthly', basePay: 23000, inactive: false },
      position: 'ผู้จัดการสนาม',
      paidByLabel: 'A และ B',
      basePay: 23000,
      positionAllowance: 0,
      otAmount: 0,
      otherIncome: 0,
      totalEarnings: 23000,
      advanceAmount: 11500,
      netPay: 11500,
      paymentMethod: 'transfer',
      paid: false,
      note: '',
    },
  ];

  it('renders full day-by-day printable table in A4 landscape by default, skips 0-activity workers unless toggled, and switches to A4 portrait summary mode', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    const { unmount } = render(
      <PrintablePayrollTablePanel
        monthKey="2026-11"
        half="16-end"
        dayNums={dayNums}
        dailyRows={dailyRows}
        monthlyRows={monthlyRows}
        includeMonthly={false}
        onToggleIncludeMonthly={vi.fn()}
      />,
    );

    // Default @page rule is A4 landscape for the 15-day full grid
    const styleEl = document.querySelector('style[data-payroll-table-page-size]');
    expect(styleEl).not.toBeNull();
    expect(styleEl?.textContent).toContain('size: A4 landscape');

    const table = screen.getByRole('table', { name: 'ตารางพิมพ์เงินเดือนและค่าแรงพนักงาน' });
    expect(within(table).getByText('ตาเปลี่ยน')).toBeInTheDocument();
    expect(within(table).getByText('นุ')).toBeInTheDocument();
    expect(within(table).getByText('พ่อนา')).toBeInTheDocument();
    expect(within(table).queryByText('คนว่างงาน')).not.toBeInTheDocument();

    // Exact footer totals: regular 12,750 | OT 1,200 | night 7,200 | totalEarnings 21,150 | advance 6,000 | netPay 15,150
    expect(within(table).getByText('12,750')).toBeInTheDocument();
    expect(within(table).getByText('7,200')).toBeInTheDocument();
    expect(within(table).getByText('21,150')).toBeInTheDocument();
    expect(within(table).getByText('15,150')).toBeInTheDocument();

    // Switch to compact summary mode (A4 portrait) -> hides individual day columns and updates @page
    await user.click(screen.getByRole('button', { name: 'ตารางสรุปยอด (A4 แนวตั้ง)' }));
    expect(document.querySelector('style[data-payroll-table-page-size]')?.textContent).toContain(
      'size: A4 portrait',
    );

    // Trigger print
    await user.click(screen.getByRole('button', { name: /พิมพ์ตารางค่าแรง/ }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.querySelector('style[data-payroll-table-page-size]')).toBeNull();
    printSpy.mockRestore();
  });

  it('includes monthly staff payroll table and grand combined total when includeMonthly is enabled', () => {
    render(
      <PrintablePayrollTablePanel
        monthKey="2026-11"
        half="16-end"
        dayNums={dayNums}
        dailyRows={dailyRows}
        monthlyRows={monthlyRows}
        includeMonthly={true}
        onToggleIncludeMonthly={vi.fn()}
      />,
    );

    const monthlyTable = screen.getByRole('table', { name: 'ตารางพิมพ์เงินเดือนพนักงานประจำ' });
    expect(within(monthlyTable).getByText('พี่เยม')).toBeInTheDocument();
    expect(within(monthlyTable).queryByText('ฝ่าย')).not.toBeInTheDocument();
    expect(within(monthlyTable).queryByText('A และ B')).not.toBeInTheDocument();
    expect(within(monthlyTable).getAllByText('23,000').length).toBeGreaterThanOrEqual(1);
    expect(within(monthlyTable).getAllByText('11,500').length).toBeGreaterThanOrEqual(2);

    // Combined grand total: netPay 15,150 + 11,500 = 26,650
    expect(screen.getByText(/รวมจ่ายสุทธิทั้งสิ้น \(รายวัน \+ รายเดือน\)/)).toBeInTheDocument();
    expect(screen.getByText('26,650 บาท')).toBeInTheDocument();
  });
});

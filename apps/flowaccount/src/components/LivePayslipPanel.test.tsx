import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { serializeDailyPeriodMeta, serializeMonthlyPeriodMeta } from '../lib/payrollMeta';
import type { FaEmployee, FaSalaryAdvance, FaWorkLog, FaWorkPeriodSummary } from '../types';
import LivePayslipPanel from './LivePayslipPanel';

const listEmployees = vi.fn();
const listWorkLogs = vi.fn();
const listWorkPeriodSummaries = vi.fn();
const listWorkPeriodSummariesByMonth = vi.fn();
const listSalaryAdvances = vi.fn();

vi.mock('../data/employees', () => ({
  listEmployees: (...args: unknown[]) => listEmployees(...args),
}));

vi.mock('../data/workLogs', () => ({
  listWorkLogs: (...args: unknown[]) => listWorkLogs(...args),
}));

vi.mock('../data/workPeriodSummaries', () => ({
  listWorkPeriodSummaries: (...args: unknown[]) => listWorkPeriodSummaries(...args),
  listWorkPeriodSummariesByMonth: (...args: unknown[]) => listWorkPeriodSummariesByMonth(...args),
}));

vi.mock('../data/salaryAdvances', () => ({
  listSalaryAdvances: (...args: unknown[]) => listSalaryAdvances(...args),
}));

vi.mock('../data/salaryReviews', () => ({
  listEmployeeSalaryReviews: () => Promise.resolve([]),
}));

describe('LivePayslipPanel signature date and batch printing', () => {
  const employees: FaEmployee[] = [
    { id: 'emp-oct-w01', name: 'ลุงทองดี', type: 'daily', basePay: 500, inactive: false },
    { id: 'emp-oct-w02', name: 'วิชัย ขยัน', type: 'daily', basePay: 500, inactive: false },
    { id: 'emp-oct-d02', name: 'นุ', type: 'daily_driver', basePay: 650, inactive: false },
    { id: 'emp-m01', name: 'พี่กั้ง', type: 'monthly', basePay: 30000, inactive: false },
    { id: 'emp-m02', name: 'พี่เยม', type: 'monthly', basePay: 23000, inactive: false },
  ];
  const workLogs: FaWorkLog[] = [
    {
      id: 'w1',
      workDate: '2026-11-16',
      employeeId: 'emp-oct-d02',
      workDays: 1,
      amount: 650,
      otAmount: 0,
      notes: '',
    },
    {
      id: 'w2',
      workDate: '2026-11-16',
      employeeId: 'emp-oct-w01',
      workDays: 1,
      amount: 500,
      otAmount: 0,
      notes: '',
    },
  ];
  const summaries: FaWorkPeriodSummary[] = [];
  const advances: FaSalaryAdvance[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    listEmployees.mockResolvedValue(employees);
    listWorkLogs.mockResolvedValue(workLogs);
    listWorkPeriodSummaries.mockResolvedValue([]);
    listWorkPeriodSummariesByMonth.mockResolvedValue(summaries);
    listSalaryAdvances.mockResolvedValue(advances);
  });

  it('displays "วันที่ 1 ธันวาคม 69" on both signature lines for Period 2 November 2026 payslip', async () => {
    render(
      <LivePayslipPanel
        initialMonthKey="2026-11"
        initialMode="daily"
        initialHalf="16-end"
        initialEmployeeId="emp-oct-d02"
        onError={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByText('วันที่ 1 ธันวาคม 69')).toHaveLength(2);
    });
    expect(screen.queryByText('วันที่ ...... / ...... / ............')).not.toBeInTheDocument();
    expect(screen.queryByText(/สถานะการจ่ายเงิน/)).not.toBeInTheDocument();
  });

  it('shows blank dotted signature lines for other periods by default and allows customizing the sign date', async () => {
    const user = userEvent.setup();
    render(
      <LivePayslipPanel
        initialMonthKey="2026-11"
        initialMode="daily"
        initialHalf="16-end"
        initialEmployeeId="emp-oct-d02"
        onError={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByText('วันที่ 1 ธันวาคม 69')).toHaveLength(2);
    });

    // Switch to Period 1 (1-15) -> returns to blank dotted line
    await user.selectOptions(screen.getByLabelText('งวดการจ่าย'), '1-15');
    expect(screen.getAllByText('วันที่ ...... / ...... / ............')).toHaveLength(2);

    // Manually choosing a sign date formats it as Thai date on both signature lines
    const signDateInput = screen.getByLabelText('วันที่ลงนามในสลิป');
    fireEvent.change(signDateInput, { target: { value: '2026-11-16' } });
    expect(screen.getAllByText('วันที่ 16 พฤศจิกายน 69')).toHaveLength(2);
  });

  it('prints all active daily slips at once with page breaks when clicking พิมพ์ทั้งหมด and skips zero-activity workers', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <LivePayslipPanel
        initialMonthKey="2026-11"
        initialMode="daily"
        initialHalf="16-end"
        initialEmployeeId="emp-oct-d02"
        onError={vi.fn()}
      />,
    );

    // Wait for initial single slip to load; 2 of 3 daily workers have earnings (ลุงทองดี & นุ; วิชัย ขยัน has 0)
    const printAllBtn = await screen.findByRole('button', { name: /พิมพ์ทั้งหมด \(2 คน\)/ });
    await user.click(printAllBtn);

    await waitFor(() => {
      expect(printSpy).toHaveBeenCalledTimes(1);
    });

    // Both active slips are rendered on screen (with 1 ธันวาคม 69 on all 4 signature lines), while 0-baht วิชัย ขยัน is skipped
    expect(screen.getByText('ผู้รับเงิน (ลุงทองดี)')).toBeInTheDocument();
    expect(screen.getByText('ผู้รับเงิน (นุ)')).toBeInTheDocument();
    expect(screen.queryByText('ผู้รับเงิน (วิชัย ขยัน)')).not.toBeInTheDocument();
    expect(screen.getAllByText('วันที่ 1 ธันวาคม 69')).toHaveLength(4);

    // Page break class applied starting from the 2nd slip so each slip prints on its own page
    const sheets = document.querySelectorAll('.payslip-sheet');
    expect(sheets).toHaveLength(2);
    expect(sheets[0].className).not.toContain('report-page-break');
    expect(sheets[1].className).toContain('report-page-break');

    // Can return back to single-person preview cleanly
    await user.click(screen.getByRole('button', { name: 'กลับไปดูทีละคน' }));
    expect(document.querySelectorAll('.payslip-sheet')).toHaveLength(1);

    printSpy.mockRestore();
  });

  it('also supports พิมพ์ทั้งหมด for monthly staff slips', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <LivePayslipPanel
        initialMonthKey="2026-11"
        initialMode="monthly"
        initialHalf="16-end"
        onError={vi.fn()}
      />,
    );

    const printAllBtn = await screen.findByRole('button', { name: /พิมพ์ทั้งหมด \(2 คน\)/ });
    await user.click(printAllBtn);

    await waitFor(() => {
      expect(printSpy).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('ผู้รับเงิน / พนักงาน (พี่กั้ง)')).toBeInTheDocument();
    expect(screen.getByText('ผู้รับเงิน / พนักงาน (พี่เยม)')).toBeInTheDocument();
    expect(document.querySelectorAll('.payslip-sheet')).toHaveLength(2);

    printSpy.mockRestore();
  });

  it('displays payment method (เงินสด / เงินโอน) on the payslip when recorded', async () => {
    listWorkPeriodSummariesByMonth.mockResolvedValue([
      {
        id: 'wps-1',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-oct-d02',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          paymentMethod: 'cash',
          note: '',
        }),
      },
    ]);

    render(
      <LivePayslipPanel
        initialMonthKey="2026-11"
        initialMode="daily"
        initialHalf="16-end"
        initialEmployeeId="emp-oct-d02"
        onError={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('ช่องทางรับเงิน')).toBeInTheDocument();
      expect(screen.getByText('เงินสด')).toBeInTheDocument();
    });
  });

  it('configures @page print size to A5 portrait while mounted and shows A5 page label', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});

    const { unmount } = render(
      <LivePayslipPanel
        initialMonthKey="2026-11"
        initialMode="daily"
        initialHalf="16-end"
        initialEmployeeId="emp-oct-d02"
        onError={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('ขนาดพิมพ์: กระดาษ A5')).toBeInTheDocument();
    });

    const pageStyle = document.querySelector('style[data-payslip-page-size="A5"]');
    expect(pageStyle).not.toBeNull();
    expect(pageStyle?.textContent).toContain('size: A5 portrait');

    await user.click(screen.getByRole('button', { name: /พิมพ์ทั้งหมด \(2 คน\)/ }));
    expect(screen.getByText(/1 คนต่อ 1 หน้า A5/)).toBeInTheDocument();

    unmount();
    expect(document.querySelector('style[data-payslip-page-size="A5"]')).toBeNull();
  });

  it('omits รหัส / ลำดับ and ฝ่ายที่รับผิดชอบจ่าย from monthly payslips (and รหัส / ลำดับ from daily payslips)', async () => {
    listWorkPeriodSummariesByMonth.mockResolvedValue([
      {
        id: 'wps-m1',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m01',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'บริหาร',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'AB',
          paymentMethod: 'transfer',
          note: '',
        }),
      },
    ]);

    const { unmount } = render(
      <LivePayslipPanel
        initialMonthKey="2026-11"
        initialMode="monthly"
        initialHalf="16-end"
        initialEmployeeId="emp-m01"
        onError={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('รายชื่อพนักงาน')).toBeInTheDocument();
      expect(screen.getAllByText('บริหาร').length).toBeGreaterThan(0);
      expect(screen.getByText('เงินโอน')).toBeInTheDocument();
    });
    expect(screen.queryByText('รหัส / ลำดับ')).not.toBeInTheDocument();
    expect(screen.queryByText('ฝ่ายที่รับผิดชอบจ่าย')).not.toBeInTheDocument();
    expect(screen.queryByText(/ฝ่าย A และ B/)).not.toBeInTheDocument();

    unmount();

    render(
      <LivePayslipPanel
        initialMonthKey="2026-11"
        initialMode="daily"
        initialHalf="16-end"
        initialEmployeeId="emp-oct-d02"
        onError={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('รายชื่อคนงาน')).toBeInTheDocument();
    });
    expect(screen.queryByText('รหัส / ลำดับ')).not.toBeInTheDocument();
  });

  it('keeps a day-excluded daily worker available in payslips with night-guard-only totals when they have night pay', async () => {
    listWorkPeriodSummariesByMonth.mockResolvedValue([
      {
        id: 'wps-excluded-night',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-oct-w01',
        paid: false,
        specialAmount: 500,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 3,
          otRate: 100,
          otAmount: 300,
          nightCount: 15,
          nightRate: 200,
          nightAmount: 3000,
          nightListed: true,
          excluded: true,
          note: 'นอนเฝ้าท่าอย่างเดียว',
        }),
      },
    ]);

    render(
      <LivePayslipPanel
        initialMonthKey="2026-11"
        initialMode="daily"
        initialHalf="16-end"
        initialEmployeeId="emp-oct-w01"
        onError={vi.fn()}
      />,
    );

    // Role shows คนนอนเฝ้าท่า and total earnings/net pay is 3,000 (daytime wage 500, OT 300, special 500 are excluded)
    await waitFor(() => {
      expect(screen.getByText('ผู้รับเงิน (ลุงทองดี)')).toBeInTheDocument();
      expect(screen.getByText('คนนอนเฝ้าท่า')).toBeInTheDocument();
      expect(screen.getByText('3,000 บาท')).toBeInTheDocument();
    });
    expect(screen.getAllByText('15 คืน').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('0 วัน').length).toBeGreaterThanOrEqual(1);
  });
});

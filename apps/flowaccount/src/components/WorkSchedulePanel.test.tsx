import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDailyPeriodMeta, parseMonthlyPeriodMeta, serializeDailyPeriodMeta } from '../lib/payrollMeta';
import type { FaEmployee, FaWorkLog, FaWorkPeriodSummary } from '../types';
import WorkSchedulePanel from './WorkSchedulePanel';

const listEmployees = vi.fn();
const saveEmployee = vi.fn();
const setEmployeeInactive = vi.fn();
const listWorkLogs = vi.fn();
const setWorkDayAmount = vi.fn();
const listWorkPeriodSummaries = vi.fn();
const listWorkPeriodSummariesByMonth = vi.fn();
const saveWorkPeriodSummary = vi.fn();
const listSalaryAdvances = vi.fn();
const syncGoldenMolePayrollMonth = vi.fn();
const canSyncGoldenMolePayrollMonth = vi.fn((m: string) => m >= '2026-11');
const recordAuditLog = vi.fn().mockResolvedValue(null);

vi.mock('../data/auditLogs', () => ({
  recordAuditLog: (...args: unknown[]) => recordAuditLog(...args),
}));

vi.mock('../data/goldenMolePayroll', () => ({
  syncGoldenMolePayrollMonth: (...args: unknown[]) => syncGoldenMolePayrollMonth(...args),
  canSyncGoldenMolePayrollMonth: (m: string) => canSyncGoldenMolePayrollMonth(m),
}));

vi.mock('../data/employees', () => ({
  listEmployees: (...args: unknown[]) => listEmployees(...args),
  saveEmployee: (...args: unknown[]) => saveEmployee(...args),
  setEmployeeInactive: (...args: unknown[]) => setEmployeeInactive(...args),
}));

vi.mock('../data/workLogs', () => ({
  listWorkLogs: (...args: unknown[]) => listWorkLogs(...args),
  setWorkDayAmount: (...args: unknown[]) => setWorkDayAmount(...args),
}));

vi.mock('../data/workPeriodSummaries', () => ({
  listWorkPeriodSummaries: (...args: unknown[]) => listWorkPeriodSummaries(...args),
  listWorkPeriodSummariesByMonth: (...args: unknown[]) => listWorkPeriodSummariesByMonth(...args),
  saveWorkPeriodSummary: (...args: unknown[]) => saveWorkPeriodSummary(...args),
}));

vi.mock('../data/salaryAdvances', async () => {
  const actual = await vi.importActual<typeof import('../data/salaryAdvances')>('../data/salaryAdvances');
  return {
    ...actual,
    listSalaryAdvances: (...args: unknown[]) => listSalaryAdvances(...args),
  };
});

vi.mock('../data/salaryReviews', () => ({
  listEmployeeSalaryReviews: () => Promise.resolve([]),
}));

describe('WorkSchedulePanel separate night-guard table', () => {
  let employeesDb: FaEmployee[];
  let workLogsDb: FaWorkLog[];
  let summariesDb: FaWorkPeriodSummary[];

  beforeEach(() => {
    employeesDb = [
      { id: 'e1', name: 'ลุงทองดี', type: 'daily', basePay: 500, inactive: false },
      { id: 'e2', name: 'วิชัย ขยัน', type: 'daily', basePay: 500, inactive: false },
      { id: 'd1', name: 'นุ', type: 'daily_driver', basePay: 600, inactive: false },
      { id: 'm1', name: 'สมชาย ประจำ', type: 'monthly', basePay: 20000, inactive: false },
    ];
    workLogsDb = [
      { id: 'w1', workDate: '2026-10-01', employeeId: 'e1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'w2', workDate: '2026-10-01', employeeId: 'e2', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'w3', workDate: '2026-10-01', employeeId: 'd1', workDays: 1, amount: 600, otAmount: 0, notes: '' },
    ];
    summariesDb = [
      {
        id: 'wps-1',
        periodKey: '2026-10:1-15',
        employeeId: 'e1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 3,
          nightRate: 200,
          nightAmount: 600,
          note: '',
        }),
      },
      {
        id: 'wps-d1',
        periodKey: '2026-10:1-15',
        employeeId: 'd1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 10,
          nightRate: 100,
          nightAmount: 1000,
          note: '',
        }),
      },
    ];

    listEmployees.mockImplementation(async () => [...employeesDb]);
    listWorkLogs.mockImplementation(async (opts?: { monthKey?: string }) =>
      opts?.monthKey
        ? workLogsDb.filter((w) => w.workDate.startsWith(opts.monthKey!))
        : [...workLogsDb],
    );
    listSalaryAdvances.mockImplementation(async () => []);
    listWorkPeriodSummaries.mockImplementation(async (pKey: string) =>
      summariesDb.filter((s) => s.periodKey === pKey),
    );
    listWorkPeriodSummariesByMonth.mockImplementation(async (mKey: string) =>
      summariesDb.filter((s) => s.periodKey.startsWith(`${mKey}:`)),
    );
    syncGoldenMolePayrollMonth.mockResolvedValue({
      synced: false,
      stats: {
        monthKey: '2026-10',
        matchedEmployeeCount: 0,
        activeEmployeeCount: 0,
        workedDayRecords: 0,
        leaveDayRecords: 0,
        advanceRecords: 0,
        monthlySeededCount: 0,
      },
      upsertedWorkLogCount: 0,
      deletedWorkLogCount: 0,
      upsertedSummaryCount: 0,
      upsertedAdvanceCount: 0,
      createdEmployeeCount: 0,
    });
    saveWorkPeriodSummary.mockImplementation(
      async (input: {
        id?: string;
        periodKey: string;
        employeeId: string;
        paid?: boolean;
        specialAmount?: number;
        advanceAmount?: number;
        notes?: string;
      }) => {
        const next: FaWorkPeriodSummary = {
          id: input.id || `wps-${input.employeeId}`,
          periodKey: input.periodKey,
          employeeId: input.employeeId,
          paid: !!input.paid,
          specialAmount: input.specialAmount ?? 0,
          advanceAmount: input.advanceAmount ?? 0,
          notes: input.notes ?? '',
        };
        const exists = summariesDb.some(
          (s) => s.periodKey === next.periodKey && s.employeeId === next.employeeId,
        );
        summariesDb = exists
          ? summariesDb.map((s) =>
              s.periodKey === next.periodKey && s.employeeId === next.employeeId ? next : s,
            )
          : [...summariesDb, next];
        return next;
      },
    );
  });

  it('renders the separate night-guard table below daily workers and syncs rate edits without double counting', async () => {
    const user = userEvent.setup();
    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const nightTable = await screen.findByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    expect(screen.getByText('3 คน')).toBeInTheDocument();
    expect(screen.queryByText(/3 คน · \d+ วัน/)).not.toBeInTheDocument();
    const allTables = screen.getAllByRole('table');
    const mainTable = allTables.find((t) => t !== nightTable)!;
    expect(within(mainTable).queryByRole('columnheader', { name: 'คืนนอน' })).not.toBeInTheDocument();
    expect(within(mainTable).queryByRole('columnheader', { name: 'ค่าคนนอน' })).not.toBeInTheDocument();

    expect(within(nightTable).getByText('ลุงทองดี')).toBeInTheDocument();
    expect(within(nightTable).getByText('นุ')).toBeInTheDocument();
    expect(within(nightTable).queryByText('วิชัย ขยัน')).not.toBeInTheDocument();
    expect(within(nightTable).getByText('1,600')).toBeInTheDocument(); // 600 + 1,000

    // Update nightRate for ลุงทองดี from 200 -> 250 (3 nights * 250 = 750)
    // Total earnings across all daily = 500+750 (e1) + 500 (e2) + 600+1000 (d1) = 3,350 (no double count!)
    const rateInput = within(nightTable).getByLabelText('เรทต่อคืน ลุงทองดี');
    await user.clear(rateInput);
    await user.type(rateInput, '250');
    await user.tab();

    await waitFor(() => {
      expect(within(nightTable).getByText('750')).toBeInTheDocument();
    });
    expect(within(nightTable).getByText('1,750')).toBeInTheDocument(); // 750 + 1,000
    expect(screen.getAllByText('3,350').length).toBeGreaterThanOrEqual(1);

    // Switching to คนงานรายวัน keeps BOTH ลุงทองดี and นุ (คนขับ) together in the same night-guard table
    await user.click(screen.getByRole('tab', { name: 'คนงานรายวัน' }));
    const dailyTabNightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    expect(within(dailyTabNightTable).getByText('ลุงทองดี')).toBeInTheDocument();
    expect(within(dailyTabNightTable).getByText('นุ')).toBeInTheDocument();
    expect(within(dailyTabNightTable).getByText('1,750')).toBeInTheDocument();

    // Switching to คนขับรถรายวัน does NOT show a separate night-guard table
    await user.click(screen.getByRole('tab', { name: 'คนขับรถรายวัน' }));
    expect(screen.queryByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' })).not.toBeInTheDocument();

    // Switching to พนักงานรายเดือน hides the daily night-guard table
    await user.click(screen.getByRole('tab', { name: 'พนักงานรายเดือน' }));
    expect(screen.queryByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' })).not.toBeInTheDocument();
  });

  it('excludes night-guard money from the daily table totals because it is shown in the separate night-guard table', async () => {
    const user = userEvent.setup();
    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const nightTable = await screen.findByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    const mainTable = screen.getAllByRole('table').find((t) => t !== nightTable)!;

    // ลุงทองดี: wage 500 + night 600 → daily table shows wage only (500), not 1,100
    const e1Row = within(mainTable).getByText('ลุงทองดี').closest('tr')!;
    expect(within(e1Row).queryByText('1,100')).not.toBeInTheDocument();
    expect(within(e1Row).getAllByText('500').length).toBeGreaterThanOrEqual(3);

    // นุ (คนขับ): wage 600 + night 1,000 → daily table shows 600, not 1,600
    const d1Row = within(mainTable).getByText('นุ').closest('tr')!;
    expect(within(d1Row).queryByText('1,600')).not.toBeInTheDocument();

    // Footer: 500 + 500 + 600 = 1,600 (not 3,200 which double-shows the night money)
    const footer = within(mainTable).getByText(/รวมทั้งหมด \(3 คน\)/).closest('tr')!;
    // day-1 total + ค่าแรงปกติ + รวมเงินได้ + จ่ายสุทธิ
    expect(within(footer).getAllByText('1,600').length).toBe(4);
    expect(within(footer).queryByText('3,200')).not.toBeInTheDocument();
    expect(within(footer).getByText(/ไม่รวมค่าคนนอน 1,600 บาท/)).toBeInTheDocument();

    // Night money still appears in the night-guard table
    expect(within(nightTable).getByText('1,600')).toBeInTheDocument(); // 600 + 1,000

    // คนขับรถรายวัน tab has no night-guard table → keep night money in the row so it is not lost
    await user.click(screen.getByRole('tab', { name: 'คนขับรถรายวัน' }));
    const driverTable = screen.getByRole('table');
    const driverRow = within(driverTable).getByText('นุ').closest('tr')!;
    expect(within(driverRow).getAllByText('1,600').length).toBe(2);
  });

  it('auto-syncs GoldenMole wage and leave data for November 2026 and supports manual force sync', async () => {
    const user = userEvent.setup();
    syncGoldenMolePayrollMonth.mockImplementation(
      async (mKey: string, opts?: { mode?: 'auto' | 'force' }) => {
        if (mKey === '2026-11') {
          const novLogs: FaWorkLog[] = [
            {
              id: 'wlog-gm-2026-11-01-e1',
              workDate: '2026-11-01',
              employeeId: 'e1',
              workDays: 1,
              amount: 500,
              otAmount: 0,
              notes: '',
            },
            {
              id: 'wlog-gm-2026-11-02-e1',
              workDate: '2026-11-02',
              employeeId: 'e1',
              workDays: 1,
              amount: 0,
              otAmount: 0,
              notes: 'ลา',
            },
            {
              id: 'wlog-gm-2026-11-01-d1',
              workDate: '2026-11-01',
              employeeId: 'd1',
              workDays: 1,
              amount: opts?.mode === 'force' ? 600 : 600,
              otAmount: 0,
              notes: '',
            },
          ];
          workLogsDb = [...workLogsDb.filter((l) => !l.workDate.startsWith('2026-11')), ...novLogs];
        }
        return {
          synced: true,
          stats: {
            monthKey: mKey,
            matchedEmployeeCount: 3,
            activeEmployeeCount: 2,
            workedDayRecords: 2,
            leaveDayRecords: 1,
            advanceRecords: 0,
            monthlySeededCount: 1,
          },
          upsertedWorkLogCount: 3,
          deletedWorkLogCount: 0,
          upsertedSummaryCount: 1,
          upsertedAdvanceCount: 0,
          createdEmployeeCount: 0,
        };
      },
    );

    render(<WorkSchedulePanel initialMonthKey="2026-11" onError={vi.fn()} />);

    await waitFor(() => {
      expect(syncGoldenMolePayrollMonth).toHaveBeenCalledWith('2026-11', { mode: 'auto' });
      expect(screen.getByLabelText('ลุงทองดี วันที่ 1')).toHaveValue('500');
      expect(screen.getByLabelText('ลุงทองดี วันที่ 2')).toHaveValue('ลา');
      expect(screen.getByLabelText('นุ วันที่ 1')).toHaveValue('600');
    });

    expect(screen.queryByText(/บันทึกวันลาในงวดนี้/)).not.toBeInTheDocument();

    // Manual force sync button pulls fresh data from main web
    const syncBtn = screen.getByRole('button', { name: /ดึงค่าแรง\/ลาจากเว็บหลัก/ });
    await user.click(syncBtn);

    await waitFor(() => {
      expect(syncGoldenMolePayrollMonth).toHaveBeenCalledWith('2026-11', { mode: 'force' });
      expect(screen.getByRole('status')).toHaveTextContent(/พฤศจิกายน 2569/);
    });
  });

  it('orders daily workers first and places daily_driver rows at the very bottom of the schedule table', async () => {
    // Even if driver "นุ" comes first in the raw employee list (alphabetically before ล/ว),
    // the schedule table places all daily workers on top and daily_driver rows at the bottom.
    employeesDb = [
      { id: 'd1', name: 'นุ', type: 'daily_driver', basePay: 600, inactive: false },
      { id: 'd2', name: 'ลุงศักดิ์', type: 'daily_driver', basePay: 800, inactive: false },
      { id: 'e2', name: 'อาหลง', type: 'daily', basePay: 400, inactive: false },
      { id: 'e1', name: 'ตาเปลี่ยน', type: 'daily', basePay: 200, inactive: false },
    ];

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const nightTable = await screen.findByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    const mainTable = screen.getAllByRole('table').find((t) => t !== nightTable)!;
    const bodyRows = within(mainTable).getAllByRole('row').slice(1, -1); // exclude header & footer total row

    expect(bodyRows).toHaveLength(4);
    expect(bodyRows[0]).toHaveTextContent('ตาเปลี่ยน');
    expect(bodyRows[1]).toHaveTextContent('อาหลง');
    expect(bodyRows[2]).toHaveTextContent('นุ');
    expect(bodyRows[3]).toHaveTextContent('ลุงศักดิ์');
  });

  it('lets user add a monthly employee or a brand-new external night guard without cluttering the daytime daily worker table', async () => {
    const user = userEvent.setup();
    saveEmployee.mockImplementation(
      async (input: { id?: string; name: string; type: FaEmployee['type']; basePay: number }) => {
        const created: FaEmployee = {
          id: input.id || 'emp-night-new-1',
          name: input.name.trim(),
          type: input.type,
          basePay: input.basePay,
          inactive: false,
        };
        employeesDb = [...employeesDb, created];
        return created;
      },
    );

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const nightTable = await screen.findByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    const mainTable = screen.getAllByRole('table').find((t) => t !== nightTable)!;

    // Monthly employee สมชาย ประจำ can be selected in the night-guard table
    const select = screen.getByLabelText('เลือกคนงานเพื่อเพิ่มในตารางคนนอน');
    await user.selectOptions(select, 'm1');
    const nightsInput = screen.getByLabelText('จำนวนคืนที่นอน');
    await user.clear(nightsInput);
    await user.type(nightsInput, '2');
    await user.click(screen.getByRole('button', { name: 'เพิ่มคนนอน' }));

    await waitFor(() => {
      expect(within(screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' })).getByText('สมชาย ประจำ')).toBeInTheDocument();
    });
    expect(within(mainTable).queryByText('สมชาย ประจำ')).not.toBeInTheDocument();

    // Add a brand-new external person "ลุงสม" directly in the night-guard table
    await user.click(screen.getByRole('button', { name: /\+ พิมพ์ชื่อใหม่/ }));
    await user.type(screen.getByLabelText('ชื่อคนนอนเฝ้าท่าคนใหม่'), 'ลุงสม');
    const nightsInput2 = screen.getByLabelText('จำนวนคืนที่นอน');
    await user.clear(nightsInput2);
    await user.type(nightsInput2, '3');
    await user.click(screen.getByRole('button', { name: 'เพิ่มคนนอน' }));

    await waitFor(() => {
      expect(saveEmployee).toHaveBeenCalledWith(
        expect.objectContaining({
          id: expect.stringMatching(/^emp-night-/),
          name: 'ลุงสม',
          type: 'daily',
          basePay: 0,
        }),
      );
    });

    await waitFor(() => {
      const updatedNightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
      expect(within(updatedNightTable).getByText('ลุงสม')).toBeInTheDocument();
      // 600 (ลุงทองดี) + 1000 (นุ) + 400 (สมชาย 2*200) + 600 (ลุงสม 3*200) = 2,600
      expect(within(updatedNightTable).getByText('2,600')).toBeInTheDocument();
    });

    // External night guard must NOT appear in the daytime daily worker schedule table
    const updatedMainTable = screen
      .getAllByRole('table')
      .find((t) => t !== screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' }))!;
    expect(within(updatedMainTable).queryByText('ลุงสม')).not.toBeInTheDocument();
  });

  it('removes a worker only from the selected pay period (not globally or other periods) and supports restoring', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    setEmployeeInactive.mockClear();
    saveWorkPeriodSummary.mockClear();

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const nightTable = await screen.findByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    const mainTable = screen.getAllByRole('table').find((t) => t !== nightTable)!;
    expect(within(mainTable).getByText('วิชัย ขยัน')).toBeInTheDocument();

    // Delete วิชัย ขยัน from Period 1 (1-15)
    await user.click(screen.getByRole('button', { name: 'ลบ วิชัย ขยัน ออกจากงวดนี้' }));

    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('งวด 1'));
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('เท่านั้น'));
    expect(setEmployeeInactive).not.toHaveBeenCalled();

    await waitFor(() => {
      const currentNightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
      const currentMainTable = screen.getAllByRole('table').find((t) => t !== currentNightTable)!;
      expect(within(currentMainTable).queryByText('วิชัย ขยัน')).not.toBeInTheDocument();
    });

    const p1DeleteCall = saveWorkPeriodSummary.mock.calls.find(
      (call) => call[0].periodKey === '2026-10:1-15' && call[0].employeeId === 'e2',
    );
    expect(p1DeleteCall).toBeDefined();
    expect(parseDailyPeriodMeta(p1DeleteCall![0].notes).excluded).toBe(true);

    // Restore button is shown in Period 1
    expect(screen.getByRole('button', { name: 'ดึง วิชัย ขยัน กลับมาในงวดนี้' })).toBeInTheDocument();

    // Switching to Period 2 (16-end) STILL shows วิชัย ขยัน normally!
    await user.click(screen.getByRole('button', { name: /งวด 2/ }));
    await waitFor(() => {
      const p2MainTable = screen.getAllByRole('table')[0]!;
      expect(within(p2MainTable).getByText('วิชัย ขยัน')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'ลบ วิชัย ขยัน ออกจากงวดนี้' }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: 'ดึง วิชัย ขยัน กลับมาในงวดนี้' }),
    ).not.toBeInTheDocument();

    // Switching back to Period 1 and restoring brings วิชัย ขยัน and their Period 1 wage log back
    await user.click(screen.getByRole('button', { name: /งวด 1/ }));
    await user.click(await screen.findByRole('button', { name: 'ดึง วิชัย ขยัน กลับมาในงวดนี้' }));

    await waitFor(() => {
      expect(screen.getByLabelText('วิชัย ขยัน วันที่ 1')).toHaveValue('500');
    });

    // Monthly staff deletion removes only from the selected month (2026-10:monthly) and can be restored
    await user.click(screen.getByRole('tab', { name: 'พนักงานรายเดือน' }));
    await user.click(await screen.findByRole('button', { name: 'ลบ สมชาย ประจำ ออกจากเดือนนี้' }));

    expect(setEmployeeInactive).not.toHaveBeenCalled();
    const monthlyDeleteCall = saveWorkPeriodSummary.mock.calls.find(
      (call) => call[0].periodKey === '2026-10:monthly' && call[0].employeeId === 'm1',
    );
    expect(monthlyDeleteCall).toBeDefined();
    expect(parseMonthlyPeriodMeta(monthlyDeleteCall![0].notes).excluded).toBe(true);

    const restoreMonthlyBtn = await screen.findByRole('button', {
      name: 'ดึง สมชาย ประจำ กลับมาในเดือนนี้',
    });
    await user.click(restoreMonthlyBtn);
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'ลบ สมชาย ประจำ ออกจากเดือนนี้' }),
      ).toBeInTheDocument();
    });

    confirmSpy.mockRestore();
  });

  it('provides a dedicated คนนอนเฝ้าท่า tab with day-by-day grid, click-to-fill nights, and synced totals', async () => {
    const user = userEvent.setup();
    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    // Open the dedicated คนนอนเฝ้าท่า tab
    const nightTab = await screen.findByRole('tab', { name: 'คนนอนเฝ้าท่า' });
    await user.click(nightTab);

    // Only the night-guard day-by-day grid should be shown on this tab
    const tables = screen.getAllByRole('table');
    expect(tables).toHaveLength(1);
    const nightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    expect(within(nightTable).getByRole('columnheader', { name: '1' })).toBeInTheDocument();
    expect(within(nightTable).getByRole('columnheader', { name: '15' })).toBeInTheDocument();

    // Toggle show-all-employees and click days 1 & 2 for monthly worker สมชาย ประจำ
    await user.click(screen.getByRole('button', { name: /แสดงทุกคนทั้งหมด/ }));
    await user.click(within(nightTable).getByLabelText('คนนอน สมชาย ประจำ วันที่ 1'));
    await user.click(within(nightTable).getByLabelText('คนนอน สมชาย ประจำ วันที่ 2'));

    await waitFor(() => {
      expect(within(nightTable).getByLabelText('คนนอน สมชาย ประจำ วันที่ 1')).toHaveValue('200');
      expect(within(nightTable).getByLabelText('คนนอน สมชาย ประจำ วันที่ 2')).toHaveValue('200');
      // 600 (ลุงทองดี) + 1000 (นุ) + 400 (สมชาย 2 คืน) = 2,000
      expect(within(nightTable).getByText('2,000')).toBeInTheDocument();
    });

    // Switch back to all_daily tab: สมชาย ประจำ is NOT in the daytime grid, but total earnings includes +400 (3,600)
    await user.click(screen.getByRole('tab', { name: 'คนงานทั้งหมด (รายวัน+คนขับ)' }));
    const nightTableAfter = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    const mainTableAfter = screen.getAllByRole('table').find((t) => t !== nightTableAfter)!;
    expect(within(mainTableAfter).queryByText('สมชาย ประจำ')).not.toBeInTheDocument();
    // 500+600 (e1) + 500 (e2) + 600+1000 (d1) + 400 (m1 night) = 3,600
    expect(screen.getByText('3,600')).toBeInTheDocument();
  });

  it('auto-fills and saves every day cell in the period when entering full-period night count', async () => {
    const user = userEvent.setup();
    saveEmployee.mockImplementation(
      async (input: { id?: string; name: string; type: FaEmployee['type']; basePay: number }) => {
        const created: FaEmployee = {
          id: input.id || 'emp-night-full-1',
          name: input.name.trim(),
          type: input.type,
          basePay: input.basePay,
          inactive: false,
        };
        employeesDb = [...employeesDb, created];
        return created;
      },
    );

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    await user.click(await screen.findByRole('tab', { name: 'คนนอนเฝ้าท่า' }));
    const nightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });

    // Edit ลุงทองดี inline count to 15 (full Period 1: days 1..15)
    const countInput = within(nightTable).getByLabelText('คืนนอน (ตารางคนนอน) ลุงทองดี');
    await user.clear(countInput);
    await user.type(countInput, '15');
    await user.tab();

    await waitFor(() => {
      expect(within(nightTable).getByLabelText('คนนอน ลุงทองดี วันที่ 1')).toHaveValue('200');
      expect(within(nightTable).getByLabelText('คนนอน ลุงทองดี วันที่ 15')).toHaveValue('200');
      expect(within(nightTable).getByText('3,000')).toBeInTheDocument();
    });

    // Clearing day 10 updates cleanly from 15 nights -> 14 nights (2,800)
    const day10 = within(nightTable).getByLabelText('คนนอน ลุงทองดี วันที่ 10');
    await user.clear(day10);
    await user.tab();

    await waitFor(() => {
      expect(within(nightTable).getByLabelText('คนนอน ลุงทองดี วันที่ 10')).toHaveValue('');
      expect(within(nightTable).getByText('2,800')).toBeInTheDocument();
    });

    // Switch to Period 2 (Oct 16–31 = 16 days) and add an external worker with 16 nights -> fills 16..31 automatically
    await user.click(screen.getByRole('button', { name: /งวด 2/ }));
    await user.click(screen.getByRole('button', { name: /\+ พิมพ์ชื่อใหม่/ }));
    await user.type(screen.getByLabelText('ชื่อคนนอนเฝ้าท่าคนใหม่'), 'ลุงเต็มงวด');
    const addNights = screen.getByLabelText('จำนวนคืนที่นอน');
    await user.clear(addNights);
    await user.type(addNights, '16');
    await user.click(screen.getByRole('button', { name: 'เพิ่มคนนอน' }));

    await waitFor(() => {
      const p2NightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
      expect(within(p2NightTable).getByLabelText('คนนอน ลุงเต็มงวด วันที่ 16')).toHaveValue('200');
      expect(within(p2NightTable).getByLabelText('คนนอน ลุงเต็มงวด วันที่ 31')).toHaveValue('200');
      expect(within(p2NightTable).getAllByText('3,200').length).toBeGreaterThanOrEqual(2);
    });
  });

  it('allows editing a worker daily rate (เรท/วัน) inline and uses the updated rate for quick-fill', async () => {
    const user = userEvent.setup();
    saveEmployee.mockImplementation(
      async (input: { id?: string; name: string; type: FaEmployee['type']; basePay: number }) => {
        const updated: FaEmployee = {
          id: input.id || 'emp-new',
          name: input.name.trim(),
          type: input.type,
          basePay: input.basePay,
          inactive: false,
        };
        employeesDb = employeesDb.map((e) => (e.id === updated.id ? updated : e));
        return updated;
      },
    );
    setWorkDayAmount.mockImplementation(
      async (input: { employeeId: string; workDate: string; amount: number; workDays?: number }) => ({
        id: `wlog-${input.employeeId}-${input.workDate}`,
        employeeId: input.employeeId,
        workDate: input.workDate,
        workDays: input.workDays ?? 1,
        amount: input.amount,
        otAmount: 0,
        notes: '',
      }),
    );

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const rateInput = await screen.findByLabelText('เรทต่อวัน นุ');
    expect(rateInput).toHaveValue('600');

    await user.clear(rateInput);
    await user.type(rateInput, '650');
    await user.tab();

    await waitFor(() => {
      expect(saveEmployee).toHaveBeenCalledWith({
        id: 'd1',
        name: 'นุ',
        type: 'daily_driver',
        basePay: 650,
      });
      expect(screen.getByLabelText('เรทต่อวัน นุ')).toHaveValue('650');
    });

    // Clicking an empty day cell now quick-fills 650
    const day2Cell = screen.getByLabelText('นุ วันที่ 2');
    await user.click(day2Cell);
    expect(day2Cell).toHaveValue('650');
  });

  it('records cash/transfer per worker, remembers it in the next period, and aggregates cash vs transfer totals in the summary tab', async () => {
    const user = userEvent.setup();
    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const deeSelect = (await screen.findByLabelText('ช่องทางรับเงิน ลุงทองดี')) as HTMLSelectElement;
    const wichaiSelect = screen.getByLabelText('ช่องทางรับเงิน วิชัย ขยัน') as HTMLSelectElement;

    // Assign ลุงทองดี -> เงินสด (500 + 600 night = 1,100) and วิชัย ขยัน -> เงินโอน (500)
    await user.selectOptions(deeSelect, 'cash');
    await user.selectOptions(wichaiSelect, 'transfer');

    await waitFor(() => {
      expect(deeSelect.value).toBe('cash');
      expect(wichaiSelect.value).toBe('transfer');
    });

    // Inline strip above table reflects cash and transfer totals live
    expect(screen.getByText(/เงินสด 1 คน · 1,100 บาท/)).toBeInTheDocument();
    expect(screen.getByText(/เงินโอน 1 คน · 500 บาท/)).toBeInTheDocument();

    // Open the dedicated สรุปเงินสด / โอน tab
    await user.click(screen.getByRole('tab', { name: 'สรุปเงินสด / โอน' }));
    const cashTable = screen.getByRole('table', { name: 'ตารางรายการเตรียมเงินสด' });
    const transferTable = screen.getByRole('table', { name: 'ตารางรายการเงินโอน' });
    const unsetTable = screen.getByRole('table', {
      name: 'ตารางรายชื่อที่ยังไม่ระบุช่องทางรับเงิน',
    });

    expect(within(cashTable).getByText('ลุงทองดี')).toBeInTheDocument();
    expect(within(cashTable).getByText('รวมเตรียมเงินสดทั้งสิ้น (1 รายการ)')).toBeInTheDocument();
    expect(within(transferTable).getByText('วิชัย ขยัน')).toBeInTheDocument();
    expect(within(unsetTable).getByText('นุ')).toBeInTheDocument();

    // Quick-assign นุ -> เงินสด (600 + 1,000 night = 1,600 -> cash total becomes 2,700)
    await user.click(within(unsetTable).getByRole('button', { name: 'กำหนด เงินสด ให้ นุ' }));
    await waitFor(() => {
      const updatedCash = screen.getByRole('table', { name: 'ตารางรายการเตรียมเงินสด' });
      expect(within(updatedCash).getByText('นุ')).toBeInTheDocument();
      expect(within(updatedCash).getByText('รวมเตรียมเงินสดทั้งสิ้น (2 รายการ)')).toBeInTheDocument();
      expect(within(updatedCash).getAllByText('2,700').length).toBeGreaterThanOrEqual(2);
    });

    // Include monthly employee สมชาย ประจำ (20,000) and assign เงินโอน -> transfer total becomes 20,500
    await user.click(screen.getByLabelText(/รวมเงินเดือนพนักงานประจำ/));
    const monthlyUnsetBtn = await screen.findByRole('button', {
      name: 'กำหนด เงินโอน ให้ สมชาย ประจำ',
    });
    await user.click(monthlyUnsetBtn);
    await waitFor(() => {
      const updatedTransfer = screen.getByRole('table', { name: 'ตารางรายการเงินโอน' });
      expect(within(updatedTransfer).getByText('สมชาย ประจำ')).toBeInTheDocument();
      expect(within(updatedTransfer).getAllByText('20,500').length).toBeGreaterThanOrEqual(2);
    });

    // Switching back to main table & Period 2 (16-end) automatically carries over saved defaults
    await user.click(screen.getByRole('tab', { name: 'คนงานทั้งหมด (รายวัน+คนขับ)' }));
    await user.click(screen.getByRole('button', { name: /งวด 2/ }));
    await waitFor(() => {
      expect((screen.getByLabelText('ช่องทางรับเงิน ลุงทองดี') as HTMLSelectElement).value).toBe('cash');
      expect((screen.getByLabelText('ช่องทางรับเงิน วิชัย ขยัน') as HTMLSelectElement).value).toBe(
        'transfer',
      );
      expect((screen.getByLabelText('ช่องทางรับเงิน นุ') as HTMLSelectElement).value).toBe('cash');
    });
  });

  it('opens the printable payroll table of all workers and triggers window.print from WorkSchedulePanel', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const printTableBtn = await screen.findByRole('button', { name: 'พิมพ์ตารางทั้งหมด' });
    await user.click(printTableBtn);

    await waitFor(() => {
      expect(printSpy).toHaveBeenCalledTimes(1);
    });

    const table = screen.getByRole('table', { name: 'ตารางพิมพ์เงินเดือนและค่าแรงพนักงาน' });
    expect(within(table).getByText('ลุงทองดี')).toBeInTheDocument();
    expect(within(table).getByText('วิชัย ขยัน')).toBeInTheDocument();
    expect(within(table).getByText('นุ')).toBeInTheDocument();

    printSpy.mockRestore();
  });

  it('records audit log with exact before -> after diff when editing a worker day cell', async () => {
    const user = userEvent.setup();
    recordAuditLog.mockClear();
    setWorkDayAmount.mockResolvedValueOnce({
      id: 'w1',
      workDate: '2026-10-01',
      employeeId: 'e1',
      workDays: 1,
      amount: 0,
      otAmount: 0,
      notes: 'ลา',
    });

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const cellInput = await screen.findByLabelText('ลุงทองดี วันที่ 1');
    await user.clear(cellInput);
    await user.type(cellInput, 'ลา{Enter}');

    await waitFor(() => {
      expect(recordAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          module: 'payroll',
          operation: 'update',
          entityLabel: 'ลุงทองดี (วันที่ 2026-10-01)',
          changes: [
            {
              field: 'ค่าแรง/สถานะรายวัน',
              before: '500 บาท',
              after: 'ลา',
            },
          ],
        }),
      );
    });
  });

  it('keeps a worker in the night-guard table when deleted from the daytime workers table, without resurrecting them on night edits', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    // Give ลุงทองดี explicit per-day night entries (days 1-3 = 600) so clicking day 4 adds to 800
    summariesDb[0] = {
      ...summariesDb[0],
      notes: serializeDailyPeriodMeta({
        otHours: 0,
        otRate: 100,
        otAmount: 0,
        nightCount: 3,
        nightRate: 200,
        nightAmount: 600,
        nightDays: { '1': 200, '2': 200, '3': 200 },
        nightListed: true,
        note: '',
      }),
    };

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const initialNightTable = await screen.findByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    expect(within(initialNightTable).getByText('ลุงทองดี')).toBeInTheDocument();

    // 1. Delete ลุงทองดี from the daytime workers table
    await user.click(screen.getByRole('button', { name: 'ลบ ลุงทองดี ออกจากงวดนี้' }));
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('ตารางคนนอนเฝ้าท่าจะยังคงอยู่'));

    await waitFor(() => {
      const nightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
      const mainTable = screen.getAllByRole('table').find((t) => t !== nightTable)!;
      // Removed from daytime workers table...
      expect(within(mainTable).queryByText('ลุงทองดี')).not.toBeInTheDocument();
      // ...but STILL present in ตารางคนนอนเฝ้าท่า with 600 baht and คนนอนเฝ้าท่า badge!
      expect(within(nightTable).getByText('ลุงทองดี')).toBeInTheDocument();
      expect(within(nightTable).getByText('คนนอนเฝ้าท่า')).toBeInTheDocument();
      expect(within(nightTable).getByText('1,600')).toBeInTheDocument();
    });

    // KPI totals keep ลุงทองดี's 600 night pay while excluding his 500 daytime wage:
    // Regular wage = 500 (วิชัย) + 600 (นุ) = 1,100; Night = 1,600; Total = 2,700
    expect(screen.getByText('2,700')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ดึง ลุงทองดี กลับมาในงวดนี้' })).toBeInTheDocument();

    // 2. Editing a night-guard cell for ลุงทองดี (day 4 -> +200 => 800, night total 1,800) must NOT resurrect him into the daytime table
    const nightTableBeforeEdit = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    await user.click(within(nightTableBeforeEdit).getByLabelText('คนนอน ลุงทองดี วันที่ 4'));

    await waitFor(() => {
      const nightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
      const mainTable = screen.getAllByRole('table').find((t) => t !== nightTable)!;
      expect(within(nightTable).getByLabelText('คนนอน ลุงทองดี วันที่ 4')).toHaveValue('200');
      expect(within(nightTable).getByText('1,800')).toBeInTheDocument();
      expect(within(mainTable).queryByText('ลุงทองดี')).not.toBeInTheDocument();
    });
    // Total earnings updated cleanly to 1,100 + 1,800 = 2,900
    expect(screen.getByText('2,900')).toBeInTheDocument();

    // 3. Summary tab (สรุปเงินสด / โอน) includes ลุงทองดี as คนนอนเฝ้าท่า with 800 baht
    await user.click(screen.getByRole('tab', { name: 'สรุปเงินสด / โอน' }));
    const unsetTable = await screen.findByRole('table', {
      name: 'ตารางรายชื่อที่ยังไม่ระบุช่องทางรับเงิน',
    });
    expect(within(unsetTable).getByText('ลุงทองดี')).toBeInTheDocument();
    expect(within(unsetTable).getByText('คนนอนเฝ้าท่า')).toBeInTheDocument();
    expect(within(unsetTable).getByText('800')).toBeInTheDocument();

    // 4. Back on main tab, removing ลุงทองดี from the night table removes him there without restoring him to daytime workers
    await user.click(screen.getByRole('tab', { name: 'คนงานทั้งหมด (รายวัน+คนขับ)' }));
    await user.click(await screen.findByRole('button', { name: 'เอา ลุงทองดี ออกจากตารางคนนอน' }));

    await waitFor(() => {
      const nightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
      const mainTable = screen.getAllByRole('table').find((t) => t !== nightTable)!;
      expect(within(nightTable).queryByText('ลุงทองดี')).not.toBeInTheDocument();
      expect(within(mainTable).queryByText('ลุงทองดี')).not.toBeInTheDocument();
    });

    // 5. Restoring via + ดึงกลับ brings ลุงทองดี back to the daytime workers table
    await user.click(screen.getByRole('button', { name: 'ดึง ลุงทองดี กลับมาในงวดนี้' }));
    await waitFor(() => {
      const nightTable = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
      const mainTable = screen.getAllByRole('table').find((t) => t !== nightTable)!;
      expect(within(mainTable).getByText('ลุงทองดี')).toBeInTheDocument();
    });

    confirmSpy.mockRestore();
  });
});

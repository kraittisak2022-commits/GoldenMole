import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

vi.mock('../data/goldenMolePayroll', () => ({
  syncGoldenMolePayrollMonth: (...args: unknown[]) => syncGoldenMolePayrollMonth(...args),
  canSyncGoldenMolePayrollMonth: () => false,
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

describe('WorkSchedulePanel smooth day-cell interactions', () => {
  let employeesDb: FaEmployee[];
  let workLogsDb: FaWorkLog[];
  let summariesDb: FaWorkPeriodSummary[];

  beforeEach(() => {
    vi.clearAllMocks();
    employeesDb = [
      { id: 'e1', name: 'ลุงทองดี', type: 'daily', basePay: 500, inactive: false },
      { id: 'e2', name: 'พ่อนา', type: 'daily', basePay: 200, inactive: false },
      { id: 'd1', name: 'นุ', type: 'daily_driver', basePay: 600, inactive: false },
    ];
    workLogsDb = [
      { id: 'w1', workDate: '2026-10-01', employeeId: 'e1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'w2', workDate: '2026-10-01', employeeId: 'd1', workDays: 1, amount: 600, otAmount: 0, notes: '' },
    ];
    summariesDb = [];

    listEmployees.mockImplementation(async () => [...employeesDb]);
    listWorkLogs.mockImplementation(async (opts?: { monthKey?: string }) =>
      opts?.monthKey
        ? workLogsDb.filter((w) => w.workDate.startsWith(opts.monthKey!))
        : [...workLogsDb],
    );
    listSalaryAdvances.mockResolvedValue([]);
    listWorkPeriodSummaries.mockResolvedValue([]);
    listWorkPeriodSummariesByMonth.mockImplementation(async () => [...summariesDb]);
  });

  it('fills empty cells optimistically without disabling other cells or reloading the full table', async () => {
    const user = userEvent.setup();
    const resolvers: Array<(log: FaWorkLog) => void> = [];
    setWorkDayAmount.mockImplementation(
      () =>
        new Promise<FaWorkLog>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const day2Cell = await screen.findByLabelText('ลุงทองดี วันที่ 2');
    const day3Cell = screen.getByLabelText('ลุงทองดี วันที่ 3');
    const initialListCalls = listWorkLogs.mock.calls.length;

    // Clicking empty cell updates immediately BEFORE the API call resolves
    await user.click(day2Cell);
    expect(day2Cell).toHaveValue('500');
    expect(day3Cell).not.toBeDisabled();
    expect(screen.getByText('กำลังบันทึก (1)…')).toBeInTheDocument();

    // User can rapidly click another empty cell while the first save is still in flight
    await user.click(day3Cell);
    expect(day3Cell).toHaveValue('500');
    expect(screen.getByText('กำลังบันทึก (2)…')).toBeInTheDocument();
    expect(setWorkDayAmount).toHaveBeenCalledTimes(2);

    // Resolve both saves and verify NO full table reload was triggered
    resolvers[0]({
      id: 'wlog-saved-2',
      employeeId: 'e1',
      workDate: '2026-10-02',
      workDays: 1,
      amount: 500,
      otAmount: 0,
      notes: '',
    });
    resolvers[1]({
      id: 'wlog-saved-3',
      employeeId: 'e1',
      workDate: '2026-10-03',
      workDays: 1,
      amount: 500,
      otAmount: 0,
      notes: '',
    });

    await waitFor(() => {
      expect(screen.queryByText(/กำลังบันทึก/)).not.toBeInTheDocument();
    });
    expect(listWorkLogs.mock.calls.length).toBe(initialListCalls);
  });

  it('supports drag-to-fill across empty cells while skipping already-filled cells', async () => {
    setWorkDayAmount.mockImplementation(
      async (input: { employeeId: string; workDate: string; amount: number; workDays?: number; notes?: string }) => ({
        id: `wlog-${input.employeeId}-${input.workDate}`,
        employeeId: input.employeeId,
        workDate: input.workDate,
        workDays: input.workDays ?? 1,
        amount: input.amount,
        otAmount: 0,
        notes: input.notes ?? '',
      }),
    );

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const day1Filled = await screen.findByLabelText('นุ วันที่ 1');
    const day2Empty = screen.getByLabelText('นุ วันที่ 2');
    const day3Empty = screen.getByLabelText('นุ วันที่ 3');
    const day4Empty = screen.getByLabelText('นุ วันที่ 4');

    expect(day1Filled).toHaveValue('600');
    expect(day2Empty).toHaveValue('');

    // Drag across day2 -> day1 (filled, skipped) -> day3 -> release -> day4 (must remain empty)
    fireEvent.pointerDown(day2Empty, { pointerType: 'mouse', button: 0 });
    fireEvent.pointerEnter(day1Filled, { pointerType: 'mouse', buttons: 1 });
    fireEvent.pointerEnter(day3Empty, { pointerType: 'mouse', buttons: 1 });
    fireEvent.pointerUp(window);
    fireEvent.pointerEnter(day4Empty, { pointerType: 'mouse', buttons: 0 });

    expect(day2Empty).toHaveValue('600');
    expect(day3Empty).toHaveValue('600');
    expect(day1Filled).toHaveValue('600');
    expect(day4Empty).toHaveValue('');

    await waitFor(() => {
      expect(setWorkDayAmount).toHaveBeenCalledTimes(2);
    });
    expect(setWorkDayAmount).toHaveBeenCalledWith(
      expect.objectContaining({ employeeId: 'd1', workDate: '2026-10-02', amount: 600 }),
    );
    expect(setWorkDayAmount).toHaveBeenCalledWith(
      expect.objectContaining({ employeeId: 'd1', workDate: '2026-10-03', amount: 600 }),
    );
  });

  it('edits filled cells optimistically and rolls back only the failed cell on save error', async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    let rejectSecond!: (err: Error) => void;
    setWorkDayAmount
      .mockResolvedValueOnce({
        id: 'w1',
        employeeId: 'e1',
        workDate: '2026-10-01',
        workDays: 0.5,
        amount: 250,
        otAmount: 0,
        notes: '',
      })
      .mockImplementationOnce(
        () =>
          new Promise<FaWorkLog>((_, reject) => {
            rejectSecond = reject;
          }),
      );

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={onError} />);

    const day1Cell = await screen.findByLabelText('ลุงทองดี วันที่ 1');
    const day2Cell = screen.getByLabelText('ลุงทองดี วันที่ 2');

    // Edit filled cell to half-day (250)
    await user.click(day1Cell);
    await user.clear(day1Cell);
    await user.type(day1Cell, '250{Enter}');
    expect(day1Cell).toHaveValue('250');

    // Click empty day2 -> immediately shows 500, then rejects -> rolls back day2 while preserving day1
    await user.click(day2Cell);
    expect(day2Cell).toHaveValue('500');

    rejectSecond(new Error('เครือข่ายขัดข้อง'));

    await waitFor(() => {
      expect(day2Cell).toHaveValue('');
      expect(onError).toHaveBeenCalledWith('เครือข่ายขัดข้อง');
    });
    expect(day1Cell).toHaveValue('250');
  });

  it('allows clearing a filled cell optimistically and queues edits on the same cell in order', async () => {
    const user = userEvent.setup();
    let resolveFirst!: (log: FaWorkLog) => void;
    setWorkDayAmount
      .mockImplementationOnce(
        () =>
          new Promise<FaWorkLog>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(null);

    render(<WorkSchedulePanel initialMonthKey="2026-10" onError={vi.fn()} />);

    const cell = await screen.findByLabelText('พ่อนา วันที่ 2');
    expect(cell).toHaveValue('');

    // Step 1: click empty cell to fill 200
    await user.click(cell);
    expect(cell).toHaveValue('200');

    // Step 2: immediately edit the same cell to clear it BEFORE the first save finishes
    await user.click(cell);
    await user.clear(cell);
    await user.keyboard('{Enter}');
    expect(cell).toHaveValue('');

    // Only the first request should have started so far (serialized per cell!)
    expect(setWorkDayAmount).toHaveBeenCalledTimes(1);

    // Resolve first save -> second save runs with the real persisted id!
    resolveFirst({
      id: 'wlog-real-99',
      employeeId: 'e2',
      workDate: '2026-10-02',
      workDays: 1,
      amount: 200,
      otAmount: 0,
      notes: '',
    });

    await waitFor(() => {
      expect(setWorkDayAmount).toHaveBeenCalledTimes(2);
    });
    expect(setWorkDayAmount).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        employeeId: 'e2',
        workDate: '2026-10-02',
        amount: 0,
        existingId: 'wlog-real-99',
      }),
    );
    expect(cell).toHaveValue('');
  });
});

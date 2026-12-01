import { beforeEach, describe, expect, it, vi } from 'vitest';

const fromMock = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

const listEmployees = vi.fn();
const listWorkLogs = vi.fn();
const listAllWorkPeriodSummaries = vi.fn();
const upsertWorkPeriodSummaries = vi.fn();
const listSalaryAdvances = vi.fn();

vi.mock('./employees', () => ({
  listEmployees: (...args: unknown[]) => listEmployees(...args),
}));

vi.mock('./workLogs', () => ({
  listWorkLogs: (...args: unknown[]) => listWorkLogs(...args),
}));

vi.mock('./workPeriodSummaries', () => ({
  listAllWorkPeriodSummaries: (...args: unknown[]) => listAllWorkPeriodSummaries(...args),
  upsertWorkPeriodSummaries: (...args: unknown[]) => upsertWorkPeriodSummaries(...args),
}));

vi.mock('./salaryAdvances', () => ({
  listSalaryAdvances: (...args: unknown[]) => listSalaryAdvances(...args),
}));

import { syncGoldenMolePayrollMonth } from './goldenMolePayroll';

describe('syncGoldenMolePayrollMonth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips months earlier than 2026-11 without querying or mutating Supabase', async () => {
    const res = await syncGoldenMolePayrollMonth('2026-10');
    expect(res.synced).toBe(false);
    expect(fromMock).not.toHaveBeenCalled();
    expect(upsertWorkPeriodSummaries).not.toHaveBeenCalled();
  });

  it('fetches GoldenMole employees + November transactions and upserts work logs, summaries, and advances idempotently', async () => {
    const workLogsUpsert = vi.fn().mockResolvedValue({ error: null });
    const advancesUpsert = vi.fn().mockResolvedValue({ error: null });

    fromMock.mockImplementation((table: string) => {
      if (table === 'employees') {
        return {
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [
                  {
                    id: 'gm-air',
                    name: 'อาวแอร์',
                    nickname: 'อาวแอร์',
                    type: 'Daily',
                    base_wage: 420,
                    positions: ['พนักงานท่าทราย'],
                    inactive: false,
                  },
                ],
                error: null,
              }),
          }),
        };
      }
      if (table === 'transactions') {
        const chain: any = {
          select: () => chain,
          in: () => chain,
          gte: () => chain,
          lte: () => chain,
          order: () => chain,
          range: () =>
            Promise.resolve({
              data: [
                {
                  id: 'tx-nov-1',
                  date: '2026-11-01',
                  created_at: '2026-11-01T01:00:00Z',
                  type: 'Expense',
                  category: 'Labor',
                  sub_category: 'Attendance',
                  labor_status: 'Work',
                  employee_ids: ['gm-air'],
                  work_type: 'FullDay',
                },
                {
                  id: 'tx-nov-2',
                  date: '2026-11-02',
                  created_at: '2026-11-02T01:00:00Z',
                  type: 'Leave',
                  category: 'Leave',
                  sub_category: 'Personal',
                  labor_status: 'Leave',
                  employee_ids: ['gm-air'],
                  leave_days: 1,
                },
                {
                  id: 'tx-nov-adv',
                  date: '2026-11-10',
                  created_at: '2026-11-10T05:00:00Z',
                  type: 'Expense',
                  category: 'Labor',
                  sub_category: 'Advance',
                  labor_status: 'Advance',
                  employee_ids: ['gm-air'],
                  advance_amount: 1000,
                  amount: 1000,
                  description: 'เบิกเงินสด',
                },
              ],
              error: null,
            }),
        };
        return chain;
      }
      if (table === 'fa_work_logs') {
        return {
          upsert: (...args: unknown[]) => workLogsUpsert(...args),
          delete: () => ({ in: () => Promise.resolve({ error: null }) }),
        };
      }
      if (table === 'fa_salary_advances') {
        return {
          upsert: (...args: unknown[]) => advancesUpsert(...args),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    listEmployees.mockResolvedValue([
      { id: 'emp-oct-w02', name: 'อาวแอร์', type: 'daily', basePay: 450, inactive: false },
      { id: 'emp-oct-m01', name: 'พี่กั้ง', type: 'monthly', basePay: 30000, inactive: false },
    ]);
    listWorkLogs.mockResolvedValue([]);
    listAllWorkPeriodSummaries.mockResolvedValue([]);
    listSalaryAdvances.mockResolvedValue([]);
    upsertWorkPeriodSummaries.mockResolvedValue(undefined);

    const res = await syncGoldenMolePayrollMonth('2026-11', { mode: 'auto' });

    expect(res.synced).toBe(true);
    expect(res.stats.workedDayRecords).toBe(1);
    expect(res.stats.leaveDayRecords).toBe(1);
    expect(res.stats.advanceRecords).toBe(1);
    expect(res.stats.monthlySeededCount).toBe(1);

    expect(workLogsUpsert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'wlog-gm-2026-11-01-emp-oct-w02',
          work_date: '2026-11-01',
          employee_id: 'emp-oct-w02',
          work_days: 1,
          amount: 450,
          notes: '',
        }),
        expect.objectContaining({
          id: 'wlog-gm-2026-11-02-emp-oct-w02',
          work_date: '2026-11-02',
          employee_id: 'emp-oct-w02',
          work_days: 1,
          amount: 0,
          notes: 'ลา',
        }),
      ]),
      expect.any(Object),
    );

    expect(advancesUpsert).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          id: 'adv-gm-tx-nov-adv-emp-oct-w02',
          advance_date: '2026-11-10',
          employee_id: 'emp-oct-w02',
          employee_name: 'อาวแอร์',
          amount: 1000,
        }),
      ],
      expect.any(Object),
    );

    expect(upsertWorkPeriodSummaries).toHaveBeenCalledWith([
      expect.objectContaining({
        periodKey: '2026-11:monthly',
        employeeId: 'emp-oct-m01',
      }),
    ]);
  });
});

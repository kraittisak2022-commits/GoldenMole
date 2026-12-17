import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaEmployee, FaSalaryAdvance, FaWorkLog, FaWorkPeriodSummary } from '../types';
import { listPayrollLedgerEntries } from './payrollLedger';

const listEmployees = vi.fn();
const listWorkLogs = vi.fn();
const listAllWorkPeriodSummaries = vi.fn();
const listSalaryAdvances = vi.fn();

vi.mock('./employees', () => ({
  listEmployees: (...args: unknown[]) => listEmployees(...args),
}));

vi.mock('./workLogs', () => ({
  listWorkLogs: (...args: unknown[]) => listWorkLogs(...args),
}));

vi.mock('./workPeriodSummaries', () => ({
  listAllWorkPeriodSummaries: (...args: unknown[]) => listAllWorkPeriodSummaries(...args),
}));

vi.mock('./salaryAdvances', () => ({
  listSalaryAdvances: (...args: unknown[]) => listSalaryAdvances(...args),
}));

describe('listPayrollLedgerEntries', () => {
  beforeEach(() => {
    listEmployees.mockReset();
    listWorkLogs.mockReset();
    listAllWorkPeriodSummaries.mockReset();
    listSalaryAdvances.mockReset();
  });

  it('fetches payroll tables and builds grouped expense entries', async () => {
    const employees: FaEmployee[] = [
      { id: 'emp-1', name: 'วิชัย', type: 'daily', basePay: 500, inactive: false },
      { id: 'emp-m1', name: 'สมชาย', type: 'monthly', basePay: 20000, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'w-1', workDate: '2026-10-02', employeeId: 'emp-1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-m1',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
    ];

    listEmployees.mockResolvedValueOnce(employees);
    listWorkLogs.mockResolvedValueOnce(workLogs);
    listAllWorkPeriodSummaries.mockResolvedValueOnce(periodSummaries);

    const rows = await listPayrollLedgerEntries();

    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.sourceId === 'payroll-live:2026-10:1-15')?.amount).toBe(500);
    expect(rows.find((r) => r.sourceId === 'payroll-live:2026-10:monthly')?.amount).toBe(20000);
  });

  it('fetches salary advances when deductDailyAdvances is enabled and deducts them from daily + driver wages only', async () => {
    const employees: FaEmployee[] = [
      { id: 'emp-1', name: 'วิชัย', type: 'daily', basePay: 500, inactive: false },
      { id: 'emp-d1', name: 'โอเว่น', type: 'daily_driver', basePay: 700, inactive: false },
      { id: 'emp-m1', name: 'พี่เยม', type: 'monthly', basePay: 20000, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'w-1', workDate: '2026-11-02', employeeId: 'emp-1', workDays: 1, amount: 5000, otAmount: 0, notes: '' },
      { id: 'w-2', workDate: '2026-11-02', employeeId: 'emp-d1', workDays: 1, amount: 7000, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-m1',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
    ];
    const advances: FaSalaryAdvance[] = [
      { id: 'adv-1', advanceDate: '2026-11-15', employeeId: 'emp-1', employeeName: 'วิชัย', amount: 1000, notes: '' },
      { id: 'adv-2', advanceDate: '2026-11-15', employeeId: 'emp-d1', employeeName: 'โอเว่น', amount: 2500, notes: '' },
      { id: 'adv-3', advanceDate: '2026-11-10', employeeId: 'emp-m1', employeeName: 'พี่เยม', amount: 4000, notes: '' },
    ];

    listEmployees.mockResolvedValueOnce(employees);
    listWorkLogs.mockResolvedValueOnce(workLogs);
    listAllWorkPeriodSummaries.mockResolvedValueOnce(periodSummaries);
    listSalaryAdvances.mockResolvedValueOnce(advances);

    const rows = await listPayrollLedgerEntries({
      includeDrivers: true,
      deductDailyAdvances: true,
    });

    expect(listSalaryAdvances).toHaveBeenCalledTimes(1);
    expect(rows.find((r) => r.sourceId === 'payroll-live:2026-11:1-15')?.amount).toBe(8500);
    expect(rows.find((r) => r.sourceId === 'payroll-live:2026-11:monthly')?.amount).toBe(20000);
  });
});

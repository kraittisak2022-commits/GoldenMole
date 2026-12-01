import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaEmployee, FaWorkLog, FaWorkPeriodSummary } from '../types';
import { listPayrollLedgerEntries } from './payrollLedger';

const listEmployees = vi.fn();
const listWorkLogs = vi.fn();
const listAllWorkPeriodSummaries = vi.fn();

vi.mock('./employees', () => ({
  listEmployees: (...args: unknown[]) => listEmployees(...args),
}));

vi.mock('./workLogs', () => ({
  listWorkLogs: (...args: unknown[]) => listWorkLogs(...args),
}));

vi.mock('./workPeriodSummaries', () => ({
  listAllWorkPeriodSummaries: (...args: unknown[]) => listAllWorkPeriodSummaries(...args),
}));

describe('listPayrollLedgerEntries', () => {
  beforeEach(() => {
    listEmployees.mockReset();
    listWorkLogs.mockReset();
    listAllWorkPeriodSummaries.mockReset();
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
});

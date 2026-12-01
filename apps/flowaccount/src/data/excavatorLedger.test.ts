import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeFleetLogMeta, parseFleetLogMeta } from '../lib/fleetMeta';
import { serializeDailyPeriodMeta } from '../lib/payrollMeta';
import type { FaEmployee, FaFleetAsset, FaFleetLog, FaWorkPeriodSummary } from '../types';

const listFleetAssets = vi.fn<() => Promise<FaFleetAsset[]>>();
const listFleetLogs = vi.fn<() => Promise<FaFleetLog[]>>();
const listEmployees = vi.fn<() => Promise<FaEmployee[]>>();
const listAllWorkPeriodSummaries = vi.fn<() => Promise<FaWorkPeriodSummary[]>>();
const upsertFleetLog = vi.fn();

vi.mock('./fleetAssets', () => ({
  listFleetAssets: () => listFleetAssets(),
}));

vi.mock('./fleetLogs', () => ({
  listFleetLogs: () => listFleetLogs(),
  upsertFleetLog: (...args: unknown[]) => upsertFleetLog(...args),
}));

vi.mock('./employees', () => ({
  listEmployees: () => listEmployees(),
}));

vi.mock('./workPeriodSummaries', () => ({
  listAllWorkPeriodSummaries: () => listAllWorkPeriodSummaries(),
}));

describe('data/excavatorLedger', () => {
  beforeEach(() => {
    listFleetAssets.mockReset();
    listFleetLogs.mockReset();
    listEmployees.mockReset();
    listAllWorkPeriodSummaries.mockReset();
    upsertFleetLog.mockReset();
  });

  it('lists live excavator ledger entries including rental, driver wage, and driver OT', async () => {
    listFleetAssets.mockResolvedValueOnce([
      { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
    ]);
    listFleetLogs.mockResolvedValueOnce([
      {
        id: 'flog-1',
        workDate: '2026-10-01',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
    ]);
    listEmployees.mockResolvedValueOnce([
      { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    ]);
    listAllWorkPeriodSummaries.mockResolvedValueOnce([
      {
        id: 'wps-1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-d1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 4,
          otRate: 100,
          otAmount: 400,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
    ]);

    const { listExcavatorLedgerEntries } = await import('./excavatorLedger');
    const rows = await listExcavatorLedgerEntries();

    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(4900); // 3800 rental + 700 driver + 400 OT
    expect(rows[0].description).toContain('OT 400');
    expect(rows[0].source).toBe('fleet');
  });

  it('updates paidBy metadata across all matching excavator_daily logs for that machine and month', async () => {
    listFleetLogs.mockResolvedValueOnce([
      {
        id: 'flog-1',
        workDate: '2026-10-01',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
      {
        id: 'flog-2',
        workDate: '2026-10-02',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
      {
        id: 'flog-other-month',
        workDate: '2026-11-01',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
    ]);
    upsertFleetLog.mockResolvedValue({});

    const { updateExcavatorLedgerPaidBy } = await import('./excavatorLedger');
    await updateExcavatorLedgerPaidBy(
      { sourceId: 'excavator-live:2026-10:fleet-exc-golden', paidBy: null },
      'AB',
    );

    expect(upsertFleetLog).toHaveBeenCalledTimes(2);
    const saved1 = upsertFleetLog.mock.calls[0][0];
    const meta1 = parseFleetLogMeta(saved1.driverName);
    expect(meta1).toMatchObject({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700, paidBy: 'AB' });
  });
});

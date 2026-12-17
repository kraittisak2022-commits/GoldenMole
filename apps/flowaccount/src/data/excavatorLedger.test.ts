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

  it('lists excavator rentalOnly plus all dump truck daily and trip entries when includeAllTrucks is true, and updates paidBy on truck rows', async () => {
    listFleetAssets.mockResolvedValueOnce([
      { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
      { id: 'fleet-truck-owen', name: 'รถโอเว่น', dailyRate: 3000, inactive: false },
      { id: 'fleet-truck-nayokphanom', name: 'รถนายกพนม', dailyRate: 6000, inactive: false },
    ]);
    const fleetLogs: FaFleetLog[] = [
      {
        id: 'flog-exc-1',
        workDate: '2026-11-10',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'ลุงสมจิตร',
          driverWage: 700,
          paidBy: 'AB',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
      {
        id: 'flog-td-1',
        workDate: '2026-11-05',
        assetId: 'fleet-truck-nayokphanom',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถสิบล้อ',
          paid: false,
          note: '',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 6000,
        dailyRateSnapshot: 6000,
        assetNameSnapshot: 'รถนายกพนม',
      },
      {
        id: 'flog-td-2',
        workDate: '2026-11-22',
        assetId: 'fleet-truck-nayokphanom',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถสิบล้อ',
          paid: false,
          note: '',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 6000,
        dailyRateSnapshot: 6000,
        assetNameSnapshot: 'รถนายกพนม',
      },
      {
        id: 'flog-tt-1',
        workDate: '2026-11-03',
        assetId: 'fleet-truck-owen',
        driverName: encodeFleetLogMeta({
          kind: 'truck_trip',
          periodKey: '2026-11:1-15',
          truckType: 'รถหกล้อ',
          driver: 'พี่ไมค์',
          route: 'ไทวัสดุเชียงใหม่',
          advance: 0,
          note: '',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 5000,
        dailyRateSnapshot: 5000,
        assetNameSnapshot: 'รถโอเว่น',
      },
    ];
    listFleetLogs.mockResolvedValueOnce(fleetLogs);
    listEmployees.mockResolvedValueOnce([]);
    listAllWorkPeriodSummaries.mockResolvedValueOnce([]);

    const { listExcavatorLedgerEntries, updateExcavatorLedgerPaidBy } = await import(
      './excavatorLedger'
    );
    const rows = await listExcavatorLedgerEntries({ rentalOnly: true, includeAllTrucks: true });

    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.sourceId === 'excavator-live:2026-11:fleet-exc-golden')?.amount).toBe(
      3800,
    );
    const truckDailyRow = rows.find(
      (r) => r.sourceId === 'truck-paid-live:2026-11:monthly:fleet-truck-nayokphanom',
    )!;
    const truckTripRow = rows.find((r) => r.sourceId === 'truck-trip-live:flog-tt-1')!;
    expect(truckDailyRow?.amount).toBe(12000);
    expect(truckTripRow?.amount).toBe(5000);

    // Update paidBy on monthly truck_daily row -> updates BOTH halves (1-15 and 16-end)
    listFleetLogs.mockResolvedValueOnce(fleetLogs);
    upsertFleetLog.mockResolvedValueOnce(fleetLogs[1]).mockResolvedValueOnce(fleetLogs[2]);
    await updateExcavatorLedgerPaidBy(truckDailyRow, 'AB');
    expect(upsertFleetLog).toHaveBeenCalledTimes(2);
    expect(parseFleetLogMeta(upsertFleetLog.mock.calls[0][0].driverName)).toMatchObject({
      kind: 'truck_daily',
      truckType: 'รถสิบล้อ',
      paid: false,
      paidBy: 'AB',
    });
    expect(parseFleetLogMeta(upsertFleetLog.mock.calls[1][0].driverName)).toMatchObject({
      kind: 'truck_daily',
      truckType: 'รถสิบล้อ',
      paid: false,
      paidBy: 'AB',
    });

    // Update paidBy on truck_trip row
    upsertFleetLog.mockReset();
    listFleetLogs.mockResolvedValueOnce(fleetLogs);
    upsertFleetLog.mockResolvedValueOnce(fleetLogs[3]);
    await updateExcavatorLedgerPaidBy(truckTripRow, 'A');
    expect(upsertFleetLog).toHaveBeenCalledTimes(1);
    expect(parseFleetLogMeta(upsertFleetLog.mock.calls[0][0].driverName)).toMatchObject({
      kind: 'truck_trip',
      route: 'ไทวัสดุเชียงใหม่',
      paidBy: 'A',
    });
  });
});

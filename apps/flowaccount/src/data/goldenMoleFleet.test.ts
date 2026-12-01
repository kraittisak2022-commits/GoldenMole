import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GM_FLEET_LOG_ID_PREFIX } from '../lib/goldenMoleFleet';

const fromMock = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

const listFleetAssets = vi.fn();
const listFleetLogs = vi.fn();
const listEmployees = vi.fn();

vi.mock('./fleetAssets', () => ({
  listFleetAssets: (...args: unknown[]) => listFleetAssets(...args),
}));

vi.mock('./fleetLogs', () => ({
  listFleetLogs: (...args: unknown[]) => listFleetLogs(...args),
}));

vi.mock('./employees', () => ({
  listEmployees: (...args: unknown[]) => listEmployees(...args),
}));

import { syncGoldenMoleFleetMonth } from './goldenMoleFleet';

describe('syncGoldenMoleFleetMonth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips months earlier than 2026-11 without querying or mutating Supabase', async () => {
    const res = await syncGoldenMoleFleetMonth('2026-10');
    expect(res.synced).toBe(false);
    expect(fromMock).not.toHaveBeenCalled();
    expect(listFleetAssets).not.toHaveBeenCalled();
    expect(listFleetLogs).not.toHaveBeenCalled();
  });

  it('fetches GoldenMole vehicles, employees, and November vehicle usage transactions and upserts/deletes fleet logs idempotently', async () => {
    const fleetLogsUpsert = vi.fn().mockResolvedValue({ error: null });
    const fleetLogsDeleteIn = vi.fn().mockResolvedValue({ error: null });
    const fleetAssetsUpsert = vi.fn().mockResolvedValue({ error: null });

    fromMock.mockImplementation((table: string) => {
      if (table === 'vehicles') {
        return {
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [
                  { id: 'v_pgo', name: 'รถดั๊มพี่โก', default_driver_id: 'drv-pgo', sort_order: 1 },
                  {
                    id: 'v_golden',
                    name: 'รถแม็คโคร SK200-8 (น้องโกลเด้น)',
                    default_driver_id: 'gm-somjit',
                    sort_order: 2,
                  },
                ],
                error: null,
              }),
          }),
        };
      }
      if (table === 'employees') {
        return {
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [
                  {
                    id: 'gm-somjit',
                    name: 'ลุงสมจิตร',
                    nickname: 'ลุงสมจิตร',
                    type: 'Daily',
                    base_wage: 700,
                    positions: ['คนขับรถแม็คโคร'],
                    inactive: false,
                  },
                ],
                error: null,
              }),
          }),
        };
      }
      if (table === 'transactions') {
        const chain: Record<string, unknown> = {};
        chain.select = () => chain;
        chain.in = () => chain;
        chain.gte = () => chain;
        chain.lte = () => chain;
        chain.order = () => chain;
        chain.range = () =>
          Promise.resolve({
            data: [
              {
                id: 'tx-truck-1',
                date: '2026-11-01',
                category: 'DailyLog',
                sub_category: 'VehicleTrip',
                vehicle_id: 'v_pgo',
                vehicle_name: 'รถดั๊มพี่โก',
                driver_id: 'drv-pgo',
                driver_name: 'พี่ถุ่ย',
                per_car_trips: 60,
                work_details: 'งาน: ขนทราย',
              },
              {
                id: 'tx-exc-1',
                date: '2026-11-01',
                category: 'Vehicle',
                vehicle_id: 'v_golden',
                vehicle_name: 'รถแม็คโคร SK200-8 (น้องโกลเด้น)',
                driver_id: 'gm-somjit',
                driver_name: 'ลุงสมจิตร',
                work_type: 'FullDay',
              },
            ],
            error: null,
          });
        return chain;
      }
      if (table === 'fa_fleet_assets') {
        return {
          upsert: (...args: unknown[]) => fleetAssetsUpsert(...args),
        };
      }
      if (table === 'fa_fleet_logs') {
        return {
          upsert: (...args: unknown[]) => fleetLogsUpsert(...args),
          delete: () => ({ in: (...args: unknown[]) => fleetLogsDeleteIn(...args) }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    listFleetAssets.mockResolvedValue([
      { id: 'fleet-truck-pgo', name: 'รถพี่โก', dailyRate: 3000, inactive: false },
      { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
    ]);
    listFleetLogs.mockResolvedValue([
      {
        id: `${GM_FLEET_LOG_ID_PREFIX}td-2026-11-09-fleet-truck-pgo`,
        workDate: '2026-11-09',
        assetId: 'fleet-truck-pgo',
        driverName: '__fa_fleet__:{"kind":"truck_daily","truckType":"รถหกล้อ","paid":false,"note":""}',
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถพี่โก',
      },
    ]);
    listEmployees.mockResolvedValue([
      { id: 'emp-oct-d04', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    ]);

    const res = await syncGoldenMoleFleetMonth('2026-11', { mode: 'auto' });

    expect(res.synced).toBe(true);
    expect(res.stats.truckDayRecords).toBe(1);
    expect(res.stats.excavatorDayRecords).toBe(1);
    expect(res.upsertedLogCount).toBe(2);
    expect(res.deletedLogCount).toBe(1);
    expect(res.createdAssetCount).toBe(0);
    expect(fleetAssetsUpsert).not.toHaveBeenCalled();

    expect(fleetLogsDeleteIn).toHaveBeenCalledWith('id', [
      `${GM_FLEET_LOG_ID_PREFIX}td-2026-11-09-fleet-truck-pgo`,
    ]);

    expect(fleetLogsUpsert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          id: `${GM_FLEET_LOG_ID_PREFIX}td-2026-11-01-fleet-truck-pgo`,
          work_date: '2026-11-01',
          asset_id: 'fleet-truck-pgo',
          work_days: 1,
          total_cost: 3000,
          daily_rate_snapshot: 3000,
          asset_name_snapshot: 'รถพี่โก',
        }),
        expect.objectContaining({
          id: `${GM_FLEET_LOG_ID_PREFIX}exc-2026-11-01-fleet-exc-golden`,
          work_date: '2026-11-01',
          asset_id: 'fleet-exc-golden',
          work_days: 1,
          total_cost: 3800,
          daily_rate_snapshot: 3800,
          asset_name_snapshot: 'SK200-8 (น้องโกลเด้น)',
        }),
      ]),
      { onConflict: 'id' },
    );
  });
});

import { describe, expect, it } from 'vitest';
import { encodeFleetLogMeta, parseFleetLogMeta } from './fleetMeta';
import {
  buildGoldenMoleFleetMonthSyncPlan,
  canSyncGoldenMoleFleetMonth,
  classifyGoldenMoleVehicleUsageRow,
  GM_EXCAVATOR_ASSET_ID_PREFIX,
  GM_FLEET_LOG_ID_PREFIX,
  GM_TRUCK_ASSET_ID_PREFIX,
  GOLDENMOLE_FLEET_SYNC_MIN_MONTH_KEY,
  isGoldenMoleFleetLogId,
  matchGoldenMoleVehicleToAsset,
  type GoldenMoleFleetTxRow,
  type GoldenMoleVehicleRow,
} from './goldenMoleFleet';
import type { GoldenMoleEmployeeRow } from './goldenMolePayroll';
import type { FaEmployee, FaFleetAsset, FaFleetLog } from '../types';

const SAMPLE_FA_ASSETS: FaFleetAsset[] = [
  { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
  { id: 'fleet-exc-hulk', name: 'SK200-10 (พี่เดอะฮัก)', dailyRate: 3700, inactive: false },
  { id: 'fleet-exc-yak', name: 'SK200-10 (พี่ยักษ์ใหญ่)', dailyRate: 3900, inactive: false },
  { id: 'fleet-exc-titan', name: 'SK200-10 (ไททัน)', dailyRate: 3700, inactive: false },
  { id: 'fleet-exc-sdlg', name: 'พ่อหลวงพูล SDLG (E6210H)', dailyRate: 4000, inactive: false },
  { id: 'fleet-truck-lungsak', name: 'รถลุงศักดิ์', dailyRate: 3000, inactive: false },
  { id: 'fleet-truck-lungsak1', name: 'รถลุงศักดิ์1', dailyRate: 3000, inactive: false },
  { id: 'fleet-truck-nayokphanom', name: 'รถนายกพนม', dailyRate: 6000, inactive: false },
  { id: 'fleet-truck-oat', name: 'รถโอ๊ต', dailyRate: 3000, inactive: false },
  { id: 'fleet-truck-owen', name: 'รถโอเว่น', dailyRate: 3000, inactive: false },
  { id: 'fleet-truck-pgo', name: 'รถพี่โก', dailyRate: 3000, inactive: false },
];

const SAMPLE_GM_VEHICLES: GoldenMoleVehicleRow[] = [
  { id: 'v_296bfec0b1056325', name: 'รถดั๊มลุงศักดิ์', default_driver_id: 'drv-1', sort_order: 6 },
  { id: 'v_1d363bb3', name: 'รถดั๊มลุงศักดิ์ 2', default_driver_id: 'drv-2', sort_order: 15 },
  { id: 'v_9fe7adb22aeaa164', name: 'รถสิบล้อนายกพนม', default_driver_id: 'drv-3', sort_order: 12 },
  { id: 'v_d12db41138512c36', name: 'รถดั๊มนายกพนม', default_driver_id: 'drv-4', sort_order: 2 },
  { id: 'v_b1d95d22124175ac', name: 'รถดั๊มพี่โก', default_driver_id: 'drv-5', sort_order: 4 },
  { id: 'v_d4927ca404a1c587', name: 'รถดั๊มโอเว่น', default_driver_id: 'drv-6', sort_order: 8 },
  { id: 'v_ef5549f371f7f0d8', name: 'รถดั๊มโอ๊ต', default_driver_id: 'drv-7', sort_order: 7 },
  { id: 'v_d8b84742125d6be1', name: 'รถแม็คโคร SK200-8 (น้องโกลเด้น)', default_driver_id: 'gm-somjit', sort_order: 11 },
  { id: 'v_ef368bfa75e44724', name: 'รถแม็คโคร SK200-10 (พี่เดอะฮัก)', default_driver_id: 'gm-sak', sort_order: 9 },
  { id: 'v_11a41cf5246471f4', name: 'รถแม็คโคร SK200-10 (พี่ยักษ์ใหญ่)', default_driver_id: 'gm-nu', sort_order: 10 },
  { id: 'v_2c23f01ba5ec8a40', name: 'รถแม็คโคร SK200-10 (ไททัน)', default_driver_id: 'gm-owen', sort_order: 13 },
  { id: 'v_5aee51c9', name: 'รถแม็คโคร พ่อหลวงพูล SDLG (E6210H)', default_driver_id: 'gm-nik', sort_order: 14 },
];

const SAMPLE_FA_EMPLOYEES: FaEmployee[] = [
  { id: 'emp-oct-d01', name: 'โอเว่น', type: 'daily_driver', basePay: 800, inactive: false },
  { id: 'emp-oct-d02', name: 'นุ', type: 'daily_driver', basePay: 650, inactive: false },
  { id: 'emp-oct-d03', name: 'ลุงศักดิ์', type: 'daily_driver', basePay: 800, inactive: false },
  { id: 'emp-oct-d04', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
  { id: 'emp-oct-d05', name: 'พี่นิก', type: 'daily_driver', basePay: 700, inactive: false },
  { id: 'emp-oct-w06', name: 'ลุงทองดี', type: 'daily', basePay: 600, inactive: false },
];

const SAMPLE_GM_EMPLOYEES: GoldenMoleEmployeeRow[] = [
  { id: 'gm-owen', name: 'ภานุวัฒน์', nickname: 'พี่โอเว่น', type: 'Daily', base_wage: 800, positions: ['คนขับรถแม็คโคร'], inactive: false },
  { id: 'gm-nu', name: 'อนุชา', nickname: 'พี่นุ', type: 'Daily', base_wage: 650, positions: ['คนขับรถแม็คโคร'], inactive: false },
  { id: 'gm-sak', name: 'ลุงศักดิ์', nickname: 'ลุงศักดิ์', type: 'Daily', base_wage: 800, positions: ['คนขับรถแม็คโคร'], inactive: false },
  { id: 'gm-somjit', name: 'ลุงสมจิตร', nickname: 'ลุงสมจิตร', type: 'Daily', base_wage: 700, positions: ['คนขับรถแม็คโคร'], inactive: false },
  { id: 'gm-nik', name: 'อ้ายนิก', nickname: 'อ้ายนิก', type: 'Daily', base_wage: 700, positions: ['คนขับรถแม็คโคร'], inactive: false },
  { id: 'gm-dee', name: 'ลุงทองดี', nickname: 'ลุงดี', type: 'Daily', base_wage: 600, positions: ['พนักงานท่าทราย'], inactive: false },
];

describe('canSyncGoldenMoleFleetMonth & helpers', () => {
  it('enforces the November 2026 minimum month gate strictly', () => {
    expect(GOLDENMOLE_FLEET_SYNC_MIN_MONTH_KEY).toBe('2026-11');
    expect(canSyncGoldenMoleFleetMonth('2026-10')).toBe(false);
    expect(canSyncGoldenMoleFleetMonth('2025-12')).toBe(false);
    expect(canSyncGoldenMoleFleetMonth('invalid')).toBe(false);
    expect(canSyncGoldenMoleFleetMonth('2026-11')).toBe(true);
    expect(canSyncGoldenMoleFleetMonth('2026-12')).toBe(true);
    expect(canSyncGoldenMoleFleetMonth('2027-01')).toBe(true);
  });

  it('recognizes GoldenMole synced fleet log IDs', () => {
    expect(isGoldenMoleFleetLogId(`${GM_FLEET_LOG_ID_PREFIX}td-2026-11-01-pgo`)).toBe(true);
    expect(isGoldenMoleFleetLogId('flog-td-2026-11-01-pgo')).toBe(false);
    expect(isGoldenMoleFleetLogId('flog-exc-2026-10-golden-01')).toBe(false);
  });
});

describe('classifyGoldenMoleVehicleUsageRow', () => {
  it('classifies macro excavators, dump/10-wheel VehicleTrip rows, and hired vehicles exactly like vehicleUsageReport', () => {
    expect(
      classifyGoldenMoleVehicleUsageRow(
        {
          id: 'tx-exc',
          date: '2026-11-01',
          category: 'Vehicle',
          vehicle_id: 'v_d8b84742125d6be1',
          vehicle_name: 'รถแม็คโคร SK200-8 (น้องโกลเด้น)',
          work_type: 'FullDay',
        },
        SAMPLE_GM_VEHICLES,
      ),
    ).toBe('macro');

    expect(
      classifyGoldenMoleVehicleUsageRow(
        {
          id: 'tx-dump',
          date: '2026-11-01',
          category: 'DailyLog',
          sub_category: 'VehicleTrip',
          vehicle_id: 'v_b1d95d22124175ac',
          vehicle_name: 'รถดั๊มพี่โก',
          driver_id: 'drv-5',
          per_car_trips: 66,
          work_details: 'งาน: ขนทราย',
        },
        SAMPLE_GM_VEHICLES,
      ),
    ).toBe('dump_trip');

    // 10-wheel support truck with 0 trips still counts as dump_trip (matches Oct 2026 & vehicleUsageReport)
    expect(
      classifyGoldenMoleVehicleUsageRow(
        {
          id: 'tx-10w-support',
          date: '2026-11-01',
          category: 'DailyLog',
          sub_category: 'VehicleTrip',
          vehicle_id: 'v_9fe7adb22aeaa164',
          vehicle_name: 'รถสิบล้อนายกพนม',
          driver_id: 'drv-3',
          per_car_trips: 0,
          work_details: 'งาน: ชัพพอต',
        },
        SAMPLE_GM_VEHICLES,
      ),
    ).toBe('dump_trip');

    // Paid hired vehicle row (category=Vehicle, non-macro, amount > 0)
    expect(
      classifyGoldenMoleVehicleUsageRow(
        {
          id: 'tx-hire',
          date: '2026-11-05',
          category: 'Vehicle',
          vehicle_name: 'รถสิบล้อเช่านอก',
          amount: 5500,
        },
        SAMPLE_GM_VEHICLES,
      ),
    ).toBe('hire');

    // Non-vehicle DailyLog rows (Sand, Event, home sand wash) are ignored
    expect(
      classifyGoldenMoleVehicleUsageRow(
        {
          id: 'tx-sand',
          date: '2026-11-01',
          category: 'DailyLog',
          sub_category: 'Sand',
          description: 'ร่อนทราย',
        },
        SAMPLE_GM_VEHICLES,
      ),
    ).toBeNull();

    expect(
      classifyGoldenMoleVehicleUsageRow(
        {
          id: 'tx-home-sand',
          date: '2026-11-01',
          category: 'DailyLog',
          sub_category: 'VehicleTrip',
          vehicle_name: 'รถดั๊มพี่โก',
          description: 'ทรายที่ล้างที่บ้าน',
        },
        SAMPLE_GM_VEHICLES,
      ),
    ).toBeNull();
  });

  it('resolves vehicle name via catalog when vehicle_name is missing or holds a v_* catalog ID', () => {
    expect(
      classifyGoldenMoleVehicleUsageRow(
        {
          id: 'tx-id-only',
          date: '2026-11-02',
          category: 'Vehicle',
          vehicle_id: 'v_5aee51c9',
          vehicle_name: 'v_5aee51c9',
        },
        SAMPLE_GM_VEHICLES,
      ),
    ).toBe('macro');
  });
});

describe('matchGoldenMoleVehicleToAsset', () => {
  it('matches all 5 excavators and all 6 trucks including รถดั๊มลุงศักดิ์ 2 -> รถลุงศักดิ์1', () => {
    expect(
      matchGoldenMoleVehicleToAsset('รถแม็คโคร SK200-8 (น้องโกลเด้น)', 'macro', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-exc-golden');
    expect(
      matchGoldenMoleVehicleToAsset('รถแม็คโคร SK200-10 (พี่เดอะฮัก)', 'macro', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-exc-hulk');
    expect(
      matchGoldenMoleVehicleToAsset('รถแม็คโคร SK200-10 (พี่ยักษ์ใหญ่)', 'macro', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-exc-yak');
    expect(
      matchGoldenMoleVehicleToAsset('รถแม็คโคร SK200-10 (ไททัน)', 'macro', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-exc-titan');
    expect(
      matchGoldenMoleVehicleToAsset('รถแม็คโคร พ่อหลวงพูล SDLG (E6210H)', 'macro', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-exc-sdlg');

    expect(
      matchGoldenMoleVehicleToAsset('รถดั๊มลุงศักดิ์', 'dump_trip', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-truck-lungsak');
    expect(
      matchGoldenMoleVehicleToAsset('รถดั๊มลุงศักดิ์ 2', 'dump_trip', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-truck-lungsak1');
    expect(
      matchGoldenMoleVehicleToAsset('รถสิบล้อนายกพนม', 'dump_trip', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-truck-nayokphanom');
    expect(
      matchGoldenMoleVehicleToAsset('รถดั๊มพี่โก', 'dump_trip', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-truck-pgo');
    expect(
      matchGoldenMoleVehicleToAsset('รถดั๊มโอเว่น', 'dump_trip', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-truck-owen');
    expect(
      matchGoldenMoleVehicleToAsset('รถดั๊มโอ๊ต', 'dump_trip', SAMPLE_FA_ASSETS)?.id,
    ).toBe('fleet-truck-oat');
  });

  it('does NOT falsely match 6-wheel รถดั๊มนายกพนม to 10-wheel รถนายกพนม (6,000/day)', () => {
    expect(
      matchGoldenMoleVehicleToAsset('รถดั๊มนายกพนม', 'dump_trip', SAMPLE_FA_ASSETS),
    ).toBeNull();
  });
});

describe('buildGoldenMoleFleetMonthSyncPlan', () => {
  it('returns empty no-op plan for months before 2026-11', () => {
    const plan = buildGoldenMoleFleetMonthSyncPlan({
      monthKey: '2026-10',
      gmVehicles: SAMPLE_GM_VEHICLES,
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faAssets: SAMPLE_FA_ASSETS,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions: [
        {
          id: 'tx-oct',
          date: '2026-10-10',
          category: 'DailyLog',
          sub_category: 'VehicleTrip',
          vehicle_name: 'รถดั๊มพี่โก',
          per_car_trips: 50,
        },
      ],
      existingFleetLogs: [],
    });

    expect(plan.newAssets).toHaveLength(0);
    expect(plan.logsToUpsert).toHaveLength(0);
    expect(plan.logIdsToDelete).toHaveLength(0);
    expect(plan.stats.truckDayRecords).toBe(0);
    expect(plan.stats.excavatorDayRecords).toBe(0);
  });

  it('maps Nov 2026 dump trucks, 10-wheel support truck, and excavators into truck_daily and excavator_daily logs', () => {
    const octExistingPaidByLog: FaFleetLog = {
      id: 'flog-exc-2026-10-golden-27',
      workDate: '2026-10-27',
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
    };

    const transactions: GoldenMoleFleetTxRow[] = [
      {
        id: 'tx-1',
        date: '2026-11-01',
        category: 'DailyLog',
        sub_category: 'VehicleTrip',
        vehicle_id: 'v_b1d95d22124175ac',
        vehicle_name: 'รถดั๊มพี่โก',
        driver_id: 'drv-5',
        driver_name: 'พี่ถุ่ย',
        per_car_trips: 66,
        work_details: 'งาน: ขนทราย',
      },
      {
        id: 'tx-2',
        date: '2026-11-01',
        category: 'DailyLog',
        sub_category: 'VehicleTrip',
        vehicle_id: 'v_1d363bb3',
        vehicle_name: 'รถดั๊มลุงศักดิ์ 2',
        driver_id: 'drv-2',
        driver_name: 'อ๊อฟ',
        per_car_trips: 60,
        work_details: 'งาน: ขนทราย',
      },
      {
        id: 'tx-3',
        date: '2026-11-01',
        category: 'DailyLog',
        sub_category: 'VehicleTrip',
        vehicle_id: 'v_9fe7adb22aeaa164',
        vehicle_name: 'รถสิบล้อนายกพนม',
        driver_id: 'drv-3',
        driver_name: 'พี่สัญ',
        per_car_trips: 0,
        work_details: 'งาน: ชัพพอต',
      },
      {
        id: 'tx-4',
        date: '2026-11-01',
        category: 'Vehicle',
        vehicle_id: 'v_d8b84742125d6be1',
        vehicle_name: 'รถแม็คโคร SK200-8 (น้องโกลเด้น)',
        driver_id: 'gm-somjit',
        driver_name: 'ลุงสมจิตร',
        work_type: 'FullDay',
      },
      // Substitute driver ลุงดี drives ไททัน on 2026-11-10 -> keeps regular driver โอเว่น for OT & records note
      {
        id: 'tx-5',
        date: '2026-11-10',
        category: 'Vehicle',
        vehicle_id: 'v_2c23f01ba5ec8a40',
        vehicle_name: 'รถแม็คโคร SK200-10 (ไททัน)',
        driver_id: 'gm-dee',
        driver_name: 'ลุงดี',
        work_type: 'FullDay',
      },
      // HalfDay excavator -> 0.5 day, half rental, half driverWage
      {
        id: 'tx-6',
        date: '2026-11-12',
        category: 'Vehicle',
        vehicle_id: 'v_11a41cf5246471f4',
        vehicle_name: 'รถแม็คโคร SK200-10 (พี่ยักษ์ใหญ่)',
        driver_id: 'gm-nu',
        driver_name: 'พี่นุ',
        work_type: 'HalfDay',
      },
    ];

    const plan = buildGoldenMoleFleetMonthSyncPlan({
      monthKey: '2026-11',
      gmVehicles: SAMPLE_GM_VEHICLES,
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faAssets: SAMPLE_FA_ASSETS,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions,
      existingFleetLogs: [octExistingPaidByLog],
    });

    expect(plan.newAssets).toHaveLength(0);
    expect(plan.logIdsToDelete).toHaveLength(0);
    expect(plan.stats.truckDayRecords).toBe(3);
    expect(plan.stats.excavatorDayRecords).toBe(3);
    expect(plan.logsToUpsert).toHaveLength(6);

    const pgo = plan.logsToUpsert.find((l) => l.assetId === 'fleet-truck-pgo');
    expect(pgo).toMatchObject({
      workDate: '2026-11-01',
      workDays: 1,
      totalCost: 3000,
      dailyRateSnapshot: 3000,
      assetNameSnapshot: 'รถพี่โก',
    });
    expect(pgo!.id.startsWith(GM_FLEET_LOG_ID_PREFIX)).toBe(true);
    expect(parseFleetLogMeta(pgo!.driverName)).toMatchObject({
      kind: 'truck_daily',
      truckType: 'รถหกล้อ',
    });

    const sak2 = plan.logsToUpsert.find((l) => l.assetId === 'fleet-truck-lungsak1');
    expect(sak2).toMatchObject({
      workDate: '2026-11-01',
      totalCost: 3000,
      assetNameSnapshot: 'รถลุงศักดิ์1',
    });

    const tenWheel = plan.logsToUpsert.find((l) => l.assetId === 'fleet-truck-nayokphanom');
    expect(tenWheel).toMatchObject({
      workDate: '2026-11-01',
      totalCost: 6000,
      dailyRateSnapshot: 6000,
    });
    expect(parseFleetLogMeta(tenWheel!.driverName)).toMatchObject({
      kind: 'truck_daily',
      truckType: 'รถสิบล้อ',
    });

    // Excavator inherits paidBy='AB' from October 2026
    const golden = plan.logsToUpsert.find((l) => l.assetId === 'fleet-exc-golden');
    expect(golden).toMatchObject({
      workDate: '2026-11-01',
      workDays: 1,
      totalCost: 3800,
    });
    expect(parseFleetLogMeta(golden!.driverName)).toMatchObject({
      kind: 'excavator_daily',
      driver: 'ลุงสมจิตร',
      driverWage: 700,
      paidBy: 'AB',
    });

    // Substitute driver keeps regular machine driver (โอเว่น) for OT linkage and adds note
    const titan = plan.logsToUpsert.find((l) => l.assetId === 'fleet-exc-titan');
    expect(parseFleetLogMeta(titan!.driverName)).toMatchObject({
      kind: 'excavator_daily',
      driver: 'โอเว่น',
      driverWage: 800,
      note: 'ขับแทน: ลุงทองดี',
    });

    // HalfDay excavator uses 0.5 workDays, half rental (1950), and half current driver rate (650/2 = 325)
    const yak = plan.logsToUpsert.find((l) => l.assetId === 'fleet-exc-yak');
    expect(yak).toMatchObject({
      workDate: '2026-11-12',
      workDays: 0.5,
      totalCost: 1950,
      dailyRateSnapshot: 3900,
    });
    expect(parseFleetLogMeta(yak!.driverName)).toMatchObject({
      kind: 'excavator_daily',
      driver: 'นุ',
      driverWage: 325,
    });
  });

  it('auto-creates new fleet assets only for active unmatched vehicles in the target month', () => {
    const plan = buildGoldenMoleFleetMonthSyncPlan({
      monthKey: '2026-11',
      gmVehicles: SAMPLE_GM_VEHICLES,
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faAssets: SAMPLE_FA_ASSETS,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions: [
        {
          id: 'tx-new-dump',
          date: '2026-11-03',
          category: 'DailyLog',
          sub_category: 'VehicleTrip',
          vehicle_id: 'v_d12db41138512c36',
          vehicle_name: 'รถดั๊มนายกพนม',
          per_car_trips: 40,
        },
        {
          id: 'tx-new-exc',
          date: '2026-11-03',
          category: 'Vehicle',
          vehicle_id: 'v_new_exc',
          vehicle_name: 'รถแม็คโคร CAT320 (น้องใหม่)',
          work_type: 'FullDay',
          vehicle_wage: 4200,
        },
      ],
      existingFleetLogs: [],
    });

    expect(plan.newAssets).toHaveLength(2);
    const newTruck = plan.newAssets.find((a) => a.id.startsWith(GM_TRUCK_ASSET_ID_PREFIX));
    expect(newTruck).toMatchObject({
      name: 'รถดั๊มนายกพนม',
      dailyRate: 3000,
      inactive: false,
    });
    const newExc = plan.newAssets.find((a) => a.id.startsWith(GM_EXCAVATOR_ASSET_ID_PREFIX));
    expect(newExc).toMatchObject({
      name: 'CAT320 (น้องใหม่)',
      dailyRate: 4200,
      inactive: false,
    });
  });

  it('respects manual edits in auto mode, updates in force mode, preserves paid/paidBy flags, and deletes stale GM logs only', () => {
    const existingFleetLogs: FaFleetLog[] = [
      // Manual truck_daily edit on 2026-11-01 (non-GM id) with custom rate 2500 + paid=true
      {
        id: 'flog-td-2026-11-01-pgo',
        workDate: '2026-11-01',
        assetId: 'fleet-truck-pgo',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
          note: 'จ่ายแล้ว',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 2500,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถพี่โก',
      },
      // Manual truck_trip (must NEVER be touched or deleted)
      {
        id: 'flog-tt-2026-11-01',
        workDate: '2026-11-01',
        assetId: 'fleet-truck-pgo',
        driverName: encodeFleetLogMeta({
          kind: 'truck_trip',
          periodKey: '2026-11:1-15',
          truckType: 'รถหกล้อ',
          driver: 'พี่ถุ่ย',
          route: 'บ้านปลวก',
          advance: 0,
        }),
        workDays: 2,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 600,
        dailyRateSnapshot: 300,
        assetNameSnapshot: 'รถพี่โก',
      },
      // Stale GM-synced log from 2026-11-02 (no longer on main web -> should be deleted)
      {
        id: `${GM_FLEET_LOG_ID_PREFIX}td-2026-11-02-fleet-truck-owen`,
        workDate: '2026-11-02',
        assetId: 'fleet-truck-owen',
        driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ' }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถโอเว่น',
      },
      // Manual log on 2026-11-03 (non-GM id -> must NOT be deleted even if absent from main web)
      {
        id: 'flog-td-2026-11-03-oat',
        workDate: '2026-11-03',
        assetId: 'fleet-truck-oat',
        driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ' }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถโอ๊ต',
      },
    ];

    const transactions: GoldenMoleFleetTxRow[] = [
      {
        id: 'tx-pgo-1',
        date: '2026-11-01',
        category: 'DailyLog',
        sub_category: 'VehicleTrip',
        vehicle_id: 'v_b1d95d22124175ac',
        vehicle_name: 'รถดั๊มพี่โก',
        per_car_trips: 50,
      },
    ];

    // Auto mode: skips manual log on Nov 1, deletes only stale GM log on Nov 2
    const autoPlan = buildGoldenMoleFleetMonthSyncPlan({
      monthKey: '2026-11',
      gmVehicles: SAMPLE_GM_VEHICLES,
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faAssets: SAMPLE_FA_ASSETS,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions,
      existingFleetLogs,
      mode: 'auto',
    });
    expect(autoPlan.logsToUpsert).toHaveLength(0);
    expect(autoPlan.logIdsToDelete).toEqual([
      `${GM_FLEET_LOG_ID_PREFIX}td-2026-11-02-fleet-truck-owen`,
    ]);

    // Force mode: updates manual log on Nov 1 to 3,000 while preserving paid=true & note='จ่ายแล้ว'
    const forcePlan = buildGoldenMoleFleetMonthSyncPlan({
      monthKey: '2026-11',
      gmVehicles: SAMPLE_GM_VEHICLES,
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faAssets: SAMPLE_FA_ASSETS,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions,
      existingFleetLogs,
      mode: 'force',
    });
    expect(forcePlan.logsToUpsert).toHaveLength(1);
    expect(forcePlan.logsToUpsert[0]).toMatchObject({
      id: 'flog-td-2026-11-01-pgo',
      totalCost: 3000,
    });
    expect(parseFleetLogMeta(forcePlan.logsToUpsert[0].driverName)).toMatchObject({
      kind: 'truck_daily',
      paid: true,
      note: 'จ่ายแล้ว',
    });
    expect(forcePlan.logIdsToDelete).toEqual([
      `${GM_FLEET_LOG_ID_PREFIX}td-2026-11-02-fleet-truck-owen`,
    ]);
  });

  it('is idempotent when synced logs already match main-web records', () => {
    const transactions: GoldenMoleFleetTxRow[] = [
      {
        id: 'tx-1',
        date: '2026-11-05',
        category: 'DailyLog',
        sub_category: 'VehicleTrip',
        vehicle_id: 'v_b1d95d22124175ac',
        vehicle_name: 'รถดั๊มพี่โก',
        per_car_trips: 55,
      },
    ];

    const first = buildGoldenMoleFleetMonthSyncPlan({
      monthKey: '2026-11',
      gmVehicles: SAMPLE_GM_VEHICLES,
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faAssets: SAMPLE_FA_ASSETS,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions,
      existingFleetLogs: [],
    });
    expect(first.logsToUpsert).toHaveLength(1);

    const existingAfterFirst: FaFleetLog[] = first.logsToUpsert.map((u) => ({
      ...u,
      otAmount: 0,
      incomeAmount: 0,
    }));

    const second = buildGoldenMoleFleetMonthSyncPlan({
      monthKey: '2026-11',
      gmVehicles: SAMPLE_GM_VEHICLES,
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faAssets: SAMPLE_FA_ASSETS,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions,
      existingFleetLogs: existingAfterFirst,
    });
    expect(second.logsToUpsert).toHaveLength(0);
    expect(second.logIdsToDelete).toHaveLength(0);
    expect(second.stats.truckDayRecords).toBe(1);
  });

  it('preserves manually adjusted GM-synced truck days (half-day or hourly breakdown) during auto-sync', () => {
    const adjustedGmLog: FaFleetLog = {
      id: `${GM_FLEET_LOG_ID_PREFIX}td-2026-11-05-fleet-truck-pgo`,
      workDate: '2026-11-05',
      assetId: 'fleet-truck-pgo',
      driverName: encodeFleetLogMeta({
        kind: 'truck_daily',
        truckType: 'รถหกล้อ',
        billingMode: 'hourly',
        hours: 3,
        hourlyRate: 375,
        manualAdjusted: true,
        note: 'รถเสีย ยางแตก',
      }),
      workDays: 0,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 1125,
      dailyRateSnapshot: 3000,
      assetNameSnapshot: 'รถพี่โก',
    };

    const autoPlan = buildGoldenMoleFleetMonthSyncPlan({
      monthKey: '2026-11',
      gmVehicles: SAMPLE_GM_VEHICLES,
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faAssets: SAMPLE_FA_ASSETS,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions: [
        {
          id: 'tx-1',
          date: '2026-11-05',
          category: 'DailyLog',
          sub_category: 'VehicleTrip',
          vehicle_id: 'v_b1d95d22124175ac',
          vehicle_name: 'รถดั๊มพี่โก',
          per_car_trips: 20,
        },
      ],
      existingFleetLogs: [adjustedGmLog],
      mode: 'auto',
    });

    expect(autoPlan.logsToUpsert).toHaveLength(0);
    expect(autoPlan.logIdsToDelete).toHaveLength(0);
  });
});

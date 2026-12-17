import { describe, expect, it } from 'vitest';
import {
  buildExcavatorLedgerEntries,
  buildPaidTruckRentalLedgerEntries,
  buildTruckRentalLedgerEntries,
  EXCAVATOR_COST_CATEGORY_ID,
  isDerivedExcavatorEntry,
  isDerivedFleetEntry,
  isDerivedTruckPaidEntry,
  isDerivedTruckTripEntry,
  mergeLedgerWithExcavator,
  parseExcavatorLedgerSourceId,
  parsePaidTruckLedgerSourceId,
  parseTruckTripLedgerSourceId,
  resolveExcavatorCategoryId,
  resolveShippingCategoryId,
  SHIPPING_CATEGORY_ID,
} from './excavatorLedger';
import { encodeFleetLogMeta } from './fleetMeta';
import { buildMonthlyOverview } from './overviewCalc';
import { serializeDailyPeriodMeta } from './payrollMeta';
import type {
  FaCategory,
  FaEmployee,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaWorkPeriodSummary,
} from '../types';

describe('excavatorLedger', () => {
  const categories: FaCategory[] = [
    { id: 'cat-excavator-cost', name: 'ต้นทุนรถขุด', kind: 'expense', archived: false, sortOrder: 165 },
    { id: 'cat-fuel', name: 'น้ำมัน', kind: 'expense', archived: false, sortOrder: 180 },
  ];

  const assets: FaFleetAsset[] = [
    { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
    { id: 'fleet-exc-yak', name: 'SK200-10 (พี่ยักษ์ใหญ่)', dailyRate: 3900, inactive: false },
    { id: 'fleet-truck-owen', name: 'รถโอเว่น', dailyRate: 3000, inactive: false },
  ];

  const logs: FaFleetLog[] = [
    {
      id: 'flog-exc-1',
      workDate: '2026-10-01',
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
      id: 'flog-exc-2',
      workDate: '2026-10-02',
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
      id: 'flog-exc-3',
      workDate: '2026-10-05',
      assetId: 'fleet-exc-yak',
      driverName: encodeFleetLogMeta({
        kind: 'excavator_daily',
        driver: 'นุ',
        driverWage: 600,
      }),
      workDays: 1,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 3900,
      dailyRateSnapshot: 3900,
      assetNameSnapshot: 'SK200-10 (พี่ยักษ์ใหญ่)',
    },
    // Truck log — must be ignored by excavator ledger builder
    {
      id: 'flog-truck-1',
      workDate: '2026-10-03',
      assetId: 'fleet-truck-owen',
      driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ', paid: false }),
      workDays: 1,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 3000,
      dailyRateSnapshot: 3000,
      assetNameSnapshot: 'รถโอเว่น',
    },
  ];

  it('resolves excavator category id by canonical ID or Thai name', () => {
    expect(resolveExcavatorCategoryId(categories)).toBe('cat-excavator-cost');
    expect(
      resolveExcavatorCategoryId([
        { id: 'cat-custom-exc', name: 'ต้นทุนรถขุด', archived: false },
      ]),
    ).toBe('cat-custom-exc');
    expect(resolveExcavatorCategoryId([])).toBe(EXCAVATOR_COST_CATEGORY_ID);
  });

  it('builds one per-machine monthly cost row (rental + driver wage + OT) per active excavator without trucks', () => {
    const derived = buildExcavatorLedgerEntries({
      fleetAssets: assets,
      fleetLogs: logs,
      categories,
    });

    expect(derived).toHaveLength(2);
    const golden = derived.find((e) => e.id === 'excavator-live-2026-10-fleet-exc-golden')!;
    const yak = derived.find((e) => e.id === 'excavator-live-2026-10-fleet-exc-yak')!;

    expect(golden).toMatchObject({
      date: '2026-10-31',
      categoryId: 'cat-excavator-cost',
      entryType: 'expense',
      quantity: 2,
      amount: 9000, // 2 * 3800 rental + 2 * 700 driver wage
      paidBy: 'AB',
      source: 'fleet',
      sourceId: 'excavator-live:2026-10:fleet-exc-golden',
    });
    expect(golden.description).toContain('SK200-8 (น้องโกลเด้น)');
    expect(golden.description).toContain('2 วัน');
    expect(golden.description).toContain('ค่าเช่า 7,600');
    expect(golden.description).toContain('ค่าคนขับ 1,400');
    expect(golden.description).toContain('ลุงสมจิตร');
    expect(isDerivedExcavatorEntry(golden)).toBe(true);

    expect(yak).toMatchObject({
      date: '2026-10-31',
      quantity: 1,
      amount: 4500, // 3900 rental + 600 driver wage
      paidBy: null,
      source: 'fleet',
      sourceId: 'excavator-live:2026-10:fleet-exc-yak',
    });
  });

  it('parses derived excavator sourceId cleanly', () => {
    expect(parseExcavatorLedgerSourceId('excavator-live:2026-10:fleet-exc-golden')).toEqual({
      monthKey: '2026-10',
      assetId: 'fleet-exc-golden',
    });
    expect(parseExcavatorLedgerSourceId('excavator-live:2026-10:1-15:fleet-exc-sdlg')).toEqual({
      monthKey: '2026-10',
      half: '1-15',
      assetId: 'fleet-exc-sdlg',
    });
    expect(parseExcavatorLedgerSourceId('excavator-live:2026-10:16-end:fleet-exc-sdlg')).toEqual({
      monthKey: '2026-10',
      half: '16-end',
      assetId: 'fleet-exc-sdlg',
    });
    expect(parseExcavatorLedgerSourceId('payroll-live:2026-10:monthly')).toBeNull();
    expect(parseExcavatorLedgerSourceId(null)).toBeNull();
  });

  it('splits พ่อหลวงพูล SDLG (E6210H) into two half-month ledger entries (1-15 and 16-end) with independent paidBy', () => {
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const sdlgLogs: FaFleetLog[] = [
      {
        id: 'f-sdlg-1',
        workDate: '2026-10-10',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paidBy: 'A',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
      {
        id: 'f-sdlg-2',
        workDate: '2026-10-20',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paidBy: 'B',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
    ];

    const derived = buildExcavatorLedgerEntries({
      fleetAssets: [sdlgAsset],
      fleetLogs: sdlgLogs,
      categories,
    });

    expect(derived).toHaveLength(2);
    const p1 = derived.find((e) => e.id === 'excavator-live-2026-10-1-15-fleet-exc-sdlg')!;
    const p2 = derived.find((e) => e.id === 'excavator-live-2026-10-16-end-fleet-exc-sdlg')!;

    expect(p1).toMatchObject({
      date: '2026-10-15',
      amount: 4700,
      quantity: 1,
      paidBy: 'A',
      sourceId: 'excavator-live:2026-10:1-15:fleet-exc-sdlg',
    });
    expect(p1.description).toContain('งวด 1–15');

    expect(p2).toMatchObject({
      date: '2026-10-31',
      amount: 4700,
      quantity: 1,
      paidBy: 'B',
      sourceId: 'excavator-live:2026-10:16-end:fleet-exc-sdlg',
    });
    expect(p2.description).toContain('งวด 16–31');
  });

  it('merges derived excavator entries without duplicating existing rows or double-counting in Dashboard overview', () => {
    const manual: FaLedgerEntry = {
      id: 'led-manual-1',
      date: '2026-10-10',
      description: 'เติมน้ำมัน',
      categoryId: 'cat-fuel',
      entryType: 'expense',
      quantity: 1,
      amount: 5000,
      source: 'manual',
    };
    const derived = buildExcavatorLedgerEntries({
      fleetAssets: assets,
      fleetLogs: logs,
      categories,
    });

    const mergedOnce = mergeLedgerWithExcavator([manual], derived, categories);
    const mergedTwice = mergeLedgerWithExcavator(mergedOnce, derived, categories);
    expect(mergedTwice).toHaveLength(3);

    const overview = buildMonthlyOverview({
      monthKey: '2026-10',
      ledger: mergedTwice,
      categories,
      employees: [],
      workLogs: [],
      periodSummaries: [],
      advances: [],
      fleetAssets: assets,
      fleetLogs: logs,
    });

    // Excavator (rental 11,500 + driver 2,000 = 13,500) + truck daily (3,000) = 16,500 in fleet; fuel = 5,000; general = 0 (ZERO double-count!)
    expect(overview.fleet.excavator.totalCost).toBe(13500);
    expect(overview.fleet.totalCost).toBe(16500);
    expect(overview.general.totalAmount).toBe(0);
    expect(overview.grandTotal).toBe(21500);
  });

  it('includes only paid excavator periods when paidOnly is true and emits paid truck_daily periods', () => {
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const mixedLogs: FaFleetLog[] = [
      // Monthly excavator: paid
      {
        id: 'f-exc-paid',
        workDate: '2026-11-02',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'ลุงสมจิตร',
          driverWage: 700,
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
      // Monthly excavator: unpaid
      {
        id: 'f-exc-unpaid',
        workDate: '2026-11-02',
        assetId: 'fleet-exc-yak',
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'นุ',
          driverWage: 650,
          paid: false,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3900,
        dailyRateSnapshot: 3900,
        assetNameSnapshot: 'SK200-10 (พี่ยักษ์ใหญ่)',
      },
      // Half-month excavator: P1 paid, P2 unpaid
      {
        id: 'f-sdlg-p1-paid',
        workDate: '2026-11-05',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
      {
        id: 'f-sdlg-p2-unpaid',
        workDate: '2026-11-20',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paid: false,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
      // Truck daily: P1 paid, P2 unpaid
      {
        id: 'f-truck-p1-paid',
        workDate: '2026-11-06',
        assetId: 'fleet-truck-owen',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถโอเว่น',
      },
      {
        id: 'f-truck-p2-unpaid',
        workDate: '2026-11-22',
        assetId: 'fleet-truck-owen',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: false,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถโอเว่น',
      },
    ];

    const paidExc = buildExcavatorLedgerEntries({
      fleetAssets: [...assets, sdlgAsset],
      fleetLogs: mixedLogs,
      categories,
      paidOnly: true,
    });
    expect(paidExc.map((e) => e.sourceId)).toEqual([
      'excavator-live:2026-11:fleet-exc-golden',
      'excavator-live:2026-11:1-15:fleet-exc-sdlg',
    ]);

    const paidTrucks = buildPaidTruckRentalLedgerEntries({
      fleetAssets: assets,
      fleetLogs: mixedLogs,
      categories,
    });
    expect(paidTrucks).toHaveLength(1);
    expect(isDerivedTruckPaidEntry(paidTrucks[0])).toBe(true);
    expect(paidTrucks[0]).toMatchObject({
      date: '2026-11-15',
      amount: 3000,
      sourceId: 'truck-paid-live:2026-11:1-15:fleet-truck-owen',
    });
  });

  it('dates 1-15 on the 16th and 16-end / monthly on the 1st of next month when dateMode is payment_date', () => {
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const novLogs: FaFleetLog[] = [
      // Monthly excavator (Nov -> paid 2026-12-01)
      {
        id: 'f-exc-nov-m',
        workDate: '2026-11-10',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'ลุงสมจิตร',
          driverWage: 700,
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
      // Half-month excavator P1 (1-15/11/69 -> paid 2026-11-16) and P2 (16-30/11/69 -> paid 2026-12-01)
      {
        id: 'f-sdlg-nov-p1',
        workDate: '2026-11-05',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
      {
        id: 'f-sdlg-nov-p2',
        workDate: '2026-11-20',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
      // Truck P1 (1-15/11/69 -> paid 2026-11-16) & P2 (16-30/11/69 -> paid 2026-12-01)
      {
        id: 'f-trk-nov-p1',
        workDate: '2026-11-06',
        assetId: 'fleet-truck-owen',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถโอเว่น',
      },
      {
        id: 'f-trk-nov-p2',
        workDate: '2026-11-25',
        assetId: 'fleet-truck-owen',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถโอเว่น',
      },
    ];

    const paidExc = buildExcavatorLedgerEntries({
      fleetAssets: [...assets, sdlgAsset],
      fleetLogs: novLogs,
      categories,
      paidOnly: true,
      dateMode: 'payment_date',
    });

    const golden = paidExc.find((e) => e.sourceId === 'excavator-live:2026-11:fleet-exc-golden')!;
    const sdlgP1 = paidExc.find((e) => e.sourceId === 'excavator-live:2026-11:1-15:fleet-exc-sdlg')!;
    const sdlgP2 = paidExc.find((e) => e.sourceId === 'excavator-live:2026-11:16-end:fleet-exc-sdlg')!;

    expect(golden.date).toBe('2026-12-01');
    expect(golden.description).toContain('1–30/11/69');
    expect(sdlgP1.date).toBe('2026-11-16');
    expect(sdlgP1.description).toContain('งวด 1–15/11/69');
    expect(sdlgP2.date).toBe('2026-12-01');
    expect(sdlgP2.description).toContain('งวด 16–30/11/69');

    const paidTrucks = buildPaidTruckRentalLedgerEntries({
      fleetAssets: assets,
      fleetLogs: novLogs,
      categories,
      dateMode: 'payment_date',
    });
    const trkP1 = paidTrucks.find((e) => e.sourceId === 'truck-paid-live:2026-11:1-15:fleet-truck-owen')!;
    const trkP2 = paidTrucks.find((e) => e.sourceId === 'truck-paid-live:2026-11:16-end:fleet-truck-owen')!;

    expect(trkP1.date).toBe('2026-11-16');
    expect(trkP1.description).toContain('งวด 1–15/11/69');
    expect(trkP2.date).toBe('2026-12-01');
    expect(trkP2.description).toContain('งวด 16–30/11/69');

    expect(parsePaidTruckLedgerSourceId(trkP2.sourceId)).toEqual({
      monthKey: '2026-11',
      half: '16-end',
      assetId: 'fleet-truck-owen',
    });
  });

  it('omits entire excavator entry from cashbook when rentalDirectPaid is true and excludeDirectPaidRental is enabled, while keeping full cost in company books', () => {
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const directPaidLogs: FaFleetLog[] = [
      // Monthly excavator with rentalDirectPaid=true + driver wage (700) + OT (300)
      {
        id: 'f-direct-golden',
        workDate: '2026-10-10',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'ลุงสมจิตร',
          driverWage: 700,
          paidBy: 'AB',
          paid: true,
          rentalDirectPaid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
      // Half-month excavator: P1 direct-paid, P2 normal company-paid
      {
        id: 'f-direct-sdlg-p1',
        workDate: '2026-10-05',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paid: true,
          rentalDirectPaid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
      {
        id: 'f-direct-sdlg-p2',
        workDate: '2026-10-20',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
    ];

    const testEmployees: FaEmployee[] = [
      { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    ];
    const testPeriodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-direct-1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-d1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 3,
          otRate: 100,
          otAmount: 300,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
    ];

    // Default (บัญชีบริษัท / work_period): full rental + driver + OT preserved
    const companyBooks = buildExcavatorLedgerEntries({
      fleetAssets: [...assets, sdlgAsset],
      fleetLogs: directPaidLogs,
      employees: testEmployees,
      periodSummaries: testPeriodSummaries,
      categories,
    });
    const goldenFull = companyBooks.find(
      (e) => e.sourceId === 'excavator-live:2026-10:fleet-exc-golden',
    )!;
    // 3,800 rental + 700 driver + 300 OT = 4,800
    expect(goldenFull.amount).toBe(4800);
    expect(goldenFull.description).toContain('ค่าเช่า 3,800');

    // Cashbook (รายรับ-รายจ่าย / excludeDirectPaidRental=true): direct-paid machines/halves are omitted completely
    const cashbook = buildExcavatorLedgerEntries({
      fleetAssets: [...assets, sdlgAsset],
      fleetLogs: directPaidLogs,
      employees: testEmployees,
      periodSummaries: testPeriodSummaries,
      categories,
      paidOnly: true,
      excludeDirectPaidRental: true,
      dateMode: 'payment_date',
    });

    expect(
      cashbook.find((e) => e.sourceId === 'excavator-live:2026-10:fleet-exc-golden'),
    ).toBeUndefined();
    expect(
      cashbook.find((e) => e.sourceId === 'excavator-live:2026-10:1-15:fleet-exc-sdlg'),
    ).toBeUndefined();

    // Non-direct SDLG P2 still appears with full amount (4,000 + 700 = 4,700)
    const sdlgP2Cash = cashbook.find(
      (e) => e.sourceId === 'excavator-live:2026-10:16-end:fleet-exc-sdlg',
    )!;
    expect(sdlgP2Cash.date).toBe('2026-11-01');
    expect(sdlgP2Cash.amount).toBe(4700);
    expect(sdlgP2Cash.description).toContain('ค่าเช่า 4,000');
  });

  it('excludes driver wage and OT when rentalOnly is true, emitting only net rental payable for monthly and half-month excavators', () => {
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const rentalLogs: FaFleetLog[] = [
      {
        id: 'f-ro-golden-1',
        workDate: '2026-10-10',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'ลุงสมจิตร',
          driverWage: 700,
          paidBy: 'AB',
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
      {
        id: 'f-ro-golden-adv',
        workDate: '2026-10-20',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({
          kind: 'excavator_owner_advance',
          description: 'สำรองจ่ายค่าอะไหล่',
          ledgerEntryId: null,
        }),
        workDays: 0,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 1000,
        dailyRateSnapshot: 0,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
      {
        id: 'f-ro-sdlg-p2',
        workDate: '2026-10-20',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paidBy: 'AB',
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
    ];
    const testEmployees: FaEmployee[] = [
      { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    ];
    const testPeriodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-ro-1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-d1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 3,
          otRate: 100,
          otAmount: 300,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
    ];

    const entries = buildExcavatorLedgerEntries({
      fleetAssets: [...assets, sdlgAsset],
      fleetLogs: rentalLogs,
      employees: testEmployees,
      periodSummaries: testPeriodSummaries,
      categories,
      paidOnly: true,
      rentalOnly: true,
      dateMode: 'payment_date',
    });

    const golden = entries.find((e) => e.sourceId === 'excavator-live:2026-10:fleet-exc-golden')!;
    // 3,800 rental - 1,000 owner advance = 2,800 (700 driver + 300 OT excluded)
    expect(golden.date).toBe('2026-11-01');
    expect(golden.amount).toBe(2800);
    expect(golden.description).toContain('ค่าเช่ารถขุด SK200-8 (น้องโกลเด้น)');
    expect(golden.description).toContain('ค่าเช่าสุทธิ 2,800 (หักสำรองจ่าย 1,000)');
    expect(golden.description).not.toContain('ค่าคนขับ');
    expect(golden.description).not.toContain('OT');

    const sdlgP2 = entries.find(
      (e) => e.sourceId === 'excavator-live:2026-10:16-end:fleet-exc-sdlg',
    )!;
    // 4,000 rental only (700 driver excluded)
    expect(sdlgP2.date).toBe('2026-11-01');
    expect(sdlgP2.amount).toBe(4000);
    expect(sdlgP2.description).toContain('ค่าเช่ารถขุด พ่อหลวงพูล SDLG (E6210H)');
    expect(sdlgP2.description).not.toContain('ค่าคนขับ');

    // compactLabel: true omits day count & "(ค่าเช่า ...)" breakdown for company cashbook
    const compactEntries = buildExcavatorLedgerEntries({
      fleetAssets: [...assets, sdlgAsset],
      fleetLogs: rentalLogs,
      employees: testEmployees,
      periodSummaries: testPeriodSummaries,
      categories,
      paidOnly: true,
      rentalOnly: true,
      compactLabel: true,
      dateMode: 'payment_date',
    });
    const compactGolden = compactEntries.find(
      (e) => e.sourceId === 'excavator-live:2026-10:fleet-exc-golden',
    )!;
    const compactSdlg = compactEntries.find(
      (e) => e.sourceId === 'excavator-live:2026-10:16-end:fleet-exc-sdlg',
    )!;
    expect(compactGolden.description).toBe('ค่าเช่ารถขุด SK200-8 (น้องโกลเด้น) (1–31/10/69)');
    expect(compactSdlg.description).toBe('ค่าเช่ารถขุด พ่อหลวงพูล SDLG (E6210H) (งวด 16–31/10/69)');

    const compactTrucks = buildPaidTruckRentalLedgerEntries({
      fleetAssets: [
        { id: 'fleet-truck-owen', name: 'รถโอเว่น', dailyRate: 3000, inactive: false },
      ],
      fleetLogs: [
        {
          id: 'tl-1',
          workDate: '2026-11-16',
          assetId: 'fleet-truck-owen',
          driverName: encodeFleetLogMeta({
            kind: 'truck_daily',
            truckType: 'รถหกล้อ',
            paid: true,
            note: '',
          }),
          workDays: 12,
          otAmount: 0,
          incomeAmount: 0,
          totalCost: 36000,
          dailyRateSnapshot: 3000,
          assetNameSnapshot: 'รถโอเว่น',
        },
      ],
      compactLabel: true,
      dateMode: 'payment_date',
    });
    expect(compactTrucks[0].description).toBe('ค่าเช่ารถ รถโอเว่น (งวด 16–30/11/69)');
  });

  it('builds all dump truck daily (paid and unpaid) and truck_trip entries with paidBy and zero double-count in overview', () => {
    const truckAssets: FaFleetAsset[] = [
      { id: 'fleet-truck-owen', name: 'รถโอเว่น', dailyRate: 3000, inactive: false },
      { id: 'fleet-truck-nayokphanom', name: 'รถนายกพนม', dailyRate: 6000, inactive: false },
    ];
    const truckLogs: FaFleetLog[] = [
      {
        id: 'td-owen-1',
        workDate: '2026-11-05',
        assetId: 'fleet-truck-owen',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
          paidBy: 'AB',
          note: 'จ่ายแล้ว',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถโอเว่น',
      },
      {
        id: 'td-nayok-1',
        workDate: '2026-11-20',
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
        id: 'tt-owen-1',
        workDate: '2026-11-03',
        assetId: 'fleet-truck-owen',
        driverName: encodeFleetLogMeta({
          kind: 'truck_trip',
          periodKey: '2026-11:1-15',
          truckType: 'รถหกล้อ',
          driver: 'พี่ไมค์',
          route: 'ไทวัสดุเชียงใหม่',
          advance: 0,
          paidBy: 'A',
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

    const entries = buildTruckRentalLedgerEntries({
      fleetAssets: truckAssets,
      fleetLogs: truckLogs,
      categories,
      paidOnly: false,
      includeTrips: true,
    });

    expect(entries).toHaveLength(3);

    const owenP1 = entries.find((e) => e.sourceId === 'truck-paid-live:2026-11:1-15:fleet-truck-owen')!;
    const nayokMonthly = entries.find(
      (e) => e.sourceId === 'truck-paid-live:2026-11:monthly:fleet-truck-nayokphanom',
    )!;
    const owenTrip = entries.find((e) => e.sourceId === 'truck-trip-live:tt-owen-1')!;

    expect(owenP1).toMatchObject({
      date: '2026-11-15',
      categoryId: 'cat-excavator-cost',
      amount: 3000,
      paidBy: 'AB',
      source: 'fleet',
    });
    expect(owenP1.description).toBe('ค่าเช่ารถดั๊ม รถโอเว่น (งวด 1–15) · 1 วัน');
    expect(isDerivedFleetEntry(owenP1)).toBe(true);

    expect(nayokMonthly).toMatchObject({
      date: '2026-11-30',
      categoryId: 'cat-excavator-cost',
      amount: 6000,
      paidBy: null,
      source: 'fleet',
    });
    expect(nayokMonthly.description).toBe('ค่าเช่ารถดั๊ม รถนายกพนม (ทั้งเดือน 1–30) · 1 วัน');

    expect(owenTrip).toMatchObject({
      date: '2026-11-03',
      categoryId: SHIPPING_CATEGORY_ID,
      amount: 5000,
      quantity: 1,
      paidBy: 'A',
      source: 'fleet',
    });
    expect(owenTrip.description).toBe('ค่ารถดั๊มรายเที่ยว รถโอเว่น (ไทวัสดุเชียงใหม่) · 1 เที่ยว');
    expect(isDerivedTruckTripEntry(owenTrip)).toBe(true);
    expect(isDerivedFleetEntry(owenTrip)).toBe(true);
    expect(parseTruckTripLedgerSourceId(owenTrip.sourceId)).toEqual({ logId: 'tt-owen-1' });

    // Custom shipping category id resolved by Thai name 'ค่าขนส่ง'
    const customShipCats: FaCategory[] = [
      ...categories,
      { id: 'cat-custom-ship', name: 'ค่าขนส่ง', kind: 'expense', archived: false, sortOrder: 100 },
    ];
    expect(resolveShippingCategoryId(customShipCats)).toBe('cat-custom-ship');

    // Re-merging never duplicates truck daily or truck trip entries, keeps truck_trip in ค่าขนส่ง, and Dashboard overview never double-counts
    const mergedTwice = mergeLedgerWithExcavator(
      mergeLedgerWithExcavator([], entries, customShipCats),
      entries,
      customShipCats,
    );
    expect(mergedTwice).toHaveLength(3);
    expect(mergedTwice.find((e) => isDerivedTruckTripEntry(e))?.categoryId).toBe('cat-custom-ship');
    expect(
      mergedTwice.filter((e) => !isDerivedTruckTripEntry(e)).every((e) => e.categoryId === 'cat-excavator-cost'),
    ).toBe(true);

    const overview = buildMonthlyOverview({
      monthKey: '2026-11',
      ledger: mergedTwice,
      categories,
      employees: [],
      workLogs: [],
      periodSummaries: [],
      advances: [],
      fleetAssets: truckAssets,
      fleetLogs: truckLogs,
    });
    expect(overview.fleet.totalCost).toBe(14000);
    expect(overview.general.totalAmount).toBe(0);
    expect(overview.grandTotal).toBe(14000);
  });

  it('combines รถนายกพนม (fleet-truck-nayokphanom) across both halves into one monthly total while keeping other trucks half-month', () => {
    const truckAssets: FaFleetAsset[] = [
      { id: 'fleet-truck-nayokphanom', name: 'รถนายกพนม', dailyRate: 6000, inactive: false },
      { id: 'fleet-truck-lungsak1', name: 'รถลุงศักดิ์1', dailyRate: 3000, inactive: false },
    ];
    const truckLogs: FaFleetLog[] = [
      {
        id: 'td-nayok-p1',
        workDate: '2026-11-10',
        assetId: 'fleet-truck-nayokphanom',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถสิบล้อ',
          paid: true,
          paidBy: 'AB',
          note: 'จ่ายแล้ว',
        }),
        workDays: 10,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 60000,
        dailyRateSnapshot: 6000,
        assetNameSnapshot: 'รถนายกพนม',
      },
      {
        id: 'td-nayok-p2',
        workDate: '2026-11-25',
        assetId: 'fleet-truck-nayokphanom',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถสิบล้อ',
          paid: true,
          paidBy: 'AB',
          note: 'จ่ายแล้ว',
        }),
        workDays: 12,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 72000,
        dailyRateSnapshot: 6000,
        assetNameSnapshot: 'รถนายกพนม',
      },
      {
        id: 'td-sak-p1',
        workDate: '2026-11-10',
        assetId: 'fleet-truck-lungsak1',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
          paidBy: 'AB',
          note: 'จ่ายแล้ว',
        }),
        workDays: 5,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 15000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถลุงศักดิ์1',
      },
      {
        id: 'td-sak-p2',
        workDate: '2026-11-25',
        assetId: 'fleet-truck-lungsak1',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
          paidBy: 'AB',
          note: 'จ่ายแล้ว',
        }),
        workDays: 6,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 18000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถลุงศักดิ์1',
      },
    ];

    const paidEntries = buildPaidTruckRentalLedgerEntries({
      fleetAssets: truckAssets,
      fleetLogs: truckLogs,
      categories,
      compactLabel: true,
      dateMode: 'payment_date',
    });

    // รถนายกพนม -> 1 combined monthly row on 2026-12-01 (60,000 + 72,000 = 132,000)
    const nayokRows = paidEntries.filter((e) => e.id.includes('fleet-truck-nayokphanom'));
    expect(nayokRows).toHaveLength(1);
    expect(nayokRows[0]).toMatchObject({
      id: 'truck-paid-live-2026-11-monthly-fleet-truck-nayokphanom',
      sourceId: 'truck-paid-live:2026-11:monthly:fleet-truck-nayokphanom',
      date: '2026-12-01',
      description: 'ค่าเช่ารถ รถนายกพนม (1–30/11/69)',
      quantity: 22,
      amount: 132000,
      paidBy: 'AB',
    });
    expect(parsePaidTruckLedgerSourceId(nayokRows[0].sourceId)).toEqual({
      monthKey: '2026-11',
      assetId: 'fleet-truck-nayokphanom',
    });

    // รถลุงศักดิ์1 -> still 2 separate half-month rows (16/11 and 01/12)
    const sakRows = paidEntries.filter((e) => e.id.includes('fleet-truck-lungsak1'));
    expect(sakRows).toHaveLength(2);
    expect(sakRows.map((r) => ({ date: r.date, amount: r.amount }))).toEqual([
      { date: '2026-12-01', amount: 18000 },
      { date: '2026-11-16', amount: 15000 },
    ]);

    // When only half of รถนายกพนม is marked paid, paidOnly must NOT emit a partial monthly entry
    const partiallyPaidLogs = truckLogs.map((l) =>
      l.id === 'td-nayok-p2'
        ? {
            ...l,
            driverName: encodeFleetLogMeta({
              kind: 'truck_daily',
              truckType: 'รถสิบล้อ',
              paid: false,
              paidBy: 'AB',
              note: '',
            }),
          }
        : l,
    );
    const partialEntries = buildPaidTruckRentalLedgerEntries({
      fleetAssets: truckAssets,
      fleetLogs: partiallyPaidLogs,
      categories,
      compactLabel: true,
      dateMode: 'payment_date',
    });
    expect(partialEntries.filter((e) => e.id.includes('fleet-truck-nayokphanom'))).toHaveLength(0);
  });
});

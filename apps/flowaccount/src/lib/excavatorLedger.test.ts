import { describe, expect, it } from 'vitest';
import {
  buildExcavatorLedgerEntries,
  EXCAVATOR_COST_CATEGORY_ID,
  isDerivedExcavatorEntry,
  mergeLedgerWithExcavator,
  parseExcavatorLedgerSourceId,
  resolveExcavatorCategoryId,
} from './excavatorLedger';
import { encodeFleetLogMeta } from './fleetMeta';
import { buildMonthlyOverview } from './overviewCalc';
import type { FaCategory, FaFleetAsset, FaFleetLog, FaLedgerEntry } from '../types';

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
});

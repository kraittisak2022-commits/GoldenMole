import { describe, expect, it } from 'vitest';
import {
  buildFuelPurchasePriceTimeline,
  classifyGoldenMoleFuelRow,
  GOLDENMOLE_FUEL_SALES_MONTH_KEY,
  resolveFuelSales,
  summarizeFuelSales,
  transformGoldenMoleFuelRows,
  type FuelSaleOverride,
  type GoldenMoleFuelDbRow,
  type GoldenMoleVehicleRow,
} from './goldenMoleFuel';
import type { FaLedgerEntry } from '../types';

function makeDbRow(overrides: Partial<GoldenMoleFuelDbRow> = {}): GoldenMoleFuelDbRow {
  return {
    id: 'tx-1',
    date: '2026-10-04',
    type: 'Expense',
    category: 'Fuel',
    sub_category: 'Withdraw',
    description: 'เบิกน้ำมัน: นายกเบิก 1200 ลิตร (ดีเซล · ถังหลัก)',
    amount: 0,
    vehicle_id: null,
    vehicle_name: null,
    quantity: 1200,
    unit: 'L',
    unit_price: null,
    work_type: 'mayor',
    work_details: '14:20',
    fuel_type: 'Diesel',
    fuel_movement: 'stock_out',
    fuel_tank: 'main',
    created_at: '2026-10-04T07:20:00Z',
    ...overrides,
  };
}

describe('classifyGoldenMoleFuelRow', () => {
  it('excludes main-tank StockIn, Transfer, Adjust, and SandSieve rows', () => {
    expect(
      classifyGoldenMoleFuelRow(
        makeDbRow({
          sub_category: 'StockIn',
          fuel_movement: 'stock_in',
          fuel_tank: 'main',
          work_type: null,
          quantity: 12000,
        }),
      ),
    ).toBeNull();

    expect(
      classifyGoldenMoleFuelRow(
        makeDbRow({
          sub_category: 'Transfer',
          fuel_movement: 'stock_in',
          fuel_tank: 'reserve',
          work_type: 'machine',
        }),
      ),
    ).toBeNull();

    expect(
      classifyGoldenMoleFuelRow(
        makeDbRow({
          sub_category: 'Adjust',
          fuel_movement: 'stock_out',
          fuel_tank: 'main',
          work_type: null,
        }),
      ),
    ).toBeNull();

    expect(
      classifyGoldenMoleFuelRow(
        makeDbRow({
          sub_category: 'SandSieve',
          fuel_movement: 'stock_out',
          fuel_tank: 'reserve',
          work_type: null,
        }),
      ),
    ).toBeNull();
  });

  it('classifies mayor withdrawals with or without vehicle_id as mayor_withdraw', () => {
    const noVehicle = makeDbRow();
    const legacyNamed = makeDbRow({
      id: 'wd-2',
      vehicle_id: 'นายกเบิก',
      vehicle_name: null,
      quantity: 600,
    });
    expect(classifyGoldenMoleFuelRow(noVehicle)).toBe('mayor_withdraw');
    expect(classifyGoldenMoleFuelRow(legacyNamed)).toBe('mayor_withdraw');
  });

  it('classifies รถสิบล้อ(นายก) with or without spaces and via vehicle catalog lookup as mayor_truck', () => {
    const direct = makeDbRow({
      id: 'car-1',
      work_type: 'car',
      vehicle_id: 'รถสิบล้อ(นายก)',
      vehicle_name: 'รถสิบล้อ(นายก)',
      quantity: 100,
    });
    const withSpaces = makeDbRow({
      id: 'car-2',
      work_type: 'car',
      vehicle_id: 'รถสิบล้อ (นายก)',
      vehicle_name: null,
      quantity: 100,
    });
    const catalog: GoldenMoleVehicleRow[] = [{ id: 'v_mayor10w', name: 'รถสิบล้อ(นายก)' }];
    const viaCatalog = makeDbRow({
      id: 'car-3',
      work_type: 'car',
      vehicle_id: 'v_mayor10w',
      vehicle_name: null,
      quantity: 100,
    });

    expect(classifyGoldenMoleFuelRow(direct)).toBe('mayor_truck');
    expect(classifyGoldenMoleFuelRow(withSpaces)).toBe('mayor_truck');
    expect(classifyGoldenMoleFuelRow(viaCatalog, catalog)).toBe('mayor_truck');
  });

  it('excludes other vehicles, excavators, and non-Fuel rows', () => {
    expect(
      classifyGoldenMoleFuelRow(
        makeDbRow({
          work_type: 'car',
          vehicle_id: 'ไมตี้',
          vehicle_name: 'ไมตี้',
        }),
      ),
    ).toBeNull();

    expect(
      classifyGoldenMoleFuelRow(
        makeDbRow({
          sub_category: 'VehicleUsage',
          fuel_tank: 'reserve',
          work_type: null,
          vehicle_id: 'v_exc1',
          vehicle_name: 'รถแม็คโคร SK200-10 (ไททัน)',
        }),
      ),
    ).toBeNull();

    expect(classifyGoldenMoleFuelRow(makeDbRow({ category: 'General' }))).toBeNull();
    expect(classifyGoldenMoleFuelRow(makeDbRow({ type: 'Income' }))).toBeNull();
  });
});

describe('transformGoldenMoleFuelRows', () => {
  it('keeps only October (2026-10) นายกเบิก and รถสิบล้อ(นายก) rows, converts units, extracts Bangkok time, and sorts chronologically', () => {
    const rows: GoldenMoleFuelDbRow[] = [
      makeDbRow({
        id: 'b-later',
        date: '2026-10-24',
        quantity: 1200,
        work_details: '10:10 (ผู้กรอก: แอดมิน)',
        description: 'เบิกน้ำมัน: นายกเบิก 1200 ลิตร (ดีเซล · ถังหลัก)',
      }),
      makeDbRow({
        id: 'a-earlier',
        date: '2026-10-24',
        work_type: 'car',
        vehicle_id: 'รถสิบล้อ(นายก)',
        vehicle_name: 'รถสิบล้อ(นายก)',
        quantity: 10,
        unit: 'gallon',
        fuel_type: 'Benzine',
        work_details: null,
        created_at: '2026-10-24T01:30:00Z',
        description: 'เติมน้ำมันรถยนต์: รถสิบล้อ(นายก)',
      }),
      // Non-October months must be filtered out
      makeDbRow({ id: 'skip-sep', date: '2026-09-28', quantity: 1000 }),
      makeDbRow({ id: 'skip-nov', date: '2026-11-01', quantity: 1200 }),
      // Main-tank StockIn in October must also be excluded
      makeDbRow({
        id: 'skip-stock-in',
        date: '2026-10-01',
        sub_category: 'StockIn',
        fuel_movement: 'stock_in',
        work_type: null,
        quantity: 12000,
      }),
    ];

    expect(GOLDENMOLE_FUEL_SALES_MONTH_KEY).toBe('2026-10');
    const records = transformGoldenMoleFuelRows(rows);
    expect(records.map((r) => r.id)).toEqual(['a-earlier', 'b-later']);

    expect(records[0]).toMatchObject({
      category: 'mayor_truck',
      date: '2026-10-24',
      time: '08:30',
      subjectLabel: 'รถสิบล้อ(นายก)',
      fuelTypeLabel: 'เบนซิน',
      liters: 37.85,
    });
    expect(records[1]).toMatchObject({
      category: 'mayor_withdraw',
      time: '10:10',
      subjectLabel: 'นายกเบิก',
      fuelTypeLabel: 'ดีเซล',
      liters: 1200,
    });
  });
});

describe('buildFuelPurchasePriceTimeline & resolveFuelSales', () => {
  const ledgerPurchases: FaLedgerEntry[] = [
    {
      id: 'led-oct-1',
      date: '2026-10-01',
      description: 'คลังน้ำมันลำปาง (ดีเซล)',
      categoryId: 'cat-fuel',
      entryType: 'expense',
      quantity: 12000,
      amount: 470280,
      source: 'manual',
      sourceId: 'fuel:{"vendor":"คลังน้ำมันลำปาง","fuelType":"ดีเซล","liters":12000}',
    },
    {
      id: 'led-oct-2',
      date: '2026-10-14',
      description: 'คลังน้ำมันลำปาง (ดีเซล)',
      categoryId: 'cat-fuel',
      entryType: 'expense',
      quantity: 12000,
      amount: 488280,
      source: 'manual',
      sourceId: 'fuel:{"vendor":"คลังน้ำมันลำปาง","fuelType":"ดีเซล","liters":12000}',
    },
    {
      id: 'led-oct-hyd',
      date: '2026-10-27',
      description: 'น้ำมันไฮดรอลิก PULZAR ISO 32 (1 ลิตร)',
      categoryId: 'cat-fuel',
      entryType: 'expense',
      quantity: 1,
      amount: 155,
      source: 'manual',
      sourceId: 'fuel:{"vendor":"น้ำมันไฮดรอลิก","fuelType":"น้ำมันไฮดรอลิก","liters":1}',
    },
    {
      id: 'led-oct-3',
      date: '2026-10-27',
      description: 'คลังน้ำมันลำปาง (ดีเซล)',
      categoryId: 'cat-fuel',
      entryType: 'expense',
      quantity: 12000,
      amount: 495480,
      source: 'manual',
      sourceId: 'fuel:{"vendor":"คลังน้ำมันลำปาง","fuelType":"ดีเซล","liters":12000}',
    },
  ];

  const octRecords = transformGoldenMoleFuelRows([
    makeDbRow({ id: 'sale-oct-04', date: '2026-10-04', quantity: 1200 }),
    makeDbRow({
      id: 'sale-oct-24-truck',
      date: '2026-10-24',
      work_type: 'car',
      vehicle_id: 'รถสิบล้อ(นายก)',
      vehicle_name: 'รถสิบล้อ(นายก)',
      quantity: 100,
    }),
    makeDbRow({ id: 'sale-oct-31', date: '2026-10-31', quantity: 1200 }),
  ]);

  it('builds purchase timeline from ledger invoices and ignores lubricants', () => {
    const timeline = buildFuelPurchasePriceTimeline(ledgerPurchases);
    expect(timeline.map((p) => [p.date, p.fuelType, p.pricePerLiter])).toEqual([
      ['2026-10-01', 'Diesel', 39.19],
      ['2026-10-14', 'Diesel', 40.69],
      ['2026-10-27', 'Diesel', 41.29],
    ]);
  });

  it('resolves latest purchase price as of withdrawal date and applies per-item manual overrides', () => {
    const timeline = buildFuelPurchasePriceTimeline(ledgerPurchases);
    const overrides: Record<string, FuelSaleOverride> = {
      'sale-oct-24-truck': {
        txId: 'sale-oct-24-truck',
        pricePerLiter: 42,
        amount: 4200,
      },
    };

    const sales = resolveFuelSales(octRecords, timeline, overrides);
    expect(sales.map((s) => [s.record.id, s.pricePerLiter, s.amount, s.priceSource, s.referenceDate])).toEqual([
      ['sale-oct-04', 39.19, 47028, 'auto', '2026-10-01'],
      ['sale-oct-24-truck', 42, 4200, 'manual', null],
      ['sale-oct-31', 41.29, 49548, 'auto', '2026-10-27'],
    ]);

    expect(summarizeFuelSales(sales)).toEqual({
      count: 3,
      totalLiters: 2500,
      totalAmount: 100776,
      avgPricePerLiter: 40.31,
      mayorWithdrawCount: 2,
      mayorWithdrawLiters: 2400,
      mayorWithdrawAmount: 96576,
      mayorTruckCount: 1,
      mayorTruckLiters: 100,
      mayorTruckAmount: 4200,
    });
  });

  it('derives missing pricePerLiter or amount when a manual override sets only one field', () => {
    const [saleRow] = transformGoldenMoleFuelRows([
      makeDbRow({ id: 'sale-1', date: '2026-10-04', quantity: 500 }),
    ]);

    const byPrice = resolveFuelSales([saleRow], [], {
      'sale-1': { txId: 'sale-1', pricePerLiter: 40, amount: null },
    });
    expect(byPrice[0].pricePerLiter).toBe(40);
    expect(byPrice[0].amount).toBe(20000);

    const byAmount = resolveFuelSales([saleRow], [], {
      'sale-1': { txId: 'sale-1', pricePerLiter: null, amount: 20500 },
    });
    expect(byAmount[0].pricePerLiter).toBe(41);
    expect(byAmount[0].amount).toBe(20500);
  });
});

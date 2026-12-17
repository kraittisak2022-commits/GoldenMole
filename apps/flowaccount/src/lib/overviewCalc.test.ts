import { describe, expect, it } from 'vitest';
import { encodeFuelMeta, FUEL_CATEGORY_ID, parseFuelMeta, summarizeFuelEntries } from './fuelMeta';
import {
  calcDailyPeriodTotals,
  calcMonthlyPeriodTotals,
  parseDailyPeriodMeta,
  parseMonthlyPeriodMeta,
  serializeDailyPeriodMeta,
  serializeMonthlyPeriodMeta,
} from './payrollMeta';
import { encodeFleetLogMeta, getFleetLogHalf, getFleetLogMonth, parseFleetLogMeta } from './fleetMeta';
import { buildMonthlyOverview } from './overviewCalc';
import type { FaFleetLog, FaLedgerEntry } from '../types';

describe('domain meta & overviewCalc (zero-duplication accounting)', () => {
  it('round-trips fuel metadata and summarizes liters & totals', () => {
    const encoded = encodeFuelMeta({ vendor: 'คลังน้ำมันลำปาง', fuelType: 'ดีเซล', liters: 12000 });
    const entry: FaLedgerEntry = {
      id: 'led-f1',
      date: '2026-10-01',
      description: 'คลังน้ำมันลำปาง (ดีเซล)',
      categoryId: FUEL_CATEGORY_ID,
      entryType: 'expense',
      quantity: 12000,
      amount: 470280,
      source: 'manual',
      sourceId: encoded,
    };
    const lumpSum: FaLedgerEntry = {
      id: 'led-f2',
      date: '2026-10-02',
      description: 'ปั๊ม PT (เบนซิน95)',
      categoryId: FUEL_CATEGORY_ID,
      entryType: 'expense',
      quantity: 1,
      amount: 3000,
      source: 'manual',
      sourceId: encodeFuelMeta({ vendor: 'ปั๊ม PT', fuelType: 'เบนซิน95', liters: null }),
    };

    expect(parseFuelMeta(entry)).toEqual({ vendor: 'คลังน้ำมันลำปาง', fuelType: 'ดีเซล', liters: 12000 });
    expect(parseFuelMeta(lumpSum).liters).toBeNull();
    const summary = summarizeFuelEntries([entry, lumpSum]);
    expect(summary.count).toBe(2);
    expect(summary.totalLiters).toBe(12000);
    expect(summary.totalAmount).toBe(473280);
  });

  it('round-trips daily & monthly payroll metadata and computes earnings vs net pay', () => {
    const rawDaily = serializeDailyPeriodMeta({
      otHours: 7,
      otRate: 100,
      otAmount: 700,
      nightCount: 10,
      nightRate: 100,
      nightAmount: 1000,
      note: 'คนขับรถ',
    });
    const parsedDaily = parseDailyPeriodMeta(rawDaily);
    expect(parsedDaily.otAmount).toBe(700);
    expect(parsedDaily.nightAmount).toBe(1000);
    expect(parsedDaily.note).toBe('คนขับรถ');

    const dailyTotals = calcDailyPeriodTotals({
      logs: [
        { id: '1', workDate: '2026-10-01', employeeId: 'e1', workDays: 1, amount: 600, otAmount: 0, notes: '' },
        { id: '2', workDate: '2026-10-02', employeeId: 'e1', workDays: 0.5, amount: 300, otAmount: 0, notes: '' },
        { id: '3', workDate: '2026-10-03', employeeId: 'e1', workDays: 1, amount: 0, otAmount: 0, notes: 'ลา' },
      ],
      meta: parsedDaily,
      specialAmount: 0,
      advanceAmount: 1000,
    });
    expect(dailyTotals.workedDays).toBe(1.5);
    expect(dailyTotals.leaveDays).toBe(1);
    expect(dailyTotals.totalEarnings).toBe(2600);
    expect(dailyTotals.netPay).toBe(1600);

    const rawMonthly = serializeMonthlyPeriodMeta({
      position: 'บริหาร',
      positionAllowance: 20000,
      otAmount: 0,
      otherIncome: 0,
      note: '',
    });
    const monthlyTotals = calcMonthlyPeriodTotals({
      basePay: 30000,
      meta: parseMonthlyPeriodMeta(rawMonthly),
      advanceAmount: 0,
    });
    expect(monthlyTotals.totalEarnings).toBe(50000);
    expect(monthlyTotals.netPay).toBe(50000);
  });

  it('excludes excavator driver reference wage from grand total and never double-counts fuel vs general ledger', () => {
    const excLog: FaFleetLog = {
      id: 'flog-exc-1',
      workDate: '2026-10-01',
      assetId: 'fleet-exc-golden',
      driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
      workDays: 1,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 3800,
      dailyRateSnapshot: 3800,
      assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
    };
    const tripLog: FaFleetLog = {
      id: 'flog-tt-1',
      workDate: '2026-11-03',
      assetId: 'fleet-truck-owen',
      driverName: encodeFleetLogMeta({
        kind: 'truck_trip',
        periodKey: '2026-10:1-15',
        truckType: 'รถหกล้อ',
        driver: 'พี่ไมค์',
        route: 'บ้านปลวก',
        advance: 0,
      }),
      workDays: 2,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 600,
      dailyRateSnapshot: 300,
      assetNameSnapshot: 'รถโอเว่น',
    };

    expect(getFleetLogMonth(tripLog)).toBe('2026-10');
    expect(getFleetLogHalf(tripLog)).toBe('1-15');
    expect(parseFleetLogMeta(excLog.driverName).kind).toBe('excavator_daily');

    const overview = buildMonthlyOverview({
      monthKey: '2026-10',
      categories: [
        { id: FUEL_CATEGORY_ID, name: 'น้ำมัน', kind: 'expense', archived: false, sortOrder: 10 },
        { id: 'cat-general', name: 'ค่าใช้จ่ายรวม', kind: 'expense', archived: false, sortOrder: 20 },
      ],
      ledger: [
        {
          id: 'l-fuel',
          date: '2026-10-01',
          description: 'คลังน้ำมันลำปาง',
          categoryId: FUEL_CATEGORY_ID,
          entryType: 'expense',
          quantity: 100,
          amount: 4000,
          source: 'manual',
          sourceId: encodeFuelMeta({ vendor: 'คลังน้ำมันลำปาง', fuelType: 'ดีเซล', liters: 100 }),
        },
        {
          id: 'l-gen',
          date: '2026-10-01',
          description: 'ลวดเชื่อม',
          categoryId: 'cat-general',
          entryType: 'expense',
          quantity: 1,
          amount: 500,
          source: 'manual',
        },
      ],
      employees: [
        { id: 'e-w1', name: 'วิชัย ขยัน', type: 'daily', basePay: 500, inactive: false },
        { id: 'e-drv', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
      ],
      workLogs: [
        { id: 'w0', workDate: '2026-10-01', employeeId: 'e-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
        { id: 'w1', workDate: '2026-10-01', employeeId: 'e-drv', workDays: 1, amount: 700, otAmount: 0, notes: '' },
      ],
      periodSummaries: [],
      advances: [],
      fleetAssets: [],
      fleetLogs: [excLog, tripLog],
    });

    // Payroll counts daily workers only (500), EXCLUDING excavator driver (daily_driver 700)
    // Fleet = 3800 (rental) + 700 (excavator driver wage) + 600 (trip) = 5100, Fuel = 4000, General = 500
    expect(overview.payroll.dailyP1.peopleCount).toBe(1);
    expect(overview.payroll.dailyP1.totalEarnings).toBe(500);
    expect(overview.payroll.totalEarnings).toBe(500);
    expect(overview.fleet.excavator.totalCost).toBe(4500);
    expect(overview.fleet.excavator.refDriverWage).toBe(700);
    expect(overview.fleet.totalCost).toBe(5100);
    expect(overview.fuel.totalAmount).toBe(4000);
    expect(overview.general.totalAmount).toBe(500);
    expect(overview.grandTotal).toBe(10100);
  });

  it('includes excavator driver OT from payroll period summaries (P1 + P2) in excavator overview cost', () => {
    const excLog: FaFleetLog = {
      id: 'flog-exc-ot-1',
      workDate: '2026-10-01',
      assetId: 'fleet-exc-golden',
      driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
      workDays: 1,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 3800,
      dailyRateSnapshot: 3800,
      assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
    };

    const overview = buildMonthlyOverview({
      monthKey: '2026-10',
      categories: [],
      ledger: [],
      employees: [
        { id: 'e-drv', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
        { id: 'e-drv2', name: 'นุ', type: 'daily_driver', basePay: 600, inactive: false },
      ],
      workLogs: [
        { id: 'w1', workDate: '2026-10-01', employeeId: 'e-drv', workDays: 1, amount: 700, otAmount: 0, notes: '' },
      ],
      periodSummaries: [
        {
          id: 'wps-p1',
          periodKey: '2026-10:1-15',
          employeeId: 'e-drv',
          paid: false,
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
        {
          id: 'wps-p2',
          periodKey: '2026-10:16-end',
          employeeId: 'e-drv',
          paid: false,
          specialAmount: 0,
          advanceAmount: 0,
          notes: serializeDailyPeriodMeta({
            otHours: 2,
            otRate: 100,
            otAmount: 200,
            nightCount: 0,
            nightRate: 200,
            nightAmount: 0,
            note: '',
          }),
        },
        {
          id: 'wps-p2-nu',
          periodKey: '2026-10:16-end',
          employeeId: 'e-drv2',
          paid: false,
          specialAmount: 0,
          advanceAmount: 0,
          notes: serializeDailyPeriodMeta({
            otHours: 1,
            otRate: 100,
            otAmount: 100,
            nightCount: 0,
            nightRate: 200,
            nightAmount: 0,
            note: '',
          }),
        },
      ],
      advances: [],
      fleetAssets: [
        { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
        { id: 'fleet-exc-yak', name: 'SK200-10 (พี่ยักษ์ใหญ่)', dailyRate: 3900, inactive: false },
      ],
      fleetLogs: [excLog],
    });

    // Excavator rental = 3800 + driver wage = 700 + Driver OT = 300 + 200 (ลุงสมจิตร) + 100 (นุ) = 600 -> Excavator overview cost = 5100
    expect(overview.fleet.excavator.rentalCost).toBe(3800);
    expect(overview.fleet.excavator.driverOtHours).toBe(6);
    expect(overview.fleet.excavator.driverOtAmount).toBe(600);
    expect(overview.fleet.excavator.totalCost).toBe(5100);
    expect(overview.fleet.excavator.refDriverWage).toBe(700);
    expect(overview.fleet.excavator.machineCount).toBe(2);
    expect(overview.fleet.totalCost).toBe(5100);
    // Payroll excludes daily_driver (excavator drivers) -> 0; Grand total = 0 + 5100 = 5100
    expect(overview.payroll.totalEarnings).toBe(0);
    expect(overview.grandTotal).toBe(5100);
  });

  it('uses net fuel purchase (gross - sales out) in fuel summary, ranking, and grand total', () => {
    const overview = buildMonthlyOverview({
      monthKey: '2026-10',
      categories: [
        { id: FUEL_CATEGORY_ID, name: 'น้ำมัน', kind: 'expense', archived: false, sortOrder: 10 },
      ],
      ledger: [
        {
          id: 'l-fuel-1',
          date: '2026-10-01',
          description: 'คลังน้ำมันลำปาง (ดีเซล)',
          categoryId: FUEL_CATEGORY_ID,
          entryType: 'expense',
          quantity: 12000,
          amount: 470280,
          source: 'manual',
          sourceId: encodeFuelMeta({ vendor: 'คลังน้ำมันลำปาง', fuelType: 'ดีเซล', liters: 12000 }),
        },
      ],
      employees: [],
      workLogs: [],
      periodSummaries: [],
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
      fuelSalesAmount: 70280,
      fuelSalesLiters: 1800,
    });

    expect(overview.fuel.grossAmount).toBe(470280);
    expect(overview.fuel.salesOutAmount).toBe(70280);
    expect(overview.fuel.netAmount).toBe(400000);
    expect(overview.fuel.netLiters).toBe(10200);
    expect(overview.grandTotal).toBe(400000);
    const fuelRank = overview.rankings.find((r) => r.key === 'fuel');
    expect(fuelRank?.amount).toBe(400000);
    expect(fuelRank?.note).toContain('ยอดซื้อสุทธิ');
  });

  it('excludes a worker only from the specific period marked excluded while keeping other periods intact', () => {
    const overview = buildMonthlyOverview({
      monthKey: '2026-10',
      categories: [],
      ledger: [],
      employees: [
        { id: 'e-w1', name: 'วิชัย ขยัน', type: 'daily', basePay: 500, inactive: false },
        { id: 'e-w2', name: 'ลุงทองดี', type: 'daily', basePay: 600, inactive: false },
        { id: 'e-m1', name: 'สมชาย ประจำ', type: 'monthly', basePay: 20000, inactive: false },
      ],
      workLogs: [
        { id: 'w1', workDate: '2026-10-02', employeeId: 'e-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
        { id: 'w2', workDate: '2026-10-18', employeeId: 'e-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
        { id: 'w3', workDate: '2026-10-02', employeeId: 'e-w2', workDays: 1, amount: 600, otAmount: 0, notes: '' },
      ],
      periodSummaries: [
        {
          id: 'wps-p1-w1',
          periodKey: '2026-10:1-15',
          employeeId: 'e-w1',
          paid: false,
          specialAmount: 100,
          advanceAmount: 0,
          notes: serializeDailyPeriodMeta({
            otHours: 2,
            otRate: 100,
            otAmount: 200,
            nightCount: 0,
            nightRate: 200,
            nightAmount: 0,
            excluded: true,
            note: '',
          }),
        },
        {
          id: 'wps-m1',
          periodKey: '2026-10:monthly',
          employeeId: 'e-m1',
          paid: false,
          specialAmount: 0,
          advanceAmount: 0,
          notes: serializeMonthlyPeriodMeta({
            position: 'บัญชี',
            positionAllowance: 0,
            otAmount: 0,
            otherIncome: 0,
            excluded: true,
            note: '',
          }),
        },
      ],
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
    });

    // e-w1 is excluded in P1 only -> P1 has only e-w2 (600), P2 still has e-w1 (500)
    expect(overview.payroll.dailyP1.peopleCount).toBe(1);
    expect(overview.payroll.dailyP1.totalEarnings).toBe(600);
    expect(overview.payroll.dailyP2.peopleCount).toBe(1);
    expect(overview.payroll.dailyP2.totalEarnings).toBe(500);
    // e-m1 is excluded from 2026-10:monthly -> 0
    expect(overview.payroll.monthly.peopleCount).toBe(0);
    expect(overview.payroll.monthly.totalEarnings).toBe(0);
    expect(overview.payroll.totalEarnings).toBe(1100);
  });

  it('keeps night-guard pay in overview totals when a daily worker is removed from daytime work (excluded: true)', () => {
    const overview = buildMonthlyOverview({
      monthKey: '2026-12',
      categories: [],
      ledger: [],
      employees: [
        { id: 'e-na', name: 'พ่อนา', type: 'daily', basePay: 450, inactive: false },
        { id: 'e-w2', name: 'ลุงหล้า', type: 'daily', basePay: 500, inactive: false },
      ],
      workLogs: [
        { id: 'w1', workDate: '2026-12-02', employeeId: 'e-na', workDays: 1, amount: 450, otAmount: 0, notes: '' },
        { id: 'w2', workDate: '2026-12-02', employeeId: 'e-w2', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      ],
      periodSummaries: [
        {
          id: 'wps-p1-na',
          periodKey: '2026-12:1-15',
          employeeId: 'e-na',
          paid: false,
          specialAmount: 300,
          advanceAmount: 0,
          notes: serializeDailyPeriodMeta({
            otHours: 2,
            otRate: 100,
            otAmount: 200,
            nightCount: 15,
            nightRate: 200,
            nightAmount: 3000,
            nightListed: true,
            excluded: true,
            note: '',
          }),
        },
      ],
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
    });

    // e-na contributes 0 workDays and 3,000 night-guard only; e-w2 contributes 1 workDay and 500 wage
    expect(overview.payroll.dailyP1.workDays).toBe(1);
    expect(overview.payroll.dailyP1.totalEarnings).toBe(3500);
    expect(overview.payroll.dailyP1.netPay).toBe(3500);
    expect(overview.payroll.totalEarnings).toBe(3500);
  });
});

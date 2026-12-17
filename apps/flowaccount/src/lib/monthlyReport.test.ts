import { describe, expect, it } from 'vitest';
import { encodeFleetLogMeta } from './fleetMeta';
import { encodeFuelMeta, FUEL_CATEGORY_ID } from './fuelMeta';
import { buildMonthlyReportData } from './monthlyReport';
import { serializeDailyPeriodMeta, serializeMonthlyPeriodMeta } from './payrollMeta';
import type {
  FaCategory,
  FaEmployee,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaSalaryAdvance,
  FaWorkLog,
  FaWorkPeriodSummary,
} from '../types';

describe('buildMonthlyReportData', () => {
  const categories: FaCategory[] = [
    { id: FUEL_CATEGORY_ID, name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
    { id: 'cat-repair', name: 'ซ่อมบำรุงเครื่องจักร', kind: 'expense', archived: false, sortOrder: 20 },
    { id: 'cat-supplies', name: 'ของใช้ทั่วไป', kind: 'expense', archived: false, sortOrder: 30 },
    { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 40 },
    { id: 'cat-income-job', name: 'รายรับจากงาน', kind: 'income', archived: false, sortOrder: 5 },
  ];

  const employees: FaEmployee[] = [
    { id: 'emp-m1', name: 'สมชาย บริหาร', type: 'monthly', basePay: 30000, inactive: false },
    { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    { id: 'emp-d2', name: 'วิชัย ขยัน', type: 'daily', basePay: 500, inactive: false },
  ];

  const workLogs: FaWorkLog[] = [
    { id: 'wl-1', workDate: '2026-10-02', employeeId: 'emp-d1', workDays: 1, amount: 700, otAmount: 0, notes: '' },
    { id: 'wl-2', workDate: '2026-10-18', employeeId: 'emp-d1', workDays: 2, amount: 1400, otAmount: 0, notes: '' },
    { id: 'wl-3', workDate: '2026-10-05', employeeId: 'emp-d2', workDays: 1, amount: 500, otAmount: 0, notes: '' },
  ];

  const periodSummaries: FaWorkPeriodSummary[] = [
    {
      id: 'ps-m1',
      periodKey: '2026-10:monthly',
      employeeId: 'emp-m1',
      paid: true,
      specialAmount: 0,
      advanceAmount: 0,
      notes: serializeMonthlyPeriodMeta({
        position: 'ผู้จัดการไซต์',
        positionAllowance: 5000,
        otAmount: 1000,
        otherIncome: 0,
        note: '',
      }),
    },
    {
      id: 'ps-d1-p1',
      periodKey: '2026-10:1-15',
      employeeId: 'emp-d1',
      paid: true,
      specialAmount: 200,
      advanceAmount: 0,
      notes: serializeDailyPeriodMeta({
        otHours: 4,
        otRate: 100,
        otAmount: 400,
        nightCount: 1,
        nightRate: 200,
        nightAmount: 200,
        note: '',
      }),
    },
  ];

  const advances: FaSalaryAdvance[] = [
    {
      id: 'adv-1',
      advanceDate: '2026-10-10',
      employeeId: 'emp-d1',
      employeeName: 'ลุงสมจิตร',
      amount: 500,
      notes: 'เบิกยืม',
    },
    {
      id: 'adv-2',
      advanceDate: '2026-10-20',
      employeeId: 'emp-m1',
      employeeName: 'สมชาย บริหาร',
      amount: 3000,
      notes: 'เบิกล่วงหน้า',
    },
  ];

  const fleetAssets: FaFleetAsset[] = [
    { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
    { id: 'fleet-truck-10w', name: 'รถสิบล้อ 82-1111', dailyRate: 5000, inactive: false },
  ];

  const fleetLogs: FaFleetLog[] = [
    {
      id: 'flog-exc-1',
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
      id: 'flog-td-1',
      workDate: '2026-10-04',
      assetId: 'fleet-truck-10w',
      driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถสิบล้อ', paid: true }),
      workDays: 2,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 10000,
      dailyRateSnapshot: 5000,
      assetNameSnapshot: 'รถสิบล้อ 82-1111',
    },
    {
      id: 'flog-tt-1',
      workDate: '2026-10-19',
      assetId: 'fleet-truck-10w',
      driverName: encodeFleetLogMeta({
        kind: 'truck_trip',
        periodKey: '2026-10:16-end',
        truckType: 'รถสิบล้อ',
        driver: 'พี่ไมค์',
        route: 'ท่าทราย-แม่ริม',
        advance: 400,
      }),
      workDays: 3,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 2400,
      dailyRateSnapshot: 800,
      assetNameSnapshot: 'รถสิบล้อ 82-1111',
    },
  ];

  const ledger: FaLedgerEntry[] = [
    {
      id: 'led-inc-1',
      date: '2026-10-01',
      description: 'รายรับค่าทรายงวดแรก',
      categoryId: 'cat-income-job',
      entryType: 'income',
      quantity: 1,
      amount: 200000,
      paidBy: 'A', // income should never count into team expenses
      source: 'manual',
    },
    {
      id: 'led-fuel-2',
      date: '2026-10-12',
      description: 'ปั๊ม PT (ดีเซล)',
      categoryId: FUEL_CATEGORY_ID,
      entryType: 'expense',
      quantity: 100,
      amount: 3300,
      paidBy: 'B',
      source: 'manual',
      sourceId: encodeFuelMeta({ vendor: 'ปั๊ม PT', fuelType: 'ดีเซล', liters: 100 }),
    },
    {
      id: 'led-fuel-1',
      date: '2026-10-03',
      description: 'คลังน้ำมันลำปาง (ดีเซล)',
      categoryId: FUEL_CATEGORY_ID,
      entryType: 'expense',
      quantity: 1000,
      amount: 32000,
      paidBy: 'AB',
      source: 'manual',
      sourceId: encodeFuelMeta({ vendor: 'คลังน้ำมันลำปาง', fuelType: 'ดีเซล', liters: 1000 }),
    },
    {
      id: 'led-gen-2',
      date: '2026-10-15',
      description: 'เปลี่ยนสายไฮดรอลิก',
      categoryId: 'cat-repair',
      entryType: 'expense',
      quantity: 2,
      amount: 4500,
      paidBy: 'A',
      source: 'reimbursement',
    },
    {
      id: 'led-gen-1',
      date: '2026-10-06',
      description: 'น้ำดื่มและของใช้สำนักงาน',
      categoryId: 'cat-supplies',
      entryType: 'expense',
      quantity: 1,
      amount: 1200,
      paidBy: 'AB',
      source: 'manual',
    },
    {
      id: 'led-gen-3',
      date: '2026-10-22',
      description: 'ค่าไฟฟ้าสำนักงาน',
      categoryId: 'cat-supplies',
      entryType: 'expense',
      quantity: 1,
      amount: 1800,
      paidBy: null,
      source: 'manual',
    },
    {
      id: 'led-prev-month',
      date: '2026-09-28',
      description: 'รายการเดือนก่อนหน้า',
      categoryId: 'cat-repair',
      entryType: 'expense',
      quantity: 1,
      amount: 99999,
      paidBy: 'A',
      source: 'manual',
    },
  ];

  it('computes Report 1 comprehensive monthly expenses with exact zero-duplication reconciliation', () => {
    const report = buildMonthlyReportData({
      monthKey: '2026-10',
      ledger,
      categories,
      employees,
      workLogs,
      periodSummaries,
      advances,
      fleetAssets,
      fleetLogs,
      fuelSalesAmount: 5300,
      fuelSalesLiters: 150,
    });

    // 1. Payroll (daily workers only — excludes excavator driver daily_driver emp-d1):
    // Monthly staff: 30000 + 5000 + 1000 = 36000 (adv 3000 -> net 33000)
    // Daily d2 (วิชัย ขยัน): P1 = 500 -> 500
    // Total payroll earnings = 36000 + 500 = 36500
    expect(report.overview.payroll.totalEarnings).toBe(36500);
    expect(report.overview.payroll.totalAdvances).toBe(3000);
    expect(report.overview.payroll.totalNetPay).toBe(33500);
    expect(report.payrollDetails.dailyWorkers.map((w) => w.employeeId)).toEqual(['emp-d2']);

    const sumDailyWorkers = report.payrollDetails.dailyWorkers.reduce((s, w) => s + w.totalEarnings, 0);
    const sumMonthlyStaff = report.payrollDetails.monthlyStaff.reduce((s, m) => s + m.totalEarnings, 0);
    expect(sumDailyWorkers + sumMonthlyStaff).toBe(report.overview.payroll.totalEarnings);

    // 2. Fleet:
    // Excavator rental = 3800 + driver wage = 700 + driver OT (400) = 4900
    // Truck daily P1 = 10000, Truck trips = 2400 -> Fleet total = 17300
    expect(report.overview.fleet.totalCost).toBe(17300);
    expect(report.fleetDetails.excavators).toHaveLength(1);
    expect(report.fleetDetails.excavators[0].overviewTotal).toBe(4900);
    expect(report.fleetDetails.truckDailyRows[0].totalCost).toBe(10000);
    expect(report.fleetDetails.truckTripRows[0].totalCost).toBe(2400);

    // 3. Fuel (sorted chronologically: 2026-10-03 then 2026-10-12):
    // Gross = 32000 + 3300 = 35300 (1100 L), Sales out = 5300 (150 L) -> Net = 30000 (950 L)
    expect(report.fuelDetails.purchases.map((p) => p.id)).toEqual(['led-fuel-1', 'led-fuel-2']);
    expect(report.overview.fuel.grossAmount).toBe(35300);
    expect(report.overview.fuel.netAmount).toBe(30000);
    expect(report.overview.fuel.netLiters).toBe(950);

    // 4. General expenses (excludes fuel & derived payroll, sorted chronologically):
    // 2026-10-06 (1200) + 2026-10-15 (4500) + 2026-10-22 (1800) = 7500
    expect(report.generalDetails.items.map((i) => i.id)).toEqual(['led-gen-1', 'led-gen-2', 'led-gen-3']);
    expect(report.overview.general.totalAmount).toBe(7500);

    // 4.2 Category-grouped chronological general expenses:
    // Group 1: ซ่อมบำรุงเครื่องจักร (4500) -> ['led-gen-2']
    // Group 2: ของใช้ทั่วไป (1200 + 1800 = 3000) -> ['led-gen-1', 'led-gen-3'] (2026-10-06 then 2026-10-22)
    expect(
      report.generalDetails.categoryGroups.map((g) => ({
        categoryId: g.categoryId,
        categoryName: g.categoryName,
        count: g.count,
        totalAmount: g.totalAmount,
        itemIds: g.items.map((i) => i.id),
      })),
    ).toEqual([
      {
        categoryId: 'cat-repair',
        categoryName: 'ซ่อมบำรุงเครื่องจักร',
        count: 1,
        totalAmount: 4500,
        itemIds: ['led-gen-2'],
      },
      {
        categoryId: 'cat-supplies',
        categoryName: 'ของใช้ทั่วไป',
        count: 2,
        totalAmount: 3000,
        itemIds: ['led-gen-1', 'led-gen-3'],
      },
    ]);

    // Grand Total = 36500 + 17300 + 30000 + 7500 = 91300
    expect(report.overview.grandTotal).toBe(91300);

    // Ledger reconciliation (includes derived payroll 36500 + fuel gross 35300 + general 7500 = 79300)
    expect(report.ledgerReconciliation.incomeTotal).toBe(200000);
    expect(report.ledgerReconciliation.expenseTotal).toBe(79300);
    expect(report.ledgerReconciliation.netBalance).toBe(120700);
  });

  it('computes Report 2 team expenses (A, B, A และ B) with 50:50 split, category matrix, and chronological lists', () => {
    const report = buildMonthlyReportData({
      monthKey: '2026-10',
      ledger,
      categories,
      employees,
      workLogs,
      periodSummaries,
      advances,
      fleetAssets,
      fleetLogs,
    });

    const { teamReport } = report;

    // A only: led-gen-2 (4500) -> 4500 (income led-inc-1 ignored, September led-prev-month ignored)
    // B only: led-fuel-2 (3300) -> 3300
    // AB (A และ B): led-fuel-1 (32000) + led-gen-1 (1200) = 33200 -> half = 16600 each
    // Unset: led-gen-3 (1800) + derived payroll entries (36500) = 38300
    expect(teamReport.totals.A).toBe(4500);
    expect(teamReport.totals.B).toBe(3300);
    expect(teamReport.totals.AB).toBe(33200);
    expect(teamReport.totals.halfAB).toBe(16600);
    expect(teamReport.totals.shareA).toBe(21100); // 4500 + 16600
    expect(teamReport.totals.shareB).toBe(19900); // 3300 + 16600
    expect(teamReport.totals.assignedTotal).toBe(41000); // 21100 + 19900
    expect(teamReport.totals.unset).toBe(38300);
    expect(teamReport.totals.ledgerExpenseTotal).toBe(79300);

    // Chronological ordering inside each team bucket
    expect(teamReport.itemsA.map((i) => i.id)).toEqual(['led-gen-2']);
    expect(teamReport.itemsB.map((i) => i.id)).toEqual(['led-fuel-2']);
    expect(teamReport.itemsAB.map((i) => i.id)).toEqual(['led-fuel-1', 'led-gen-1']);
    expect(teamReport.itemsAB[0].shareA).toBe(16000);
    expect(teamReport.itemsAB[0].shareB).toBe(16000);

    // 3.3 Team AB grouped by category (sorted by AB category total desc, chronological within category)
    expect(
      teamReport.abCategoryGroups.map((g) => ({
        categoryId: g.categoryId,
        categoryName: g.categoryName,
        count: g.count,
        totalAmount: g.totalAmount,
        halfShare: g.halfShare,
        itemIds: g.items.map((i) => i.id),
      })),
    ).toEqual([
      {
        categoryId: FUEL_CATEGORY_ID,
        categoryName: 'น้ำมันรถ',
        count: 1,
        totalAmount: 32000,
        halfShare: 16000,
        itemIds: ['led-fuel-1'],
      },
      {
        categoryId: 'cat-supplies',
        categoryName: 'ของใช้ทั่วไป',
        count: 1,
        totalAmount: 1200,
        halfShare: 600,
        itemIds: ['led-gen-1'],
      },
    ]);

    // Category matrix sorted by totalAssigned desc:
    // 1. น้ำมันรถ: B=3300, AB=32000 -> totalAssigned=35300 (shareA=16000, shareB=19300)
    // 2. ซ่อมบำรุงเครื่องจักร: A=4500 -> totalAssigned=4500
    // 3. ของใช้ทั่วไป: AB=1200 -> totalAssigned=1200 (shareA=600, shareB=600)
    expect(teamReport.byCategory.map((c) => ({
      name: c.categoryName,
      A: c.amountA,
      B: c.amountB,
      AB: c.amountAB,
      total: c.totalAssigned,
      shareA: c.shareA,
      shareB: c.shareB,
    }))).toEqual([
      { name: 'น้ำมันรถ', A: 0, B: 3300, AB: 32000, total: 35300, shareA: 16000, shareB: 19300 },
      { name: 'ซ่อมบำรุงเครื่องจักร', A: 4500, B: 0, AB: 0, total: 4500, shareA: 4500, shareB: 0 },
      { name: 'ของใช้ทั่วไป', A: 0, B: 0, AB: 1200, total: 1200, shareA: 600, shareB: 600 },
    ]);
  });

  it('propagates monthly staff paidBy into Report 1 staff row and Report 2 team settlement (including 50:50 AB split)', () => {
    const summariesWithParty: FaWorkPeriodSummary[] = [
      {
        id: 'ps-m1',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1', // 30,000 + 5,000 + 1,000 = 36,000 -> AB (18,000 each)
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้จัดการไซต์',
          positionAllowance: 5000,
          otAmount: 1000,
          otherIncome: 0,
          paidBy: 'AB',
          note: '',
        }),
      },
      periodSummaries[1],
    ];

    const report = buildMonthlyReportData({
      monthKey: '2026-10',
      ledger,
      categories,
      employees,
      workLogs,
      periodSummaries: summariesWithParty,
      advances,
      fleetAssets,
      fleetLogs,
    });

    expect(report.payrollDetails.monthlyStaff[0].paidBy).toBe('AB');

    // AB increases by 36,000 (33,200 -> 69,200), halfAB increases by 18,000 (16,600 -> 34,600)
    expect(report.teamReport.totals.AB).toBe(69200);
    expect(report.teamReport.totals.shareA).toBe(39100);
    expect(report.teamReport.totals.shareB).toBe(37900);
    expect(report.teamReport.totals.unset).toBe(2300); // 38,300 - 36,000
    expect(report.teamReport.totals.ledgerExpenseTotal).toBe(79300);

    const salaryTeamRow = report.teamReport.byCategory.find((c) => c.categoryId === 'cat-salary');
    expect(salaryTeamRow).toMatchObject({
      categoryName: 'เงินเดือน',
      amountA: 0,
      amountB: 0,
      amountAB: 36000,
      shareA: 18000,
      shareB: 18000,
    });
    expect(report.teamReport.itemsAB.some((i) => i.id === 'payroll-live-2026-10-monthly-AB')).toBe(
      true,
    );
  });

  it('respects per-period worker exclusion in monthlyReport without dropping the worker from the other half', () => {
    const extraWorkLogs: FaWorkLog[] = [
      ...workLogs,
      { id: 'wl-4', workDate: '2026-10-20', employeeId: 'emp-d2', workDays: 2, amount: 1000, otAmount: 0, notes: '' },
    ];
    const summariesWithExclusion: FaWorkPeriodSummary[] = [
      {
        ...periodSummaries[0],
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้จัดการไซต์',
          positionAllowance: 5000,
          otAmount: 1000,
          otherIncome: 0,
          excluded: true,
          note: '',
        }),
      },
      periodSummaries[1],
      {
        id: 'ps-d2-p1-ex',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-d2',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          excluded: true,
          note: '',
        }),
      },
    ];

    const report = buildMonthlyReportData({
      monthKey: '2026-10',
      ledger,
      categories,
      employees,
      workLogs: extraWorkLogs,
      periodSummaries: summariesWithExclusion,
      advances,
      fleetAssets,
      fleetLogs,
    });

    // emp-m1 excluded in 2026-10:monthly -> omitted
    expect(report.payrollDetails.monthlyStaff).toHaveLength(0);
    // emp-d2 excluded in P1 only -> keeps P2 (2 days, 1,000 baht)
    expect(report.payrollDetails.dailyWorkers).toHaveLength(1);
    expect(report.payrollDetails.dailyWorkers[0]).toMatchObject({
      employeeId: 'emp-d2',
      p1Days: 0,
      p2Days: 2,
      totalDays: 2,
      totalEarnings: 1000,
    });
    expect(report.overview.payroll.totalEarnings).toBe(1000);
  });

  it('separates monthly sand-yard excavators from half-month cutoff excavators and surfaces อะไหล่รถแมคโค deductions', () => {
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const report = buildMonthlyReportData({
      monthKey: '2026-10',
      categories: [
        ...categories,
        { id: 'cat-excavator-parts', name: 'อะไหล่รถแมคโค', kind: 'expense', archived: false, sortOrder: 230 },
      ],
      employees,
      workLogs: [],
      periodSummaries: [],
      advances: [],
      fleetAssets: [...fleetAssets, sdlgAsset],
      fleetLogs: [
        ...fleetLogs,
        {
          id: 'flog-sdlg-p1',
          workDate: '2026-10-05',
          assetId: sdlgAsset.id,
          driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'พี่นิก', driverWage: 700 }),
          workDays: 1,
          otAmount: 0,
          incomeAmount: 0,
          totalCost: 4000,
          dailyRateSnapshot: 4000,
          assetNameSnapshot: sdlgAsset.name,
        },
      ],
      ledger: [
        {
          id: 'led-part-1',
          date: '2026-10-10',
          description: 'จาระบีตราจระเข้',
          categoryId: 'cat-excavator-parts',
          entryType: 'expense',
          quantity: 1,
          amount: 1000,
          source: 'manual',
        },
        {
          id: 'led-gm-fuel-zero',
          date: '2026-10-20',
          description: 'รับเข้าถังหลัก (เว็บหลัก) (ดีเซล)',
          categoryId: FUEL_CATEGORY_ID,
          entryType: 'expense',
          quantity: 2,
          amount: 0,
          paidBy: 'AB',
          source: 'manual',
          sourceId: encodeFuelMeta({ vendor: 'รับเข้าถังหลัก (เว็บหลัก)', fuelType: 'ดีเซล', liters: 2 }),
        },
      ],
    });

    expect(report.fleetDetails.monthlyExcavators.map((m) => m.asset.id)).toEqual(['fleet-exc-golden']);
    expect(report.fleetDetails.halfMonthExcavators.map((m) => m.asset.id)).toEqual(['fleet-exc-sdlg']);
    expect(report.fleetDetails.partsItems.map((p) => p.id)).toEqual(['led-part-1']);
    expect(report.fleetDetails.partsDeduction).toBe(1000);
    expect(report.overview.fleet.excavator.partsDeduction).toBe(1000);
    expect(report.overview.fleet.excavator.totalDeduction).toBe(1000);
    expect(report.fuelDetails.purchases).toHaveLength(0);
    expect(report.overview.fuel.totalLiters).toBe(0);
    expect(report.teamReport.itemsAB.find((i) => i.id === 'led-gm-fuel-zero')).toBeUndefined();
  });

  it('keeps night-guard pay for a day-excluded daily worker in monthly report details and overview', () => {
    const report = buildMonthlyReportData({
      monthKey: '2026-12',
      ledger: [],
      categories,
      employees: [
        { id: 'emp-na', name: 'พ่อนา', type: 'daily', basePay: 450, inactive: false },
      ],
      workLogs: [
        { id: 'wl-na-p1', workDate: '2026-12-03', employeeId: 'emp-na', workDays: 1, amount: 450, otAmount: 0, notes: '' },
      ],
      periodSummaries: [
        {
          id: 'ps-na-p1',
          periodKey: '2026-12:1-15',
          employeeId: 'emp-na',
          paid: true,
          specialAmount: 100,
          advanceAmount: 0,
          notes: serializeDailyPeriodMeta({
            otHours: 1,
            otRate: 100,
            otAmount: 100,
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

    expect(report.payrollDetails.dailyWorkers).toHaveLength(1);
    expect(report.payrollDetails.dailyWorkers[0]).toMatchObject({
      employeeId: 'emp-na',
      p1Days: 0,
      p2Days: 0,
      totalDays: 0,
      regularWage: 0,
      otAmount: 0,
      specialAmount: 0,
      nightCount: 15,
      nightAmount: 3000,
      totalEarnings: 3000,
      netPay: 3000,
    });
    expect(report.overview.payroll.totalEarnings).toBe(3000);
  });
});

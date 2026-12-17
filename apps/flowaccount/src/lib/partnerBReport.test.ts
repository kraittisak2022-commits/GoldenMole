import { describe, expect, it } from 'vitest';
import { encodeFuelMeta } from './fuelMeta';
import { encodeFleetLogMeta } from './fleetMeta';
import { serializeDailyPeriodMeta, serializeMonthlyPeriodMeta } from './payrollMeta';
import { buildPartnerBReport, type PartnerBMonthConfig } from './partnerBReport';
import type {
  FaCategory,
  FaEmployee,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaWorkLog,
  FaWorkPeriodSummary,
} from '../types';

const categories: FaCategory[] = [
  { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', systemKey: 'payroll_salary', sortOrder: 1, archived: false },
  { id: 'cat-excavator-cost', name: 'ต้นทุนรถขุด', kind: 'expense', sortOrder: 2, archived: false },
  { id: 'cat-fuel', name: 'ค่าน้ำมัน', kind: 'expense', systemKey: 'fuel', sortOrder: 3, archived: false },
  { id: 'cat-parts', name: 'ค่าอะไหล่และซ่อมบำรุง', kind: 'expense', sortOrder: 4, archived: false },
  { id: 'cat-utilities', name: 'ค่าสาธารณูปโภค', kind: 'expense', sortOrder: 5, archived: false },
];

const employees: FaEmployee[] = [
  { id: 'emp-m-a', name: 'น้องไอวี่', type: 'monthly', basePay: 18000, inactive: false },
  { id: 'emp-m-ab', name: 'พี่เยม', type: 'monthly', basePay: 30000, inactive: false },
  { id: 'emp-d-ab', name: 'สมชาย', type: 'daily', basePay: 500, inactive: false },
  { id: 'emp-d-a', name: 'เอก', type: 'daily', basePay: 500, inactive: false },
  { id: 'emp-drv-golden', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
];

const workLogs: FaWorkLog[] = [
  { id: 'wl-1', employeeId: 'emp-d-ab', workDate: '2026-12-02', workDays: 1, amount: 500, otAmount: 0, notes: '' },
  { id: 'wl-2', employeeId: 'emp-d-ab', workDate: '2026-12-03', workDays: 1, amount: 500, otAmount: 0, notes: '' },
  { id: 'wl-3', employeeId: 'emp-d-a', workDate: '2026-12-02', workDays: 1, amount: 500, otAmount: 0, notes: '' },
];

const periodSummaries: FaWorkPeriodSummary[] = [
  {
    id: 'ps-m-a',
    periodKey: '2026-12:monthly',
    employeeId: 'emp-m-a',
    specialAmount: 0,
    advanceAmount: 0,
    notes: serializeMonthlyPeriodMeta({
      position: 'บัญชี',
      positionAllowance: 0,
      otAmount: 0,
      otherIncome: 0,
      paidBy: 'A',
      note: '',
    }),
    paid: false,
  },
  {
    id: 'ps-m-ab',
    periodKey: '2026-12:monthly',
    employeeId: 'emp-m-ab',
    specialAmount: 0,
    advanceAmount: 0,
    notes: serializeMonthlyPeriodMeta({
      position: 'หัวหน้าหน้างาน',
      positionAllowance: 0,
      otAmount: 0,
      otherIncome: 0,
      paidBy: 'AB',
      note: '',
    }),
    paid: false,
  },
  {
    id: 'ps-d-ab',
    periodKey: '2026-12:1-15',
    employeeId: 'emp-d-ab',
    specialAmount: 0,
    advanceAmount: 0,
    notes: serializeDailyPeriodMeta({
      otHours: 0,
      otAmount: 0,
      nightCount: 0,
      nightAmount: 0,
      paidBy: 'AB',
      note: '',
    }),
    paid: false,
  },
  {
    id: 'ps-d-a',
    periodKey: '2026-12:1-15',
    employeeId: 'emp-d-a',
    specialAmount: 0,
    advanceAmount: 0,
    notes: serializeDailyPeriodMeta({
      otHours: 0,
      otAmount: 0,
      nightCount: 0,
      nightAmount: 0,
      paidBy: 'A',
      note: '',
    }),
    paid: false,
  },
];

const fleetAssets: FaFleetAsset[] = [
  { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
  { id: 'fleet-exc-sdlg', name: 'พ่อหลวงพูล SDLG (E6210H)', dailyRate: 4000, inactive: false },
  { id: 'fleet-truck-pgo', name: 'รถพี่โก', dailyRate: 3000, inactive: false },
  { id: 'fleet-truck-owen', name: 'รถโอเว่น', dailyRate: 3000, inactive: false },
];

const fleetLogs: FaFleetLog[] = [
  {
    id: 'fl-exc-1',
    workDate: '2026-12-02',
    assetId: 'fleet-exc-golden',
    driverName: encodeFleetLogMeta({
      kind: 'excavator_daily',
      driver: 'ลุงสมจิตร',
      driverWage: 700,
      paidBy: 'AB',
      paid: false,
    }),
    workDays: 1,
    otAmount: 0,
    incomeAmount: 0,
    totalCost: 3800,
    dailyRateSnapshot: 3800,
    assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
  },
  {
    id: 'fl-exc-2',
    workDate: '2026-12-03',
    assetId: 'fleet-exc-golden',
    driverName: encodeFleetLogMeta({
      kind: 'excavator_daily',
      driver: 'ลุงสมจิตร',
      driverWage: 700,
      paidBy: 'AB',
      paid: false,
    }),
    workDays: 1,
    otAmount: 0,
    incomeAmount: 0,
    totalCost: 3800,
    dailyRateSnapshot: 3800,
    assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
  },
  // พ่อหลวงพูล SDLG worked in BOTH halves of Dec (02 Dec + 20 Dec) -> must combine into 1 monthly row!
  {
    id: 'fl-sdlg-1',
    workDate: '2026-12-02',
    assetId: 'fleet-exc-sdlg',
    driverName: encodeFleetLogMeta({
      kind: 'excavator_daily',
      driver: 'พี่นิก',
      driverWage: 700,
      paidBy: 'AB',
      paid: false,
    }),
    workDays: 1,
    otAmount: 0,
    incomeAmount: 0,
    totalCost: 4000,
    dailyRateSnapshot: 4000,
    assetNameSnapshot: 'พ่อหลวงพูล SDLG (E6210H)',
  },
  {
    id: 'fl-sdlg-2',
    workDate: '2026-12-20',
    assetId: 'fleet-exc-sdlg',
    driverName: encodeFleetLogMeta({
      kind: 'excavator_daily',
      driver: 'พี่นิก',
      driverWage: 700,
      paidBy: 'AB',
      paid: false,
    }),
    workDays: 1,
    otAmount: 0,
    incomeAmount: 0,
    totalCost: 4000,
    dailyRateSnapshot: 4000,
    assetNameSnapshot: 'พ่อหลวงพูล SDLG (E6210H)',
  },
  // Dump trucks worked across BOTH halves (02 Dec + 20 Dec) -> must combine into 1 monthly row per truck named รถดั๊มคันที่ 1..N!
  {
    id: 'fl-truck-1',
    workDate: '2026-12-02',
    assetId: 'fleet-truck-pgo',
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
    assetNameSnapshot: 'รถพี่โก',
  },
  {
    id: 'fl-truck-2',
    workDate: '2026-12-20',
    assetId: 'fleet-truck-pgo',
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
    assetNameSnapshot: 'รถพี่โก',
  },
  {
    id: 'fl-truck-3',
    workDate: '2026-12-05',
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

const ledger: FaLedgerEntry[] = [
  // Fuel AB: 200 liters @ 30.50 = 6,100
  {
    id: 'led-fuel-ab',
    date: '2026-12-02',
    description: 'ซื้อน้ำมันดีเซล ปตท.',
    categoryId: 'cat-fuel',
    entryType: 'expense',
    quantity: 200,
    amount: 6100,
    paidBy: 'AB',
    source: 'manual',
    sourceId: encodeFuelMeta({ liters: 200, vendor: 'ปตท.', fuelType: 'ดีเซล B7' }),
  },
  // Fuel A (must NOT leak into Partner B report!)
  {
    id: 'led-fuel-a',
    date: '2026-12-03',
    description: 'น้ำมันรถส่วนตัว A',
    categoryId: 'cat-fuel',
    entryType: 'expense',
    quantity: 50,
    amount: 1500,
    paidBy: 'A',
    source: 'manual',
    sourceId: encodeFuelMeta({ liters: 50, vendor: 'บางจาก', fuelType: 'ดีเซล B7' }),
  },
  // General AB items
  {
    id: 'led-gen-ab-1',
    date: '2026-12-01',
    description: 'น้ำปะปา',
    categoryId: 'cat-utilities',
    entryType: 'expense',
    quantity: 1,
    amount: 42,
    paidBy: 'AB',
    source: 'reimbursement',
  },
  {
    id: 'led-gen-ab-2',
    date: '2026-12-04',
    description: 'สายไฮดรอลิค',
    categoryId: 'cat-parts',
    entryType: 'expense',
    quantity: 2,
    amount: 1429.3,
    paidBy: 'AB',
    source: 'manual',
  },
  // Private Team A general item (must NOT leak!)
  {
    id: 'led-gen-a-1',
    date: '2026-12-04',
    description: 'ค่าใช้จ่ายส่วนตัวฝ่าย A',
    categoryId: 'cat-parts',
    entryType: 'expense',
    quantity: 1,
    amount: 11857,
    paidBy: 'A',
    source: 'manual',
  },
];

describe('buildPartnerBReport', () => {
  it('extracts strictly ฝ่าย A และ B items across payroll, fleet, fuel, and general categories with exact baseline reconciliation', () => {
    const report = buildPartnerBReport({
      monthKey: '2026-12',
      ledger,
      categories,
      employees,
      workLogs,
      periodSummaries,
      advances: [],
      fleetAssets,
      fleetLogs,
    });

    // Payroll AB: พี่เยม (30,000) + สมชาย (1,000) = 31,000 (excludes น้องไอวี่ A and เอก A)
    expect(report.payroll.monthlyStaff).toHaveLength(1);
    expect(report.payroll.monthlyStaff[0].name).toBe('พี่เยม');
    expect(report.payroll.dailyWorkers).toHaveLength(1);
    expect(report.payroll.dailyWorkers[0].name).toBe('สมชาย');
    expect(report.payroll.actualTotal).toBe(31000);
    expect(report.payroll.reportedTotal).toBe(31000);

    // Fleet AB:
    // 1. รถแมคโครคันที่ 1 (น้องโกลเด้น): 2 days * (3,800 + 700) = 9,000, รายเดือน (1–31)
    // 2. รถแมคโครคันที่ 2 (พ่อหลวงพูล SDLG): combined 1-15 + 16-31 = 2 days * (4,000 + 700) = 9,400, รายเดือน (1–31)
    // Total Fleet AB = 18,400; unassigned dump truck starts opted-out (excluded by default)
    expect(report.fleet.excavators).toHaveLength(2);
    expect(report.fleet.excavators[0].machineName).toBe('รถแมคโครคันที่ 1');
    expect(report.fleet.excavators[0].periodLabel).toBe('รายเดือน (1–31)');
    expect(report.fleet.excavators[0].actualAmount).toBe(9000);
    expect(report.fleet.excavators[0].workDayCells).toEqual({ 2: 1, 3: 1 });
    expect(report.fleet.excavators[1].machineName).toBe('รถแมคโครคันที่ 2');
    expect(report.fleet.excavators[1].periodLabel).toBe('รายเดือน (1–31)');
    expect(report.fleet.excavators[1].actualDays).toBe(2);
    expect(report.fleet.excavators[1].actualAmount).toBe(9400);
    expect(report.fleet.excavators[1].workDayCells).toEqual({ 2: 1, 20: 1 });
    expect(report.fleet.trucks).toHaveLength(2);
    expect(report.fleet.trucks[0].itemKey).toBe('fleet:truck:fleet-truck-pgo');
    expect(report.fleet.trucks[0].truckName).toBe('รถบรรทุกคันที่ 1');
    expect(report.fleet.trucks[0].periodLabel).toBe('รายเดือน (1–31)');
    expect(report.fleet.trucks[0].actualDays).toBe(2);
    expect(report.fleet.trucks[0].actualAmount).toBe(6000);
    expect(report.fleet.trucks[0].workDayCells).toEqual({ 2: 1, 20: 1 });
    expect(report.fleet.trucks[0].included).toBe(false);
    expect(report.fleet.trucks[1].itemKey).toBe('fleet:truck:fleet-truck-owen');
    expect(report.fleet.trucks[1].truckName).toBe('รถบรรทุกคันที่ 2');
    expect(report.fleet.trucks[1].periodLabel).toBe('รายเดือน (1–31)');
    expect(report.fleet.trucks[1].workDayCells).toEqual({ 5: 1 });
    expect(report.fleet.trucks[1].included).toBe(false);
    expect(report.fleet.actualTotal).toBe(18400);
    expect(report.fleet.reportedTotal).toBe(18400);

    // Fuel AB: 6,100 (excludes 1,500 Team A fuel)
    expect(report.fuel.items).toHaveLength(1);
    expect(report.fuel.items[0].liters).toBe(200);
    expect(report.fuel.items[0].actualPricePerLiter).toBe(30.5);
    expect(report.fuel.actualTotal).toBe(6100);

    // General AB: 42 + 1,429.3 = 1,471.3 across 2 categories (excludes Team A 11,857)
    expect(report.general.items).toHaveLength(2);
    expect(report.general.categoryGroups).toHaveLength(2);
    expect(report.general.actualTotal).toBe(1471.3);

    // Grand total: 31,000 + 18,400 + 6,100 + 1,471.3 = 56,971.30 -> 50% = 28,485.65, initial profit = 0
    expect(report.totals.actualTotal).toBe(56971.3);
    expect(report.totals.actualShareB).toBe(28485.65);
    expect(report.totals.reportedTotal).toBe(56971.3);
    expect(report.totals.reportedShareB).toBe(28485.65);
    expect(report.totals.profitFromB).toBe(0);
  });

  it('applies markup overrides, price-per-liter fuel edits, dump truck opt-in, and custom items to compute profit from Party B without mutating actual costs', () => {
    const config: PartnerBMonthConfig = {
      itemOverrides: {
        // Markup พี่เยม from 30,000 -> 34,000 (+4,000 gross -> +2,000 from B)
        'payroll:monthly:emp-m-ab': { amount: 34000 },
        // Markup excavator น้องโกลเด้น from 9,000 -> 11,000 (+2,000 gross -> +1,000 from B)
        'fleet:exc:fleet-exc-golden': { amount: 11000 },
        // Opt-in dump truck รถดั๊มคันที่ 1 (combined 2 days across both halves) at reported rate 3,500/day = 7,000 (actual cost when opted-in = 6,000 -> +500 net profit from B)
        'fleet:truck:fleet-truck-pgo': { included: true, unitRate: 3500 },
        // Markup fuel from 30.50/L -> 33.00/L on 200L = 6,600 (+500 gross -> +250 from B)
        'fuel:led-fuel-ab': { unitRate: 33 },
        // Markup general part สายไฮดรอลิค from 1,429.3 -> 2,000
        'general:led-gen-ab-2': { amount: 2000 },
      },
      customItems: [
        {
          id: 'cust-1',
          section: 'general',
          date: '2026-12-05',
          categoryId: 'cat-parts',
          description: 'ค่าดำเนินการจัดหาอะไหล่',
          quantity: 1,
          unitRate: 1000,
          amount: 1000,
        },
      ],
    };

    const report = buildPartnerBReport({
      monthKey: '2026-12',
      ledger,
      categories,
      employees,
      workLogs,
      periodSummaries,
      advances: [],
      fleetAssets,
      fleetLogs,
      config,
    });

    expect(report.payroll.actualTotal).toBe(31000);
    expect(report.payroll.reportedTotal).toBe(35000);

    // Opting in the truck adds its actual 6,000 cost to actualTotal (9,000 + 9,400 + 6,000 = 24,400) and 7,000 to reportedTotal (11,000 + 9,400 + 7,000 = 27,400)
    expect(report.fleet.actualTotal).toBe(24400);
    expect(report.fleet.reportedTotal).toBe(27400);

    expect(report.fuel.items[0].reportedPricePerLiter).toBe(33);
    expect(report.fuel.reportedTotal).toBe(6600);

    // General reported: 42 + 2,000 + 1,000 custom = 3,042 (actual stays 1,471.3)
    expect(report.general.actualTotal).toBe(1471.3);
    expect(report.general.reportedTotal).toBe(3042);

    // Totals:
    // Actual (including opted-in truck): 31,000 + 24,400 + 6,100 + 1,471.3 = 62,971.3 -> 50% = 31,485.65
    // Reported: 35,000 + 27,400 + 6,600 + 3,042 = 72,042 -> 50% Share B = 36,021
    // Profit from Party B = 36,021 - 31,485.65 = +4,535.35
    expect(report.totals.actualTotal).toBe(62971.3);
    expect(report.totals.actualShareB).toBe(31485.65);
    expect(report.totals.reportedTotal).toBe(72042);
    expect(report.totals.reportedShareB).toBe(36021);
    expect(report.totals.profitFromB).toBe(4535.35);
  });

  it('builds unified daily + night-guard schedule rows with day cells and excludes daily_driver driving wages while keeping night-guard-only pay', () => {
    const testEmps: FaEmployee[] = [
      { id: 'emp-w-ta', name: 'ตาเปลี่ยน', type: 'daily', basePay: 200, inactive: false },
      { id: 'emp-w-na', name: 'พ่อนา', type: 'daily', basePay: 200, inactive: false },
      { id: 'emp-d-nu', name: 'นุ', type: 'daily_driver', basePay: 650, inactive: false },
      { id: 'emp-d-owen', name: 'โอเว่น', type: 'daily_driver', basePay: 800, inactive: false },
      { id: 'emp-d-private', name: 'คนขับฝ่าย A', type: 'daily_driver', basePay: 700, inactive: false },
    ];
    const testLogs: FaWorkLog[] = [
      { id: 'l1', employeeId: 'emp-w-ta', workDate: '2026-11-01', workDays: 1, amount: 200, otAmount: 0, notes: '' },
      { id: 'l2', employeeId: 'emp-w-ta', workDate: '2026-11-02', workDays: 1, amount: 0, otAmount: 0, notes: 'ลา' },
      { id: 'l3', employeeId: 'emp-d-nu', workDate: '2026-11-01', workDays: 1, amount: 650, otAmount: 0, notes: '' },
      { id: 'l4', employeeId: 'emp-d-owen', workDate: '2026-11-01', workDays: 1, amount: 800, otAmount: 0, notes: '' },
    ];
    const testSummaries: FaWorkPeriodSummary[] = [
      {
        id: 's-ta',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-w-ta',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 1,
          otRate: 100,
          otAmount: 100,
          nightCount: 2,
          nightRate: 200,
          nightAmount: 400,
          nightDays: { '1': 200, '2': 200 },
          paidBy: 'AB',
          note: '',
        }),
      },
      {
        id: 's-na',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-w-na',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 15,
          nightRate: 200,
          nightAmount: 3000,
          paidBy: 'AB',
          note: '',
        }),
      },
      {
        id: 's-nu',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-d-nu',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 5,
          otRate: 100,
          otAmount: 500,
          nightCount: 2,
          nightRate: 100,
          nightAmount: 200,
          nightDays: { '2': 100, '4': 100 },
          note: '',
        }),
      },
      {
        id: 's-owen',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-d-owen',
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
          paidBy: 'AB',
          note: '',
        }),
      },
      {
        id: 's-priv',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-d-private',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 2,
          nightRate: 100,
          nightAmount: 200,
          paidBy: 'A',
          note: '',
        }),
      },
    ];

    const report = buildPartnerBReport({
      monthKey: '2026-11',
      ledger: [],
      categories,
      employees: testEmps,
      workLogs: testLogs,
      periodSummaries: testSummaries,
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
    });

    // Daily work rows come first (work wages only, no night guard mixed in),
    // followed by dedicated night-guard rows (ตาเปลี่ยน, พ่อนา, นุ) in the same table!
    // daily_driver driving wages (โอเว่น, นุ 650+500 OT) and Team A driver night guard are excluded!
    expect(report.payroll.dailyWorkers.map((w) => w.name)).toEqual([
      'ตาเปลี่ยน',
      'ตาเปลี่ยน (คนนอนเฝ้าท่า)',
      'พ่อนา (คนนอนเฝ้าท่า)',
      'นุ (คนนอนเฝ้าท่า)',
    ]);

    const taWork = report.payroll.dailyWorkers[0];
    expect(taWork.itemKey).toBe('payroll:daily:1-15:emp-w-ta');
    expect(taWork.workDayCells).toEqual({ 1: 200, 2: 'ลา' });
    expect(taWork.nightDayCells).toEqual({});
    expect(taWork.regularWage).toBe(200);
    expect(taWork.otAmount).toBe(100);
    expect(taWork.nightCount).toBe(0);
    expect(taWork.nightAmount).toBe(0);
    expect(taWork.actualAmount).toBe(300);
    expect(taWork.isNightGuardOnly).toBe(false);

    const taNight = report.payroll.dailyWorkers[1];
    expect(taNight.itemKey).toBe('payroll:night:1-15:emp-w-ta');
    expect(taNight.isNightGuardOnly).toBe(true);
    expect(taNight.workDayCells).toEqual({});
    expect(taNight.nightDayCells).toEqual({ 1: 200, 2: 200 });
    expect(taNight.regularWage).toBe(0);
    expect(taNight.otAmount).toBe(0);
    expect(taNight.nightCount).toBe(2);
    expect(taNight.nightAmount).toBe(400);
    expect(taNight.actualAmount).toBe(400);

    // พ่อนา: 0 work days, 15 full-period nights -> only 1 dedicated night row with 15 expanded cells @ 200
    const naNight = report.payroll.dailyWorkers[2];
    expect(naNight.itemKey).toBe('payroll:night:1-15:emp-w-na');
    expect(naNight.isNightGuardOnly).toBe(true);
    expect(naNight.workDayCells).toEqual({});
    expect(Object.keys(naNight.nightDayCells)).toHaveLength(15);
    expect(naNight.nightDayCells[1]).toBe(200);
    expect(naNight.nightDayCells[15]).toBe(200);
    expect(naNight.nightAmount).toBe(3000);
    expect(naNight.actualAmount).toBe(3000);

    // นุ (คนนอนเฝ้าท่า): ONLY 200 night guard (NOT 650 driving wage or 500 OT!)
    const nuNight = report.payroll.dailyWorkers[3];
    expect(nuNight.itemKey).toBe('payroll:night:1-15:emp-d-nu');
    expect(nuNight.isNightGuardOnly).toBe(true);
    expect(nuNight.workDayCells).toEqual({});
    expect(nuNight.nightDayCells).toEqual({ 2: 100, 4: 100 });
    expect(nuNight.regularWage).toBe(0);
    expect(nuNight.otAmount).toBe(0);
    expect(nuNight.nightCount).toBe(2);
    expect(nuNight.nightAmount).toBe(200);
    expect(nuNight.actualAmount).toBe(200);

    // Total equals 300 + 400 + 3,000 + 200 = 3,900 (zero double-counting!)
    expect(report.payroll.actualTotal).toBe(3900);
    expect(report.payroll.reportedTotal).toBe(3900);
  });

  it('excludes เงินเดือน (cat-salary) manual ledger entries from general category groups because payroll has its own tab', () => {
    const testLedger: FaLedgerEntry[] = [
      {
        id: 'led-sal-adv',
        date: '2026-11-29',
        description: 'พี่เว่นเบิก',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 1,
        amount: 1000,
        paidBy: 'AB',
        source: 'manual',
      },
      {
        id: 'led-part-1',
        date: '2026-11-10',
        description: 'สายไฮดรอลิค',
        categoryId: 'cat-parts',
        entryType: 'expense',
        quantity: 1,
        amount: 2500,
        paidBy: 'AB',
        source: 'manual',
      },
    ];

    const report = buildPartnerBReport({
      monthKey: '2026-11',
      ledger: testLedger,
      categories,
      employees: [],
      workLogs: [],
      periodSummaries: [],
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
    });

    expect(report.general.items.map((i) => i.id)).toEqual(['led-part-1']);
    expect(report.general.categoryGroups.map((g) => g.categoryName)).toEqual([
      'ค่าอะไหล่และซ่อมบำรุง',
    ]);
    expect(report.general.actualTotal).toBe(2500);
    expect(report.general.reportedTotal).toBe(2500);
  });

  it('applies approved employee salary reviews effective in or before the report month', () => {
    const report = buildPartnerBReport({
      monthKey: '2026-12',
      ledger: [],
      categories,
      employees: [
        { id: 'emp-ab-1', name: 'พี่เยม', type: 'monthly', basePay: 30000, inactive: false },
      ],
      salaryReviews: [
        {
          id: 'rev-1',
          employeeId: 'emp-ab-1',
          reviewDate: '2026-11-30',
          effectiveDate: '2026-12-01',
          outcome: 'approved_raise',
          previousPay: 28000,
          newPay: 32000,
          deltaAmount: 4000,
          reason: 'ปรับฐานเงินเดือนประจำปี',
        },
      ],
      workLogs: [],
      periodSummaries: [
        {
          id: 'ps-ab-1',
          periodKey: '2026-12:monthly',
          employeeId: 'emp-ab-1',
          specialAmount: 0,
          advanceAmount: 0,
          notes: serializeMonthlyPeriodMeta({
            position: 'หัวหน้าหน้างาน',
            positionAllowance: 0,
            otAmount: 0,
            otherIncome: 0,
            paidBy: 'AB',
            note: '',
          }),
          paid: false,
        },
      ],
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
    });

    expect(report.payroll.monthlyStaff[0]?.basePay).toBe(32000);
    expect(report.payroll.monthlyStaff[0]?.actualAmount).toBe(32000);
  });

  it('excludes unpriced 0-baht auto-synced StockIn fuel rows from Partner B fuel items and totalLiters', () => {
    const report = buildPartnerBReport({
      monthKey: '2026-11',
      ledger: [
        {
          id: 'led-gm-fuel-1795161691664_fuel_in',
          date: '2026-11-20',
          description: 'รับเข้าถังหลัก (เว็บหลัก) (ดีเซล)',
          categoryId: 'cat-fuel',
          entryType: 'expense',
          quantity: 2,
          amount: 0,
          paidBy: 'AB',
          source: 'manual',
          sourceId: encodeFuelMeta({
            vendor: 'รับเข้าถังหลัก (เว็บหลัก)',
            fuelType: 'ดีเซล',
            liters: 2,
          }),
        },
        {
          id: 'led-gm-fuel-1795578790398_fuel_in',
          date: '2026-11-24',
          description: 'รถน้ำมันมาส่ง',
          categoryId: 'cat-fuel',
          entryType: 'expense',
          quantity: 8000,
          amount: 317600,
          paidBy: 'AB',
          source: 'manual',
          sourceId: encodeFuelMeta({
            vendor: 'รับเข้าถังหลัก (เว็บหลัก)',
            fuelType: 'ดีเซล',
            liters: 8000,
          }),
        },
      ],
      categories,
      employees: [],
      workLogs: [],
      periodSummaries: [],
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
    });

    expect(report.fuel.items).toHaveLength(1);
    expect(report.fuel.items[0]?.id).toBe('led-gm-fuel-1795578790398_fuel_in');
    expect(report.fuel.totalLiters).toBe(8000);
    expect(report.fuel.reportedTotal).toBe(317600);
  });

  it('includes shared (AB) truck_trip fleet logs under ค่าขนส่ง without leaking internal truck or driver names, while excluding Team A and unassigned trips', () => {
    const catsWithShipping: FaCategory[] = [
      ...categories,
      { id: 'cat-shipping', name: 'ค่าขนส่ง', kind: 'expense', sortOrder: 6, archived: false },
    ];
    const tripFleetLogs: FaFleetLog[] = [
      {
        id: 'flog-tt-ab-1',
        workDate: '2026-11-03',
        assetId: 'fleet-truck-owen',
        driverName: encodeFleetLogMeta({
          kind: 'truck_trip',
          periodKey: '2026-11:1-15',
          truckType: 'รถหกล้อ',
          driver: 'พี่ไมค์',
          route: 'ไทวัสดุเชียงใหม่',
          advance: 0,
          paidBy: 'AB',
          note: '',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 5000,
        dailyRateSnapshot: 5000,
        assetNameSnapshot: 'รถโอเว่น',
      },
      {
        id: 'flog-tt-a-only',
        workDate: '2026-11-05',
        assetId: 'fleet-truck-pgo',
        driverName: encodeFleetLogMeta({
          kind: 'truck_trip',
          periodKey: '2026-11:1-15',
          truckType: 'รถหกล้อ',
          driver: 'พี่ถุ่ย',
          route: 'งานส่วนตัว A',
          paidBy: 'A',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 1500,
        dailyRateSnapshot: 1500,
        assetNameSnapshot: 'รถพี่โก',
      },
      {
        id: 'flog-tt-unassigned',
        workDate: '2026-11-06',
        assetId: 'fleet-truck-pgo',
        driverName: encodeFleetLogMeta({
          kind: 'truck_trip',
          periodKey: '2026-11:1-15',
          truckType: 'รถหกล้อ',
          route: 'ไม่ระบุฝ่าย',
        }),
        workDays: 2,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 600,
        dailyRateSnapshot: 300,
        assetNameSnapshot: 'รถพี่โก',
      },
    ];

    const report = buildPartnerBReport({
      monthKey: '2026-11',
      ledger: [],
      categories: catsWithShipping,
      employees: [],
      workLogs: [],
      periodSummaries: [],
      advances: [],
      fleetAssets,
      fleetLogs: tripFleetLogs,
    });

    expect(report.general.items).toHaveLength(1);
    const shippingItem = report.general.items[0]!;
    expect(shippingItem.itemKey).toBe('general:fleet-trip:flog-tt-ab-1');
    expect(shippingItem.categoryId).toBe('cat-shipping');
    expect(shippingItem.categoryName).toBe('ค่าขนส่ง');
    expect(shippingItem.date).toBe('2026-11-03');
    expect(shippingItem.description).toBe('ค่าขนส่ง (ไทวัสดุเชียงใหม่)');
    expect(shippingItem.reportedDescription).toBe('ค่าขนส่ง (ไทวัสดุเชียงใหม่)');
    expect(shippingItem.description).not.toMatch(/รถโอเว่น|พี่ไมค์/);
    expect(shippingItem.actualQuantity).toBe(1);
    expect(shippingItem.actualAmount).toBe(5000);
    expect(shippingItem.reportedAmount).toBe(5000);
    expect(shippingItem.shareB).toBe(2500);

    const shippingGroup = report.general.categoryGroups.find((g) => g.categoryId === 'cat-shipping');
    expect(shippingGroup).toBeDefined();
    expect(shippingGroup?.categoryName).toBe('ค่าขนส่ง');
    expect(shippingGroup?.reportedTotal).toBe(5000);
    expect(report.general.actualTotal).toBe(5000);
    expect(report.general.reportedTotal).toBe(5000);
    expect(report.totals.reportedTotal).toBe(5000);

    // Supports Partner B overrides (custom reported amount & description)
    const overridden = buildPartnerBReport({
      monthKey: '2026-11',
      ledger: [],
      categories: catsWithShipping,
      employees: [],
      workLogs: [],
      periodSummaries: [],
      advances: [],
      fleetAssets,
      fleetLogs: tripFleetLogs,
      config: {
        itemOverrides: {
          'general:fleet-trip:flog-tt-ab-1': {
            amount: 5500,
            description: 'ค่าขนส่งเหล็กจากไทวัสดุ',
          },
        },
      },
    });
    expect(overridden.general.items[0]?.reportedAmount).toBe(5500);
    expect(overridden.general.items[0]?.reportedDescription).toBe('ค่าขนส่งเหล็กจากไทวัสดุ');
    expect(overridden.totals.actualTotal).toBe(5000);
    expect(overridden.totals.reportedTotal).toBe(5500);
  });

  it('keeps dedicated night-guard rows for day-excluded daily workers and drivers without counting daytime wages', () => {
    const testEmps: FaEmployee[] = [
      { id: 'emp-w-na', name: 'พ่อนา', type: 'daily', basePay: 450, inactive: false },
      { id: 'emp-d-nu', name: 'นุ', type: 'daily_driver', basePay: 650, inactive: false },
    ];
    const testLogs: FaWorkLog[] = [
      { id: 'wl-na', workDate: '2026-12-01', employeeId: 'emp-w-na', workDays: 1, amount: 450, otAmount: 0, notes: '' },
      { id: 'wl-nu', workDate: '2026-12-01', employeeId: 'emp-d-nu', workDays: 1, amount: 650, otAmount: 0, notes: '' },
    ];
    const testSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'sum-na',
        periodKey: '2026-12:1-15',
        employeeId: 'emp-w-na',
        paid: true,
        specialAmount: 200,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 2,
          otRate: 100,
          otAmount: 200,
          nightCount: 15,
          nightRate: 200,
          nightAmount: 3000,
          nightListed: true,
          paidBy: 'AB',
          excluded: true,
          note: '',
        }),
      },
      {
        id: 'sum-nu',
        periodKey: '2026-12:1-15',
        employeeId: 'emp-d-nu',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 2,
          otRate: 100,
          otAmount: 200,
          nightCount: 6,
          nightRate: 200,
          nightAmount: 1200,
          nightListed: true,
          excluded: true,
          note: '',
        }),
      },
    ];

    const report = buildPartnerBReport({
      monthKey: '2026-12',
      ledger: [],
      categories,
      employees: testEmps,
      workLogs: testLogs,
      periodSummaries: testSummaries,
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
    });

    // Only night-guard rows emitted (no daytime work row for พ่อนา or นุ)
    expect(report.payroll.dailyWorkers.map((w) => w.name)).toEqual([
      'พ่อนา (คนนอนเฝ้าท่า)',
      'นุ (คนนอนเฝ้าท่า)',
    ]);
    expect(report.payroll.dailyWorkers[0].actualAmount).toBe(3000);
    expect(report.payroll.dailyWorkers[1].actualAmount).toBe(1200);
    expect(report.payroll.actualTotal).toBe(4200);
  });
});

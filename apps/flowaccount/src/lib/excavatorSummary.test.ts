import { describe, expect, it } from 'vitest';
import { encodeFleetLogMeta } from './fleetMeta';
import { serializeDailyPeriodMeta } from './payrollMeta';
import { buildExcavatorMonthlySummary, normalizeDriverName } from './excavatorSummary';
import type { FaEmployee, FaFleetAsset, FaFleetLog, FaWorkPeriodSummary } from '../types';

const EXC_GOLDEN: FaFleetAsset = {
  id: 'fleet-exc-golden',
  name: 'SK200-8 (น้องโกลเด้น)',
  dailyRate: 3800,
  inactive: false,
};

const EXC_SDLG: FaFleetAsset = {
  id: 'fleet-exc-sdlg',
  name: 'พ่อหลวงพูล SDLG (E6210H)',
  dailyRate: 4000,
  inactive: false,
};

const EXC_YAK: FaFleetAsset = {
  id: 'fleet-exc-yak',
  name: 'SK200-10 (พี่ยักษ์ใหญ่)',
  dailyRate: 3900,
  inactive: false,
};

describe('excavatorSummary', () => {
  it('normalizes Thai driver names with stray tone marks and spaces', () => {
    expect(normalizeDriverName('  พี่่นิก  ')).toBe('พี่นิก');
    expect(normalizeDriverName('ลุงสมจิตร')).toBe('ลุงสมจิตร');
  });

  it('combines P1 (1-15) and P2 (16-end) driver OT from payroll summaries per excavator', () => {
    const employees: FaEmployee[] = [
      { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
      { id: 'emp-d2', name: 'พี่นิก', type: 'daily_driver', basePay: 700, inactive: false },
    ];

    const periodSummaries: FaWorkPeriodSummary[] = [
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
      {
        id: 'wps-2',
        periodKey: '2026-10:16-end',
        employeeId: 'emp-d1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 3.5,
          otRate: 100,
          otAmount: 350,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
      {
        id: 'wps-3',
        periodKey: '2026-10:16-end',
        employeeId: 'emp-d2',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 2,
          otRate: 150,
          otAmount: 300,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
      // Different month should be ignored
      {
        id: 'wps-other-month',
        periodKey: '2026-09:1-15',
        employeeId: 'emp-d1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 10,
          otRate: 100,
          otAmount: 1000,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
    ];

    const fleetLogs: FaFleetLog[] = [
      {
        id: 'flog-exc-1',
        workDate: '2026-10-01',
        assetId: EXC_GOLDEN.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: EXC_GOLDEN.name,
      },
      {
        id: 'flog-exc-2',
        workDate: '2026-10-02',
        assetId: EXC_SDLG.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'พี่่นิก', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: EXC_SDLG.name,
      },
    ];

    const summary = buildExcavatorMonthlySummary({
      monthKey: '2026-10',
      excavators: [EXC_GOLDEN, EXC_SDLG],
      fleetLogs,
      employees,
      periodSummaries,
    });

    const golden = summary.machines[0];
    expect(golden.driverName).toBe('ลุงสมจิตร');
    expect(golden.workedDays).toBe(1);
    expect(golden.rentalTotal).toBe(3800);
    expect(golden.driverTotal).toBe(700);
    expect(golden.driverOtP1Hours).toBe(4);
    expect(golden.driverOtP1Amount).toBe(400);
    expect(golden.driverOtP2Hours).toBe(3.5);
    expect(golden.driverOtP2Amount).toBe(350);
    expect(golden.driverOtHours).toBe(7.5);
    expect(golden.driverOtAmount).toBe(750);
    expect(golden.overviewTotal).toBe(5250);
    expect(golden.combinedTotal).toBe(5250);

    const sdlg = summary.machines[1];
    expect(sdlg.driverOtP1Amount).toBe(0);
    expect(sdlg.driverOtP2Amount).toBe(300);
    expect(sdlg.driverOtHours).toBe(2);
    expect(sdlg.driverOtAmount).toBe(300);
    expect(sdlg.overviewTotal).toBe(5000);
    expect(sdlg.combinedTotal).toBe(5000);

    expect(summary.totals.days).toBe(2);
    expect(summary.totals.gross).toBe(9200);
    expect(summary.totals.rental).toBe(7800);
    expect(summary.totals.driver).toBe(1400);
    expect(summary.totals.driverOtP1Amount).toBe(400);
    expect(summary.totals.driverOtP2Amount).toBe(650);
    expect(summary.totals.driverOtHours).toBe(9.5);
    expect(summary.totals.driverOtAmount).toBe(1050);
    expect(summary.totals.overviewTotal).toBe(10250);
    expect(summary.totals.combined).toBe(10250);
    expect(summary.totals.activeMachineCount).toBe(2);
  });

  it('prefers active daily_driver employee and avoids double-counting OT if two machines share one driver', () => {
    const employees: FaEmployee[] = [
      { id: 'emp-old', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 600, inactive: true },
      { id: 'emp-active', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-old',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-old',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 9,
          otRate: 100,
          otAmount: 900,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
      {
        id: 'wps-active',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-active',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 5,
          otRate: 100,
          otAmount: 500,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
    ];
    const fleetLogs: FaFleetLog[] = [
      {
        id: 'f1',
        workDate: '2026-10-01',
        assetId: EXC_GOLDEN.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: EXC_GOLDEN.name,
      },
      {
        id: 'f2',
        workDate: '2026-10-02',
        assetId: EXC_SDLG.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: EXC_SDLG.name,
      },
    ];

    const summary = buildExcavatorMonthlySummary({
      monthKey: '2026-10',
      excavators: [EXC_GOLDEN, EXC_SDLG],
      fleetLogs,
      employees,
      periodSummaries,
    });

    expect(summary.machines[0].driverOtAmount).toBe(500);
    expect(summary.machines[1].driverOtAmount).toBe(0);
    expect(summary.totals.driverOtAmount).toBe(500);
  });

  it('ignores driver OT from an excluded period while preserving the non-excluded period', () => {
    const employees: FaEmployee[] = [
      { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-p1-ex',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-d1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 4,
          otRate: 100,
          otAmount: 400,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          excluded: true,
          note: '',
        }),
      },
      {
        id: 'wps-p2-ok',
        periodKey: '2026-10:16-end',
        employeeId: 'emp-d1',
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
    ];
    const fleetLogs: FaFleetLog[] = [
      {
        id: 'f1',
        workDate: '2026-10-01',
        assetId: EXC_GOLDEN.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: EXC_GOLDEN.name,
      },
    ];

    const summary = buildExcavatorMonthlySummary({
      monthKey: '2026-10',
      excavators: [EXC_GOLDEN],
      fleetLogs,
      employees,
      periodSummaries,
    });

    expect(summary.machines[0].driverOtP1Amount).toBe(0);
    expect(summary.machines[0].driverOtP2Amount).toBe(200);
    expect(summary.machines[0].driverOtAmount).toBe(200);
  });

  it('marks พ่อหลวงพูล SDLG (E6210H) as half_month billing cycle and computes P1 (1-15) and P2 (16-end) breakdowns', () => {
    const employees: FaEmployee[] = [
      { id: 'emp-nik', name: 'พี่นิก', type: 'daily_driver', basePay: 700, inactive: false },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-p1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-nik',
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
        employeeId: 'emp-nik',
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
    ];
    const fleetLogs: FaFleetLog[] = [
      {
        id: 'f-p1-a',
        workDate: '2026-10-05',
        assetId: EXC_SDLG.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'พี่นิก', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: EXC_SDLG.name,
      },
      {
        id: 'f-p1-b',
        workDate: '2026-10-15',
        assetId: EXC_SDLG.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'พี่นิก', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: EXC_SDLG.name,
      },
      {
        id: 'f-p2-a',
        workDate: '2026-10-16',
        assetId: EXC_SDLG.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'พี่นิก', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: EXC_SDLG.name,
      },
    ];

    const summary = buildExcavatorMonthlySummary({
      monthKey: '2026-10',
      excavators: [EXC_GOLDEN, EXC_SDLG],
      fleetLogs,
      employees,
      periodSummaries,
    });

    expect(summary.machines[0].billingCycle).toBe('monthly');
    const sdlg = summary.machines[1];
    expect(sdlg.billingCycle).toBe('half_month');
    expect(sdlg.p1).toEqual({
      half: '1-15',
      workedDays: 2,
      grossTotal: 9400,
      rentalTotal: 8000,
      ownerAdvanceTotal: 0,
      netRentalPayable: 8000,
      driverTotal: 1400,
      driverOtHours: 3,
      driverOtAmount: 300,
      combinedTotal: 9700,
    });
    expect(sdlg.p2).toEqual({
      half: '16-end',
      workedDays: 1,
      grossTotal: 4700,
      rentalTotal: 4000,
      ownerAdvanceTotal: 0,
      netRentalPayable: 4000,
      driverTotal: 700,
      driverOtHours: 2,
      driverOtAmount: 200,
      combinedTotal: 4900,
    });
    expect(sdlg.grossTotal).toBe(14100);
    expect(sdlg.combinedTotal).toBe(14600);
  });

  it('deducts excavator_owner_advance items from owner rental payable without double-counting', () => {
    const fleetLogs: FaFleetLog[] = [
      {
        id: 'f-golden-1',
        workDate: '2026-11-01',
        assetId: EXC_GOLDEN.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: EXC_GOLDEN.name,
      },
      {
        id: 'f-golden-2',
        workDate: '2026-11-02',
        assetId: EXC_GOLDEN.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: EXC_GOLDEN.name,
      },
      {
        id: 'f-golden-adv-1',
        workDate: '2026-11-23',
        assetId: EXC_GOLDEN.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_owner_advance',
          description: 'การ์ดรถแมคโคร',
          ledgerEntryId: 'led-slip-202611-2475',
        }),
        workDays: 0,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 2600,
        dailyRateSnapshot: 0,
        assetNameSnapshot: EXC_GOLDEN.name,
        ledgerEntryId: 'led-slip-202611-2475',
      },
    ];

    const summary = buildExcavatorMonthlySummary({
      monthKey: '2026-11',
      excavators: [EXC_GOLDEN],
      fleetLogs,
      employees: [],
      periodSummaries: [],
    });

    const golden = summary.machines[0];
    expect(golden.rentalTotal).toBe(7600);
    expect(golden.ownerAdvanceTotal).toBe(2600);
    expect(golden.netRentalPayable).toBe(5000);
    expect(golden.driverTotal).toBe(1400);
    // overviewTotal = 5,000 net rental + 1,400 driver = 6,400 (because 2,600 is already in ledger!)
    expect(golden.overviewTotal).toBe(6400);
    expect(summary.ownerAdvances).toHaveLength(1);
    expect(summary.totals.ownerAdvance).toBe(2600);
    expect(summary.totals.netRentalPayable).toBe(5000);
  });

  it('treats พ่อหลวงพูล SDLG (E6210H) as monthly billingCycle in 2026-09 and half_month from 2026-10 onwards', () => {
    const sepSummary = buildExcavatorMonthlySummary({
      monthKey: '2026-09',
      excavators: [EXC_SDLG],
      fleetLogs: [],
      employees: [],
      periodSummaries: [],
    });
    expect(sepSummary.machines[0].billingCycle).toBe('monthly');

    const octSummary = buildExcavatorMonthlySummary({
      monthKey: '2026-10',
      excavators: [EXC_SDLG],
      fleetLogs: [],
      employees: [],
      periodSummaries: [],
    });
    expect(octSummary.machines[0].billingCycle).toBe('half_month');
  });

  it('reports driverRate 0 and full daily rate when machine is billed without driver deduction', () => {
    const logs: FaFleetLog[] = [
      {
        id: 'f-sdlg-sep-1',
        workDate: '2026-09-01',
        assetId: EXC_SDLG.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 0,
          paidBy: 'AB',
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4700,
        dailyRateSnapshot: 4700,
        assetNameSnapshot: EXC_SDLG.name,
      },
      {
        id: 'f-sdlg-sep-2',
        workDate: '2026-09-02',
        assetId: EXC_SDLG.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 0,
          paidBy: 'AB',
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4700,
        dailyRateSnapshot: 4700,
        assetNameSnapshot: EXC_SDLG.name,
      },
      {
        id: 'f-sdlg-sep-adv',
        workDate: '2026-09-30',
        assetId: EXC_SDLG.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_owner_advance',
          description: 'ค่าฟันรถแมคโคร',
          ledgerEntryId: null,
        }),
        workDays: 0,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 0,
        assetNameSnapshot: EXC_SDLG.name,
      },
    ];

    const summary = buildExcavatorMonthlySummary({
      monthKey: '2026-09',
      excavators: [EXC_SDLG],
      fleetLogs: logs,
      employees: [],
      periodSummaries: [],
    });

    const sdlg = summary.machines[0];
    expect(sdlg.workedDays).toBe(2);
    expect(sdlg.driverRate).toBe(0);
    expect(sdlg.driverTotal).toBe(0);
    expect(sdlg.grossTotal).toBe(9400);
    expect(sdlg.rentalTotal).toBe(9400);
    expect(sdlg.ownerAdvanceTotal).toBe(4000);
    expect(sdlg.netRentalPayable).toBe(5400);
    expect(sdlg.overviewTotal).toBe(5400);
  });

  it('auto-deducts unlinked อะไหล่รถแมคโค ledger entries from monthly totals without double-counting already linked advances', () => {
    const logs: FaFleetLog[] = [
      {
        id: 'f-g1',
        workDate: '2026-10-01',
        assetId: EXC_GOLDEN.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: EXC_GOLDEN.name,
      },
      {
        id: 'f-y1',
        workDate: '2026-10-02',
        assetId: EXC_YAK.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'นุ', driverWage: 650 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3900,
        dailyRateSnapshot: 3900,
        assetNameSnapshot: EXC_YAK.name,
      },
      {
        id: 'f-adv-linked',
        workDate: '2026-10-10',
        assetId: EXC_GOLDEN.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_owner_advance',
          description: 'การ์ดรถแมคโคร',
          ledgerEntryId: 'led-parts-linked',
        }),
        workDays: 0,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 2600,
        dailyRateSnapshot: 0,
        assetNameSnapshot: EXC_GOLDEN.name,
      },
    ];

    const summary = buildExcavatorMonthlySummary({
      monthKey: '2026-10',
      excavators: [EXC_GOLDEN, EXC_YAK],
      fleetLogs: logs,
      employees: [],
      periodSummaries: [],
      categories: [
        { id: 'cat-excavator-parts', name: 'อะไหล่รถแมคโค', kind: 'expense', archived: false, sortOrder: 230 },
        { id: 'cat-custom-parts', name: 'อะไหล่รถแมคโคร', kind: 'expense', archived: false, sortOrder: 231 },
        { id: 'cat-general', name: 'ค่าใช้จ่ายทั่วไป', kind: 'expense', archived: false, sortOrder: 10 },
      ],
      ledgerEntries: [
        // Previously linked to EXC_GOLDEN via f-adv-linked with old snapshot 2600, later updated in บัญชีบริษัท to 2450:
        // MUST use live บัญชีบริษัท amount (2450) in aggregate partsDeduction and NOT split onto EXC_GOLDEN or double-deduct!
        {
          id: 'led-parts-linked',
          date: '2026-10-10',
          description: 'การ์ดรถแมคโคร',
          categoryId: 'cat-excavator-parts',
          entryType: 'expense',
          quantity: 1,
          amount: 2450,
          source: 'manual',
        },
        // Unlinked parts in Oct -> auto-deducted at monthly total
        {
          id: 'led-parts-grease',
          date: '2026-10-13',
          description: 'จาระบีตราจระเข้',
          categoryId: 'cat-excavator-parts',
          entryType: 'expense',
          quantity: 1,
          amount: 1850,
          source: 'manual',
        },
        {
          id: 'led-parts-oil',
          date: '2026-10-15',
          description: 'น้ำมันเครื่อง ปตท.',
          categoryId: 'cat-custom-parts',
          entryType: 'expense',
          quantity: 1,
          amount: 2150,
          source: 'manual',
        },
        // Different month -> ignored
        {
          id: 'led-parts-nov',
          date: '2026-11-01',
          description: 'จาระบีเดือน พ.ย.',
          categoryId: 'cat-excavator-parts',
          entryType: 'expense',
          quantity: 1,
          amount: 999,
          source: 'manual',
        },
        // Different category -> ignored
        {
          id: 'led-general',
          date: '2026-10-12',
          description: 'น้ำดื่ม',
          categoryId: 'cat-general',
          entryType: 'expense',
          quantity: 1,
          amount: 300,
          source: 'manual',
        },
      ],
    });

    // Per-machine rental stays unsplit (Golden 3800, Yak 3900) since parts are deducted once at the 4-car table total
    expect(summary.machines[0].ownerAdvanceTotal).toBe(0);
    expect(summary.machines[0].netRentalPayable).toBe(3800);
    expect(summary.machines[1].netRentalPayable).toBe(3900);

    // All 3 parts items from บัญชีบริษัท are summed using live amounts: 2450 + 1850 + 2150 = 6450
    expect(summary.unassignedParts.map((p) => p.id)).toEqual([
      'led-parts-linked',
      'led-parts-grease',
      'led-parts-oil',
    ]);
    expect(summary.totals.ownerAdvance).toBe(0);
    expect(summary.totals.partsDeduction).toBe(6450);
    expect(summary.totals.totalDeduction).toBe(6450);

    // Total rental = 7700; netRentalPayable = 7700 - 6450 = 1250
    expect(summary.totals.rental).toBe(7700);
    expect(summary.totals.netRentalPayable).toBe(1250);
    // Overview total = netRentalPayable (1250) + driver (700 + 650 = 1350) = 2600
    expect(summary.totals.overviewTotal).toBe(2600);
  });
});

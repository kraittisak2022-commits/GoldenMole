import { describe, expect, it } from 'vitest';
import {
  buildGoldenMoleMonthSyncPlan,
  GOLDENMOLE_SYNC_MIN_MONTH_KEY,
  matchGoldenMoleEmployees,
  type GoldenMoleEmployeeRow,
  type GoldenMolePayrollTxRow,
} from './goldenMolePayroll';
import { parseDailyPeriodMeta, parseMonthlyPeriodMeta, serializeDailyPeriodMeta, serializeMonthlyPeriodMeta } from './payrollMeta';
import type { FaEmployee, FaWorkLog, FaWorkPeriodSummary } from '../types';

const SAMPLE_FA_EMPLOYEES: FaEmployee[] = [
  { id: 'emp-oct-w01', name: 'ตาเปลี่ยน', type: 'daily', basePay: 200, inactive: false },
  { id: 'emp-oct-w02', name: 'อาวแอร์', type: 'daily', basePay: 450, inactive: false },
  { id: 'emp-oct-w03', name: 'อายุทร', type: 'daily', basePay: 550, inactive: false },
  { id: 'emp-oct-w06', name: 'ลุงทองดี', type: 'daily', basePay: 600, inactive: false },
  { id: 'emp-oct-w07', name: 'อาบูรณ์', type: 'daily', basePay: 500, inactive: false },
  { id: 'emp-oct-w08', name: 'ลุงส่ง', type: 'daily', basePay: 450, inactive: false },
  { id: 'emp-oct-w09', name: 'ลุงดิษฐ์', type: 'daily', basePay: 500, inactive: false },
  { id: 'emp-oct-w11', name: 'พี่ฝรั่ง', type: 'daily', basePay: 450, inactive: false },
  { id: 'emp-oct-d01', name: 'โอเว่น', type: 'daily_driver', basePay: 800, inactive: false },
  { id: 'emp-oct-d02', name: 'นุ', type: 'daily_driver', basePay: 600, inactive: false },
  { id: 'emp-oct-d04', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
  { id: 'emp-oct-d05', name: 'พี่นิก', type: 'daily_driver', basePay: 700, inactive: false },
  {
    id: 'emp-4cfa4696-5f0d-4638-a5b5-78021294e896',
    name: 'พี่นิก',
    type: 'daily_driver',
    basePay: 700,
    inactive: false,
  },
  { id: 'emp-oct-m01', name: 'พี่กั้ง', type: 'monthly', basePay: 30000, inactive: false },
  { id: 'emp-oct-m05', name: 'น้องโจว์', type: 'monthly', basePay: 12000, inactive: false },
];

const SAMPLE_GM_EMPLOYEES: GoldenMoleEmployeeRow[] = [
  { id: 'gm-ta', name: 'ตาเปลี่ยน', nickname: 'ตาเปลี่ยน', type: 'Daily', base_wage: 200, positions: ['พนักงานท่าทราย'] },
  { id: 'gm-air', name: 'อาวแอร์', nickname: 'อาวแอร์', type: 'Daily', base_wage: 420, positions: ['พนักงานท่าทราย'] },
  { id: 'gm-yut', name: 'อาวยุทร', nickname: 'อาวยุทร', type: 'Daily', base_wage: 550, positions: ['พนักงานท่าทราย'] },
  { id: 'gm-dee', name: 'ทองดี', nickname: 'ลุงดี', type: 'Daily', base_wage: 600, positions: ['พนักงานท่าทราย', 'คนขับรถแม็คโคร'] },
  { id: 'gm-boon', name: 'นนทวัฒน์', nickname: 'อาวบูรณ์', type: 'Daily', base_wage: 450, positions: ['พนักงานท่าทราย'] },
  { id: 'gm-song', name: 'วิชัย', nickname: 'ลุงส่ง', type: 'Daily', base_wage: 450, positions: ['พนักงานท่าทราย'] },
  { id: 'gm-dit', name: 'ประดิษฐ์', nickname: 'ลุงดิษ', type: 'Daily', base_wage: 500, positions: ['พนักงานท่าทราย'] },
  { id: 'gm-rang', name: 'พี่หรั่ง', nickname: 'พี่หรั่ง', type: 'Daily', base_wage: 400, positions: ['พนักงานท่าทราย'] },
  { id: 'gm-owen', name: 'ภานุวัฒน์', nickname: 'พี่โอเว่น', type: 'Daily', base_wage: 800, positions: ['คนขับรถแม็คโคร'] },
  { id: 'gm-nu', name: 'อนุชา', nickname: 'พี่นุ', type: 'Daily', base_wage: 600, positions: ['คนขับรถแม็คโคร'] },
  { id: 'gm-somjit', name: '', nickname: 'ลุงสมจิตร', type: 'Daily', base_wage: 600, positions: ['คนขับรถแม็คโคร'] },
  { id: 'gm-nik', name: 'อ้ายนิก', nickname: 'อ้ายนิก', type: 'Daily', base_wage: 0, positions: ['คนขับรถแม็คโคร'] },
  { id: 'gm-jo', name: 'โจว์', nickname: 'โจว์', type: 'Daily', base_wage: 400, positions: ['พนักงานท่าทราย'] },
];

describe('goldenMolePayroll', () => {
  it('enforces minimum sync month of 2026-11 so October sheet data is untouched', () => {
    expect(GOLDENMOLE_SYNC_MIN_MONTH_KEY).toBe('2026-11');
  });

  it('matches all GoldenMole nicknames/spelling variants to canonical fa_employees and avoids duplicating monthly staff', () => {
    const { matchedByGmId, newEmployees } = matchGoldenMoleEmployees(
      SAMPLE_GM_EMPLOYEES,
      SAMPLE_FA_EMPLOYEES,
    );

    expect(matchedByGmId.get('gm-ta')?.id).toBe('emp-oct-w01');
    expect(matchedByGmId.get('gm-air')?.id).toBe('emp-oct-w02');
    expect(matchedByGmId.get('gm-yut')?.id).toBe('emp-oct-w03');
    expect(matchedByGmId.get('gm-dee')?.id).toBe('emp-oct-w06');
    expect(matchedByGmId.get('gm-boon')?.id).toBe('emp-oct-w07');
    expect(matchedByGmId.get('gm-song')?.id).toBe('emp-oct-w08');
    expect(matchedByGmId.get('gm-dit')?.id).toBe('emp-oct-w09');
    expect(matchedByGmId.get('gm-rang')?.id).toBe('emp-oct-w11');
    expect(matchedByGmId.get('gm-owen')?.id).toBe('emp-oct-d01');
    expect(matchedByGmId.get('gm-nu')?.id).toBe('emp-oct-d02');
    expect(matchedByGmId.get('gm-somjit')?.id).toBe('emp-oct-d04');
    // Prefers canonical emp-oct-d05 over duplicate UUID row
    expect(matchedByGmId.get('gm-nik')?.id).toBe('emp-oct-d05');
    // Matches โจว์ to monthly น้องโจว์ so no duplicate daily worker is created
    expect(matchedByGmId.get('gm-jo')?.id).toBe('emp-oct-m05');
    expect(matchedByGmId.get('gm-jo')?.type).toBe('monthly');
    expect(newEmployees).toHaveLength(0);
  });

  it('resolves attendance, half-day, macro vehicle drivers, multi-day leave, and same-day work/leave conflicts', () => {
    const txs: GoldenMolePayrollTxRow[] = [
      // Cross-month multi-day leave starting Oct 31 for 2 days -> covers 2026-11-01 for พี่หรั่ง
      {
        id: 'tx-oct-leave',
        date: '2026-10-31',
        created_at: '2026-10-31T01:00:00Z',
        type: 'Leave',
        category: 'Leave',
        sub_category: 'Personal',
        labor_status: 'Leave',
        employee_ids: ['gm-rang'],
        leave_days: 2,
      },
      // 2026-11-01: Sand-yard attendance (อาวแอร์ full day -> FA rate 450, อาวยุทร half day -> 275, โจว์ monthly -> skipped in daily logs)
      {
        id: 'tx-nov01-sand',
        date: '2026-11-01',
        created_at: '2026-11-01T01:10:00Z',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'Attendance',
        labor_status: 'Work',
        employee_ids: ['gm-air', 'gm-yut', 'gm-jo'],
        work_type_by_employee: {
          'gm-air': 'FullDay',
          'gm-yut': 'HalfDay',
          'gm-jo': 'FullDay',
        },
      },
      // 2026-11-01: Macro vehicle driver work for อ้ายนิก (FA rate 700 even though GM base_wage is 0)
      {
        id: 'tx-nov01-veh-nik',
        date: '2026-11-01',
        created_at: '2026-11-01T02:00:00Z',
        type: 'Expense',
        category: 'Vehicle',
        driver_id: 'gm-nik',
        work_type: 'FullDay',
      },
      // 2026-11-08: Simultaneous check-in + leave for ตาเปลี่ยน -> Leave wins
      {
        id: 'tx-nov08-sand',
        date: '2026-11-08',
        created_at: '2026-11-08T01:35:40.083Z',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'Attendance',
        labor_status: 'Work',
        employee_ids: ['gm-ta'],
        work_type_by_employee: { 'gm-ta': 'FullDay' },
      },
      {
        id: 'tx-nov08-leave',
        date: '2026-11-08',
        created_at: '2026-11-08T01:35:40.080Z',
        type: 'Leave',
        category: 'Leave',
        sub_category: 'Personal',
        labor_status: 'Leave',
        employee_ids: ['gm-ta'],
        leave_days: 1,
      },
      // 2026-11-20: ลุงส่ง checked in at 01:24, then marked Leave at 01:43 -> Leave wins
      {
        id: 'tx-nov20-sand',
        date: '2026-11-20',
        created_at: '2026-11-20T01:24:45Z',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'Attendance',
        labor_status: 'Work',
        employee_ids: ['gm-song'],
        work_type_by_employee: { 'gm-song': 'FullDay' },
      },
      {
        id: 'tx-nov20-leave',
        date: '2026-11-20',
        created_at: '2026-11-20T01:43:56Z',
        type: 'Leave',
        category: 'Leave',
        sub_category: 'Personal',
        labor_status: 'Leave',
        employee_ids: ['gm-song'],
        leave_days: 1,
      },
      // 2026-11-25: ลุงสมจิตร has default Vehicle row AND explicit Leave row -> Leave wins over Vehicle
      {
        id: 'tx-nov25-veh-somjit',
        date: '2026-11-25',
        created_at: '2026-11-25T03:00:00Z',
        type: 'Expense',
        category: 'Vehicle',
        driver_id: 'gm-somjit',
        work_type: 'FullDay',
      },
      {
        id: 'tx-nov25-leave-somjit',
        date: '2026-11-25',
        created_at: '2026-11-25T01:30:00Z',
        type: 'Leave',
        category: 'Leave',
        sub_category: 'Personal',
        labor_status: 'Leave',
        employee_ids: ['gm-somjit'],
        leave_days: 1,
      },
    ];

    const plan = buildGoldenMoleMonthSyncPlan({
      monthKey: '2026-11',
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions: txs,
      existingWorkLogs: [],
      existingMonthSummaries: [],
      allPeriodSummaries: [],
      existingAdvances: [],
      mode: 'auto',
    });

    const byKey = new Map(plan.workLogsToUpsert.map((l) => [`${l.employeeId}|${l.workDate}`, l]));

    // Cross-month leave on Nov 1 for พี่ฝรั่ง
    expect(byKey.get('emp-oct-w11|2026-11-01')).toMatchObject({
      amount: 0,
      workDays: 1,
      notes: 'ลา',
    });

    // อาวแอร์ uses FA rate 450 (not GM 420)
    expect(byKey.get('emp-oct-w02|2026-11-01')).toMatchObject({
      amount: 450,
      workDays: 1,
      notes: '',
    });

    // อาวยุทร half-day -> 550 * 0.5 = 275
    expect(byKey.get('emp-oct-w03|2026-11-01')).toMatchObject({
      amount: 275,
      workDays: 0.5,
      notes: '',
    });

    // พี่นิก macro vehicle -> FA rate 700
    expect(byKey.get('emp-oct-d05|2026-11-01')).toMatchObject({
      amount: 700,
      workDays: 1,
      notes: '',
    });

    // น้องโจว์ (monthly) does NOT get daily work_logs
    expect(byKey.has('emp-oct-m05|2026-11-01')).toBe(false);

    // Same-day conflicts resolved to 'ลา'
    expect(byKey.get('emp-oct-w01|2026-11-08')).toMatchObject({ amount: 0, notes: 'ลา' });
    expect(byKey.get('emp-oct-w08|2026-11-20')).toMatchObject({ amount: 0, notes: 'ลา' });
    expect(byKey.get('emp-oct-d04|2026-11-25')).toMatchObject({ amount: 0, notes: 'ลา' });

    expect(plan.stats.workedDayRecords).toBe(3);
    expect(plan.stats.leaveDayRecords).toBe(4);
  });

  it('aggregates OT, special pay, advances, and carries forward monthly summaries while preserving manual edits in auto mode', () => {
    const manualLog: FaWorkLog = {
      id: 'wlog-manual-custom',
      workDate: '2026-11-02',
      employeeId: 'emp-oct-w02',
      workDays: 0.5,
      amount: 225,
      otAmount: 0,
      notes: '',
    };

    const existingP1Summary: FaWorkPeriodSummary = {
      id: 'wps-existing-p1',
      periodKey: '2026-11:1-15',
      employeeId: 'emp-oct-w02',
      paid: true,
      specialAmount: 0,
      advanceAmount: 0,
      notes: serializeDailyPeriodMeta({
        otHours: 0,
        otRate: 100,
        otAmount: 0,
        nightCount: 5,
        nightRate: 200,
        nightAmount: 1000,
        paidBy: 'AB',
        paymentMethod: 'cash',
        note: 'เฝ้าท่า',
      }),
    };

    const octMonthlySummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-oct-m01',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-oct-m01',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'บริหาร',
          positionAllowance: 20000,
          otAmount: 500,
          otherIncome: 1000,
          paidBy: 'AB',
          paymentMethod: 'transfer',
          note: 'ต.ค.',
        }),
      },
      {
        id: 'wps-oct-m05',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-oct-m05',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้ช่วยผู้จัดการ',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          note: '',
        }),
      },
    ];

    const txs: GoldenMolePayrollTxRow[] = [
      {
        id: 'tx-att-nov02',
        date: '2026-11-02',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'Attendance',
        labor_status: 'Work',
        employee_ids: ['gm-air'],
        work_type: 'FullDay',
        special_amount: 100,
      },
      {
        id: 'tx-ot-nov05',
        date: '2026-11-05',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'OT',
        labor_status: 'OT',
        employee_ids: ['gm-air'],
        ot_hours: 3,
        ot_amount: 100,
        amount: 300,
      },
      {
        id: 'tx-adv-nov10',
        date: '2026-11-10',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'Advance',
        labor_status: 'Advance',
        employee_ids: ['gm-air'],
        advance_amount: 1500,
        amount: 1500,
        description: 'คำขอเบิกเงิน · อาวแอร์ · ช่วงกลางวัน · เงินสด',
      },
    ];

    const autoPlan = buildGoldenMoleMonthSyncPlan({
      monthKey: '2026-11',
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions: txs,
      existingWorkLogs: [manualLog],
      existingMonthSummaries: [existingP1Summary],
      allPeriodSummaries: [existingP1Summary, ...octMonthlySummaries],
      existingAdvances: [],
      mode: 'auto',
    });

    // Manual work_log is preserved in 'auto' mode
    expect(autoPlan.workLogsToUpsert.some((l) => l.workDate === '2026-11-02')).toBe(false);

    // Force mode overwrites manual work_log with GoldenMole FullDay (450)
    const forcePlan = buildGoldenMoleMonthSyncPlan({
      monthKey: '2026-11',
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions: txs,
      existingWorkLogs: [manualLog],
      existingMonthSummaries: [existingP1Summary],
      allPeriodSummaries: [existingP1Summary, ...octMonthlySummaries],
      existingAdvances: [],
      mode: 'force',
    });
    expect(forcePlan.workLogsToUpsert).toEqual([
      expect.objectContaining({
        id: 'wlog-manual-custom',
        employeeId: 'emp-oct-w02',
        workDate: '2026-11-02',
        amount: 450,
        workDays: 1,
      }),
    ]);

    // P1 summary merges OT + special while keeping paid=true, nightCount=5, paidBy='AB', note='เฝ้าท่า'
    const p1Upsert = autoPlan.summariesToUpsert.find(
      (s) => s.periodKey === '2026-11:1-15' && s.employeeId === 'emp-oct-w02',
    )!;
    expect(p1Upsert.paid).toBe(true);
    expect(p1Upsert.specialAmount).toBe(100);
    const mergedDailyMeta = parseDailyPeriodMeta(p1Upsert.notes);
    expect(mergedDailyMeta).toMatchObject({
      otHours: 3,
      otRate: 100,
      otAmount: 300,
      nightCount: 5,
      nightRate: 200,
      nightAmount: 1000,
      paidBy: 'AB',
      paymentMethod: 'cash',
      note: 'เฝ้าท่า',
    });

    // Advance mapped cleanly
    expect(autoPlan.advancesToUpsert).toEqual([
      expect.objectContaining({
        id: 'adv-gm-tx-adv-nov10-emp-oct-w02',
        advanceDate: '2026-11-10',
        employeeId: 'emp-oct-w02',
        employeeName: 'อาวแอร์',
        amount: 1500,
      }),
    ]);

    // Monthly staff summaries carried forward cleanly for 2026-11:monthly (resetting otAmount & otherIncome & paid)
    const m01Nov = autoPlan.summariesToUpsert.find(
      (s) => s.periodKey === '2026-11:monthly' && s.employeeId === 'emp-oct-m01',
    )!;
    expect(m01Nov.paid).toBe(false);
    expect(parseMonthlyPeriodMeta(m01Nov.notes)).toMatchObject({
      position: 'บริหาร',
      positionAllowance: 20000,
      otAmount: 0,
      otherIncome: 0,
      paidBy: 'AB',
      paymentMethod: 'transfer',
    });
  });

  it('preserves per-period exclusions in both auto and force sync while still syncing non-excluded periods', () => {
    const excludedSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-ex-p1',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-oct-w02',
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
      {
        id: 'wps-ex-monthly',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-oct-m01',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'บริหาร',
          positionAllowance: 20000,
          otAmount: 0,
          otherIncome: 0,
          excluded: true,
          note: '',
        }),
      },
    ];

    const txs: GoldenMolePayrollTxRow[] = [
      {
        id: 'tx-att-p1',
        date: '2026-11-05',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'Attendance',
        labor_status: 'Work',
        employee_ids: ['gm-air'],
        work_type: 'FullDay',
      },
      {
        id: 'tx-ot-p1',
        date: '2026-11-05',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'OT',
        labor_status: 'OT',
        employee_ids: ['gm-air'],
        ot_hours: 2,
        ot_amount: 100,
        amount: 200,
      },
      {
        id: 'tx-att-p2',
        date: '2026-11-18',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'Attendance',
        labor_status: 'Work',
        employee_ids: ['gm-air'],
        work_type: 'FullDay',
      },
      {
        id: 'tx-ot-p2',
        date: '2026-11-18',
        type: 'Expense',
        category: 'Labor',
        sub_category: 'OT',
        labor_status: 'OT',
        employee_ids: ['gm-air'],
        ot_hours: 3,
        ot_amount: 100,
        amount: 300,
      },
    ];

    for (const mode of ['auto', 'force'] as const) {
      const plan = buildGoldenMoleMonthSyncPlan({
        monthKey: '2026-11',
        gmEmployees: SAMPLE_GM_EMPLOYEES,
        faEmployees: SAMPLE_FA_EMPLOYEES,
        transactions: txs,
        existingWorkLogs: [],
        existingMonthSummaries: excludedSummaries,
        allPeriodSummaries: excludedSummaries,
        existingAdvances: [],
        mode,
      });

      // Excluded P1 log and summary are NOT upserted
      expect(
        plan.workLogsToUpsert.some(
          (l) => l.employeeId === 'emp-oct-w02' && l.workDate === '2026-11-05',
        ),
      ).toBe(false);
      expect(
        plan.summariesToUpsert.some(
          (s) => s.periodKey === '2026-11:1-15' && s.employeeId === 'emp-oct-w02',
        ),
      ).toBe(false);
      // Excluded monthly summary is NOT overwritten
      expect(
        plan.summariesToUpsert.some(
          (s) => s.periodKey === '2026-11:monthly' && s.employeeId === 'emp-oct-m01',
        ),
      ).toBe(false);

      // Non-excluded P2 log and OT summary STILL sync cleanly
      expect(
        plan.workLogsToUpsert.some(
          (l) => l.employeeId === 'emp-oct-w02' && l.workDate === '2026-11-18',
        ),
      ).toBe(true);
      expect(
        plan.summariesToUpsert.some(
          (s) => s.periodKey === '2026-11:16-end' && s.employeeId === 'emp-oct-w02',
        ),
      ).toBe(true);
    }

    // Carrying forward to the NEXT month (2026-12:monthly) must NOT carry forward excluded=true
    const decPlan = buildGoldenMoleMonthSyncPlan({
      monthKey: '2026-12',
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions: [],
      existingWorkLogs: [],
      existingMonthSummaries: [],
      allPeriodSummaries: excludedSummaries,
      existingAdvances: [],
      mode: 'auto',
    });
    const m01Dec = decPlan.summariesToUpsert.find(
      (s) => s.periodKey === '2026-12:monthly' && s.employeeId === 'emp-oct-m01',
    )!;
    expect(parseMonthlyPeriodMeta(m01Dec.notes)).toMatchObject({
      position: 'บริหาร',
      positionAllowance: 20000,
      excluded: false,
    });
  });

  it('syncs 2026-09 strictly for 16–30 Sep daily work/leave/advances, blocks 2026-10, and seeds 2026-09:monthly from 2026-10:monthly', () => {
    const txs: GoldenMolePayrollTxRow[] = [
      // P1 Sep (must be skipped)
      {
        id: 'tx-sep05-work',
        date: '2026-09-05',
        category: 'Labor',
        sub_category: 'Attendance',
        labor_status: 'Work',
        employee_ids: ['gm-air'],
      },
      {
        id: 'tx-sep05-adv',
        date: '2026-09-05',
        category: 'Labor',
        sub_category: 'Advance',
        labor_status: 'Advance',
        advance_amount: 1000,
        employee_ids: ['gm-air'],
      },
      // Cross-half leave Sep 15..16 (2 days) -> only Sep 16 should be recorded
      {
        id: 'tx-sep15-leave',
        date: '2026-09-15',
        category: 'Leave',
        sub_category: 'Personal',
        labor_status: 'Leave',
        employee_ids: ['gm-song'],
        leave_days: 2,
      },
      // P2 Sep (must be synced)
      {
        id: 'tx-sep18-work',
        date: '2026-09-18',
        category: 'Labor',
        sub_category: 'Attendance',
        labor_status: 'Work',
        employee_ids: ['gm-air'],
      },
      {
        id: 'tx-sep20-adv',
        date: '2026-09-20',
        category: 'Labor',
        sub_category: 'Advance',
        labor_status: 'Advance',
        advance_amount: 1500,
        employee_ids: ['gm-air'],
      },
    ];

    const octMonthlySummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-oct-m01',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-oct-m01',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'บริหาร',
          positionAllowance: 20000,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'AB',
          note: '',
        }),
      },
      {
        id: 'wps-oct-m05-excl',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-oct-m05',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: '',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          excluded: true,
          note: '',
        }),
      },
    ];

    // 2026-10 must remain completely protected
    const octPlan = buildGoldenMoleMonthSyncPlan({
      monthKey: '2026-10',
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions: [{ ...txs[3], date: '2026-10-18' }],
      existingWorkLogs: [],
      existingMonthSummaries: [],
      allPeriodSummaries: octMonthlySummaries,
      existingAdvances: [],
    });
    expect(octPlan.workLogsToUpsert).toHaveLength(0);
    expect(octPlan.summariesToUpsert).toHaveLength(0);

    // 2026-09 syncs only 16..30 daily items + seeds monthly from 2026-10
    const sepPlan = buildGoldenMoleMonthSyncPlan({
      monthKey: '2026-09',
      gmEmployees: SAMPLE_GM_EMPLOYEES,
      faEmployees: SAMPLE_FA_EMPLOYEES,
      transactions: txs,
      existingWorkLogs: [],
      existingMonthSummaries: [],
      allPeriodSummaries: octMonthlySummaries,
      existingAdvances: [],
    });

    expect(sepPlan.workLogsToUpsert.map((l) => `${l.workDate}:${l.employeeId}:${l.notes}`)).toEqual(
      expect.arrayContaining(['2026-09-16:emp-oct-w08:ลา', '2026-09-18:emp-oct-w02:']),
    );
    expect(sepPlan.workLogsToUpsert.some((l) => l.workDate < '2026-09-16')).toBe(false);
    expect(sepPlan.advancesToUpsert).toHaveLength(1);
    expect(sepPlan.advancesToUpsert[0]).toMatchObject({
      advanceDate: '2026-09-20',
      employeeId: 'emp-oct-w02',
      amount: 1500,
    });

    const sepM01 = sepPlan.summariesToUpsert.find(
      (s) => s.periodKey === '2026-09:monthly' && s.employeeId === 'emp-oct-m01',
    )!;
    expect(parseMonthlyPeriodMeta(sepM01.notes)).toMatchObject({
      position: 'บริหาร',
      positionAllowance: 20000,
      paidBy: 'AB',
      excluded: false,
    });

    const sepM05 = sepPlan.summariesToUpsert.find(
      (s) => s.periodKey === '2026-09:monthly' && s.employeeId === 'emp-oct-m05',
    )!;
    expect(parseMonthlyPeriodMeta(sepM05.notes).excluded).toBe(true);
  });
});

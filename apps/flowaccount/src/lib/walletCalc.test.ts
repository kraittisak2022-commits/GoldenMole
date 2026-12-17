import { describe, expect, it } from 'vitest';
import type {
  FaEmployee,
  FaLedgerEntry,
  FaReimbPayer,
  FaReimbursement,
  FaWalletTransfer,
  FaWorkLog,
  FaWorkPeriodSummary,
} from '../types';
import { buildCompanyLedgerTimeline, type FaCompanyLedgerClosing } from './companyLedger';
import { applyPayerToSourceId } from './ledgerPayer';
import { buildPayrollLedgerWithChannelSplits } from './payrollLedger';
import {
  EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
  serializeDailyPeriodMeta,
  serializeEmployeePaymentDefault,
  serializeMonthlyPeriodMeta,
} from './payrollMeta';
import { buildWalletTimeline, WALLET_START_MONTH_KEY } from './walletCalc';
import { buildWalletAccountDetail } from './walletDetail';

describe('walletCalc', () => {
  it('defaults manual entries to bank, respects cash overrides, and keeps bank_to_cash / cash_to_bank transfers net-neutral', () => {
    const entries: FaLedgerEntry[] = [
      {
        id: 'inc-1',
        date: '2026-10-01',
        description: 'รับเงินโอนเข้าบัญชี',
        categoryId: 'cat-inc',
        entryType: 'income',
        quantity: 1,
        amount: 200000,
        source: 'manual',
      },
      {
        id: 'exp-bank',
        date: '2026-10-03',
        description: 'โอนจ่ายค่าอุปกรณ์',
        categoryId: 'cat-mat',
        entryType: 'expense',
        quantity: 1,
        amount: 50000,
        source: 'manual',
      },
      {
        id: 'exp-cash',
        date: '2026-10-05',
        description: 'จ่ายค่าอาหารเงินสด',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 12000,
        paymentChannel: 'cash',
        source: 'manual',
      },
      {
        id: 'inc-cash',
        date: '2026-10-06',
        description: 'รับเงินสดหน้างาน',
        categoryId: 'cat-inc',
        entryType: 'income',
        quantity: 1,
        amount: 5000,
        paymentChannel: 'cash',
        source: 'manual',
      },
    ];

    const transfers: FaWalletTransfer[] = [
      {
        id: 'tr-1',
        transferDate: '2026-10-05',
        direction: 'bank_to_cash',
        amount: 30000,
        description: 'เบิกเงินสดสำรองหน้างาน',
        note: '',
      },
      {
        id: 'tr-2',
        transferDate: '2026-10-10',
        direction: 'cash_to_bank',
        amount: 8000,
        description: 'นำเงินสดส่วนเกินฝากธนาคาร',
        note: '',
      },
    ];

    const wallet = buildWalletTimeline({
      entries,
      transfers,
      currentMonth: '2026-10',
    });
    const company = buildCompanyLedgerTimeline({
      entries,
      currentMonth: '2026-10',
    });

    const oct = wallet.byMonth.get('2026-10')!;
    const octCompany = company.byMonth.get('2026-10')!;

    // Cash: 0 + 5,000 (cash inc) + 30,000 (withdrawn) - 12,000 (cash exp) - 8,000 (deposited) = 15,000
    expect(oct.cashIncome).toBe(5000);
    expect(oct.cashExpense).toBe(12000);
    expect(oct.transfersToCash).toBe(30000);
    expect(oct.transfersToBank).toBe(8000);
    expect(oct.cashClosing).toBe(15000);

    // Bank: 0 + 200,000 (bank inc) + 8,000 (deposited) - 50,000 (bank exp) - 30,000 (withdrawn) = 128,000
    expect(oct.bankIncome).toBe(200000);
    expect(oct.bankExpense).toBe(50000);
    expect(oct.bankClosing).toBe(128000);

    // Total MUST equal company ledger closingBalance (205,000 - 62,000 = 143,000)
    expect(oct.totalClosing).toBe(143000);
    expect(oct.cashClosing + oct.bankClosing).toBe(octCompany.closingBalance);

    // On 2026-10-05, withdrawal (bank_to_cash) runs BEFORE cash expense so running cash stays positive
    const oct5Rows = oct.rows.filter((r) => r.date === '2026-10-05');
    expect(oct5Rows).toHaveLength(2);
    expect(oct5Rows[0].kind).toBe('transfer');
    expect(oct5Rows[0].runningCash).toBe(30000);
    expect(oct5Rows[1].kind).toBe('ledger');
    expect(oct5Rows[1].runningCash).toBe(18000);
  });

  it('auto-splits paid payroll cash vs bank (including mixed buckets and __emp_payment__ defaults) while omitting directPaid', () => {
    const employees: FaEmployee[] = [
      { id: 'emp-w1', name: 'คนงานรับสด', type: 'daily', basePay: 500, inactive: false },
      { id: 'emp-w2', name: 'คนงานรับโอน', type: 'daily', basePay: 500, inactive: false },
      { id: 'emp-m1', name: 'น้องโจว์', type: 'monthly', basePay: 12000, inactive: false },
      { id: 'emp-m2', name: 'พี่เก๋', type: 'monthly', basePay: 30000, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'wl-1', workDate: '2026-10-01', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'wl-2', workDate: '2026-10-02', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'wl-3', workDate: '2026-10-01', employeeId: 'emp-w2', workDays: 1, amount: 600, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      // Default payment method: emp-w1 = cash, emp-w2 = transfer
      {
        id: 'def-w1',
        periodKey: EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
        employeeId: 'emp-w1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeEmployeePaymentDefault('cash'),
      },
      {
        id: 'def-w2',
        periodKey: EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
        employeeId: 'emp-w2',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeEmployeePaymentDefault('transfer'),
      },
      // Daily P1 paid for both (same bucket -> mixed: 1000 cash + 600 bank = 1600)
      {
        id: 'sum-w1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          paidBy: 'A',
          note: '',
        }),
      },
      {
        id: 'sum-w2',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-w2',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          paidBy: 'A',
          note: '',
        }),
      },
      // Monthly: emp-m1 paid transfer (12,000), emp-m2 directPaid (omitted!)
      {
        id: 'sum-m1',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้ช่วย',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          paymentMethod: 'transfer',
          note: '',
        }),
      },
      {
        id: 'sum-m2',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m2',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'ธุรการ',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          paymentMethod: 'transfer',
          directPaid: true,
          note: '',
        }),
      },
    ];

    const { entries: payrollEntries, channelSplits } = buildPayrollLedgerWithChannelSplits({
      employees,
      workLogs,
      periodSummaries,
      paidOnly: true,
      excludeDirectPaid: true,
      dateMode: 'payment_date',
    });

    const entries: FaLedgerEntry[] = [
      {
        id: 'inc-1',
        date: '2026-10-01',
        description: 'เงินทุนเข้าบัญชี',
        categoryId: 'cat-inc',
        entryType: 'income',
        quantity: 1,
        amount: 50000,
        source: 'manual',
      },
      ...payrollEntries,
    ];

    const wallet = buildWalletTimeline({
      entries,
      transfers: [],
      payrollChannelSplits: channelSplits,
      currentMonth: '2026-11',
    });

    // Oct has 50,000 bank income - mixed P1 daily payroll on 2026-10-16 (1,000 cash + 600 bank)
    const oct = wallet.byMonth.get('2026-10')!;
    expect(oct.cashClosing).toBe(-1000);
    expect(oct.bankClosing).toBe(49400);
    expect(oct.totalClosing).toBe(48400);
    const mixedRow = oct.rows.find((r) => r.entry?.source === 'payroll')!;
    expect(mixedRow.channelKind).toBe('mixed');
    expect(mixedRow.cashDelta).toBe(-1000);
    expect(mixedRow.bankDelta).toBe(-600);
    expect(mixedRow.canToggleChannel).toBe(false);

    // Nov has monthly salary on 2026-11-01: only emp-m1 (12,000 bank); emp-m2 directPaid excluded
    const nov = wallet.byMonth.get('2026-11')!;
    expect(nov.cashClosing).toBe(-1000);
    expect(nov.bankClosing).toBe(37400);
    expect(nov.totalClosing).toBe(36400);
  });

  it('auto-classifies repaid reimbursements (cash vs transfer/slip) and excludes unpaid advances', () => {
    const payers: FaReimbPayer[] = [
      { id: 'p-1', name: 'พี่เก๋', shareToken: 't1', inactive: false },
    ];
    const reimbursements: FaReimbursement[] = [
      {
        id: 'r-cash',
        date: '2026-10-05',
        payerId: 'p-1',
        payerName: 'พี่เก๋',
        description: 'ค่ากับข้าว (คืนเงินสด)',
        quantity: 1,
        amount: 2500,
        status: 'approved',
        ledgerEntryId: 'led-r-cash',
        repaidAt: '2026-10-06T09:00:00Z',
        repaymentProofUrl: 'cash',
      },
      {
        id: 'r-bank',
        date: '2026-10-07',
        payerId: 'p-1',
        payerName: 'พี่เก๋',
        description: 'ค่าปูน (โอนคืน)',
        quantity: 1,
        amount: 4000,
        status: 'approved',
        ledgerEntryId: 'led-r-bank',
        repaidAt: '2026-10-08T09:00:00Z',
        repaymentProofUrl: 'https://drive.google.com/slip.jpg',
      },
      {
        id: 'reimb-led-led-unpaid',
        date: '2026-10-09',
        payerId: 'p-1',
        payerName: 'พี่เก๋',
        description: 'ยังไม่ได้คืน',
        quantity: 1,
        amount: 9999,
        status: 'approved',
        ledgerEntryId: 'led-unpaid',
        repaidAt: null,
        repaymentProofUrl: null,
      },
    ];
    const entries: FaLedgerEntry[] = [
      {
        id: 'led-inc',
        date: '2026-10-01',
        description: 'รับเงินเข้าบัญชี',
        categoryId: 'cat-inc',
        entryType: 'income',
        quantity: 1,
        amount: 20000,
        source: 'manual',
      },
      {
        id: 'led-r-cash',
        date: '2026-10-05',
        description: 'ค่ากับข้าว (คืนเงินสด)',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 2500,
        source: 'reimbursement',
        sourceId: 'r-cash',
      },
      {
        id: 'led-r-bank',
        date: '2026-10-07',
        description: 'ค่าปูน (โอนคืน)',
        categoryId: 'cat-mat',
        entryType: 'expense',
        quantity: 1,
        amount: 4000,
        source: 'reimbursement',
        sourceId: 'r-bank',
      },
      {
        id: 'led-unpaid',
        date: '2026-10-09',
        description: 'ยังไม่ได้คืน',
        categoryId: 'cat-mat',
        entryType: 'expense',
        quantity: 1,
        amount: 9999,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'p-1', payerName: 'พี่เก๋' }),
      },
    ];

    const payerContext = {
      reimbursementsById: new Map(reimbursements.map((r) => [r.id, r])),
      reimbursementsByLedgerId: new Map(
        reimbursements.filter((r) => r.ledgerEntryId).map((r) => [r.ledgerEntryId!, r]),
      ),
      payersById: new Map(payers.map((p) => [p.id, p])),
    };

    const wallet = buildWalletTimeline({
      entries,
      transfers: [],
      payerContext,
      currentMonth: '2026-10',
    });
    const oct = wallet.byMonth.get('2026-10')!;

    expect(oct.rows.some((r) => r.entry?.id === 'led-unpaid')).toBe(false);
    expect(oct.cashClosing).toBe(-2500);
    expect(oct.bankClosing).toBe(16000);
    expect(oct.totalClosing).toBe(13500);
  });

  it('carries cash and bank balances month-to-month, honors openingCashBalance split, and stays synced with companyLedger closing', () => {
    const entries: FaLedgerEntry[] = [
      {
        id: 'oct-inc',
        date: '2026-10-02',
        description: 'รับโอน',
        categoryId: 'cat-inc',
        entryType: 'income',
        quantity: 1,
        amount: 100000,
        source: 'manual',
      },
      {
        id: 'oct-cash-exp',
        date: '2026-10-10',
        description: 'จ่ายสด',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 15000,
        paymentChannel: 'cash',
        source: 'manual',
      },
    ];
    const closings: FaCompanyLedgerClosing[] = [
      {
        monthKey: '2026-10',
        openingOverride: 50000,
        openingCashBalance: 20000,
        actualCashBalance: null,
        closedAt: null,
        closedBy: null,
        closedOpeningBalance: null,
        closedIncome: null,
        closedExpense: null,
        closedClosingBalance: null,
        notes: '',
      },
    ];
    const transfers: FaWalletTransfer[] = [
      {
        id: 'tr-nov',
        transferDate: '2026-11-03',
        direction: 'bank_to_cash',
        amount: 25000,
        description: 'เบิกเงินสดเดือน พ.ย.',
        note: '',
      },
    ];

    const wallet = buildWalletTimeline({
      entries,
      transfers,
      closings,
      targetMonthKey: '2026-11',
      currentMonth: '2026-11',
    });
    const company = buildCompanyLedgerTimeline({
      entries,
      closings,
      targetMonthKey: '2026-11',
      currentMonth: '2026-11',
    });

    const oct = wallet.byMonth.get('2026-10')!;
    // Oct opening: total 50,000 => cash 20,000 + bank 30,000
    expect(oct.cashOpening).toBe(20000);
    expect(oct.bankOpening).toBe(30000);
    // Oct closing: cash 20,000 - 15,000 = 5,000; bank 30,000 + 100,000 = 130,000; total = 135,000
    expect(oct.cashClosing).toBe(5000);
    expect(oct.bankClosing).toBe(130000);
    expect(oct.totalClosing).toBe(company.byMonth.get('2026-10')!.closingBalance);

    // Nov carries cash 5,000 & bank 130,000; withdraws 25,000 -> cash 30,000, bank 105,000, total still 135,000
    const nov = wallet.byMonth.get('2026-11')!;
    expect(nov.cashOpening).toBe(5000);
    expect(nov.bankOpening).toBe(130000);
    expect(nov.cashClosing).toBe(30000);
    expect(nov.bankClosing).toBe(105000);
    expect(nov.totalClosing).toBe(135000);
    expect(nov.totalClosing).toBe(company.byMonth.get('2026-11')!.closingBalance);
  });

  it('builds per-account detail breakdowns (cash, bank, total) with accurate origin and category totals', () => {
    const entries: FaLedgerEntry[] = [
      {
        id: 'inc-1',
        date: '2026-10-01',
        description: 'รับโอน',
        categoryId: 'cat-inc',
        entryType: 'income',
        quantity: 1,
        amount: 100000,
        source: 'manual',
      },
      {
        id: 'exp-cash-food',
        date: '2026-10-05',
        description: 'ค่าอาหารเงินสด',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 4000,
        paymentChannel: 'cash',
        source: 'manual',
      },
      {
        id: 'exp-bank-fuel',
        date: '2026-10-06',
        description: 'ค่าน้ำมันโอน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 25000,
        paymentChannel: 'bank',
        source: 'manual',
      },
    ];
    const transfers: FaWalletTransfer[] = [
      {
        id: 'tr-1',
        transferDate: '2026-10-02',
        direction: 'bank_to_cash',
        amount: 10000,
        description: 'ถอนเงินสด',
        note: '',
      },
    ];
    const catMap = new Map([
      ['cat-inc', { id: 'cat-inc', name: 'รับโอน' }],
      ['cat-food', { id: 'cat-food', name: 'ค่าอาหาร' }],
      ['cat-fuel', { id: 'cat-fuel', name: 'น้ำมัน' }],
    ]);

    const wallet = buildWalletTimeline({ entries, transfers, currentMonth: '2026-10' });
    const oct = wallet.byMonth.get('2026-10')!;

    const cashDetail = buildWalletAccountDetail(oct, 'cash', catMap);
    expect(cashDetail.rows).toHaveLength(2); // withdrawal + cash food expense
    expect(cashDetail.netMonthDelta).toBe(6000);
    expect(cashDetail.topExpenseCategories).toEqual([
      { categoryId: 'cat-food', categoryName: 'ค่าอาหาร', amount: 4000, count: 1, sharePct: 100 },
    ]);

    const bankDetail = buildWalletAccountDetail(oct, 'bank', catMap);
    expect(bankDetail.rows).toHaveLength(3); // income + withdrawal + fuel expense
    expect(bankDetail.netMonthDelta).toBe(65000);
    expect(bankDetail.topExpenseCategories).toEqual([
      { categoryId: 'cat-fuel', categoryName: 'น้ำมัน', amount: 25000, count: 1, sharePct: 100 },
    ]);

    const totalDetail = buildWalletAccountDetail(oct, 'total', catMap);
    expect(totalDetail.rows).toHaveLength(4);
    expect(totalDetail.netTransferToCash).toBe(10000);
    expect(totalDetail.topExpenseCategories.map((c) => c.categoryName)).toEqual([
      'น้ำมัน',
      'ค่าอาหาร',
    ]);
  });

  it('starts timeline at minMonthKey (2026-12), omits earlier months, and never carries negative cash from pre-start months', () => {
    expect(WALLET_START_MONTH_KEY).toBe('2026-12');

    const entries: FaLedgerEntry[] = [
      {
        id: 'sep-cash-exp',
        date: '2026-09-20',
        description: 'ค่าใช้จ่ายเงินสด ก.ย.',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 5000,
        paymentChannel: 'cash',
        source: 'manual',
      },
      {
        id: 'nov-cash-exp',
        date: '2026-11-15',
        description: 'ค่าแรงเงินสด พ.ย.',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 1,
        amount: 312225,
        paymentChannel: 'cash',
        source: 'manual',
      },
      {
        id: 'nov-bank-inc',
        date: '2026-11-01',
        description: 'รายรับโอน พ.ย.',
        categoryId: 'cat-inc',
        entryType: 'income',
        quantity: 1,
        amount: 1081157.23,
        paymentChannel: 'bank',
        source: 'manual',
      },
      {
        id: 'dec-cash-exp',
        date: '2026-12-02',
        description: 'จ่ายเงินสด ธ.ค.',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 191015,
        paymentChannel: 'cash',
        source: 'manual',
      },
    ];

    const closings: FaCompanyLedgerClosing[] = [
      {
        monthKey: '2026-12',
        openingOverride: 764117.46,
        openingCashBalance: 192260,
        actualCashBalance: null,
        closedAt: null,
        closedBy: null,
        closedOpeningBalance: null,
        closedIncome: null,
        closedExpense: null,
        closedClosingBalance: null,
        notes: '',
      },
    ];

    const wallet = buildWalletTimeline({
      entries,
      transfers: [],
      closings,
      minMonthKey: WALLET_START_MONTH_KEY,
      currentMonth: '2026-12',
    });

    // Only 2026-12 onwards exists in wallet timeline (no 2026-09, 2026-10, 2026-11)
    expect(wallet.months.map((m) => m.monthKey)).toEqual(['2026-12']);
    expect(wallet.byMonth.has('2026-09')).toBe(false);
    expect(wallet.byMonth.has('2026-10')).toBe(false);
    expect(wallet.byMonth.has('2026-11')).toBe(false);

    const dec = wallet.byMonth.get('2026-12')!;
    expect(dec.cashOpening).toBe(192260);
    expect(dec.bankOpening).toBe(571857.46);
    expect(dec.cashClosing).toBe(1245);

    // Even if openingCashBalance is null on 2026-12, cashOpening starts cleanly at 0 (not -317,225 from Nov!)
    const walletWithoutManualCashSplit = buildWalletTimeline({
      entries,
      transfers: [],
      closings: [{ ...closings[0], openingCashBalance: null }],
      minMonthKey: WALLET_START_MONTH_KEY,
      currentMonth: '2026-12',
    });
    const decDefaultSplit = walletWithoutManualCashSplit.byMonth.get('2026-12')!;
    expect(decDefaultSplit.cashOpening).toBe(0);
    expect(decDefaultSplit.bankOpening).toBe(764117.46);
  });
});

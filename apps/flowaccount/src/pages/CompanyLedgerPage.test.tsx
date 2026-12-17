import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaCompanyLedgerClosing } from '../lib/companyLedger';
import { applyPayerToSourceId } from '../lib/ledgerPayer';
import type { FaCategory, FaLedgerEntry, FaReimbPayer, FaReimbursement } from '../types';
import CompanyLedgerPage from './CompanyLedgerPage';

const listLedgerEntries = vi.fn();
const saveLedgerEntry = vi.fn();
const deleteLedgerEntry = vi.fn();
const updateLedgerEntryPaymentChannel = vi.fn();
const updateSalaryAdvancePaymentChannel = vi.fn();
const listPayrollLedgerEntries = vi.fn();
const listExcavatorLedgerEntries = vi.fn();
const listCategories = vi.fn();
const listReimbursements = vi.fn();
const listPayers = vi.fn();
const listCompanyLedgerClosings = vi.fn();
const saveCompanyLedgerOpeningOverride = vi.fn();
const closeCompanyLedgerMonth = vi.fn();
const reopenCompanyLedgerMonth = vi.fn();
const recordAuditLog = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { username: 'boss', displayName: 'คุณกบ', role: 'SuperAdmin' },
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../data/ledger', () => ({
  listLedgerEntries: (...args: unknown[]) => listLedgerEntries(...args),
  saveLedgerEntry: (...args: unknown[]) => saveLedgerEntry(...args),
  deleteLedgerEntry: (...args: unknown[]) => deleteLedgerEntry(...args),
  updateLedgerEntryPaymentChannel: (...args: unknown[]) =>
    updateLedgerEntryPaymentChannel(...args),
}));

vi.mock('../data/payrollLedger', () => ({
  listPayrollLedgerEntries: (...args: unknown[]) => listPayrollLedgerEntries(...args),
}));

vi.mock('../data/excavatorLedger', () => ({
  listExcavatorLedgerEntries: (...args: unknown[]) => listExcavatorLedgerEntries(...args),
}));

vi.mock('../data/categories', async () => {
  const actual = await vi.importActual<typeof import('../data/categories')>('../data/categories');
  return {
    ...actual,
    listCategories: (...args: unknown[]) => listCategories(...args),
  };
});

vi.mock('../data/reimbursements', () => ({
  listReimbursements: (...args: unknown[]) => listReimbursements(...args),
}));

vi.mock('../data/salaryAdvances', () => ({
  updateSalaryAdvancePaymentChannel: (...args: unknown[]) =>
    updateSalaryAdvancePaymentChannel(...args),
}));

vi.mock('../data/payers', () => ({
  listPayers: (...args: unknown[]) => listPayers(...args),
}));

vi.mock('../data/companyLedgerClosings', () => ({
  listCompanyLedgerClosings: (...args: unknown[]) => listCompanyLedgerClosings(...args),
  saveCompanyLedgerOpeningOverride: (...args: unknown[]) =>
    saveCompanyLedgerOpeningOverride(...args),
  closeCompanyLedgerMonth: (...args: unknown[]) => closeCompanyLedgerMonth(...args),
  reopenCompanyLedgerMonth: (...args: unknown[]) => reopenCompanyLedgerMonth(...args),
}));

vi.mock('../data/auditLogs', () => ({
  recordAuditLog: (...args: unknown[]) => recordAuditLog(...args),
}));

function renderCompanyLedger(initialPath = '/company-ledger?month=2026-10') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/company-ledger" element={<CompanyLedgerPage />} />
        <Route path="/ledger" element={<div>หน้ารายรับ-รายจ่ายรวม</div>} />
        <Route path="/payroll" element={<div>หน้าเงินเดือน</div>} />
        <Route path="/reimbursements" element={<div>หน้าเบิกสำรองจ่าย</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('CompanyLedgerPage', () => {
  let ledgerDb: FaLedgerEntry[];
  let payrollDb: FaLedgerEntry[];
  let excavatorDb: FaLedgerEntry[];
  let categoriesDb: FaCategory[];
  let reimbursementsDb: FaReimbursement[];
  let payersDb: FaReimbPayer[];
  let closingsDb: FaCompanyLedgerClosing[];

  beforeEach(() => {
    categoriesDb = [
      { id: 'cat-income', name: 'รับโอนจากบริษัท', kind: 'income', archived: false, sortOrder: 1 },
      { id: 'cat-fuel', name: 'น้ำมัน', kind: 'expense', archived: false, sortOrder: 2 },
      { id: 'cat-food', name: 'ค่าอาหาร', kind: 'expense', archived: false, sortOrder: 3 },
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 4 },
      { id: 'cat-general', name: 'อุปกรณ์ทั่วไป', kind: 'expense', archived: false, sortOrder: 5 },
    ];

    payersDb = [
      { id: 'payer-1', name: 'พี่เก๋', shareToken: 'tok-1', inactive: false },
      { id: 'payer-2', name: 'ก้อปปี้', shareToken: 'tok-2', inactive: false },
    ];

    reimbursementsDb = [
      {
        id: 'reimb-repaid-1',
        date: '2026-10-12',
        payerId: 'payer-1',
        payerName: 'พี่เก๋',
        description: 'ค่าอาหารทีมงาน',
        quantity: 1,
        amount: 50000,
        status: 'approved',
        ledgerEntryId: 'led-oct-reimb',
        repaidAt: '2026-10-15T10:00:00Z',
        repaymentProofUrl: 'transfer',
      },
      {
        id: 'reimb-led-led-oct-unpaid',
        date: '2026-10-14',
        payerId: 'payer-2',
        payerName: 'ก้อปปี้',
        description: 'ซื้อสายไฟค้างจ่ายคืน',
        quantity: 1,
        amount: 5000,
        status: 'approved',
        ledgerEntryId: 'led-oct-unpaid',
        repaidAt: null,
        repaymentProofUrl: null,
      },
    ];

    ledgerDb = [
      {
        id: 'led-oct-inc',
        date: '2026-10-01',
        description: 'รับเงินโอนงบเดือนตุลาคม',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 1000000,
        source: 'manual',
      },
      {
        id: 'led-oct-fuel',
        date: '2026-10-05',
        description: 'จ่ายค่าน้ำมันคลัง',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 550000,
        source: 'manual',
      },
      {
        id: 'led-oct-reimb',
        date: '2026-10-12',
        description: 'ค่าอาหารทีมงาน',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 50000,
        source: 'reimbursement',
        sourceId: 'reimb-repaid-1',
      },
      {
        id: 'led-oct-unpaid',
        date: '2026-10-14',
        description: 'ซื้อสายไฟค้างจ่ายคืน',
        categoryId: 'cat-general',
        entryType: 'expense',
        quantity: 1,
        amount: 5000,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'payer-2', payerName: 'ก้อปปี้' }),
      },
    ];

    payrollDb = [
      {
        id: 'payroll-live-2026-10',
        date: '2026-10-31',
        description: 'ค่าแรงคนงานรายวัน ต.ค.',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 10,
        amount: 300000,
        source: 'payroll',
        sourceId: 'payroll-live:2026-10:1-15',
      },
    ];

    excavatorDb = [];
    closingsDb = [];

    listLedgerEntries.mockImplementation(async () => [...ledgerDb]);
    listPayrollLedgerEntries.mockImplementation(async () => [...payrollDb]);
    listExcavatorLedgerEntries.mockImplementation(async () => [...excavatorDb]);
    listCategories.mockImplementation(async () => [...categoriesDb]);
    listReimbursements.mockImplementation(async () => [...reimbursementsDb]);
    listPayers.mockImplementation(async () => [...payersDb]);
    listCompanyLedgerClosings.mockImplementation(async () => [...closingsDb]);
    recordAuditLog.mockResolvedValue(undefined);

    saveLedgerEntry.mockImplementation(async (input) => {
      const saved: FaLedgerEntry = {
        id: input.id || `led-new-${ledgerDb.length + 1}`,
        date: input.date,
        description: input.description,
        categoryId: input.categoryId,
        entryType: input.entryType,
        quantity: input.quantity ?? 1,
        amount: input.amount,
        paidBy: input.paidBy ?? null,
        paymentChannel: input.paymentChannel ?? null,
        source: input.source ?? 'manual',
        sourceId: input.sourceId ?? null,
      };
      if (input.id && ledgerDb.some((e) => e.id === input.id)) {
        ledgerDb = ledgerDb.map((e) => (e.id === input.id ? saved : e));
      } else {
        ledgerDb = [...ledgerDb, saved];
      }
      return saved;
    });

    deleteLedgerEntry.mockImplementation(async (id: string) => {
      ledgerDb = ledgerDb.filter((e) => e.id !== id);
    });

    updateLedgerEntryPaymentChannel.mockImplementation(async (id: string, ch: 'cash' | 'bank') => {
      ledgerDb = ledgerDb.map((e) => (e.id === id ? { ...e, paymentChannel: ch } : e));
    });
    updateSalaryAdvancePaymentChannel.mockResolvedValue(undefined);

    saveCompanyLedgerOpeningOverride.mockImplementation(async (input) => {
      const prev = closingsDb.find((c) => c.monthKey === input.monthKey);
      const saved: FaCompanyLedgerClosing = {
        monthKey: input.monthKey,
        openingOverride: input.openingOverride,
        actualCashBalance: prev?.actualCashBalance ?? null,
        closedAt: prev?.closedAt ?? null,
        closedBy: prev?.closedBy ?? null,
        closedOpeningBalance: prev?.closedOpeningBalance ?? null,
        closedIncome: prev?.closedIncome ?? null,
        closedExpense: prev?.closedExpense ?? null,
        closedClosingBalance: prev?.closedClosingBalance ?? null,
        notes: prev?.notes ?? '',
      };
      closingsDb = [...closingsDb.filter((c) => c.monthKey !== input.monthKey), saved];
      return saved;
    });

    closeCompanyLedgerMonth.mockImplementation(async (input) => {
      const saved: FaCompanyLedgerClosing = {
        monthKey: input.monthKey,
        openingOverride: input.openingOverride ?? null,
        actualCashBalance: input.actualCashBalance ?? null,
        closedAt: '2026-10-31T23:00:00Z',
        closedBy: input.closedBy ?? null,
        closedOpeningBalance: input.openingBalance,
        closedIncome: input.income,
        closedExpense: input.expense,
        closedClosingBalance: input.closingBalance,
        notes: input.notes ?? '',
      };
      closingsDb = [...closingsDb.filter((c) => c.monthKey !== input.monthKey), saved];
      return saved;
    });

    reopenCompanyLedgerMonth.mockImplementation(async (input) => {
      const prev = closingsDb.find((c) => c.monthKey === input.monthKey);
      const saved: FaCompanyLedgerClosing = {
        monthKey: input.monthKey,
        openingOverride: prev?.openingOverride ?? null,
        actualCashBalance: prev?.actualCashBalance ?? null,
        closedAt: null,
        closedBy: null,
        closedOpeningBalance: null,
        closedIncome: null,
        closedExpense: null,
        closedClosingBalance: null,
        notes: prev?.notes ?? '',
      };
      closingsDb = [...closingsDb.filter((c) => c.monthKey !== input.monthKey), saved];
      return saved;
    });
  });

  it('reconciles 1M income minus 900k company expenses = 100k closing, excludes unpaid advances, closes month, and rolls 100k into next month', async () => {
    const user = userEvent.setup();
    renderCompanyLedger('/company-ledger?month=2026-10');

    await waitFor(() => {
      expect(screen.getByText('รับเงินโอนงบเดือนตุลาคม')).toBeInTheDocument();
    });

    expect(screen.getByRole('heading', { name: 'รายรับ-รายจ่าย' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ดูบัญชีบริษัทรวม' })).toHaveAttribute(
      'href',
      '/ledger?month=2026-10',
    );

    // Must request paid-only payroll & paid-only fleet on actual payment dates (16th & 1st), omitting direct-paid items & deducting both monthly and daily advances from payday totals
    expect(listPayrollLedgerEntries).toHaveBeenCalledWith({
      paidOnly: true,
      excludeDirectPaid: true,
      deductAdvances: true,
      includeAdvances: true,
      includeDrivers: true,
      combineMonthly: true,
      dateMode: 'payment_date',
    });
    expect(listExcavatorLedgerEntries).toHaveBeenCalledWith({
      paidOnly: true,
      includePaidTrucks: true,
      excludeDirectPaidRental: true,
      rentalOnly: true,
      compactLabel: true,
      dateMode: 'payment_date',
    });

    // Unpaid advance (5,000) is excluded from table and shown in notice
    expect(screen.queryByText('ซื้อสายไฟค้างจ่ายคืน')).not.toBeInTheDocument();
    expect(screen.getByLabelText('ยอดสำรองจ่ายที่ยังไม่หักจากบัญชีบริษัท')).toHaveTextContent(
      /1 รายการ.*5,000/,
    );

    // Cashflow equation: 0 + 1,000,000 - 900,000 = 100,000
    expect(screen.getByLabelText('ยอดยกมาจากเดือนก่อน')).toHaveTextContent('0');
    expect(screen.getByLabelText('รายรับเดือนนี้')).toHaveTextContent('1,000,000');
    expect(screen.getByLabelText('รายจ่ายบริษัทเดือนนี้')).toHaveTextContent('900,000');
    expect(screen.getByLabelText('ยอดคงเหลือยกไปเดือนถัดไป')).toHaveTextContent('100,000');

    // Cutoff month with matching cash in hand (100,000)
    await user.click(screen.getAllByRole('button', { name: 'ตัดรอบสิ้นเดือน' })[0]);
    const cutoffDialog = screen.getByRole('dialog', { name: /ตัดรอบสิ้นเดือน/ });
    await user.click(within(cutoffDialog).getByRole('button', { name: 'ตรงตามบัญชี' }));
    expect(
      within(cutoffDialog).getByText('ยอดเงินจริงตรงกับยอดคงเหลือตามบัญชีครบถ้วน'),
    ).toBeInTheDocument();
    await user.click(
      within(cutoffDialog).getByRole('button', { name: /ยืนยันตัดรอบและยกยอดไปเดือนพฤศจิกายน/ }),
    );

    await waitFor(() => {
      expect(closeCompanyLedgerMonth).toHaveBeenCalledWith(
        expect.objectContaining({
          monthKey: '2026-10',
          openingBalance: 0,
          income: 1000000,
          expense: 900000,
          closingBalance: 100000,
          actualCashBalance: 100000,
        }),
      );
      expect(screen.getByText('ยอดตรงกับเงินจริงครบถ้วน')).toBeInTheDocument();
    });

    // Jump straight to November -> opening balance automatically carries 100,000!
    await user.click(screen.getByRole('button', { name: /ไปเดือนพฤศจิกายน/ }));
    await waitFor(() => {
      expect(screen.getByLabelText('ยอดยกมาจากเดือนก่อน')).toHaveTextContent('100,000');
      expect(screen.getByLabelText('ยอดคงเหลือยกไปเดือนถัดไป')).toHaveTextContent('100,000');
    });

    // Add new income 500,000 in November -> closing becomes 600,000
    await user.click(screen.getByRole('button', { name: 'เพิ่มรายการ' }));
    const entryDialog = screen.getByRole('dialog', { name: 'เพิ่มรายการรายรับ-รายจ่าย' });
    await user.click(within(entryDialog).getByRole('button', { name: 'รายรับเข้าบัญชี' }));
    await user.type(within(entryDialog).getByLabelText('จำนวนเงิน (บาท)'), '500000');
    await user.type(within(entryDialog).getByLabelText('รายการ'), 'รับเงินงบเดือนพฤศจิกายน');
    await user.click(within(entryDialog).getByRole('button', { name: 'บันทึกรายการ' }));

    await waitFor(() => {
      expect(saveLedgerEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'รับเงินงบเดือนพฤศจิกายน',
          entryType: 'income',
          amount: 500000,
          source: 'manual',
          sourceId: null,
        }),
      );
      expect(screen.getByLabelText('รายรับเดือนนี้')).toHaveTextContent('500,000');
      expect(screen.getByLabelText('ยอดคงเหลือยกไปเดือนถัดไป')).toHaveTextContent('600,000');
    });
  });

  it('supports setting a manual opening balance override and reopening a closed month', async () => {
    const user = userEvent.setup();
    closingsDb = [
      {
        monthKey: '2026-10',
        openingOverride: null,
        actualCashBalance: 100000,
        closedAt: '2026-10-31T23:00:00Z',
        closedBy: 'คุณกบ',
        closedOpeningBalance: 0,
        closedIncome: 1000000,
        closedExpense: 900000,
        closedClosingBalance: 100000,
        notes: '',
      },
    ];

    renderCompanyLedger('/company-ledger?month=2026-10');

    await waitFor(() => {
      expect(screen.getAllByText(/ตัดรอบแล้ว/).length).toBeGreaterThanOrEqual(1);
    });

    // Closed month hides เพิ่มรายการ until reopened
    expect(screen.queryByRole('button', { name: 'เพิ่มรายการ' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'เปิดรอบแก้ไข' }));
    await waitFor(() => {
      expect(reopenCompanyLedgerMonth).toHaveBeenCalledWith(
        expect.objectContaining({ monthKey: '2026-10' }),
      );
      expect(screen.getByRole('button', { name: 'เพิ่มรายการ' })).toBeInTheDocument();
    });

    // Set manual starting opening balance of 250,000 -> closing becomes 350,000
    await user.click(screen.getAllByRole('button', { name: 'ตั้งยอดยกมา' })[0]);
    const openingDialog = screen.getByRole('dialog', { name: /ตั้งยอดยกมา/ });
    await user.type(within(openingDialog).getByLabelText('ยอดยกมาเริ่มต้นของเดือนนี้ (บาท)'), '250000');
    await user.click(within(openingDialog).getByRole('button', { name: 'บันทึกยอดยกมา' }));

    await waitFor(() => {
      expect(screen.getByLabelText('ยอดยกมาจากเดือนก่อน')).toHaveTextContent('250,000');
      expect(screen.getByLabelText('ยอดคงเหลือยกไปเดือนถัดไป')).toHaveTextContent('350,000');
    });
  });

  it('displays 16-30/11/69 payroll and vehicle payouts on 01/12/69 and links back to work month 2026-11', async () => {
    payrollDb = [
      {
        id: 'payroll-live-2026-11-16-end',
        date: '2026-12-01',
        description: 'ค่าแรงคนงานรายวัน งวดที่ 2 (16–30/11/69) · 20 คน',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 20,
        amount: 95000,
        source: 'payroll',
        sourceId: 'payroll-live:2026-11:16-end',
      },
    ];
    excavatorDb = [
      {
        id: 'truck-paid-live-2026-11-16-end-fleet-truck-owen',
        date: '2026-12-01',
        description: 'ค่าเช่ารถ รถโอเว่น (งวด 16–30/11/69) · 12 วัน',
        categoryId: 'cat-general',
        entryType: 'expense',
        quantity: 12,
        amount: 36000,
        source: 'fleet',
        sourceId: 'truck-paid-live:2026-11:16-end:fleet-truck-owen',
      },
    ];

    renderCompanyLedger('/company-ledger?month=2026-12');

    await waitFor(() => {
      expect(
        screen.getByText('ค่าแรงคนงานรายวัน งวดที่ 2 (16–30/11/69) · 20 คน'),
      ).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: 'หน้าเงินเดือน' })).toHaveAttribute(
      'href',
      '/payroll?month=2026-11',
    );
    expect(screen.getByRole('link', { name: 'หน้าต้นทุนรถ' })).toHaveAttribute(
      'href',
      '/fleet?month=2026-11&tab=trucks',
    );
  });

  it('supports switching payment channel inline (bank <-> cash) and choosing channel when adding an entry', async () => {
    const user = userEvent.setup();
    renderCompanyLedger('/company-ledger?month=2026-10');

    await waitFor(() => {
      expect(screen.getByText('จ่ายค่าน้ำมันคลัง')).toBeInTheDocument();
    });

    const channelSelect = screen.getByLabelText('ช่องทางของ จ่ายค่าน้ำมันคลัง');
    expect(channelSelect).toHaveValue('bank');
    await user.selectOptions(channelSelect, 'cash');

    await waitFor(() => {
      expect(updateLedgerEntryPaymentChannel).toHaveBeenCalledWith('led-oct-fuel', 'cash');
      expect(channelSelect).toHaveValue('cash');
    });

    await user.click(screen.getByRole('button', { name: 'เพิ่มรายการ' }));
    const entryDialog = screen.getByRole('dialog', { name: 'เพิ่มรายการรายรับ-รายจ่าย' });
    const qtyInput = within(entryDialog).getByLabelText('จำนวน');
    expect(qtyInput).toHaveAttribute('min', '1');
    expect(qtyInput).toHaveAttribute('step', '1');
    await user.type(within(entryDialog).getByLabelText('จำนวนเงิน (บาท)'), '3500');
    await user.type(within(entryDialog).getByLabelText('รายการ'), 'จ่ายค่ากับข้าวเงินสด');
    await user.selectOptions(within(entryDialog).getByLabelText('ช่องทางรับ-จ่าย'), 'cash');
    await user.click(within(entryDialog).getByRole('button', { name: 'บันทึกรายการ' }));

    await waitFor(() => {
      expect(saveLedgerEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'จ่ายค่ากับข้าวเงินสด',
          amount: 3500,
          paymentChannel: 'cash',
        }),
      );
    });
  });

  it('displays worker salary advance rows with คนงานเบิก badge, links to advances tab, and supports toggling advance payment channel', async () => {
    const user = userEvent.setup();
    payrollDb = [
      {
        id: 'salary-advance-live-adv-dec-nu',
        date: '2026-12-01',
        description: 'เบิกล่วงหน้า · นุ',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 1,
        amount: 3000,
        source: 'payroll',
        sourceId: 'salary-advance-live:adv-dec-nu:emp-oct-d02:2026-12',
      },
    ];

    renderCompanyLedger('/company-ledger?month=2026-12');

    await waitFor(() => {
      expect(screen.getByText('เบิกล่วงหน้า · นุ')).toBeInTheDocument();
    });

    expect(screen.getByText('คนงานเบิก')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'รายการเบิกเงิน' })).toHaveAttribute(
      'href',
      '/payroll?tab=advances&month=2026-12',
    );
    expect(screen.getByLabelText('รายจ่ายบริษัทเดือนนี้')).toHaveTextContent('3,000');

    const advChannelSelect = screen.getByLabelText('ช่องทางของ เบิกล่วงหน้า · นุ');
    await user.selectOptions(advChannelSelect, 'cash');
    await waitFor(() => {
      expect(updateSalaryAdvancePaymentChannel).toHaveBeenCalledWith('adv-dec-nu', 'cash');
      expect(advChannelSelect).toHaveValue('cash');
    });
  });

  it('excludes พี่กั้ง and ก้อปปี้ advances from รายรับ-รายจ่าย even when marked repaid', async () => {
    payersDb = [
      ...payersDb,
      { id: 'payer-3', name: 'พี่กั้ง', shareToken: 'tok-3', inactive: false },
    ];
    reimbursementsDb = [
      ...reimbursementsDb,
      {
        id: 'reimb-led-led-oct-pkang',
        date: '2026-10-20',
        payerId: 'payer-3',
        payerName: 'พี่กั้ง',
        description: 'คลังน้ำมันลำปาง (ดีเซล) พี่กั้งจ่ายแยก',
        quantity: 12000,
        amount: 470280,
        status: 'approved',
        ledgerEntryId: 'led-oct-pkang',
        repaidAt: '2026-12-03T09:20:45Z',
        repaymentProofUrl: 'transfer',
      },
    ];
    ledgerDb = [
      ...ledgerDb,
      {
        id: 'led-oct-pkang',
        date: '2026-10-20',
        description: 'คลังน้ำมันลำปาง (ดีเซล) พี่กั้งจ่ายแยก',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 12000,
        amount: 470280,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'payer-3', payerName: 'พี่กั้ง' }),
      },
    ];

    renderCompanyLedger('/company-ledger?month=2026-10');

    await waitFor(() => {
      expect(screen.getByText('รับเงินโอนงบเดือนตุลาคม')).toBeInTheDocument();
    });

    // Repaid พี่กั้ง expense MUST NOT appear in รายรับ-รายจ่าย or affect 900,000 expense total
    expect(screen.queryByText('คลังน้ำมันลำปาง (ดีเซล) พี่กั้งจ่ายแยก')).not.toBeInTheDocument();
    expect(screen.getByLabelText('รายจ่ายบริษัทเดือนนี้')).toHaveTextContent('900,000');
    expect(screen.getByLabelText('ยอดคงเหลือยกไปเดือนถัดไป')).toHaveTextContent('100,000');
    // Both ก้อปปี้ (5,000) and พี่กั้ง (470,280) are shown in excluded advances notice
    expect(screen.getByLabelText('ยอดสำรองจ่ายที่ยังไม่หักจากบัญชีบริษัท')).toHaveTextContent(
      /2 รายการ.*475,280/,
    );
  });

  it('hides September 2569 (2026-09) from month selector and rollover table, clamps URL to October 2569, and starts October at 0 opening', async () => {
    payrollDb = [
      ...payrollDb,
      {
        id: 'salary-advance-live-sep-1',
        date: '2026-09-19',
        description: 'เบิกล่วงหน้า · พี่ฝรั่ง',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 1,
        amount: 1000,
        source: 'payroll',
        sourceId: 'salary-advance-live:sep-1:emp-w11:2026-09',
      },
      {
        id: 'salary-advance-live-sep-2',
        date: '2026-09-20',
        description: 'เบิกล่วงหน้า · ลุงเลื่อน',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 1,
        amount: 2000,
        source: 'payroll',
        sourceId: 'salary-advance-live:sep-2:emp-w05:2026-09',
      },
      {
        id: 'salary-advance-live-sep-3',
        date: '2026-09-28',
        description: 'เบิกล่วงหน้า · พี่ฝรั่ง',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 1,
        amount: 2000,
        source: 'payroll',
        sourceId: 'salary-advance-live:sep-3:emp-w11:2026-09',
      },
    ];

    renderCompanyLedger('/company-ledger?month=2026-09');

    await waitFor(() => {
      expect(screen.getByText('รับเงินโอนงบเดือนตุลาคม')).toBeInTheDocument();
    });

    // Month selector clamps to 2026-10 and does not list 2026-09
    const monthSelect = screen.getByLabelText('เลือกเดือนบัญชีบริษัท') as HTMLSelectElement;
    expect(monthSelect.value).toBe('2026-10');
    expect(Array.from(monthSelect.options).map((o) => o.value)).not.toContain('2026-09');

    // September 2569 is absent from the rollover summary table and previous-month button is disabled
    expect(screen.queryByText('กันยายน 2569')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'เดือนก่อนหน้า' })).toBeDisabled();

    // October starts at 0 opening (NOT -5,000 carried from September) -> closing = 100,000
    expect(screen.getByLabelText('ยอดยกมาจากเดือนก่อน')).toHaveTextContent('0');
    expect(screen.getByLabelText('ยอดคงเหลือยกไปเดือนถัดไป')).toHaveTextContent('100,000');
  });

  it('opens printable A4 statement from พิมพ์เอกสาร button, supports filtering and orientation, triggers window.print, and returns to ledger', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    renderCompanyLedger('/company-ledger?month=2026-10');

    await waitFor(() => {
      expect(screen.getByText('รับเงินโอนงบเดือนตุลาคม')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /พิมพ์เอกสาร/ }));

    const sheet = screen.getByRole('article', { name: 'ใบสรุปรายรับ-รายจ่ายประจำเดือน' });
    expect(
      within(sheet).getByRole('heading', { name: /สมุดรายรับ-รายจ่ายประจำเดือน · ตุลาคม 2569/ }),
    ).toBeInTheDocument();
    expect(within(sheet).getByText('รับเงินโอนงบเดือนตุลาคม')).toBeInTheDocument();
    expect(within(sheet).getByText('จ่ายค่าน้ำมันคลัง')).toBeInTheDocument();
    expect(within(sheet).getByText('ค่าอาหารทีมงาน')).toBeInTheDocument();
    expect(within(sheet).getByText('ค่าแรงคนงานรายวัน ต.ค.')).toBeInTheDocument();
    expect(within(sheet).queryByText('ซื้อสายไฟค้างจ่ายคืน')).not.toBeInTheDocument();
    expect(within(sheet).queryByLabelText('สรุปยอดพิมพ์รายรับ-รายจ่าย')).not.toBeInTheDocument();
    expect(within(sheet).getByRole('table').querySelector('tfoot')?.textContent).toMatch(
      /1,000,000.*900,000.*100,000 บาท/,
    );

    // Switch orientation to A4 landscape
    await user.click(screen.getByRole('button', { name: 'แนวนอน (A4)' }));
    expect(
      document.querySelector('style[data-company-ledger-print-page-size="landscape"]'),
    ).not.toBeNull();

    // Filter to expenses only inside print preview
    await user.click(screen.getByRole('button', { name: 'รายจ่าย (3)' }));
    expect(within(sheet).queryByText('รับเงินโอนงบเดือนตุลาคม')).not.toBeInTheDocument();
    expect(within(sheet).getByText('จ่ายค่าน้ำมันคลัง')).toBeInTheDocument();

    // Trigger browser print / Save PDF
    await user.click(screen.getByRole('button', { name: /สั่งพิมพ์ \/ บันทึก PDF/ }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Return to normal management view
    await user.click(screen.getByRole('button', { name: /กลับหน้ารายรับ-รายจ่าย/ }));
    expect(
      screen.queryByRole('article', { name: 'ใบสรุปรายรับ-รายจ่ายประจำเดือน' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /พิมพ์เอกสาร/ })).toBeInTheDocument();

    printSpy.mockRestore();
  });

  it('hides opening balance from print sheet, removes คงเหลือ table column, and summarizes closing balance (including opening) at the bottom', async () => {
    const user = userEvent.setup();
    closingsDb = [
      {
        monthKey: '2026-10',
        openingOverride: 250000,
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

    renderCompanyLedger('/company-ledger?month=2026-10');

    await waitFor(() => {
      expect(screen.getByText('รับเงินโอนงบเดือนตุลาคม')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /พิมพ์เอกสาร/ }));

    const sheet = screen.getByRole('article', { name: 'ใบสรุปรายรับ-รายจ่ายประจำเดือน' });

    // Top summary strip and opening balance (250,000) must NOT appear on print sheet
    expect(within(sheet).queryByLabelText('สรุปยอดพิมพ์รายรับ-รายจ่าย')).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/ยอดยกมา/)).not.toBeInTheDocument();
    expect(within(sheet).queryByText('250,000')).not.toBeInTheDocument();

    // Table must have 6 columns and NO ช่องทาง or คงเหลือ column headers
    const table = within(sheet).getByRole('table');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers).toHaveLength(6);
    expect(headers.map((h) => h.textContent?.trim())).not.toContain('ช่องทาง');
    expect(headers.map((h) => h.textContent?.trim())).not.toContain('คงเหลือ');

    // Footer summarizes income/expense totals and puts closing balance (350,000 บาท) at the bottom
    const tfoot = table.querySelector('tfoot');
    expect(tfoot).not.toBeNull();
    expect(tfoot?.textContent).toContain('1,000,000');
    expect(tfoot?.textContent).toContain('900,000');
    expect(tfoot?.textContent).toContain('350,000 บาท');

    // Bottom excluded-advances note and signature block must not appear on print sheet
    expect(within(sheet).queryByText(/หมายเหตุ: ไม่รวมรายการสำรองจ่าย/)).not.toBeInTheDocument();
    expect(within(sheet).queryByText('ผู้จัดทำบัญชีรายรับ-รายจ่าย')).not.toBeInTheDocument();
    expect(within(sheet).queryByText('ผู้ตรวจสอบ / อนุมัติ')).not.toBeInTheDocument();
  });

  it('preserves chosen A4 landscape orientation when switching months inside print preview', async () => {
    const user = userEvent.setup();
    closingsDb = [
      {
        monthKey: '2026-10',
        openingOverride: null,
        actualCashBalance: 100000,
        closedAt: '2026-10-31T23:00:00Z',
        closedBy: 'คุณกบ',
        closedOpeningBalance: 0,
        closedIncome: 1000000,
        closedExpense: 900000,
        closedClosingBalance: 100000,
        notes: '',
      },
    ];

    renderCompanyLedger('/company-ledger?month=2026-10');

    await waitFor(() => {
      expect(screen.getByText('รับเงินโอนงบเดือนตุลาคม')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /พิมพ์เอกสาร/ }));
    await user.click(screen.getByRole('button', { name: 'แนวนอน (A4)' }));
    expect(
      document.querySelector('style[data-company-ledger-print-page-size="landscape"]'),
    ).not.toBeNull();

    await user.selectOptions(screen.getByLabelText('เลือกเดือนที่ต้องการพิมพ์'), '2026-11');

    const sheet = screen.getByRole('article', { name: 'ใบสรุปรายรับ-รายจ่ายประจำเดือน' });
    expect(
      within(sheet).getByRole('heading', { name: /สมุดรายรับ-รายจ่ายประจำเดือน · พฤศจิกายน 2569/ }),
    ).toBeInTheDocument();
    expect(
      document.querySelector('style[data-company-ledger-print-page-size="landscape"]'),
    ).not.toBeNull();
  });
});

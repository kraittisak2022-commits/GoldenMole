import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaCompanyLedgerClosing } from '../lib/companyLedger';
import type { PayrollChannelSplit } from '../lib/payrollLedger';
import type {
  FaCategory,
  FaLedgerEntry,
  FaReimbPayer,
  FaReimbursement,
  FaWalletTransfer,
  PaymentChannel,
} from '../types';
import WalletPage from './WalletPage';

const listLedgerEntries = vi.fn();
const deleteLedgerEntry = vi.fn();
const updateLedgerEntryPaymentChannel = vi.fn();
const updateSalaryAdvancePaymentChannel = vi.fn();
const listPayrollLedgerWithChannelSplits = vi.fn();
const listExcavatorLedgerEntries = vi.fn();
const listCategories = vi.fn();
const listReimbursements = vi.fn();
const listPayers = vi.fn();
const listCompanyLedgerClosings = vi.fn();
const saveWalletOpeningSplit = vi.fn();
const listWalletTransfers = vi.fn();
const saveWalletTransfer = vi.fn();
const deleteWalletTransfer = vi.fn();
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
  deleteLedgerEntry: (...args: unknown[]) => deleteLedgerEntry(...args),
  updateLedgerEntryPaymentChannel: (...args: unknown[]) =>
    updateLedgerEntryPaymentChannel(...args),
}));

vi.mock('../data/payrollLedger', () => ({
  listPayrollLedgerWithChannelSplits: (...args: unknown[]) =>
    listPayrollLedgerWithChannelSplits(...args),
}));

vi.mock('../data/excavatorLedger', () => ({
  listExcavatorLedgerEntries: (...args: unknown[]) => listExcavatorLedgerEntries(...args),
}));

vi.mock('../data/categories', () => ({
  listCategories: (...args: unknown[]) => listCategories(...args),
}));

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
  saveWalletOpeningSplit: (...args: unknown[]) => saveWalletOpeningSplit(...args),
}));

vi.mock('../data/walletTransfers', () => ({
  listWalletTransfers: (...args: unknown[]) => listWalletTransfers(...args),
  saveWalletTransfer: (...args: unknown[]) => saveWalletTransfer(...args),
  deleteWalletTransfer: (...args: unknown[]) => deleteWalletTransfer(...args),
}));

vi.mock('../data/auditLogs', () => ({
  recordAuditLog: (...args: unknown[]) => recordAuditLog(...args),
}));

function renderWallet(initialPath = '/wallet?month=2026-12') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/wallet" element={<WalletPage />} />
        <Route path="/company-ledger" element={<div>หน้ารายรับ-รายจ่าย</div>} />
        <Route path="/payroll" element={<div>หน้าเงินเดือน</div>} />
        <Route path="/reimbursements" element={<div>หน้าเบิกสำรองจ่าย</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('WalletPage', () => {
  let ledgerDb: FaLedgerEntry[];
  let payrollEntriesDb: FaLedgerEntry[];
  let payrollSplitsDb: Map<string, PayrollChannelSplit>;
  let excavatorDb: FaLedgerEntry[];
  let categoriesDb: FaCategory[];
  let reimbursementsDb: FaReimbursement[];
  let payersDb: FaReimbPayer[];
  let closingsDb: FaCompanyLedgerClosing[];
  let transfersDb: FaWalletTransfer[];

  beforeEach(() => {
    categoriesDb = [
      { id: 'cat-income', name: 'รับโอนจากบริษัท', kind: 'income', archived: false, sortOrder: 1 },
      { id: 'cat-food', name: 'ค่าอาหาร', kind: 'expense', archived: false, sortOrder: 2 },
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 3 },
    ];
    payersDb = [{ id: 'payer-1', name: 'พี่เก๋', shareToken: 'tok-1', inactive: false }];
    reimbursementsDb = [
      {
        id: 'reimb-cash-1',
        date: '2026-12-08',
        payerId: 'payer-1',
        payerName: 'พี่เก๋',
        description: 'ค่ากับข้าว (จ่ายคืนสด)',
        quantity: 1,
        amount: 5000,
        status: 'approved',
        ledgerEntryId: 'led-reimb-cash',
        repaidAt: '2026-12-08T10:00:00Z',
        repaymentProofUrl: 'cash',
      },
    ];
    ledgerDb = [
      {
        id: 'led-inc-1',
        date: '2026-12-01',
        description: 'รับเงินโอนเข้าบัญชีเดือน ธ.ค.',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 200000,
        source: 'manual',
      },
      {
        id: 'led-food-1',
        date: '2026-12-05',
        description: 'ซื้อวัสดุหน้างาน',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 20000,
        source: 'manual',
      },
      {
        id: 'led-reimb-cash',
        date: '2026-12-08',
        description: 'ค่ากับข้าว (จ่ายคืนสด)',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 5000,
        source: 'reimbursement',
        sourceId: 'reimb-cash-1',
      },
    ];
    payrollEntriesDb = [
      {
        id: 'payroll-live-2026-12-1-15',
        date: '2026-12-16',
        description: 'ค่าแรงรายวัน งวดที่ 1',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 5,
        amount: 40000,
        source: 'payroll',
        sourceId: 'payroll-live:2026-12:1-15',
      },
    ];
    payrollSplitsDb = new Map([
      [
        'payroll-live-2026-12-1-15',
        { cashAmount: 15000, bankAmount: 25000, cashCount: 2, bankCount: 3 },
      ],
    ]);
    excavatorDb = [];
    closingsDb = [];
    transfersDb = [
      {
        id: 'wtr-1',
        transferDate: '2026-12-03',
        direction: 'bank_to_cash',
        amount: 50000,
        description: 'เบิกเงินสดสำรองหน้างาน',
        note: '',
      },
    ];

    listLedgerEntries.mockImplementation(async () => [...ledgerDb]);
    deleteLedgerEntry.mockClear();
    deleteLedgerEntry.mockImplementation(async (id: string) => {
      ledgerDb = ledgerDb.filter((e) => e.id !== id);
    });
    updateLedgerEntryPaymentChannel.mockImplementation(
      async (id: string, ch: PaymentChannel) => {
        ledgerDb = ledgerDb.map((e) => (e.id === id ? { ...e, paymentChannel: ch } : e));
      },
    );
    listPayrollLedgerWithChannelSplits.mockClear();
    listPayrollLedgerWithChannelSplits.mockImplementation(async () => ({
      entries: [...payrollEntriesDb],
      channelSplits: new Map(payrollSplitsDb),
    }));
    listExcavatorLedgerEntries.mockImplementation(async () => [...excavatorDb]);
    listCategories.mockImplementation(async () => [...categoriesDb]);
    listReimbursements.mockImplementation(async () => [...reimbursementsDb]);
    listPayers.mockImplementation(async () => [...payersDb]);
    listCompanyLedgerClosings.mockImplementation(async () => [...closingsDb]);
    listWalletTransfers.mockImplementation(async () => [...transfersDb]);
    recordAuditLog.mockResolvedValue(undefined);

    saveWalletTransfer.mockImplementation(async (input) => {
      const saved: FaWalletTransfer = {
        id: input.id || `wtr-new-${transfersDb.length + 1}`,
        transferDate: input.transferDate,
        direction: input.direction,
        amount: input.amount,
        description:
          input.description ||
          (input.direction === 'bank_to_cash' ? 'เบิก/ถอนเป็นเงินสด' : 'ฝากเงินสดเข้าธนาคาร'),
        note: input.note || '',
        createdBy: input.createdBy || null,
      };
      if (input.id && transfersDb.some((t) => t.id === input.id)) {
        transfersDb = transfersDb.map((t) => (t.id === input.id ? saved : t));
      } else {
        transfersDb = [...transfersDb, saved];
      }
      return saved;
    });

    deleteWalletTransfer.mockImplementation(async (id: string) => {
      transfersDb = transfersDb.filter((t) => t.id !== id);
    });

    saveWalletOpeningSplit.mockImplementation(async (input) => {
      const prev = closingsDb.find((c) => c.monthKey === input.monthKey);
      const saved: FaCompanyLedgerClosing = {
        monthKey: input.monthKey,
        openingOverride:
          input.openingOverride !== undefined
            ? input.openingOverride
            : (prev?.openingOverride ?? null),
        openingCashBalance: input.openingCashBalance,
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
  });

  it('displays exact Cash, Bank, Total balances, liquidity ratio, trend chart, 1-click channel switch, and Pro transfer simulator', async () => {
    const user = userEvent.setup();
    renderWallet('/wallet?month=2026-12');

    await waitFor(() => {
      expect(screen.getAllByText('รับเงินโอนเข้าบัญชีเดือน ธ.ค.').length).toBeGreaterThanOrEqual(1);
    });

    expect(listPayrollLedgerWithChannelSplits).toHaveBeenCalledWith({
      paidOnly: true,
      excludeDirectPaid: true,
      deductAdvances: true,
      includeAdvances: true,
      includeDrivers: true,
      combineMonthly: true,
      dateMode: 'payment_date',
    });

    // Initial calculation:
    // Cash: +50,000 (withdraw) - 5,000 (cash reimb) - 15,000 (cash payroll) = 30,000 (22%)
    // Bank: +200,000 (inc) - 50,000 (withdraw) - 20,000 (manual bank) - 25,000 (bank payroll) = 105,000 (78%)
    // Total: 30,000 + 105,000 = 135,000 (matches 200,000 - 65,000 company ledger!)
    expect(screen.getByLabelText('เงินสดคงเหลือ')).toHaveTextContent('30,000');
    expect(screen.getByLabelText('เงินในบัญชีธนาคารคงเหลือ')).toHaveTextContent('105,000');
    expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('135,000');
    expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('22%');
    expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('78%');
    expect(screen.getByLabelText('แนวโน้มเงินสดและบัญชีธนาคารรายเดือน')).toBeInTheDocument();

    // 1-click segmented switch for "ซื้อวัสดุหน้างาน" (20,000) from bank -> cash
    const channelGroup = screen.getAllByRole('group', { name: 'ช่องทางของ ซื้อวัสดุหน้างาน' })[0];
    await user.click(within(channelGroup).getByRole('button', { name: 'เงินสด' }));

    await waitFor(() => {
      expect(updateLedgerEntryPaymentChannel).toHaveBeenCalledWith('led-food-1', 'cash');
      // Cash drops by 20,000 -> 10,000; Bank rises by 20,000 -> 125,000; Total stays 135,000!
      expect(screen.getByLabelText('เงินสดคงเหลือ')).toHaveTextContent('10,000');
      expect(screen.getByLabelText('เงินในบัญชีธนาคารคงเหลือ')).toHaveTextContent('125,000');
      expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('135,000');
    });

    // Record another withdrawal (bank -> cash) using quick-amount chip 20,000 and verify live simulator
    await user.click(screen.getByRole('button', { name: 'เบิก/ถอนเป็นเงินสด' }));
    const dialog = screen.getByRole('dialog', { name: 'เบิก / ถอนเงินสดจากบัญชีธนาคาร' });
    await user.click(within(dialog).getByRole('button', { name: '20,000' }));

    const simulator = within(dialog).getByLabelText('จำลองยอดคงเหลือหลังโอนย้าย');
    expect(simulator).toHaveTextContent('125,000 → 105,000');
    expect(simulator).toHaveTextContent('10,000 → 30,000');

    await user.type(within(dialog).getByLabelText('รายละเอียด'), 'ถอนเงินสดเพิ่มงวดปลายเดือน');
    await user.click(within(dialog).getByRole('button', { name: 'บันทึกรายการ' }));

    await waitFor(() => {
      expect(saveWalletTransfer).toHaveBeenCalledWith(
        expect.objectContaining({
          direction: 'bank_to_cash',
          amount: 20000,
          description: 'ถอนเงินสดเพิ่มงวดปลายเดือน',
        }),
      );
      // Cash: 10,000 + 20,000 = 30,000; Bank: 125,000 - 20,000 = 105,000; Total stays 135,000!
      expect(screen.getByLabelText('เงินสดคงเหลือ')).toHaveTextContent('30,000');
      expect(screen.getByLabelText('เงินในบัญชีธนาคารคงเหลือ')).toHaveTextContent('105,000');
      expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('135,000');
    });

    // Record deposit (cash -> bank) of 5,000
    await user.click(screen.getByRole('button', { name: 'ฝากเข้าธนาคาร' }));
    const depDialog = screen.getByRole('dialog', { name: 'ฝากเงินสดเข้าบัญชีธนาคาร' });
    await user.click(within(depDialog).getByRole('button', { name: '5,000' }));
    await user.click(within(depDialog).getByRole('button', { name: 'บันทึกรายการ' }));

    await waitFor(() => {
      // Cash: 30,000 - 5,000 = 25,000; Bank: 105,000 + 5,000 = 110,000; Total stays 135,000!
      expect(screen.getByLabelText('เงินสดคงเหลือ')).toHaveTextContent('25,000');
      expect(screen.getByLabelText('เงินในบัญชีธนาคารคงเหลือ')).toHaveTextContent('110,000');
      expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('135,000');
    });
  });

  it('supports setting opening cash and bank split in the opening modal', async () => {
    const user = userEvent.setup();
    renderWallet('/wallet?month=2026-12');

    await waitFor(() => {
      expect(screen.getAllByText('รับเงินโอนเข้าบัญชีเดือน ธ.ค.').length).toBeGreaterThanOrEqual(1);
    });

    expect(listPayrollLedgerWithChannelSplits).toHaveBeenCalledWith({
      paidOnly: true,
      excludeDirectPaid: true,
      deductAdvances: true,
      includeAdvances: true,
      includeDrivers: true,
      combineMonthly: true,
      dateMode: 'payment_date',
    });

    await user.click(screen.getAllByRole('button', { name: 'ตั้งยอดยกมา' })[0]);
    const modal = screen.getByRole('dialog', { name: /ตั้งยอดยกมาเริ่มต้น/ });
    const cashInput = within(modal).getByLabelText('เงินสดยกมา (บาท)');
    const bankInput = within(modal).getByLabelText('เงินในบัญชีธนาคารยกมา (บาท)');

    await user.clear(cashInput);
    await user.type(cashInput, '10000');
    await user.clear(bankInput);
    await user.type(bankInput, '40000');
    await user.click(within(modal).getByRole('button', { name: 'บันทึกยอดยกมา' }));

    await waitFor(() => {
      expect(saveWalletOpeningSplit).toHaveBeenCalledWith(
        expect.objectContaining({
          monthKey: '2026-12',
          openingCashBalance: 10000,
          openingOverride: 50000,
        }),
      );
      // Cash: 30,000 + 10,000 = 40,000; Bank: 105,000 + 40,000 = 145,000; Total: 185,000
      expect(screen.getByLabelText('เงินสดคงเหลือ')).toHaveTextContent('40,000');
      expect(screen.getByLabelText('เงินในบัญชีธนาคารคงเหลือ')).toHaveTextContent('145,000');
      expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('185,000');
    });
  });

  it('opens detailed breakdown modal when clicking Cash, Bank, or Total cards, allows switching tabs, and applies table filter', async () => {
    const user = userEvent.setup();
    renderWallet('/wallet?month=2026-12');

    await waitFor(() => {
      expect(screen.getAllByText('รับเงินโอนเข้าบัญชีเดือน ธ.ค.').length).toBeGreaterThanOrEqual(1);
    });

    expect(listPayrollLedgerWithChannelSplits).toHaveBeenCalledWith({
      paidOnly: true,
      excludeDirectPaid: true,
      deductAdvances: true,
      includeAdvances: true,
      includeDrivers: true,
      combineMonthly: true,
      dateMode: 'payment_date',
    });

    // 1. Click Cash card -> opens Cash detail modal with waterfall equation & cash transactions
    await user.click(screen.getByLabelText('เงินสดคงเหลือ'));
    const cashDialog = screen.getByRole('dialog', { name: /รายละเอียดเงินสดคงเหลือ/ });
    expect(within(cashDialog).getByLabelText('สมการที่มาของยอดคงเหลือ')).toHaveTextContent(
      '30,000 บาท',
    );
    expect(within(cashDialog).getByText('เบิกเงินสดสำรองหน้างาน')).toBeInTheDocument();
    expect(within(cashDialog).getByText('ค่ากับข้าว (จ่ายคืนสด)')).toBeInTheDocument();

    // 2. Switch inside modal to Bank tab -> shows Bank waterfall & bank transactions
    await user.click(within(cashDialog).getByRole('tab', { name: 'บัญชีธนาคาร' }));
    const bankDialog = screen.getByRole('dialog', { name: /รายละเอียดเงินในบัญชีธนาคารคงเหลือ/ });
    expect(within(bankDialog).getByLabelText('สมการที่มาของยอดคงเหลือ')).toHaveTextContent(
      '105,000 บาท',
    );
    expect(within(bankDialog).getByText('รับเงินโอนเข้าบัญชีเดือน ธ.ค.')).toBeInTheDocument();

    // 3. Switch to Total tab -> shows Reconciliation Matrix (Cash + Bank = Total)
    await user.click(within(bankDialog).getByRole('tab', { name: 'ยอดรวมทั้งหมด' }));
    const totalDialog = screen.getByRole('dialog', { name: /รายละเอียดและกระทบยอดรวมทั้งหมด/ });
    expect(
      within(totalDialog).getByLabelText('ตารางกระทบยอดรวมเงินสดและธนาคาร'),
    ).toHaveTextContent('135,000');
    expect(within(totalDialog).getByText('ตรงกับรายรับ-รายจ่าย 100%')).toBeInTheDocument();

    // 4. Switch back to Cash and click "กรองตารางเฉพาะเงินสด" -> closes modal and filters main table to cash
    await user.click(within(totalDialog).getByRole('tab', { name: 'เงินสดคงเหลือ' }));
    await user.click(
      within(screen.getByRole('dialog', { name: /รายละเอียดเงินสดคงเหลือ/ })).getByRole('button', {
        name: 'กรองตารางเฉพาะเงินสด',
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const filterGroup = screen.getByRole('group', { name: 'กรองตามช่องทางเงิน' });
      expect(within(filterGroup).getByRole('button', { name: /เงินสด/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
  });

  it('starts counting from December 2569 (2026-12), hides Sep–Nov 2569 from comparison table, chart, and selector, and clamps older URL months', async () => {
    ledgerDb = [
      {
        id: 'sep-exp',
        date: '2026-09-15',
        description: 'จ่ายเงินสดเดือนกันยายน',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 5000,
        paymentChannel: 'cash',
        source: 'manual',
      },
      {
        id: 'oct-exp',
        date: '2026-10-10',
        description: 'จ่ายเงินสดเดือนตุลาคม',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 121975,
        paymentChannel: 'cash',
        source: 'manual',
      },
      {
        id: 'nov-exp',
        date: '2026-11-20',
        description: 'จ่ายเงินสดเดือนพฤศจิกายน',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 190250,
        paymentChannel: 'cash',
        source: 'manual',
      },
      ...ledgerDb,
    ];

    // Even when navigating with ?month=2026-10, WalletPage clamps to 2026-12
    renderWallet('/wallet?month=2026-10');

    await waitFor(() => {
      expect(screen.getAllByText('รับเงินโอนเข้าบัญชีเดือน ธ.ค.').length).toBeGreaterThanOrEqual(1);
    });

    const monthSelect = screen.getByLabelText('เลือกเดือนเป๋าตัง') as HTMLSelectElement;
    expect(monthSelect.value).toBe('2026-12');
    const optionValues = Array.from(monthSelect.options).map((o) => o.value);
    expect(optionValues).not.toContain('2026-09');
    expect(optionValues).not.toContain('2026-10');
    expect(optionValues).not.toContain('2026-11');
    expect(optionValues).toContain('2026-12');

    // Previous month button is disabled at starting month 2026-12
    expect(screen.getByRole('button', { name: 'เดือนก่อนหน้า' })).toBeDisabled();

    // Comparison table starts at ธันวาคม 2569 (no กันยายน / ตุลาคม / พฤศจิกายน 2569)
    const comparisonHeading = screen.getByRole('heading', { name: 'สรุปเป๋าตังเปรียบเทียบรายเดือน' });
    const comparisonCard = comparisonHeading.closest('div')?.parentElement as HTMLElement;
    expect(within(comparisonCard).queryByText('กันยายน 2569')).not.toBeInTheDocument();
    expect(within(comparisonCard).queryByText('ตุลาคม 2569')).not.toBeInTheDocument();
    expect(within(comparisonCard).queryByText('พฤศจิกายน 2569')).not.toBeInTheDocument();
    expect(within(comparisonCard).getByText('ธันวาคม 2569')).toBeInTheDocument();

    // Chart also omits pre-start months
    const chart = screen.getByLabelText('แนวโน้มเงินสดและบัญชีธนาคารรายเดือน');
    expect(within(chart).queryByText('ก.ย. 69')).not.toBeInTheDocument();
    expect(within(chart).queryByText('ต.ค. 69')).not.toBeInTheDocument();
    expect(within(chart).queryByText('พ.ย. 69')).not.toBeInTheDocument();
    expect(within(chart).getByText('ธ.ค. 69')).toBeInTheDocument();

    // Cash balance in 2026-12 is 30,000 (cleanly counted from 2026-12, zero negative carryover from Sep–Nov)
    expect(screen.getByLabelText('เงินสดคงเหลือ')).toHaveTextContent('30,000');
  });

  it('allows deleting a manual ledger entry directly from WalletPage, recalculates balances, and hides delete on derived/reimbursed or closed-month rows', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    renderWallet('/wallet?month=2026-12');

    await waitFor(() => {
      expect(screen.getAllByText('ซื้อวัสดุหน้างาน').length).toBeGreaterThanOrEqual(1);
    });

    // Derived payroll and repaid reimbursement rows must NOT show delete buttons
    expect(screen.queryByRole('button', { name: 'ลบรายการ ค่าแรงรายวัน งวดที่ 1' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'ลบรายการ ค่ากับข้าว (จ่ายคืนสด)' }),
    ).not.toBeInTheDocument();

    // Delete manual bank expense "ซื้อวัสดุหน้างาน" (20,000)
    const deleteBtns = screen.getAllByRole('button', { name: 'ลบรายการ ซื้อวัสดุหน้างาน' });
    expect(deleteBtns.length).toBeGreaterThanOrEqual(1);
    await user.click(deleteBtns[0]);

    await waitFor(() => {
      expect(deleteLedgerEntry).toHaveBeenCalledWith('led-food-1');
      expect(recordAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          module: 'ledger',
          operation: 'delete',
          entityId: 'led-food-1',
        }),
      );
      expect(screen.queryByText('ซื้อวัสดุหน้างาน')).not.toBeInTheDocument();
      // Bank increases by 20,000 (105,000 -> 125,000) and Total increases (135,000 -> 155,000)
      expect(screen.getByLabelText('เงินในบัญชีธนาคารคงเหลือ')).toHaveTextContent('125,000');
      expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('155,000');
    });

    confirmSpy.mockRestore();
  });

  it('hides delete button for manual ledger entries when the month is closed', async () => {
    closingsDb = [
      {
        monthKey: '2026-12',
        openingOverride: null,
        openingCashBalance: null,
        actualCashBalance: 135000,
        closedAt: '2026-12-31T23:00:00Z',
        closedBy: 'คุณกบ',
        closedOpeningBalance: 0,
        closedIncome: 200000,
        closedExpense: 65000,
        closedClosingBalance: 135000,
        notes: '',
      },
    ];

    renderWallet('/wallet?month=2026-12');

    await waitFor(() => {
      expect(screen.getAllByText('ซื้อวัสดุหน้างาน').length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.queryByRole('button', { name: 'ลบรายการ ซื้อวัสดุหน้างาน' })).not.toBeInTheDocument();
  });

  it('provides แลกเงินโอน button supporting both directions (cash -> bank and bank -> cash) with default exchange descriptions and live balance preview', async () => {
    const user = userEvent.setup();
    renderWallet('/wallet?month=2026-12');

    await waitFor(() => {
      expect(screen.getAllByText('รับเงินโอนเข้าบัญชีเดือน ธ.ค.').length).toBeGreaterThanOrEqual(1);
    });

    // Initial balances: Cash = 30,000, Bank = 105,000, Total = 135,000
    expect(screen.getByLabelText('เงินสดคงเหลือ')).toHaveTextContent('30,000');
    expect(screen.getByLabelText('เงินในบัญชีธนาคารคงเหลือ')).toHaveTextContent('105,000');

    // 1. Open แลกเงินโอน modal -> defaults to จ่ายเงินสด -> รับเงินโอน (cash_to_bank)
    await user.click(screen.getByRole('button', { name: 'แลกเงินโอน' }));
    const dialog1 = screen.getByRole('dialog', { name: 'แลกเงินโอน (เงินสด ⇄ บัญชีธนาคาร)' });
    const dirGroup = within(dialog1).getByRole('group', { name: 'เลือกทิศทางการแลกเงินโอน' });
    expect(within(dirGroup).getByRole('button', { name: /จ่ายเงินสด → รับเงินโอน/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(within(dialog1).getByRole('button', { name: '10,000' }));
    const sim1 = within(dialog1).getByLabelText('จำลองยอดคงเหลือหลังโอนย้าย');
    expect(sim1).toHaveTextContent('105,000 → 115,000');
    expect(sim1).toHaveTextContent('30,000 → 20,000');

    // Save without typing description -> auto-fills exchange label
    await user.click(within(dialog1).getByRole('button', { name: 'บันทึกรายการ' }));

    await waitFor(() => {
      expect(saveWalletTransfer).toHaveBeenCalledWith(
        expect.objectContaining({
          direction: 'cash_to_bank',
          amount: 10000,
          description: 'แลกเงินโอน (จ่ายเงินสด รับเงินโอนเข้าบัญชี)',
        }),
      );
      expect(screen.getByLabelText('เงินสดคงเหลือ')).toHaveTextContent('20,000');
      expect(screen.getByLabelText('เงินในบัญชีธนาคารคงเหลือ')).toHaveTextContent('115,000');
      expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('135,000');
    });

    // 2. Open แลกเงินโอน again and switch direction to โอนออก -> รับเงินสด (bank_to_cash)
    await user.click(screen.getByRole('button', { name: 'แลกเงินโอน' }));
    const dialog2 = screen.getByRole('dialog', { name: 'แลกเงินโอน (เงินสด ⇄ บัญชีธนาคาร)' });
    await user.click(within(dialog2).getByRole('button', { name: /โอนออก → รับเงินสด/ }));
    await user.click(within(dialog2).getByRole('button', { name: '5,000' }));

    const sim2 = within(dialog2).getByLabelText('จำลองยอดคงเหลือหลังโอนย้าย');
    expect(sim2).toHaveTextContent('115,000 → 110,000');
    expect(sim2).toHaveTextContent('20,000 → 25,000');

    await user.click(within(dialog2).getByRole('button', { name: 'บันทึกรายการ' }));

    await waitFor(() => {
      expect(saveWalletTransfer).toHaveBeenLastCalledWith(
        expect.objectContaining({
          direction: 'bank_to_cash',
          amount: 5000,
          description: 'แลกเงินโอน (โอนจากบัญชี รับเงินสด)',
        }),
      );
      expect(screen.getByLabelText('เงินสดคงเหลือ')).toHaveTextContent('25,000');
      expect(screen.getByLabelText('เงินในบัญชีธนาคารคงเหลือ')).toHaveTextContent('110,000');
      expect(screen.getByLabelText('ยอดรวมเงินทั้งหมดที่เหลืออยู่')).toHaveTextContent('135,000');
    });
  });
});

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeFleetLogMeta } from '../lib/fleetMeta';
import { encodeFuelMeta } from '../lib/fuelMeta';
import type { PartnerBMonthConfig } from '../lib/partnerBReport';
import { serializeDailyPeriodMeta, serializeMonthlyPeriodMeta } from '../lib/payrollMeta';
import PartnerBReportPage from './PartnerBReportPage';

const listLedgerEntries = vi.fn();
const listCategories = vi.fn();
const listEmployees = vi.fn();
const listWorkLogs = vi.fn();
const listAllWorkPeriodSummaries = vi.fn();
const listSalaryAdvances = vi.fn();
const listFleetAssets = vi.fn();
const listFleetLogs = vi.fn();
const listPayers = vi.fn();
const listReimbursements = vi.fn();
const syncAccruedPayerReimbursements = vi.fn();
const syncGoldenMolePayrollMonth = vi.fn();
const syncGoldenMoleFleetMonth = vi.fn();
const syncGoldenMoleFuelPurchasesMonth = vi.fn();
const listEmployeeSalaryReviews = vi.fn();
const getPartnerBMonthConfig = vi.fn();
const savePartnerBMonthConfig = vi.fn();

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
}));
vi.mock('../data/categories', async () => {
  const actual = await vi.importActual<typeof import('../data/categories')>('../data/categories');
  return {
    ...actual,
    listCategories: (...args: unknown[]) => listCategories(...args),
  };
});
vi.mock('../data/employees', () => ({
  listEmployees: (...args: unknown[]) => listEmployees(...args),
}));
vi.mock('../data/workLogs', () => ({
  listWorkLogs: (...args: unknown[]) => listWorkLogs(...args),
}));
vi.mock('../data/workPeriodSummaries', () => ({
  listAllWorkPeriodSummaries: (...args: unknown[]) => listAllWorkPeriodSummaries(...args),
}));
vi.mock('../data/salaryAdvances', () => ({
  listSalaryAdvances: (...args: unknown[]) => listSalaryAdvances(...args),
}));
vi.mock('../data/fleetAssets', () => ({
  listFleetAssets: (...args: unknown[]) => listFleetAssets(...args),
}));
vi.mock('../data/fleetLogs', () => ({
  listFleetLogs: (...args: unknown[]) => listFleetLogs(...args),
}));
vi.mock('../data/payers', () => ({
  listPayers: (...args: unknown[]) => listPayers(...args),
}));
vi.mock('../data/reimbursements', () => ({
  listReimbursements: (...args: unknown[]) => listReimbursements(...args),
  syncAccruedPayerReimbursements: (...args: unknown[]) => syncAccruedPayerReimbursements(...args),
}));
vi.mock('../data/goldenMolePayroll', () => ({
  syncGoldenMolePayrollMonth: (...args: unknown[]) => syncGoldenMolePayrollMonth(...args),
}));
vi.mock('../data/goldenMoleFleet', () => ({
  syncGoldenMoleFleetMonth: (...args: unknown[]) => syncGoldenMoleFleetMonth(...args),
}));
vi.mock('../data/goldenMoleFuel', () => ({
  syncGoldenMoleFuelPurchasesMonth: (...args: unknown[]) =>
    syncGoldenMoleFuelPurchasesMonth(...args),
}));
vi.mock('../data/salaryReviews', () => ({
  listEmployeeSalaryReviews: (...args: unknown[]) => listEmployeeSalaryReviews(...args),
}));
vi.mock('../data/partnerBReport', () => ({
  getPartnerBMonthConfig: (...args: unknown[]) => getPartnerBMonthConfig(...args),
  savePartnerBMonthConfig: (...args: unknown[]) => savePartnerBMonthConfig(...args),
}));
vi.mock('../data/auditLogs', () => ({
  recordAuditLog: vi.fn().mockResolvedValue(undefined),
}));

describe('PartnerBReportPage workspace & printable report', () => {
  let configDb: PartnerBMonthConfig;

  beforeEach(() => {
    configDb = { itemOverrides: {}, customItems: [] };
    listCategories.mockResolvedValue([
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', sortOrder: 1, archived: false },
      { id: 'cat-excavator-cost', name: 'ต้นทุนรถขุด', kind: 'expense', sortOrder: 2, archived: false },
      { id: 'cat-fuel', name: 'ค่าน้ำมัน', kind: 'expense', systemKey: 'fuel', sortOrder: 3, archived: false },
      { id: 'cat-parts', name: 'ค่าอะไหล่', kind: 'expense', sortOrder: 4, archived: false },
    ]);
    listEmployees.mockResolvedValue([
      { id: 'emp-ab', name: 'พี่เยม', type: 'monthly', basePay: 30000, inactive: false },
      { id: 'emp-a', name: 'น้องไอวี่', type: 'monthly', basePay: 18000, inactive: false },
    ]);
    listWorkLogs.mockResolvedValue([]);
    listAllWorkPeriodSummaries.mockResolvedValue([
      {
        id: 'ps-ab',
        periodKey: '2026-12:monthly',
        employeeId: 'emp-ab',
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
        id: 'ps-a',
        periodKey: '2026-12:monthly',
        employeeId: 'emp-a',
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
    ]);
    listSalaryAdvances.mockResolvedValue([]);
    listEmployeeSalaryReviews.mockResolvedValue([]);
    syncGoldenMolePayrollMonth.mockReset();
    syncGoldenMoleFleetMonth.mockReset();
    syncGoldenMoleFuelPurchasesMonth.mockReset();
    syncGoldenMolePayrollMonth.mockResolvedValue({ synced: true });
    syncGoldenMoleFleetMonth.mockResolvedValue({ synced: true });
    syncGoldenMoleFuelPurchasesMonth.mockResolvedValue({ synced: true });
    listFleetAssets.mockResolvedValue([
      { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
    ]);
    listFleetLogs.mockResolvedValue([
      {
        id: 'fl-1',
        workDate: '2026-12-02',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'ลุงสมจิตร',
          driverWage: 1400,
          paidBy: 'AB',
          paid: false,
        }),
        workDays: 2,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 7600,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
    ]);
    listLedgerEntries.mockResolvedValue([
      {
        id: 'led-fuel-ab',
        date: '2026-12-02',
        description: 'น้ำมันดีเซล ปตท.',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 100,
        amount: 3000,
        paidBy: 'AB',
        source: 'manual',
        sourceId: encodeFuelMeta({ liters: 100, vendor: 'ปตท.', fuelType: 'ดีเซล B7' }),
      },
      {
        id: 'led-part-ab',
        date: '2026-12-03',
        description: 'สายไฮดรอลิค',
        categoryId: 'cat-parts',
        entryType: 'expense',
        quantity: 1,
        amount: 2000,
        paidBy: 'AB',
        source: 'manual',
      },
      {
        id: 'led-private-a',
        date: '2026-12-03',
        description: 'รายจ่ายส่วนตัว A ห้ามแสดง',
        categoryId: 'cat-parts',
        entryType: 'expense',
        quantity: 1,
        amount: 9999,
        paidBy: 'A',
        source: 'manual',
      },
    ]);
    listPayers.mockResolvedValue([]);
    listReimbursements.mockResolvedValue([]);
    syncAccruedPayerReimbursements.mockResolvedValue({
      syncedCount: 0,
      createdLedgerEntries: [],
      updatedReimbursements: [],
    });
    getPartnerBMonthConfig.mockImplementation(async () => configDb);
    savePartnerBMonthConfig.mockImplementation(async ({ config }: { config: PartnerBMonthConfig }) => {
      configDb = config;
      return config;
    });
  });

  it('switches across หมวดหมู่ · คนงาน · รถ · น้ำมัน · พิมพ์รายงาน PDF tabs, allows editing amounts for profit, and hides internal cost on Party B preview/print sheet', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-12']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    // Wait for page data to load on default แดชบอร์ดสรุป tab: 30,000 + 9,000 + 3,000 + 2,000 = 44,000.00
    const dashboard = await screen.findByRole('region', { name: 'แดชบอร์ดสรุปค่าใช้จ่ายร่วม' });
    const summaryTable = within(dashboard).getByRole('table', { name: 'ตารางสรุปหัวข้อการประชุม' });
    expect(within(summaryTable).getByText('44,000.00')).toBeInTheDocument();
    expect(screen.queryByText('รายจ่ายส่วนตัว A ห้ามแสดง')).not.toBeInTheDocument();

    // Switch to หมวดหมู่รายจ่าย -> shows สายไฮดรอลิค (AB), hides private A item
    await user.click(screen.getByRole('tab', { name: /หมวดหมู่รายจ่าย/ }));
    expect(screen.queryByText('รายจ่ายส่วนตัว A ห้ามแสดง')).not.toBeInTheDocument();
    expect(screen.getByText('สายไฮดรอลิค')).toBeInTheDocument();

    // Switch to หน้าคนงาน -> shows พี่เยม (AB), hides น้องไอวี่ (A)
    await user.click(screen.getByRole('tab', { name: /หน้าคนงาน/ }));
    expect(screen.getByText('พี่เยม')).toBeInTheDocument();
    expect(screen.queryByText('น้องไอวี่')).not.toBeInTheDocument();

    // Switch to หน้ารถ -> shows heading รถแมคโคร, รถแมคโครคันที่ 1, and daily fleet work schedule table (no driver/internal model name, no ฝั่ง B (50%) column)
    await user.click(screen.getByRole('tab', { name: /หน้ารถ/ }));
    expect(screen.getByRole('heading', { name: 'รถแมคโคร' })).toBeInTheDocument();
    expect(screen.getAllByText('รถแมคโครคันที่ 1').length).toBeGreaterThanOrEqual(2);
    const fleetSchedule = screen.getByRole('table', { name: 'ตารางบันทึกการทำงานของรถ' });
    expect(within(fleetSchedule).getByText('รถแมคโครคันที่ 1')).toBeInTheDocument();
    expect(screen.queryByText('SK200-8 (น้องโกลเด้น)')).not.toBeInTheDocument();
    expect(screen.queryByText('ลุงสมจิตร')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'คนขับ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'ฝั่ง B (50%)' })).not.toBeInTheDocument();

    // Switch to หน้าน้ำมัน -> edit fuel price/liter from 30 -> 34 on 100L (= 3,400, +400 gross -> +200 profit from B)
    await user.click(screen.getByRole('tab', { name: /หน้าน้ำมัน/ }));
    expect(screen.getByText('น้ำมันดีเซล ปตท.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'แก้ไขยอดรายงาน น้ำมันดีเซล ปตท.' }));

    const modal = screen.getByRole('dialog', { name: 'แก้ไขยอดสำหรับรายงานฝั่ง B' });
    const rateInput = within(modal).getByLabelText(/ราคาต่อหน่วย/);
    await user.clear(rateInput);
    await user.type(rateInput, '34');
    await user.click(within(modal).getByRole('button', { name: 'บันทึกยอดรายงาน' }));

    await waitFor(() => {
      expect(savePartnerBMonthConfig).toHaveBeenCalled();
    });

    // Reported total rises from 44,000 -> 44,400, Party B 50% share = 22,200, profit from B = +200
    expect(await screen.findByText('+200')).toBeInTheDocument();

    // Switch to พิมพ์รายงาน PDF tab -> portrait main A4 sheet displays full total 44,400 (no 50% split column) without wide fleet daily grid
    await user.click(screen.getByRole('tab', { name: /พิมพ์รายงาน PDF/ }));
    const sheet = screen.getByRole('article', { name: 'รายงานสรุปค่าใช้จ่ายร่วมสำหรับฝั่ง B' });
    expect(within(sheet).getAllByText('44,400').length).toBeGreaterThan(0);
    expect(within(sheet).queryByText('22,200')).not.toBeInTheDocument();
    expect(within(sheet).getByText('รถแมคโครคันที่ 1')).toBeInTheDocument();
    expect(
      within(sheet).queryByRole('table', { name: 'ตารางบันทึกการทำงานของรถ' }),
    ).not.toBeInTheDocument();
    expect(within(sheet).queryByText('ลุงสมจิตร')).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('columnheader', { name: 'คนขับ' })).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/กำไร/)).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/ต้นทุนจริง/)).not.toBeInTheDocument();

    // Switch to separate print sheet for ตารางบันทึกการทำงานของรถ -> sets A4 landscape by default and shows รถแมคโครคันที่ 1 without internal driver names
    await user.click(screen.getByRole('button', { name: /ตารางการทำงานของรถ/ }));
    const fleetLandscapeSheet = screen.getByRole('article', {
      name: 'ตารางบันทึกการทำงานของรถ (แนวนอน)',
    });
    expect(fleetLandscapeSheet.querySelector('header')?.className || '').not.toMatch(
      /\bborder\b|\bborder-/,
    );
    expect(
      within(fleetLandscapeSheet).getByRole('table', { name: 'ตารางบันทึกการทำงานของรถ' }),
    ).toBeInTheDocument();
    expect(within(fleetLandscapeSheet).getByText('รถแมคโครคันที่ 1')).toBeInTheDocument();
    expect(within(fleetLandscapeSheet).queryByText('ลุงสมจิตร')).not.toBeInTheDocument();
    const landscapeStyle = document.querySelector('style[data-partner-b-page-size="landscape"]');
    expect(landscapeStyle?.textContent).toContain('size: A4 landscape');
  });

  it('displays unified daily worker + night-guard schedule table with day columns on payroll tab and PDF sheet while excluding daily drivers', async () => {
    const user = userEvent.setup();
    listEmployees.mockResolvedValue([
      { id: 'emp-w1', name: 'ตาเปลี่ยน', type: 'daily', basePay: 200, inactive: false },
      { id: 'emp-d1', name: 'นุ', type: 'daily_driver', basePay: 650, inactive: false },
      { id: 'emp-d2', name: 'โอเว่น', type: 'daily_driver', basePay: 800, inactive: false },
    ]);
    listWorkLogs.mockResolvedValue([
      { id: 'wl-1', employeeId: 'emp-w1', workDate: '2026-11-01', workDays: 1, amount: 200, otAmount: 0, notes: '' },
      { id: 'wl-2', employeeId: 'emp-w1', workDate: '2026-11-02', workDays: 1, amount: 0, otAmount: 0, notes: 'ลา' },
      { id: 'wl-3', employeeId: 'emp-d1', workDate: '2026-11-01', workDays: 1, amount: 650, otAmount: 0, notes: '' },
      { id: 'wl-4', employeeId: 'emp-d2', workDate: '2026-11-01', workDays: 1, amount: 800, otAmount: 0, notes: '' },
    ]);
    listAllWorkPeriodSummaries.mockResolvedValue([
      {
        id: 'ps-w1',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-w1',
        specialAmount: 0,
        advanceAmount: 0,
        paid: true,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 1,
          nightRate: 200,
          nightAmount: 200,
          nightDays: { '1': 200 },
          paidBy: 'AB',
          note: '',
        }),
      },
      {
        id: 'ps-d1',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-d1',
        specialAmount: 0,
        advanceAmount: 0,
        paid: true,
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
        id: 'ps-d2',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-d2',
        specialAmount: 0,
        advanceAmount: 0,
        paid: true,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          paidBy: 'AB',
          note: '',
        }),
      },
    ]);
    listFleetLogs.mockResolvedValue([]);
    listLedgerEntries.mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-11&tab=payroll']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    const scheduleTable = await screen.findByRole('table', {
      name: /ตารางคนงานรายวันและคนนอนเฝ้าท่า งวด 1/,
    });
    expect(within(scheduleTable).getByText('ตาเปลี่ยน')).toBeInTheDocument();
    expect(within(scheduleTable).getByText('ตาเปลี่ยน (คนนอนเฝ้าท่า)')).toBeInTheDocument();
    expect(within(scheduleTable).getByText('นุ (คนนอนเฝ้าท่า)')).toBeInTheDocument();
    expect(within(scheduleTable).queryByText('โอเว่น')).not.toBeInTheDocument();
    expect(within(scheduleTable).getByText('ลา')).toBeInTheDocument();
    expect(within(scheduleTable).getByRole('columnheader', { name: '15' })).toBeInTheDocument();
    expect(within(scheduleTable).getByRole('columnheader', { name: 'ค่านอน' })).toBeInTheDocument();
    expect(screen.queryByText(/ค่านอน .* บาท \(.* คืน\)/)).not.toBeInTheDocument();

    // Printable PDF tab keeps portrait main sheet clean (no wide daily schedule table) and moves the daily schedule to its own A4 landscape sheet
    await user.click(screen.getByRole('tab', { name: /พิมพ์รายงาน PDF/ }));
    const sheet = screen.getByRole('article', { name: 'รายงานสรุปค่าใช้จ่ายร่วมสำหรับฝั่ง B' });
    expect(
      within(sheet).queryByRole('table', {
        name: /ตารางคนงานรายวันและคนนอนเฝ้าท่า งวด 1/,
      }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /ตารางคนงานรายวัน/ }));
    const payrollLandscapeSheet = screen.getByRole('article', {
      name: 'ตารางคนงานรายวันและคนนอนเฝ้าท่า (แนวนอน)',
    });
    expect(payrollLandscapeSheet.querySelector('header')?.className || '').not.toMatch(
      /\bborder\b|\bborder-/,
    );
    const printSchedule = within(payrollLandscapeSheet).getByRole('table', {
      name: /ตารางคนงานรายวันและคนนอนเฝ้าท่า งวด 1/,
    });
    expect(within(printSchedule).getByText('ตาเปลี่ยน')).toBeInTheDocument();
    expect(within(printSchedule).getByText('ตาเปลี่ยน (คนนอนเฝ้าท่า)')).toBeInTheDocument();
    expect(within(printSchedule).getByText('นุ (คนนอนเฝ้าท่า)')).toBeInTheDocument();
    expect(within(printSchedule).queryByText('โอเว่น')).not.toBeInTheDocument();
    const landscapeStyle = document.querySelector('style[data-partner-b-page-size="landscape"]');
    expect(landscapeStyle?.textContent).toContain('size: A4 landscape');
  });

  it('shows ราคา column and omits ฝั่ง B (50%) column on the fuel tab table', async () => {
    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-12&tab=fuel']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    await screen.findByText('น้ำมันดีเซล ปตท.');

    const fuelSummary = screen.getByRole('region', { name: 'สรุปยอดรวมหน้าน้ำมัน' });
    expect(within(fuelSummary).getByText('ปริมาณรวม')).toBeInTheDocument();
    expect(within(fuelSummary).getByText('100').className).toMatch(/text-3xl/);
    expect(within(fuelSummary).getByText('ลิตร')).toBeInTheDocument();
    expect(within(fuelSummary).getByText('ยอดรวมค่าน้ำมัน')).toBeInTheDocument();
    expect(within(fuelSummary).getByText('3,000').className).toMatch(/text-3xl/);
    expect(within(fuelSummary).getByText('บาท')).toBeInTheDocument();
    expect(within(fuelSummary).queryByText(/ฝั่ง B \(50%\)/)).not.toBeInTheDocument();

    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'ราคา/ลิตร' })).toBeInTheDocument();
    expect(
      within(table).queryByRole('columnheader', { name: 'ราคาที่รายงาน/ลิตร' }),
    ).not.toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'ราคา' })).toBeInTheDocument();
    expect(
      within(table).queryByRole('columnheader', { name: 'ยอดรายงาน (100%)' }),
    ).not.toBeInTheDocument();
    expect(
      within(table).queryByRole('columnheader', { name: 'ฝั่ง B (50%)' }),
    ).not.toBeInTheDocument();
    expect(within(table).getAllByText('3,000').length).toBeGreaterThan(0);
    expect(within(table).queryByText('1,500')).not.toBeInTheDocument();
  });

  it('combines dump trucks into monthly rows named รถดั๊มคันที่ 1..N on the fleet tab and PDF sheet without leaking internal names', async () => {
    const user = userEvent.setup();
    listFleetAssets.mockResolvedValue([
      { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
      { id: 'fleet-truck-nayokphanom', name: 'รถนายกพนม', dailyRate: 6000, inactive: false },
      { id: 'fleet-truck-pgo', name: 'รถพี่โก', dailyRate: 3000, inactive: false },
    ]);
    listFleetLogs.mockResolvedValue([
      {
        id: 'fl-truck-1',
        workDate: '2026-11-05',
        assetId: 'fleet-truck-nayokphanom',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถสิบล้อ',
          paid: false,
        }),
        workDays: 10,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 60000,
        dailyRateSnapshot: 6000,
        assetNameSnapshot: 'รถนายกพนม',
      },
      {
        id: 'fl-truck-2',
        workDate: '2026-11-20',
        assetId: 'fleet-truck-nayokphanom',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถสิบล้อ',
          paid: false,
        }),
        workDays: 12,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 72000,
        dailyRateSnapshot: 6000,
        assetNameSnapshot: 'รถนายกพนม',
      },
      {
        id: 'fl-truck-3',
        workDate: '2026-11-18',
        assetId: 'fleet-truck-pgo',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: false,
        }),
        workDays: 23,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 69000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถพี่โก',
      },
    ]);
    listLedgerEntries.mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-11&tab=fleet']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('รถบรรทุกคันที่ 1')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'รถแมคโคร' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'รถบรรทุก' })).toBeInTheDocument();
    expect(screen.getByText('รถบรรทุกคันที่ 2')).toBeInTheDocument();
    expect(screen.queryByText(/รถดั๊ม/)).not.toBeInTheDocument();
    expect(screen.queryByText('รถนายกพนม')).not.toBeInTheDocument();
    expect(screen.queryByText('รถพี่โก')).not.toBeInTheDocument();
    expect(screen.getAllByText('รายเดือน (1–30)').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('22 วัน')).toBeInTheDocument();
    expect(screen.getByText('132,000')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'ฝั่ง B (50%)' })).not.toBeInTheDocument();

    // Opt-in รถบรรทุกคันที่ 1 -> appears in fleet daily work schedule table, large fleet total banner omits ฝั่ง B (50%), and PDF sheet uses รถบรรทุก everywhere
    await user.click(screen.getByRole('checkbox', { name: /รวมรถบรรทุก รถบรรทุกคันที่ 1/ }));
    await waitFor(() => {
      expect(savePartnerBMonthConfig).toHaveBeenCalled();
    });
    const fleetSummary = screen.getByRole('region', { name: 'สรุปยอดรวมหน้ารถ' });
    expect(within(fleetSummary).getByText('ยอดรวมค่ารถทั้งหมด')).toBeInTheDocument();
    expect(within(fleetSummary).getByText('132,000').className).toMatch(/text-3xl/);
    expect(within(fleetSummary).queryByText(/ฝั่ง B \(50%\)/)).not.toBeInTheDocument();
    expect(within(fleetSummary).queryByText('66,000')).not.toBeInTheDocument();

    const scheduleTable = await screen.findByRole('table', { name: 'ตารางบันทึกการทำงานของรถ' });
    expect(within(scheduleTable).getByText('รถบรรทุกคันที่ 1')).toBeInTheDocument();
    expect(within(scheduleTable).queryByText(/รถดั๊ม/)).not.toBeInTheDocument();
    expect(within(scheduleTable).queryByText('รถนายกพนม')).not.toBeInTheDocument();
    expect(within(scheduleTable).queryByText('66,000')).not.toBeInTheDocument();
    expect(within(scheduleTable).getAllByText('22 วัน').length).toBeGreaterThanOrEqual(1);
    expect(within(scheduleTable).queryByText(/รวมรถที่ทำงาน/)).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'ฝั่ง B (50%)' })).not.toBeInTheDocument();

    // Switch fleet schedule filter to งวด 1 (1–15) -> shows 10 days from 2026-11-05 only
    await user.click(screen.getByRole('button', { name: 'งวด 1 (1–15)' }));
    expect(within(scheduleTable).getAllByText('10 วัน').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: /พิมพ์รายงาน PDF/ }));
    const sheet = screen.getByRole('article', { name: 'รายงานสรุปค่าใช้จ่ายร่วมสำหรับฝั่ง B' });
    expect(within(sheet).getByRole('heading', { name: '2.2 รถบรรทุก' })).toBeInTheDocument();
    expect(within(sheet).getByText('รถบรรทุกคันที่ 1')).toBeInTheDocument();
    expect(within(sheet).queryByText(/รถดั๊ม/)).not.toBeInTheDocument();
    expect(
      within(sheet).queryByRole('table', { name: 'ตารางบันทึกการทำงานของรถ' }),
    ).not.toBeInTheDocument();
    expect(within(sheet).queryByText('รถนายกพนม')).not.toBeInTheDocument();
    const truckPdfTable = within(sheet)
      .getByRole('heading', { name: '2.2 รถบรรทุก' })
      .closest('div.space-y-2')
      ?.querySelector('table');
    expect(truckPdfTable).not.toBeNull();
    expect(
      within(truckPdfTable!).queryByRole('columnheader', { name: 'งวด' }),
    ).not.toBeInTheDocument();
    const truckHeaderSpan = Array.from(truckPdfTable!.querySelector('thead tr')!.children).reduce(
      (sum, cell) => sum + Number((cell as HTMLTableCellElement).colSpan || 1),
      0,
    );
    const truckFooterSpan = Array.from(truckPdfTable!.querySelector('tfoot tr')!.children).reduce(
      (sum, cell) => sum + Number((cell as HTMLTableCellElement).colSpan || 1),
      0,
    );
    expect(truckFooterSpan).toBe(truckHeaderSpan);

    await user.click(screen.getByRole('button', { name: /ตารางการทำงานของรถ/ }));
    const fleetLandscapeSheet = screen.getByRole('article', {
      name: 'ตารางบันทึกการทำงานของรถ (แนวนอน)',
    });
    expect(fleetLandscapeSheet.querySelector('header')?.className || '').not.toMatch(
      /\bborder\b|\bborder-/,
    );
    expect(
      within(fleetLandscapeSheet).getByRole('table', { name: 'ตารางบันทึกการทำงานของรถ' }),
    ).toBeInTheDocument();
    expect(within(fleetLandscapeSheet).getByText('รถบรรทุกคันที่ 1')).toBeInTheDocument();
    expect(within(fleetLandscapeSheet).queryByText(/รถดั๊ม/)).not.toBeInTheDocument();
    expect(within(fleetLandscapeSheet).queryByText('รถนายกพนม')).not.toBeInTheDocument();
    expect(within(fleetLandscapeSheet).queryByText(/รวมรถที่ทำงาน|出勤车辆合计/)).not.toBeInTheDocument();
    const fleetPrintTable = within(fleetLandscapeSheet).getByRole('table', {
      name: 'ตารางบันทึกการทำงานของรถ',
    });
    const fleetFooterCells = Array.from(fleetPrintTable.querySelectorAll('tfoot tr td'));
    expect(fleetFooterCells.length).toBeGreaterThan(3);
    for (const cell of fleetFooterCells.slice(0, -1)) {
      expect(cell.textContent?.trim()).toBe('');
    }
    expect(fleetFooterCells[fleetFooterCells.length - 1]?.textContent?.trim()).toBe('132,000');
  });

  it('always syncs latest GoldenMole payroll/fleet/fuel data and re-fetches fresh records on focus, tab switch, and manual refresh', async () => {
    const user = userEvent.setup();
    let liveLedger = [
      {
        id: 'led-part-initial',
        date: '2026-12-02',
        description: 'น็อตสแตนเลสรอบเช้า',
        categoryId: 'cat-parts',
        entryType: 'expense' as const,
        quantity: 1,
        amount: 1200,
        paidBy: 'AB' as const,
        source: 'manual' as const,
      },
    ];
    listLedgerEntries.mockImplementation(async () => [...liveLedger]);

    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-12&tab=categories']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('น็อตสแตนเลสรอบเช้า')).toBeInTheDocument();

    // Auto-synced GoldenMole payroll, fleet, and fuel purchases for 2026-12
    expect(syncGoldenMolePayrollMonth).toHaveBeenCalledWith('2026-12', { mode: 'auto' });
    expect(syncGoldenMoleFleetMonth).toHaveBeenCalledWith('2026-12', { mode: 'auto' });
    expect(syncGoldenMoleFuelPurchasesMonth).toHaveBeenCalledWith('2026-12', { mode: 'auto' });

    // Simulate a new expense saved in บัญชีบริษัท while PartnerBReportPage is open
    liveLedger = [
      ...liveLedger,
      {
        id: 'led-part-latest',
        date: '2026-12-03',
        description: 'ค่าซ่อมปั๊มน้ำด่วนล่าสุด',
        categoryId: 'cat-parts',
        entryType: 'expense' as const,
        quantity: 1,
        amount: 4500,
        paidBy: 'AB' as const,
        source: 'manual' as const,
      },
    ];

    // Window focus automatically pulls latest data without page reload
    fireEvent.focus(window);
    expect(await screen.findByText('ค่าซ่อมปั๊มน้ำด่วนล่าสุด')).toBeInTheDocument();

    // Simulate another newly added item and click ดึงข้อมูลล่าสุด button
    liveLedger = [
      ...liveLedger,
      {
        id: 'led-part-btn',
        date: '2026-12-03',
        description: 'สายพานเครื่องคัดทรายใหม่',
        categoryId: 'cat-parts',
        entryType: 'expense' as const,
        quantity: 1,
        amount: 2800,
        paidBy: 'AB' as const,
        source: 'manual' as const,
      },
    ];

    await user.click(screen.getByRole('button', { name: /ดึงข้อมูลล่าสุด/ }));
    expect(await screen.findByText('สายพานเครื่องคัดทรายใหม่')).toBeInTheDocument();
  });

  it('hides ฝั่ง B (50%) on the payroll tab, highlights a large grand total, and uses a clear large-print layout for monthly and daily tables', async () => {
    listEmployees.mockResolvedValue([
      { id: 'emp-ab', name: 'พี่เยม', type: 'monthly', basePay: 30000, inactive: false },
      { id: 'emp-w1', name: 'ตาเปลี่ยน', type: 'daily', basePay: 200, inactive: false },
    ]);
    listWorkLogs.mockResolvedValue([
      { id: 'wl-1', employeeId: 'emp-w1', workDate: '2026-12-01', workDays: 1, amount: 200, otAmount: 0, notes: '' },
    ]);
    listAllWorkPeriodSummaries.mockResolvedValue([
      {
        id: 'ps-ab',
        periodKey: '2026-12:monthly',
        employeeId: 'emp-ab',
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
        id: 'ps-w1',
        periodKey: '2026-12:1-15',
        employeeId: 'emp-w1',
        specialAmount: 0,
        advanceAmount: 0,
        paid: true,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          paidBy: 'AB',
          note: '',
        }),
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-12&tab=payroll']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    await screen.findByText('พี่เยม');

    // No "ฝั่ง B (50%)" text anywhere in the payroll workspace tab header or tables
    expect(screen.queryByText(/ฝั่ง B \(50%\)/)).not.toBeInTheDocument();

    // Prominent grand total banner for payroll (30,000 + 200 = 30,200 บาท)
    const grandTotalBanner = screen.getByRole('region', { name: 'สรุปยอดรวมหน้าคนงาน' });
    expect(within(grandTotalBanner).getByText('30,200')).toBeInTheDocument();

    // Monthly staff table shows เงินเดือน (บาท), footer total, and omits 50% column (15,000)
    const monthlyTable = screen.getByRole('table', { name: /พนักงานประจำรายเดือน/ });
    expect(
      within(monthlyTable).getByRole('columnheader', { name: 'เงินเดือน (บาท)' }),
    ).toBeInTheDocument();
    expect(
      within(monthlyTable).queryByRole('columnheader', { name: 'ฝั่ง B (50%)' }),
    ).not.toBeInTheDocument();
    expect(
      within(monthlyTable).queryByRole('columnheader', { name: 'ลำดับ' }),
    ).not.toBeInTheDocument();
    expect(within(monthlyTable).queryByText('15,000')).not.toBeInTheDocument();
    expect(within(monthlyTable).getByText(/รวมเงินเดือนพนักงานประจำ/)).toBeInTheDocument();

    // Daily schedule table in workspace mode omits ฝั่ง B (50%) and # columns and shows รวม (บาท)
    const dailyTable = screen.getByRole('table', {
      name: /ตารางคนงานรายวันและคนนอนเฝ้าท่า งวด 1/,
    });
    expect(within(dailyTable).getByRole('columnheader', { name: 'รวม (บาท)' })).toBeInTheDocument();
    expect(
      within(dailyTable).queryByRole('columnheader', { name: 'ฝั่ง B (50%)' }),
    ).not.toBeInTheDocument();
    expect(within(dailyTable).queryByRole('columnheader', { name: '#' })).not.toBeInTheDocument();
  });

  it('renders the printable PDF sheet in large high-contrast black-and-white typography with zero chromatic color classes', async () => {
    listEmployees.mockResolvedValue([
      { id: 'emp-ab', name: 'พี่เยม', type: 'monthly', basePay: 30000, inactive: false },
      { id: 'emp-w1', name: 'ตาเปลี่ยน', type: 'daily', basePay: 200, inactive: false },
    ]);
    listWorkLogs.mockResolvedValue([
      { id: 'wl-1', employeeId: 'emp-w1', workDate: '2026-12-01', workDays: 1, amount: 200, otAmount: 0, notes: '' },
      { id: 'wl-2', employeeId: 'emp-w1', workDate: '2026-12-02', workDays: 1, amount: 0, otAmount: 0, notes: 'ลา' },
    ]);
    listAllWorkPeriodSummaries.mockResolvedValue([
      {
        id: 'ps-ab',
        periodKey: '2026-12:monthly',
        employeeId: 'emp-ab',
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
        paid: true,
      },
      {
        id: 'ps-w1',
        periodKey: '2026-12:1-15',
        employeeId: 'emp-w1',
        specialAmount: 0,
        advanceAmount: 0,
        paid: true,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 1,
          nightRate: 200,
          nightAmount: 200,
          nightDays: { '1': 200 },
          paidBy: 'AB',
          note: '',
        }),
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-12&tab=print']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    const sheet = await screen.findByRole('article', {
      name: 'รายงานสรุปค่าใช้จ่ายร่วมสำหรับฝั่ง B',
    });
    await within(sheet).findByText('พี่เยม');

    // Sheet uses dedicated large-print B&W monochrome class and pure black ink
    expect(sheet.className).toMatch(/report-sheet-bw/);
    expect(sheet.className).toMatch(/text-black/);

    // Balanced bilingual Chinese & Thai title arranged inline on the same line
    const titleHeading = within(sheet).getByRole('heading', {
      name: 'รายงานสรุปค่าใช้จ่าย',
    });
    const titleZh = within(sheet).getByText('费用汇总报告');
    expect(titleHeading.className).toMatch(/\btext-2xl\b/);
    expect(titleZh.className).toMatch(/\btext-4xl\b/);
    expect(titleHeading.parentElement).toBe(titleZh.parentElement);
    expect(titleHeading.parentElement?.className || '').toMatch(/\bflex\b/);
    expect(titleHeading.parentElement?.className || '').toMatch(/\bitems-baseline\b/);
    expect(titleHeading.parentElement?.className || '').not.toMatch(/\bflex-col\b|\bflex-col-reverse\b/);
    expect(titleHeading.parentElement?.className || '').not.toMatch(/\bborder\b|\bborder-/);

    const grandTotalZh = within(sheet).getByText('共同费用总额');
    const grandTotalLabel = within(sheet).getByText('ยอดค่าใช้จ่ายรวม');
    expect(grandTotalLabel).toBeInTheDocument();
    expect(within(sheet).queryByText('ยอดค่าใช้จ่ายร่วมเต็มจำนวน')).not.toBeInTheDocument();
    expect(grandTotalLabel.parentElement).toBe(grandTotalZh.parentElement);
    expect(grandTotalLabel.parentElement?.className || '').toMatch(/\bflex\b/);
    expect(grandTotalLabel.parentElement?.className || '').toMatch(/\bitems-baseline\b/);
    expect(grandTotalLabel.parentElement?.className || '').not.toMatch(/\bflex-col\b|\bflex-col-reverse\b/);
    expect(grandTotalLabel.parentElement?.className || '').not.toMatch(/\bborder\b|\bborder-/);
    expect(grandTotalLabel.parentElement?.querySelector('[data-report-total="true"]')).not.toBeNull();
    expect(within(sheet).queryByText(/100%/)).not.toBeInTheDocument();

    // Overview heading & all section/sub-section headings arrange Chinese + Thai inline on the same line (never flex-col-reverse)
    expect(sheet.querySelector('.flex-col-reverse')).toBeNull();
    const overviewZh = within(sheet).getByText('四大类共同费用汇总');
    const overviewTh = within(sheet).getByRole('heading', {
      name: 'สรุปภาพรวมค่าใช้จ่ายร่วม 4 หมวดหลัก',
    });
    expect(overviewZh.parentElement).toBe(overviewTh.parentElement);
    expect(overviewTh.parentElement?.className || '').toMatch(/\bflex\b/);
    expect(overviewTh.parentElement?.className || '').toMatch(/\bitems-baseline\b/);

    // Every table in the printable PDF sheet must have matching column counts across thead, tbody, and tfoot (no phantom blank columns)
    const assertMatchingTableColumnCounts = (root: HTMLElement) => {
      const tables = Array.from(root.querySelectorAll('table'));
      expect(tables.length).toBeGreaterThan(0);
      for (const tbl of tables) {
        const headerRow = tbl.querySelector('thead tr');
        expect(headerRow).not.toBeNull();
        const headerSpan = Array.from(headerRow!.children).reduce(
          (sum, cell) => sum + Number((cell as HTMLTableCellElement).colSpan || 1),
          0,
        );
        for (const row of Array.from(tbl.querySelectorAll('tbody tr, tfoot tr'))) {
          const rowSpan = Array.from(row.children).reduce(
            (sum, cell) => sum + Number((cell as HTMLTableCellElement).colSpan || 1),
            0,
          );
          expect(rowSpan).toBe(headerSpan);
        }
      }
    };
    assertMatchingTableColumnCounts(sheet);

    // Section & category headings (h2, h3, h4) have no border boxes or underlines (ไม่ใส่กรอบหัวข้อและเส้นใต้)
    const allHeadings = Array.from(sheet.querySelectorAll('h2, h3, h4'));
    expect(allHeadings.length).toBeGreaterThanOrEqual(6);
    for (const heading of allHeadings) {
      expect(heading.className).not.toMatch(/\bborder\b|\bborder-|\bunderline\b/);
      expect(heading.parentElement?.className || '').not.toMatch(/\bborder\b|\bborder-/);
    }
    expect(within(sheet).queryByText(/GoldenMole · FlowAccount/)).not.toBeInTheDocument();
    expect(
      within(sheet).queryByText(/สรุปรายละเอียดค่าใช้จ่ายดำเนินงานร่วมประจำเดือน/),
    ).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/งวดประจำเดือน:/)).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/พิมพ์เมื่อ:/)).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/ผู้จัดพิมพ์:/)).not.toBeInTheDocument();
    expect(within(sheet).queryByText('ส่วนแบ่งรับผิดชอบ ฝ่าย A (50%)')).not.toBeInTheDocument();
    expect(within(sheet).queryByText('ส่วนแบ่งรับผิดชอบ ฝ่าย B (50%)')).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/สัดส่วนความรับผิดชอบ/)).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('columnheader', { name: 'สัดส่วน' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('columnheader', { name: 'งวด' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('columnheader', { name: /รายละเอียดสรุป/ })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('columnheader', { name: /จำนวนรายการ/ })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('columnheader', { name: /ประเภทน้ำมัน/ })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('columnheader', { name: /ราคา\/ลิตร/ })).not.toBeInTheDocument();
    expect(within(sheet).queryByText('ประเภทค่าใช้จ่ายร่วม')).not.toBeInTheDocument();
    expect(within(sheet).getByText('ประเภทค่าใช้จ่าย')).toBeInTheDocument();
    expect(within(sheet).queryByText('รายการ / สถานีบริการ')).not.toBeInTheDocument();
    expect(within(sheet).getByTestId('section-bottom-total-1').textContent).not.toMatch(
      /รวมหมวดที่ 1|第一部分合计/,
    );
    expect(within(sheet).getByTestId('section-bottom-total-2').textContent).not.toMatch(
      /รวมหมวดที่ 2|第二部分合计/,
    );
    expect(within(sheet).getByTestId('section-bottom-total-4').textContent).not.toMatch(
      /รวมหมวดที่ 4|第四部分合计/,
    );
    expect(within(sheet).queryByRole('columnheader', { name: '#' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('columnheader', { name: 'ลำดับ' })).not.toBeInTheDocument();
    expect(
      within(sheet).queryByRole('columnheader', { name: /ส่วนแบ่งฝ่าย B|ฝ่าย B \(50%\)/ }),
    ).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/ฝ่าย B \(50%\)|ส่วนแบ่งฝ่าย B/)).not.toBeInTheDocument();

    // Summary table footer label is bilingual "合计 / รวม" (without bahtText or Party B split wording)
    const summaryTable = within(sheet).getAllByRole('table')[0];
    const summaryBodyAmountCells = Array.from(
      summaryTable.querySelectorAll('tbody tr td:nth-of-type(3)'),
    );
    expect(summaryBodyAmountCells).toHaveLength(4);
    for (const cell of summaryBodyAmountCells) {
      expect(cell.className).toMatch(/\btext-black\b/);
      expect(cell.className).not.toMatch(/\btext-red/);
      expect(cell.getAttribute('data-report-total')).toBeNull();
    }
    const footerCells = summaryTable.querySelectorAll('tfoot td');
    expect(footerCells[0]?.textContent?.replace(/\s+/g, ' ').trim()).toBe('合计 รวม');
    expect(footerCells[1]?.className).toMatch(/\btext-red-600\b/);

    // Main expense summary report defaults to A4 landscape with enlarged typography and lets users toggle between A4 portrait and A4 landscape
    expect(screen.getByRole('button', { name: 'รายงานหลัก' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const orientationGroup = screen.getByRole('group', { name: 'เลือกแนวกระดาษสำหรับพิมพ์' });
    const portraitBtn = within(orientationGroup).getByRole('button', { name: 'แนวตั้ง (A4)' });
    const landscapeBtn = within(orientationGroup).getByRole('button', { name: 'แนวนอน (A4)' });
    expect(landscapeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(portraitBtn).toHaveAttribute('aria-pressed', 'false');
    expect(document.querySelector('style[data-partner-b-page-size="portrait"]')).toBeNull();
    const mainLandscapeStyle = document.querySelector('style[data-partner-b-page-size="landscape"]');
    expect(mainLandscapeStyle?.textContent).toContain('size: A4 landscape');
    expect(sheet.className).toMatch(/\breport-sheet-main-landscape\b/);
    expect(sheet.className).toMatch(/\bw-full\b/);
    expect(sheet.className).toMatch(/\btext-lg\b/);
    for (const tbl of Array.from(sheet.querySelectorAll('table'))) {
      expect(tbl.className).not.toMatch(/print:text-\[13px\]|print:text-xs|print:text-sm/);
      expect(tbl.className).toMatch(/\btext-lg\b/);
    }

    // Strictly white background, black ink for body/headings, bold ONLY on headings & total numbers, and bold red (#dc2626 / text-red-600) on total numbers
    const assertReportTypographyAndColors = (root: HTMLElement, checkBodyWeights = false) => {
      const allDescendants = [root, ...Array.from(root.querySelectorAll('*'))];
      const nonWhiteBgPattern = /\bbg-(?!white\b)[a-z]+(?:-\d+)?/;
      const forbiddenColorTextPattern =
        /\btext-(?:white|muted|sky|indigo|amber|emerald|rose|orange|blue|green|purple|teal|slate|neutral|gray|zinc|stone)(?:-\d+)?\b/;
      const offendingBgClasses = allDescendants
        .map((el) => el.getAttribute('class') || '')
        .filter((cls) => nonWhiteBgPattern.test(cls));
      expect(offendingBgClasses).toEqual([]);

      const totalEls = Array.from(root.querySelectorAll('[data-report-total="true"]'));
      expect(totalEls.length).toBeGreaterThan(0);
      for (const totalEl of totalEls) {
        const cls = totalEl.getAttribute('class') || '';
        expect(cls).toMatch(/\bfont-bold\b/);
        expect(cls).toMatch(/\btext-red-600\b/);
      }

      const nonTotalEls = allDescendants.filter(
        (el) => el.getAttribute('data-report-total') !== 'true',
      );
      const offendingNonTotalColors = nonTotalEls
        .map((el) => el.getAttribute('class') || '')
        .filter((cls) => forbiddenColorTextPattern.test(cls) || /\btext-red(?:-\d+)?\b/.test(cls));
      expect(offendingNonTotalColors).toEqual([]);

      if (checkBodyWeights) {
        const offendingBoldBodyEls = nonTotalEls.filter((el) => {
          const cls = el.getAttribute('class') || '';
          if (!/\bfont-(?:semibold|bold|extrabold)\b/.test(cls)) return false;
          const isHeadingOrTableHeader = Boolean(
            el.matches('h1, h2, h3, h4, h5, thead, th') ||
              el.closest('header, thead, th') ||
              el.previousElementSibling?.matches('h2, h3, h4') ||
              el.nextElementSibling?.matches('h2, h3, h4'),
          );
          return !isHeadingOrTableHeader;
        });
        expect(offendingBoldBodyEls.map((el) => `${el.tagName}:${el.className}`)).toEqual([]);
      }
    };

    assertReportTypographyAndColors(sheet, true);

    // Switching orientation to A4 portrait updates @page rule, preview class, badge, and works across all 3 sheets
    const user = userEvent.setup();
    await user.click(portraitBtn);
    expect(portraitBtn).toHaveAttribute('aria-pressed', 'true');
    expect(landscapeBtn).toHaveAttribute('aria-pressed', 'false');
    expect(
      document.querySelector('style[data-partner-b-page-size="portrait"]')?.textContent,
    ).toContain('size: A4 portrait');
    expect(screen.getByText('ขนาดพิมพ์: A4 แนวตั้ง')).toBeInTheDocument();
    expect(sheet.className).toMatch(/\breport-sheet-main-portrait\b/);

    await user.click(landscapeBtn);
    expect(landscapeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(
      document.querySelector('style[data-partner-b-page-size="landscape"]')?.textContent,
    ).toContain('size: A4 landscape');
    expect(screen.getByText('ขนาดพิมพ์: A4 แนวนอน')).toBeInTheDocument();
    expect(sheet.className).toMatch(/\breport-sheet-main-landscape\b/);

    // Separate print sheets are also strictly pure B&W, configure @page size, and use table-fixed 100% colgroup layout to fit inside one page width
    await user.click(screen.getByRole('button', { name: /ตารางคนงานรายวัน/ }));
    const payrollLandscapeSheet = screen.getByRole('article', {
      name: 'ตารางคนงานรายวันและคนนอนเฝ้าท่า (แนวนอน)',
    });
    expect(payrollLandscapeSheet.querySelector('header')?.className || '').not.toMatch(
      /\bborder\b|\bborder-/,
    );
    expect(
      document.querySelector('style[data-partner-b-page-size="landscape"]')?.textContent,
    ).toContain('size: A4 landscape');
    const payrollLandscapeTable = within(payrollLandscapeSheet).getByRole('table', {
      name: /ตารางคนงานรายวันและคนนอนเฝ้าท่า งวด 1/,
    });
    expect(
      within(payrollLandscapeSheet).queryByRole('columnheader', { name: '#' }),
    ).not.toBeInTheDocument();
    expect(payrollLandscapeTable.className).toMatch(/\btable-fixed\b/);
    expect(payrollLandscapeTable.className).toMatch(/\bw-full\b/);
    const payrollCols = Array.from(payrollLandscapeTable.querySelectorAll('colgroup col'));
    expect(payrollCols.length).toBe(23);
    const payrollWidthSum = payrollCols.reduce(
      (sum, col) => sum + parseFloat((col as HTMLElement).style.width || '0'),
      0,
    );
    expect(payrollWidthSum).toBeCloseTo(100, 1);
    assertMatchingTableColumnCounts(payrollLandscapeSheet);
    assertReportTypographyAndColors(payrollLandscapeSheet);

    await user.click(portraitBtn);
    const payrollPortraitSheet = screen.getByRole('article', {
      name: 'ตารางคนงานรายวันและคนนอนเฝ้าท่า (แนวตั้ง)',
    });
    expect(payrollPortraitSheet.className).toMatch(/\breport-sheet-portrait\b/);
    expect(
      document.querySelector('style[data-partner-b-page-size="portrait"]')?.textContent,
    ).toContain('size: A4 portrait');
    await user.click(landscapeBtn);

    await user.click(screen.getByRole('button', { name: /ตารางการทำงานของรถ/ }));
    const fleetLandscapeSheet = screen.getByRole('article', {
      name: 'ตารางบันทึกการทำงานของรถ (แนวนอน)',
    });
    expect(fleetLandscapeSheet.querySelector('header')?.className || '').not.toMatch(
      /\bborder\b|\bborder-/,
    );
    expect(
      document.querySelector('style[data-partner-b-page-size="landscape"]')?.textContent,
    ).toContain('size: A4 landscape');
    const fleetLandscapeTable = within(fleetLandscapeSheet).getByRole('table', {
      name: 'ตารางบันทึกการทำงานของรถ',
    });
    expect(
      within(fleetLandscapeSheet).queryByRole('columnheader', { name: '#' }),
    ).not.toBeInTheDocument();
    expect(fleetLandscapeTable.className).toMatch(/\btable-fixed\b/);
    expect(fleetLandscapeTable.className).toMatch(/\bw-full\b/);
    const fleetCols = Array.from(fleetLandscapeTable.querySelectorAll('colgroup col'));
    expect(fleetCols.length).toBe(35);
    const fleetWidthSum = fleetCols.reduce(
      (sum, col) => sum + parseFloat((col as HTMLElement).style.width || '0'),
      0,
    );
    expect(fleetWidthSum).toBeCloseTo(100, 1);
    assertMatchingTableColumnCounts(fleetLandscapeSheet);
    assertReportTypographyAndColors(fleetLandscapeSheet);

    await user.click(portraitBtn);
    const fleetPortraitSheet = screen.getByRole('article', {
      name: 'ตารางบันทึกการทำงานของรถ (แนวตั้ง)',
    });
    expect(fleetPortraitSheet.className).toMatch(/\breport-sheet-portrait\b/);
    expect(
      document.querySelector('style[data-partner-b-page-size="portrait"]')?.textContent,
    ).toContain('size: A4 portrait');
  });

  it('shows a clean bilingual summary meeting table by default with clickable expense rows and persisted settlement fields', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-12']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    const dashboard = await screen.findByRole('region', { name: 'แดชบอร์ดสรุปค่าใช้จ่ายร่วม' });
    expect(screen.getByRole('tab', { name: /แดชบอร์ดสรุป/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'หมวดหมู่รายจ่าย (2,000)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'หน้าคนงาน (30,000)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'หน้ารถ (9,000)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'หน้าน้ำมัน (3,000)' })).toBeInTheDocument();

    const table = within(dashboard).getByRole('table', { name: 'ตารางสรุปหัวข้อการประชุม' });
    expect(within(table).getByText('เงินที่กันส่วนกลางไว้')).toBeInTheDocument();
    expect(within(table).getByText('ค่าน้ำมันเชื้อเพลิง')).toBeInTheDocument();
    expect(within(table).getByText('ค่าเช่ารถขุดและหกล้อ')).toBeInTheDocument();
    expect(within(table).getByText('ค่าแรง & เงินเดือนบุคลากร')).toBeInTheDocument();
    expect(within(table).getByText('ค่าใช้จ่ายทั่วไป & อะไหล่')).toBeInTheDocument();
    expect(within(table).getByText('ทีมบีสำรองจ่าย')).toBeInTheDocument();
    expect(within(table).getByText('44,000.00')).toBeInTheDocument();

    // Clicking the fleet expense row jumps directly to the หน้ารถ tab
    await user.click(within(table).getByRole('button', { name: 'ค่าเช่ารถขุดและหกล้อ' }));
    expect(screen.getByRole('tab', { name: /หน้ารถ/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'รถแมคโคร' })).toBeInTheDocument();
  });

  it('places section totals underneath each section table instead of in the top section headers on the PDF sheet', async () => {
    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-12&tab=print']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    const sheet = await screen.findByRole('article', {
      name: 'รายงานสรุปค่าใช้จ่ายร่วมสำหรับฝั่ง B',
    });
    await within(sheet).findByText('พี่เยม');

    const sectionHeadings = [
      'หมวดที่ 1: รายละเอียดค่าแรงและเงินเดือนบุคลากร',
      'หมวดที่ 2: รายละเอียดต้นทุนรถแม็คโครและรถบรรทุก',
      'หมวดที่ 3: รายละเอียดค่าน้ำมันเชื้อเพลิง',
      'หมวดที่ 4: รายละเอียดค่าใช้จ่ายทั่วไปแยกตามหมวดหมู่',
    ];

    for (const headingName of sectionHeadings) {
      const idx = sectionHeadings.indexOf(headingName) + 1;
      const h3 = within(sheet).getByRole('heading', { name: headingName });
      const headerBox = h3.parentElement!;
      // Top header bar must NOT contain ยอดรวม anymore
      expect(headerBox.textContent).not.toMatch(/ยอดรวม/);

      const sectionEl = h3.closest('section')!;
      const sectionTables = sectionEl.querySelectorAll('table');
      expect(sectionTables.length).toBeGreaterThan(0);
      const lastTable = sectionTables[sectionTables.length - 1];

      if (idx === 3) {
        // Section 3 (Fuel) already shows its total in the table tfoot; duplicate bottom summary bar is removed
        expect(within(sectionEl).queryByTestId('section-bottom-total-3')).not.toBeInTheDocument();
        const fuelFooterLabelCell = lastTable.querySelector('tfoot td:first-child')!;
        expect(fuelFooterLabelCell.querySelector('[data-lang="zh"]')?.textContent?.trim()).toBe('合计');
        expect(fuelFooterLabelCell.querySelector('[data-lang="th"]')?.textContent?.trim()).toBe('รวม');
        expect(lastTable.querySelector('tfoot')?.textContent).not.toMatch(
          /รวมค่าน้ำมันเชื้อเพลิง|燃油费合计/,
        );
      } else {
        const bottomSummary = within(sectionEl).getByTestId(`section-bottom-total-${idx}`);
        expect(bottomSummary.textContent).toMatch(/ยอดรวม/);
        expect(bottomSummary.className).not.toMatch(/\bborder\b|\bborder-/);
        // Bottom total must appear AFTER the last table of the section in DOM order
        expect(
          Boolean(lastTable.compareDocumentPosition(bottomSummary) & Node.DOCUMENT_POSITION_FOLLOWING),
        ).toBe(true);
      }
    }

    // Category sub-header (4.1) also omits top-right ยอดรวม and keeps its total in tfoot below the table
    const catSubHeading = within(sheet).getByRole('heading', { name: /4\.1 หมวด: ค่าอะไหล่/ });
    expect(catSubHeading.parentElement!.textContent).not.toMatch(/ยอดรวม/);

    const section4El = within(sheet)
      .getByRole('heading', { name: 'หมวดที่ 4: รายละเอียดค่าใช้จ่ายทั่วไปแยกตามหมวดหมู่' })
      .closest('section')!;
    const section4Tables = Array.from(section4El.querySelectorAll('table'));
    expect(section4Tables.length).toBeGreaterThan(0);
    for (const catTable of section4Tables) {
      const catFooterLabelCell = catTable.querySelector('tfoot td:first-child')!;
      expect(catFooterLabelCell.querySelector('[data-lang="zh"]')?.textContent?.trim()).toBe('合计');
      expect(catFooterLabelCell.querySelector('[data-lang="th"]')?.textContent?.trim()).toBe('รวม');
      expect(catTable.querySelector('tfoot')?.textContent).not.toMatch(/รวมหมวด|小计/);
    }

    // Signature footer is omitted from the report sheet
    expect(sheet.querySelector('footer')).toBeNull();
    expect(sheet.querySelectorAll('[data-signature-slot]')).toHaveLength(0);
  });

  it('renders รายงานสรุปค่าใช้จ่าย in bilingual Thai-Chinese and automatically translates dynamic Thai items into Chinese', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/translate-zh')) {
        return new Response(
          JSON.stringify({
            translations: {
              ซ่อมแผงโซล่าเซลล์แคมป์คนงาน: '维修工人营地太阳能电池板',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    listLedgerEntries.mockResolvedValue([
      {
        id: 'led-fuel-ab',
        date: '2026-12-02',
        description: 'น้ำมันดีเซล ปตท.',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 100,
        amount: 3000,
        paidBy: 'AB',
        source: 'manual',
        sourceId: encodeFuelMeta({ liters: 100, vendor: 'ปตท.', fuelType: 'ดีเซล B7' }),
      },
      {
        id: 'led-part-ab',
        date: '2026-12-03',
        description: 'สายไฮดรอลิค',
        categoryId: 'cat-parts',
        entryType: 'expense',
        quantity: 1,
        amount: 2000,
        paidBy: 'AB',
        source: 'manual',
      },
      {
        id: 'led-novel-ab',
        date: '2026-12-04',
        description: 'ซ่อมแผงโซล่าเซลล์แคมป์คนงาน',
        categoryId: 'cat-parts',
        entryType: 'expense',
        quantity: 1,
        amount: 1500,
        paidBy: 'AB',
        source: 'manual',
      },
    ]);

    try {
      render(
        <MemoryRouter initialEntries={['/partner-b?month=2026-12&tab=print']}>
          <PartnerBReportPage />
        </MemoryRouter>,
      );

      const sheet = await screen.findByRole('article', {
        name: 'รายงานสรุปค่าใช้จ่ายร่วมสำหรับฝั่ง B',
      });
      await within(sheet).findByText('พี่เยม');

      // Bilingual Thai + Simplified Chinese document header & executive summary
      expect(within(sheet).getByText('费用汇总报告')).toBeInTheDocument();
      expect(within(sheet).getByText('共同费用总额')).toBeInTheDocument();
      expect(within(sheet).getByText('四大类共同费用汇总')).toBeInTheDocument();

      // Bilingual section subtitles
      expect(within(sheet).getByText('第一部分：人工及员工薪资明细')).toBeInTheDocument();
      expect(within(sheet).getByText('第二部分：挖掘机及卡车成本明细')).toBeInTheDocument();
      expect(within(sheet).getByText('第三部分：燃油费明细')).toBeInTheDocument();
      expect(within(sheet).getByText('第四部分：日常开支分类明细')).toBeInTheDocument();

      // Tier 1 instant automatic Chinese translations of dynamic Thai data
      expect(within(sheet).getByText('现场主管')).toBeInTheDocument();
      expect(within(sheet).getByText('1号挖掘机')).toBeInTheDocument();
      expect(within(sheet).getByText('柴油 (PTT加油站)')).toBeInTheDocument();
      expect(within(sheet).getByText('液压油管')).toBeInTheDocument();
      expect(within(sheet).getAllByText(/配件费/).length).toBeGreaterThan(0);

      // Tier 2 live automatic Chinese translation via /api/translate-zh for unknown Thai descriptions
      await waitFor(() => {
        expect(within(sheet).getByText('维修工人营地太阳能电池板')).toBeInTheDocument();
      });
      expect(fetchSpy).toHaveBeenCalled();

      // Chinese is scaled up slightly (text-xl..text-4xl) while Thai stays at text-base..text-2xl so Chinese stands out clearly above Thai
      const sizeRank = (cls: string): number => {
        const order = ['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl', 'text-3xl', 'text-4xl', 'text-5xl'];
        const tokens = cls.split(/\s+/);
        for (const token of tokens) {
          const idx = order.indexOf(token);
          if (idx !== -1) return idx;
        }
        return -1;
      };

      const zhNodes = Array.from(sheet.querySelectorAll('[data-lang="zh"]'));
      const thNodes = Array.from(sheet.querySelectorAll('[data-lang="th"]'));
      expect(zhNodes.length).toBeGreaterThan(15);
      expect(thNodes.length).toBeGreaterThan(15);
      for (const zhEl of zhNodes) {
        expect(zhEl.className).toMatch(/\btext-(?:xl|2xl|3xl|4xl)\b/);
        expect(zhEl.className).not.toMatch(/\btext-(?:xs|sm|base|lg|5xl|6xl)\b/);
      }
      for (const thEl of thNodes) {
        expect(thEl.className).toMatch(/\btext-(?:base|lg|xl|2xl)\b/);
        expect(thEl.className).not.toMatch(/\btext-(?:\[10px\]|\[11px\]|xs|sm)\b/);
      }

      // Paired Chinese & Thai elements keep Chinese strictly 2 steps larger than Thai
      const pairs: Array<[string, string]> = [
        ['费用汇总报告', 'รายงานสรุปค่าใช้จ่าย'],
        ['四大类共同费用汇总', 'สรุปภาพรวมค่าใช้จ่ายร่วม 4 หมวดหลัก'],
        ['费用类别', 'ประเภทค่าใช้จ่าย'],
        ['人工及员工薪资', 'ค่าแรงและเงินเดือนบุคลากร'],
        ['合计', 'รวม'],
      ];
      for (const [zhText, thText] of pairs) {
        const zhEl = within(sheet).getAllByText(zhText).find((el) => el.getAttribute('data-lang') === 'zh');
        const thEl = within(sheet).getAllByText(thText).find((el) => el.getAttribute('data-lang') === 'th');
        expect(zhEl).toBeDefined();
        expect(thEl).toBeDefined();
        expect(sizeRank(zhEl!.className) - sizeRank(thEl!.className)).toBe(2);
      }

      // Bilingual elements remain strictly white background & black ink except bold red total numbers
      const allDescendants = [sheet, ...Array.from(sheet.querySelectorAll('*'))];
      const nonWhiteBgPattern = /\bbg-(?!white\b)[a-z]+(?:-\d+)?/;
      const forbiddenTextPattern =
        /\btext-(?:white|muted|sky|indigo|amber|emerald|rose|orange|blue|green|purple|teal|slate|neutral|gray|zinc|stone)(?:-\d+)?\b/;
      expect(
        allDescendants.map((el) => el.getAttribute('class') || '').filter((c) => nonWhiteBgPattern.test(c)),
      ).toEqual([]);
      expect(
        allDescendants
          .filter((el) => el.getAttribute('data-report-total') !== 'true')
          .map((el) => el.getAttribute('class') || '')
          .filter((c) => forbiddenTextPattern.test(c) || /\btext-red(?:-\d+)?\b/.test(c)),
      ).toEqual([]);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('renders the 4 category amount cells in the Executive Summary table in black ink while keeping the grand total bold red', async () => {
    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-12&tab=print']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    const sheet = await screen.findByRole('article', {
      name: 'รายงานสรุปค่าใช้จ่ายร่วมสำหรับฝั่ง B',
    });
    await within(sheet).findByText('พี่เยม');

    const summaryTable = within(sheet).getAllByRole('table')[0];
    const bodyAmountCells = Array.from(
      summaryTable.querySelectorAll('tbody tr td:nth-of-type(3)'),
    );
    expect(bodyAmountCells).toHaveLength(4);
    for (const cell of bodyAmountCells) {
      expect(cell.className).toMatch(/\btext-black\b/);
      expect(cell.className).not.toMatch(/\btext-red/);
      expect(cell.className).not.toMatch(/\bfont-bold\b/);
      expect(cell.getAttribute('data-report-total')).toBeNull();
    }

    const grandTotalCell = summaryTable.querySelector('tfoot tr td:nth-of-type(2)');
    expect(grandTotalCell?.className).toMatch(/\btext-red-600\b/);
    expect(grandTotalCell?.className).toMatch(/\bfont-bold\b/);
    expect(grandTotalCell?.getAttribute('data-report-total')).toBe('true');
  });

  it('paginates รายงานสรุปค่าใช้จ่าย into distinct A4 page sheets so tables do not split across pages when printed', async () => {
    listCategories.mockResolvedValue([
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', sortOrder: 1, archived: false },
      { id: 'cat-fuel', name: 'ค่าน้ำมัน', kind: 'expense', systemKey: 'fuel', sortOrder: 2, archived: false },
      { id: 'cat-parts', name: 'ค่าอะไหล่', kind: 'expense', sortOrder: 3, archived: false },
      { id: 'cat-util', name: 'ค่าสาธารณูปโภค', kind: 'expense', sortOrder: 4, archived: false },
    ]);
    listFleetAssets.mockResolvedValue([
      { id: 'fleet-exc-1', name: 'SK200-1', dailyRate: 4000, inactive: false },
      { id: 'fleet-exc-2', name: 'SK200-2', dailyRate: 4000, inactive: false },
      { id: 'fleet-exc-3', name: 'SK200-3', dailyRate: 4000, inactive: false },
      { id: 'fleet-exc-4', name: 'SK200-4', dailyRate: 4000, inactive: false },
      { id: 'fleet-exc-5', name: 'SK200-5', dailyRate: 4000, inactive: false },
      { id: 'fleet-truck-1', name: 'รถหกล้อ 1', dailyRate: 3000, inactive: false },
      { id: 'fleet-truck-2', name: 'รถหกล้อ 2', dailyRate: 3000, inactive: false },
    ]);
    configDb = {
      itemOverrides: {
        'fleet:truck:fleet-truck-1': { included: true },
        'fleet:truck:fleet-truck-2': { included: true },
      },
      customItems: [],
    };
    listFleetLogs.mockResolvedValue([
      ...['1', '2', '3', '4', '5'].map((n) => ({
        id: `fl-exc-${n}`,
        workDate: '2026-12-02',
        assetId: `fleet-exc-${n}`,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: `คนขับ${n}`,
          driverWage: 700,
          paidBy: 'AB',
          paid: true,
        }),
        workDays: 10,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 40000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: `SK200-${n}`,
      })),
      ...['1', '2'].map((n) => ({
        id: `fl-trk-${n}`,
        workDate: '2026-12-05',
        assetId: `fleet-truck-${n}`,
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
        }),
        workDays: 12,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 36000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: `รถหกล้อ ${n}`,
      })),
    ]);
    listLedgerEntries.mockResolvedValue([
      {
        id: 'led-fuel-1',
        date: '2026-12-02',
        description: 'น้ำมันดีเซล ปตท.',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 100,
        amount: 3000,
        paidBy: 'AB',
        source: 'manual',
        sourceId: encodeFuelMeta({ liters: 100, vendor: 'ปตท.', fuelType: 'ดีเซล' }),
      },
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `led-part-${i + 1}`,
        date: '2026-12-03',
        description: `สายไฮดรอลิค #${i + 1}`,
        categoryId: 'cat-parts',
        entryType: 'expense' as const,
        quantity: 1,
        amount: 1000,
        paidBy: 'AB' as const,
        source: 'manual' as const,
      })),
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `led-util-${i + 1}`,
        date: '2026-12-04',
        description: `น้ำปะปา #${i + 1}`,
        categoryId: 'cat-util',
        entryType: 'expense' as const,
        quantity: 1,
        amount: 500,
        paidBy: 'AB' as const,
        source: 'manual' as const,
      })),
    ]);

    render(
      <MemoryRouter initialEntries={['/partner-b?month=2026-12&tab=print']}>
        <PartnerBReportPage />
      </MemoryRouter>,
    );

    const sheet = await screen.findByRole('article', {
      name: 'รายงานสรุปค่าใช้จ่ายร่วมสำหรับฝั่ง B',
    });
    await within(sheet).findByText('พี่เยม');

    const a4Pages = Array.from(sheet.querySelectorAll('[data-a4-page]'));
    expect(a4Pages.length).toBeGreaterThanOrEqual(6);

    // First A4 page holds Executive Summary without a leading page break; subsequent A4 pages break cleanly
    expect(a4Pages[0]?.getAttribute('data-a4-page')).toBe('1');
    expect(a4Pages[0]?.className).toMatch(/\breport-a4-page\b/);
    expect(a4Pages[0]?.className).not.toMatch(/\breport-page-break\b/);
    for (const page of a4Pages.slice(1)) {
      expect(page.className).toMatch(/\breport-a4-page\b/);
      expect(page.className).toMatch(/\breport-page-break\b/);
    }

    // Excavators (2.1) and Trucks (2.2) are placed on separate A4 pages so 2.2 never splits across pages
    const excHeading = within(sheet).getByRole('heading', { name: '2.1 รถแมคโคร' });
    const trkHeading = within(sheet).getByRole('heading', { name: '2.2 รถบรรทุก' });
    expect(excHeading.closest('[data-a4-page]')).not.toBeNull();
    expect(trkHeading.closest('[data-a4-page]')).not.toBeNull();
    expect(excHeading.closest('[data-a4-page]')).not.toBe(trkHeading.closest('[data-a4-page]'));

    // Multi-row general expense categories (7 rows + 6 rows) are placed on separate A4 pages in landscape
    const cat1Heading = within(sheet).getByRole('heading', { name: /4\.1 หมวด: ค่าอะไหล่/ });
    const cat2Heading = within(sheet).getByRole('heading', { name: /4\.2 หมวด: ค่าสาธารณูปโภค/ });
    expect(cat1Heading.closest('[data-a4-page]')).not.toBe(cat2Heading.closest('[data-a4-page]'));

    // Every table is wrapped inside a report-table-block to prevent mid-table page splits
    for (const tbl of Array.from(sheet.querySelectorAll('table'))) {
      expect(tbl.closest('.report-table-block')).not.toBeNull();
    }

    // Individual A4 page cards do not display "แผ่นที่ X / Y (A4 ...)" banner labels
    expect(within(sheet).queryAllByText(/แผ่นที่ \d+ \/ \d+/)).toHaveLength(0);
  });
});

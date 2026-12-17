import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeFleetLogMeta } from '../lib/fleetMeta';
import { encodeFuelMeta, FUEL_CATEGORY_ID } from '../lib/fuelMeta';
import { serializeDailyPeriodMeta } from '../lib/payrollMeta';
import ReportsPage from './ReportsPage';

const listLedgerEntries = vi.fn();
const listCategories = vi.fn();
const listEmployees = vi.fn();
const listWorkLogs = vi.fn();
const listAllWorkPeriodSummaries = vi.fn();
const listSalaryAdvances = vi.fn();
const listFleetAssets = vi.fn();
const listFleetLogs = vi.fn();
const listGoldenMoleFuelRecords = vi.fn();
const listFuelSaleOverrides = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { id: 'u1', username: 'admin', displayName: 'ฝ่ายบัญชี', role: 'SuperAdmin' },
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

vi.mock('../data/salaryReviews', () => ({
  listEmployeeSalaryReviews: () => Promise.resolve([]),
}));

vi.mock('../data/fleetAssets', () => ({
  listFleetAssets: (...args: unknown[]) => listFleetAssets(...args),
}));

vi.mock('../data/fleetLogs', () => ({
  listFleetLogs: (...args: unknown[]) => listFleetLogs(...args),
}));

vi.mock('../data/goldenMoleFuel', () => ({
  listGoldenMoleFuelRecords: (...args: unknown[]) => listGoldenMoleFuelRecords(...args),
}));

vi.mock('../data/fuelSaleOverrides', () => ({
  listFuelSaleOverrides: (...args: unknown[]) => listFuelSaleOverrides(...args),
}));

vi.mock('../data/reimbursements', () => ({
  syncAccruedPayerReimbursements: vi.fn().mockResolvedValue({
    syncedCount: 0,
    createdLedgerEntries: [],
    updatedReimbursements: [],
  }),
}));

describe('ReportsPage printable monthly reports', () => {
  beforeEach(() => {
    listCategories.mockResolvedValue([
      { id: FUEL_CATEGORY_ID, name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-repair', name: 'ซ่อมบำรุงเครื่องจักร', kind: 'expense', archived: false, sortOrder: 20 },
      { id: 'cat-supplies', name: 'ของใช้ทั่วไป', kind: 'expense', archived: false, sortOrder: 30 },
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 40 },
    ]);

    listEmployees.mockResolvedValue([
      { id: 'emp-w1', name: 'วิชัย ขยัน', type: 'daily', basePay: 800, inactive: false },
      { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    ]);

    listWorkLogs.mockResolvedValue([
      { id: 'wl-w1', workDate: '2026-08-03', employeeId: 'emp-w1', workDays: 2, amount: 1600, otAmount: 0, notes: '' },
      { id: 'wl-1', workDate: '2026-08-03', employeeId: 'emp-d1', workDays: 2, amount: 1400, otAmount: 0, notes: '' },
    ]);

    listAllWorkPeriodSummaries.mockResolvedValue([
      {
        id: 'ps-1',
        periodKey: '2026-08:1-15',
        employeeId: 'emp-d1',
        paid: true,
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
    ]);

    listSalaryAdvances.mockResolvedValue([]);

    listFleetAssets.mockResolvedValue([
      { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
    ]);

    listFleetLogs.mockResolvedValue([
      {
        id: 'flog-exc-1',
        workDate: '2026-08-03',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
    ]);

    listLedgerEntries.mockResolvedValue([
      {
        id: 'led-fuel-1',
        date: '2026-08-02',
        description: 'คลังน้ำมันลำปาง (ดีเซล)',
        categoryId: FUEL_CATEGORY_ID,
        entryType: 'expense',
        quantity: 500,
        amount: 16000,
        paidBy: 'AB',
        source: 'manual',
        sourceId: encodeFuelMeta({ vendor: 'คลังน้ำมันลำปาง', fuelType: 'ดีเซล', liters: 500 }),
      },
      {
        id: 'led-a-1',
        date: '2026-08-05',
        description: 'อะไหล่ปั๊มไฮดรอลิก ทีม A',
        categoryId: 'cat-repair',
        entryType: 'expense',
        quantity: 1,
        amount: 4500,
        paidBy: 'A',
        source: 'manual',
      },
      {
        id: 'led-b-1',
        date: '2026-08-09',
        description: 'ยางอะไหล่รถดั๊ม ทีม B',
        categoryId: 'cat-repair',
        entryType: 'expense',
        quantity: 1,
        amount: 3200,
        paidBy: 'B',
        source: 'manual',
      },
      {
        id: 'led-ab-2',
        date: '2026-08-11',
        description: 'น้ำดื่มและวัสดุส่วนกลาง',
        categoryId: 'cat-supplies',
        entryType: 'expense',
        quantity: 1,
        amount: 1000,
        paidBy: 'AB',
        source: 'manual',
      },
    ]);

    listGoldenMoleFuelRecords.mockResolvedValue([]);
    listFuelSaleOverrides.mockResolvedValue({});
  });

  it('renders Report 1 (รายงานรวมรายจ่ายทั้งหมด) with detailed sections, exact grand total, and triggers window.print', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/reports?month=2026-08']}>
        <ReportsPage />
      </MemoryRouter>,
    );

    // Payroll = 1600 (daily worker only; excludes daily_driver)
    // Fleet = 3800 (rental) + 700 (driver wage) + 200 (OT) = 4700
    // Fuel = 16000
    // General = 4500 + 3200 + 1000 = 8700
    // Grand Total = 1600 + 4700 + 16000 + 8700 = 31,000
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /รายงานรวมรายจ่ายทั้งหมดประจำเดือน/i })).toBeInTheDocument();
    });

    expect(screen.getByTestId('report-header-period')).toHaveTextContent('1 – 31 สิงหาคม 2569');
    expect(screen.getByTestId('report-header-period')).not.toHaveTextContent(
      'สิงหาคม 2569 (1 – 31 สิงหาคม 2569)',
    );
    expect(screen.getByTestId('report-header-meta')).toHaveTextContent('ฝ่ายบัญชี');

    expect(screen.getAllByText('31,000').length).toBeGreaterThan(0);
    expect(screen.getByText(/สามหมื่นหนึ่งพันบาทถ้วน/)).toBeInTheDocument();
    expect(screen.queryByText('รายรับในสมุดบัญชีประจำเดือน')).not.toBeInTheDocument();
    expect(
      screen.queryByText('รายจ่ายที่บันทึกในสมุดบัญชี (รวมเงินเดือน/น้ำมัน)'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('คงเหลือในสมุดบัญชีประจำเดือน (รับ − จ่าย)'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('ผู้จัดทำรายงาน')).not.toBeInTheDocument();
    expect(screen.queryByText('ผู้ตรวจสอบบัญชี')).not.toBeInTheDocument();
    expect(screen.queryByText('ผู้อนุมัติ')).not.toBeInTheDocument();
    expect(
      screen.getByText(/หัก อะไหล่รถแมคโคจากบัญชีบริษัท \(รวม 0 รายการ\)/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: /4\.2 รายการค่าใช้จ่ายทั่วไปแยกตามหมวดหมู่ \(เรียงตามวันที่ครบทุกรายการ\)/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /4\.2\.1 หมวด: ซ่อมบำรุงเครื่องจักร/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /4\.2\.2 หมวด: ของใช้ทั่วไป/i })).toBeInTheDocument();
    expect(screen.getByText('อะไหล่ปั๊มไฮดรอลิก ทีม A')).toBeInTheDocument();
    expect(screen.getByText('ยางอะไหล่รถดั๊ม ทีม B')).toBeInTheDocument();
    expect(screen.getAllByText(/คลังน้ำมันลำปาง/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /พิมพ์รายงาน/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
  });

  it('switches to Report 2 (รายจ่ายแยกทีม A / B / A และ B), shows all 3 teams with 50:50 split, and filters by team', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/reports?month=2026-08']}>
        <ReportsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /รายงานรวมรายจ่ายทั้งหมดประจำเดือน/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /2\.\s*รายจ่ายแยกทีม/i }));

    expect(screen.getByTestId('report-header-period')).toHaveTextContent('1 – 31 สิงหาคม 2569');
    expect(screen.getByTestId('report-header-period')).not.toHaveTextContent(
      'สิงหาคม 2569 (1 – 31 สิงหาคม 2569)',
    );

    // Team A = 4,500; Team B = 3,200; Team AB = 17,000 (half = 8,500)
    // Net share A = 4,500 + 8,500 = 13,000
    // Net share B = 3,200 + 8,500 = 11,700
    // Total assigned = 24,700
    expect(
      screen.getByRole('heading', { name: /รายงานรายจ่ายแยกตามทีม \(ทีม A · ทีม B · ทีม A และ B\)/i }),
    ).toBeInTheDocument();

    expect(screen.getAllByText('13,000').length).toBeGreaterThan(0);
    expect(screen.getAllByText('11,700').length).toBeGreaterThan(0);
    expect(screen.getAllByText('17,000').length).toBeGreaterThan(0);
    expect(screen.getAllByText('8,500').length).toBeGreaterThan(0);
    expect(screen.getAllByText('24,700').length).toBeGreaterThan(0);

    // All three team detail tables are visible simultaneously for printing, with 3.3 grouped by category
    expect(screen.getByRole('heading', { name: /3\.3\.1 หมวด: น้ำมันรถ/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /3\.3\.2 หมวด: ของใช้ทั่วไป/i })).toBeInTheDocument();
    expect(screen.getByText('อะไหล่ปั๊มไฮดรอลิก ทีม A')).toBeInTheDocument();
    expect(screen.getByText('ยางอะไหล่รถดั๊ม ทีม B')).toBeInTheDocument();
    expect(screen.getByText('น้ำดื่มและวัสดุส่วนกลาง')).toBeInTheDocument();

    // Filter to Team A only (includes A + 50% of AB, hides Team B-only items)
    await user.selectOptions(screen.getByLabelText('กรองทีมสำหรับพิมพ์'), 'A');
    expect(screen.getByText('อะไหล่ปั๊มไฮดรอลิก ทีม A')).toBeInTheDocument();
    expect(screen.queryByText('ยางอะไหล่รถดั๊ม ทีม B')).not.toBeInTheDocument();
    expect(screen.getByText('น้ำดื่มและวัสดุส่วนกลาง')).toBeInTheDocument();
  });

  it('supports combined print mode (พิมพ์ครบทั้งชุด 1 + 2) rendering both Report 1 and Report 2 together', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/reports?month=2026-08']}>
        <ReportsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /รายงานรวมรายจ่ายทั้งหมดประจำเดือน/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /พิมพ์ครบทั้งชุด/i }));

    expect(screen.getByRole('heading', { name: /รายงานรวมรายจ่ายทั้งหมดประจำเดือน/i })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /รายงานรายจ่ายแยกตามทีม \(ทีม A · ทีม B · ทีม A และ B\)/i }),
    ).toBeInTheDocument();
  });

  it('allows switching print page orientation between A4 portrait and A4 landscape', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/reports?month=2026-08']}>
        <ReportsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /รายงานรวมรายจ่ายทั้งหมดประจำเดือน/i })).toBeInTheDocument();
    });

    const portraitBtn = screen.getByRole('button', { name: 'แนวตั้ง (A4)' });
    const landscapeBtn = screen.getByRole('button', { name: 'แนวนอน (A4)' });
    expect(portraitBtn).toHaveAttribute('aria-pressed', 'true');
    expect(landscapeBtn).toHaveAttribute('aria-pressed', 'false');
    expect(document.querySelector('style[data-reports-page-size="portrait"]')?.textContent).toContain(
      'size: A4 portrait',
    );

    await user.click(landscapeBtn);
    expect(landscapeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(portraitBtn).toHaveAttribute('aria-pressed', 'false');
    expect(document.querySelector('style[data-reports-page-size="landscape"]')?.textContent).toContain(
      'size: A4 landscape',
    );

    await user.click(portraitBtn);
    expect(portraitBtn).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('style[data-reports-page-size="portrait"]')?.textContent).toContain(
      'size: A4 portrait',
    );
  });

  it('separates monthly sand-yard excavators from พ่อหลวงพูล SDLG (E6210H) in Section 2.1 and deducts อะไหล่รถแมคโค in the sand-yard table', async () => {
    listCategories.mockResolvedValue([
      { id: FUEL_CATEGORY_ID, name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-excavator-parts', name: 'อะไหล่รถแมคโค', kind: 'expense', archived: false, sortOrder: 230 },
    ]);
    listFleetAssets.mockResolvedValue([
      { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
      { id: 'fleet-exc-sdlg', name: 'พ่อหลวงพูล SDLG (E6210H)', dailyRate: 4000, inactive: false },
    ]);
    listFleetLogs.mockResolvedValue([
      {
        id: 'flog-exc-oct-golden',
        workDate: '2026-10-03',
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
        id: 'flog-exc-oct-sdlg',
        workDate: '2026-10-05',
        assetId: 'fleet-exc-sdlg',
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'พี่นิก', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: 'พ่อหลวงพูล SDLG (E6210H)',
      },
    ]);
    listWorkLogs.mockResolvedValue([]);
    listAllWorkPeriodSummaries.mockResolvedValue([]);
    listLedgerEntries.mockResolvedValue([
      {
        id: 'led-part-1',
        date: '2026-10-10',
        description: 'การ์ดรถแมคโคร',
        categoryId: 'cat-excavator-parts',
        entryType: 'expense',
        quantity: 1,
        amount: 1000,
        source: 'manual',
      },
      {
        id: 'led-part-2',
        date: '2026-10-12',
        description: 'จาระบีตราจระเข้',
        categoryId: 'cat-excavator-parts',
        entryType: 'expense',
        quantity: 1,
        amount: 800,
        source: 'manual',
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/reports?month=2026-10']}>
        <ReportsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /รายงานรวมรายจ่ายทั้งหมดประจำเดือน/i })).toBeInTheDocument();
    });

    const sandYardTable = screen.getByRole('table', {
      name: 'ตารางสรุปรถขุดแม็คโครรายเดือน (ท่าทราย)',
    });
    expect(sandYardTable).toHaveTextContent('SK200-8 (น้องโกลเด้น)');
    expect(sandYardTable).not.toHaveTextContent('พ่อหลวงพูล SDLG (E6210H)');
    expect(sandYardTable).toHaveTextContent('หัก อะไหล่รถแมคโคจากบัญชีบริษัท (รวม 2 รายการ)');
    expect(sandYardTable).toHaveTextContent('-1,800');
    expect(sandYardTable).toHaveTextContent('2,000'); // net rental 3,800 - 1,800 = 2,000
    expect(sandYardTable).toHaveTextContent('2,700'); // total cost 2,000 + 700 driver = 2,700

    const halfMonthTable = screen.getByRole('table', {
      name: 'ตารางสรุปตัดรอบครึ่งเดือน พ่อหลวงพูล SDLG (E6210H)',
    });
    expect(halfMonthTable).toHaveTextContent('งวดที่ 1 (วันที่ 1–15');
    expect(halfMonthTable).toHaveTextContent('4,000');
    expect(halfMonthTable).toHaveTextContent('4,700');
  });
});

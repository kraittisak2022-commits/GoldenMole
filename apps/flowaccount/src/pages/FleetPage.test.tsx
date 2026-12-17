import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeFleetLogMeta } from '../lib/fleetMeta';
import { serializeDailyPeriodMeta } from '../lib/payrollMeta';
import type { FaCategory, FaEmployee, FaFleetAsset, FaFleetLog, FaWorkPeriodSummary } from '../types';
import FleetPage from './FleetPage';

const listFleetLogs = vi.fn<() => Promise<FaFleetLog[]>>();
const upsertFleetLog = vi.fn();
const listFleetAssets = vi.fn<() => Promise<FaFleetAsset[]>>();
const saveFleetAsset = vi.fn();
const setFleetAssetInactive = vi.fn();
const listCategories = vi.fn<() => Promise<FaCategory[]>>();
const listEmployees = vi.fn<() => Promise<FaEmployee[]>>();
const listAllWorkPeriodSummaries = vi.fn<() => Promise<FaWorkPeriodSummary[]>>();
const syncGoldenMoleFleetMonth = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { username: 'boss', displayName: 'Boss', role: 'SuperAdmin' },
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../data/fleetLogs', () => ({
  listFleetLogs: () => listFleetLogs(),
  createFleetLog: vi.fn(),
  upsertFleetLog: (...args: unknown[]) => upsertFleetLog(...args),
  deleteFleetLog: vi.fn(),
}));

vi.mock('../data/fleetAssets', () => ({
  listFleetAssets: () => listFleetAssets(),
  saveFleetAsset: (...args: unknown[]) => saveFleetAsset(...args),
  setFleetAssetInactive: (...args: unknown[]) => setFleetAssetInactive(...args),
}));

vi.mock('../data/categories', () => ({
  listCategories: () => listCategories(),
}));

vi.mock('../data/employees', () => ({
  listEmployees: () => listEmployees(),
}));

vi.mock('../data/workPeriodSummaries', () => ({
  listAllWorkPeriodSummaries: () => listAllWorkPeriodSummaries(),
}));

vi.mock('../data/ledger', () => ({
  listLedgerEntries: () => Promise.resolve([]),
}));

vi.mock('../data/goldenMoleFleet', async () => {
  const actual = await vi.importActual<typeof import('../lib/goldenMoleFleet')>(
    '../lib/goldenMoleFleet',
  );
  return {
    canSyncGoldenMoleFleetMonth: actual.canSyncGoldenMoleFleetMonth,
    syncGoldenMoleFleetMonth: (...args: unknown[]) => syncGoldenMoleFleetMonth(...args),
  };
});

describe('FleetPage excavator monthly tab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    syncGoldenMoleFleetMonth.mockResolvedValue({
      synced: true,
      stats: {
        monthKey: '2026-11',
        truckDayRecords: 114,
        excavatorDayRecords: 141,
        activeTruckCount: 5,
        activeExcavatorCount: 5,
        createdAssetCount: 0,
      },
      upsertedLogCount: 255,
      deletedLogCount: 0,
      createdAssetCount: 0,
    });
    listCategories.mockResolvedValue([]);
    listFleetAssets.mockResolvedValue([
      { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
    ]);
    listFleetLogs.mockResolvedValue([
      {
        id: 'flog-exc-2026-10-golden-01',
        workDate: '2026-10-01',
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
    listEmployees.mockResolvedValue([
      { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    ]);
    listAllWorkPeriodSummaries.mockResolvedValue([
      {
        id: 'wps-1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-d1',
        paid: true,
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
    ]);
  });

  it('loads payroll summaries and shows driver OT without รวมวันทำงานเครื่องจักร card on excavator tab', async () => {
    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-10']}>
        <FleetPage />
      </MemoryRouter>,
    );

    const user = userEvent.setup();
    const excTab = await screen.findByRole('tab', { name: 'รถแม็คโคร (รายเดือน)' });
    await user.click(excTab);

    await waitFor(() => {
      expect(screen.getByText('OT คนขับรถ (จากเงินเดือน)')).toBeInTheDocument();
    });

    expect(screen.queryByText('รวมวันทำงานเครื่องจักร')).not.toBeInTheDocument();
    expect(screen.getByText('500 บาท')).toBeInTheDocument();
    expect(screen.getByText('5,000 บาท')).toBeInTheDocument();
  });

  it('opens directly on the excavator tab when ?tab=excavators is in the URL', async () => {
    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-10&tab=excavators']}>
        <FleetPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('OT คนขับรถ (จากเงินเดือน)')).toBeInTheDocument();
    });
    expect(screen.getByRole('tab', { name: 'รถแม็คโคร (รายเดือน)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('keeps the trucks month selector compact inline with period toggle and action buttons', async () => {
    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-10']}>
        <FleetPage />
      </MemoryRouter>,
    );

    const monthSelect = await screen.findByLabelText('เลือกเดือน');
    expect(monthSelect.className).toContain('w-auto');
    expect(screen.getByRole('button', { name: 'เดือนก่อน' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'เดือนถัดไป' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'งวด 1 (วันที่ 1–15)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: '+ เพิ่มรถบรรทุก' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ เพิ่มงานรายเที่ยว' })).toBeInTheDocument();
  });

  it('shows รวมค่ารถทั้งเดือน (งวด 1 + 2 daily + trip, excluding excavator & other months) instead of รวมวันทำงานทั้งหมด', async () => {
    listFleetAssets.mockResolvedValue([
      { id: 'fleet-truck-1', name: 'รถพี่โก', dailyRate: 3000, inactive: false },
      { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
    ]);
    listFleetLogs.mockResolvedValue([
      // Oct P1 truck daily: 3,000
      {
        id: 'flog-td-p1',
        workDate: '2026-10-03',
        assetId: 'fleet-truck-1',
        driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ', paid: true }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถพี่โก',
      },
      // Oct P1 truck trip: 1,200
      {
        id: 'flog-tt-p1',
        workDate: '2026-10-05',
        assetId: 'fleet-truck-1',
        driverName: encodeFleetLogMeta({
          kind: 'truck_trip',
          periodKey: '2026-10:1-15',
          truckType: 'รถหกล้อ',
          driver: 'พี่โก',
          route: 'บ้านปลวก',
          advance: 0,
        }),
        workDays: 4,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 1200,
        dailyRateSnapshot: 300,
        assetNameSnapshot: 'รถพี่โก',
      },
      // Oct P2 truck daily: 6,000
      {
        id: 'flog-td-p2',
        workDate: '2026-10-18',
        assetId: 'fleet-truck-1',
        driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ', paid: false }),
        workDays: 2,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 6000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถพี่โก',
      },
      // Oct P2 truck trip: 900
      {
        id: 'flog-tt-p2',
        workDate: '2026-10-20',
        assetId: 'fleet-truck-1',
        driverName: encodeFleetLogMeta({
          kind: 'truck_trip',
          periodKey: '2026-10:16-end',
          truckType: 'รถหกล้อ',
          driver: 'พี่โก',
          route: 'ท่าทราย',
          advance: 0,
        }),
        workDays: 3,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 900,
        dailyRateSnapshot: 300,
        assetNameSnapshot: 'รถพี่โก',
      },
      // Oct excavator (must NOT be counted in truck monthly total)
      {
        id: 'flog-exc-oct',
        workDate: '2026-10-01',
        assetId: 'fleet-exc-golden',
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'ลุงสมจิตร', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3800,
        dailyRateSnapshot: 3800,
        assetNameSnapshot: 'SK200-8 (น้องโกลเด้น)',
      },
      // Sep truck daily (other month, must NOT be counted)
      {
        id: 'flog-td-sep',
        workDate: '2026-09-10',
        assetId: 'fleet-truck-1',
        driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ', paid: true }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 9999,
        dailyRateSnapshot: 9999,
        assetNameSnapshot: 'รถพี่โก',
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-10']}>
        <FleetPage />
      </MemoryRouter>,
    );

    // Full month truck total = 3,000 + 1,200 + 6,000 + 900 = 11,100 บาท
    await waitFor(() => {
      expect(screen.getByText('รวมค่ารถทั้งเดือน')).toBeInTheDocument();
    });
    expect(screen.queryByText('รวมวันทำงานทั้งหมด')).not.toBeInTheDocument();
    expect(screen.getByText('11,100 บาท')).toBeInTheDocument();
    // Period 1 total = 3,000 + 1,200 = 4,200 บาท
    expect(screen.getByText('4,200 บาท')).toBeInTheDocument();

    // Switch to period 2 -> monthly total stays 11,100 บาท while period total updates to 6,900 บาท
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'งวด 2 (วันที่ 16–สิ้นเดือน)' }));
    expect(screen.getByText('11,100 บาท')).toBeInTheDocument();
    expect(screen.getByText('6,900 บาท')).toBeInTheDocument();
  });

  it('does not sync or render the GoldenMole sync bar for October 2026', async () => {
    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-10']}>
        <FleetPage />
      </MemoryRouter>,
    );

    await screen.findByLabelText('เลือกเดือน');
    expect(syncGoldenMoleFleetMonth).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'ดึงการใช้รถจากเว็บหลัก' })).not.toBeInTheDocument();
  });

  it('auto-syncs November 2026 from GoldenMole and supports manual force sync', async () => {
    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-11']}>
        <FleetPage />
      </MemoryRouter>,
    );

    const syncBtn = await screen.findByRole('button', { name: 'ดึงการใช้รถจากเว็บหลัก' });
    await waitFor(() => {
      expect(syncGoldenMoleFleetMonth).toHaveBeenCalledWith('2026-11', { mode: 'auto' });
    });

    const user = userEvent.setup();
    await user.click(syncBtn);

    await waitFor(() => {
      expect(syncGoldenMoleFleetMonth).toHaveBeenCalledWith('2026-11', { mode: 'force' });
    });
    expect(
      await screen.findByText(/ดึงข้อมูลการใช้รถจากเว็บหลักประจำเดือน พฤศจิกายน 2569 แล้ว/),
    ).toBeInTheDocument();
  });

  it('auto-syncs when switching month from October 2026 to November 2026', async () => {
    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-10']}>
        <FleetPage />
      </MemoryRouter>,
    );

    const nextBtn = await screen.findByRole('button', { name: 'เดือนถัดไป' });
    expect(syncGoldenMoleFleetMonth).not.toHaveBeenCalled();

    const user = userEvent.setup();
    await user.click(nextBtn);

    await waitFor(() => {
      expect(syncGoldenMoleFleetMonth).toHaveBeenCalledWith('2026-11', { mode: 'auto' });
    });
    expect(screen.getByRole('button', { name: 'ดึงการใช้รถจากเว็บหลัก' })).toBeInTheDocument();
  });

  it('renders รับเงินแล้ว checkbox per truck, disables zero-day trucks, and persists paid status for the active period only', async () => {
    let logsDb: FaFleetLog[] = [
      {
        id: 'flog-gm-td-2026-11-16-pgo',
        workDate: '2026-11-16',
        assetId: 'fleet-truck-pgo',
        driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ', paid: false, note: '' }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถพี่โก',
      },
      {
        id: 'flog-gm-td-2026-11-17-pgo',
        workDate: '2026-11-17',
        assetId: 'fleet-truck-pgo',
        driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ', paid: false, note: '' }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถพี่โก',
      },
      // Period 1 log for same truck -> must NOT be modified when toggling Period 2 checkbox
      {
        id: 'flog-gm-td-2026-11-05-pgo',
        workDate: '2026-11-05',
        assetId: 'fleet-truck-pgo',
        driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ', paid: false, note: '' }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถพี่โก',
      },
    ];

    listFleetAssets.mockResolvedValue([
      { id: 'fleet-truck-pgo', name: 'รถพี่โก', dailyRate: 3000, inactive: false },
      { id: 'fleet-truck-oat', name: 'รถโอ๊ต', dailyRate: 3000, inactive: false },
    ]);
    listFleetLogs.mockImplementation(async () => logsDb);
    upsertFleetLog.mockImplementation(async (input: FaFleetLog) => {
      logsDb = logsDb.map((l) => (l.id === input.id ? { ...l, ...input } : l));
      return input;
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-11']}>
        <FleetPage />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: 'งวด 2 (วันที่ 16–สิ้นเดือน)' }));

    const pgoCheckbox = screen.getByRole('checkbox', { name: 'รับเงินแล้ว รถพี่โก' });
    const oatCheckbox = screen.getByRole('checkbox', { name: 'รับเงินแล้ว รถโอ๊ต' });

    expect(pgoCheckbox).not.toBeChecked();
    expect(oatCheckbox).toBeDisabled();

    // Check paid for Period 2 -> updates both Period 2 logs only (not Period 1)
    await user.click(pgoCheckbox);
    await waitFor(() => {
      expect(upsertFleetLog).toHaveBeenCalledTimes(2);
    });
    expect(pgoCheckbox).toBeChecked();
    expect(screen.getByText('จ่ายแล้ว')).toBeInTheDocument();
    expect(logsDb.find((l) => l.id === 'flog-gm-td-2026-11-05-pgo')?.driverName).toContain('"paid":false');

    // Uncheck paid -> clears paid & 'จ่ายแล้ว'
    upsertFleetLog.mockClear();
    await user.click(pgoCheckbox);
    await waitFor(() => {
      expect(upsertFleetLog).toHaveBeenCalledTimes(2);
    });
    expect(pgoCheckbox).not.toBeChecked();
    expect(screen.queryByText('จ่ายแล้ว')).not.toBeInTheDocument();
  });

  it('allows renaming a truck and hiding an inactive truck in months with 0 days while keeping it visible in past months with logs', async () => {
    let assetsDb: FaFleetAsset[] = [
      { id: 'fleet-truck-pgo', name: 'รถพี่โก', dailyRate: 3000, inactive: false },
      { id: 'fleet-truck-oat', name: 'รถโอ๊ต', dailyRate: 3000, inactive: false },
    ];
    listFleetAssets.mockImplementation(async () => [...assetsDb]);
    listFleetLogs.mockResolvedValue([
      {
        id: 'flog-td-2026-10-05-oat',
        workDate: '2026-10-05',
        assetId: 'fleet-truck-oat',
        driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: 'รถหกล้อ', paid: true }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถโอ๊ต',
      },
    ]);
    saveFleetAsset.mockImplementation(async (input: { id?: string; name: string; dailyRate: number; inactive?: boolean }) => {
      const updated: FaFleetAsset = {
        id: input.id || 'fleet-new',
        name: input.name,
        dailyRate: input.dailyRate,
        inactive: input.inactive ?? false,
      };
      assetsDb = assetsDb.map((a) => (a.id === updated.id ? updated : a));
      return updated;
    });
    setFleetAssetInactive.mockImplementation(async (id: string, inactive: boolean) => {
      assetsDb = assetsDb.map((a) => (a.id === id ? { ...a, inactive } : a));
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-11']}>
        <FleetPage />
      </MemoryRouter>,
    );

    // Rename รถพี่โก -> รถพี่โก (ใหม่)
    await user.click(await screen.findByRole('button', { name: 'แก้ไขข้อมูลรถ รถพี่โก' }));
    const editDialog = screen.getByRole('dialog', { name: 'แก้ไขข้อมูลรถ · รถพี่โก' });
    const nameInput = editDialog.querySelector('#et-name') as HTMLInputElement;
    await user.clear(nameInput);
    await user.type(nameInput, 'รถพี่โก (ใหม่)');
    await user.click(screen.getByRole('button', { name: 'บันทึกการแก้ไข' }));

    await waitFor(() => {
      expect(saveFleetAsset).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'fleet-truck-pgo', name: 'รถพี่โก (ใหม่)', dailyRate: 3000 }),
      );
      expect(screen.getByRole('button', { name: 'แก้ไขข้อมูลรถ รถพี่โก (ใหม่)' })).toBeInTheDocument();
    });

    // Hide รถโอ๊ต (0 logs in Nov 2026 -> disappears from Nov table into hidden strip)
    await user.click(screen.getByRole('button', { name: 'แก้ไขข้อมูลรถ รถโอ๊ต' }));
    await user.click(screen.getByRole('button', { name: 'หยุดวิ่ง / ซ่อนรถคันนี้' }));

    await waitFor(() => {
      expect(setFleetAssetInactive).toHaveBeenCalledWith('fleet-truck-oat', true);
      expect(screen.queryByRole('button', { name: 'แก้ไขข้อมูลรถ รถโอ๊ต' })).not.toBeInTheDocument();
      expect(screen.getByText(/รถที่หยุดวิ่ง \/ ซ่อนไว้ \(1 คัน\)/)).toBeInTheDocument();
    });

    // Navigate back to Oct 2026 (where รถโอ๊ต has logs -> still visible with หยุดวิ่ง badge!)
    await user.click(screen.getByRole('button', { name: 'เดือนก่อน' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'แก้ไขข้อมูลรถ รถโอ๊ต' })).toBeInTheDocument();
      expect(screen.getByText('หยุดวิ่ง')).toBeInTheDocument();
    });
  });

  it('opens สลิปรถแม็คโคร tab directly from พิมพ์สลิปรวม button on the excavator tab', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/fleet?month=2026-10&tab=excavators']}>
        <FleetPage />
      </MemoryRouter>,
    );

    const bundleBtn = await screen.findByRole('button', { name: /พิมพ์สลิปรวม/ });
    await user.click(bundleBtn);

    expect(screen.getByRole('tab', { name: 'สลิปรถแม็คโคร' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.getByRole('article', { name: 'สลิปรวมค่าเช่ารถแม็คโครรายเดือน' }),
    ).toBeInTheDocument();
    expect(screen.getByText('3,800 บาท')).toBeInTheDocument();
  });
});

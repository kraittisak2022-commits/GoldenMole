import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { encodeFleetLogMeta } from '../lib/fleetMeta';
import { serializeDailyPeriodMeta } from '../lib/payrollMeta';
import type { FaEmployee, FaFleetAsset, FaFleetLog, FaWorkPeriodSummary } from '../types';
import ExcavatorMonthlyPanel from './ExcavatorMonthlyPanel';

const EXCAVATORS: FaFleetAsset[] = [
  { id: 'fleet-exc-golden', name: 'SK200-8 (น้องโกลเด้น)', dailyRate: 3800, inactive: false },
  { id: 'fleet-exc-yak', name: 'SK200-10 (พี่ยักษ์ใหญ่)', dailyRate: 3900, inactive: false },
];

const EMPLOYEES: FaEmployee[] = [
  { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
  { id: 'emp-d2', name: 'นุ', type: 'daily_driver', basePay: 600, inactive: false },
];

const LOGS: FaFleetLog[] = [
  {
    id: 'flog-exc-1',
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
];

const SUMMARIES: FaWorkPeriodSummary[] = [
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
    id: 'wps-3',
    periodKey: '2026-10:16-end',
    employeeId: 'emp-d2',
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

describe('ExcavatorMonthlyPanel', () => {
  it('removes the รวมวันทำงานเครื่องจักร KPI card while displaying driver OT from payroll and keeping per-machine work days', async () => {
    const onToggleDay = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <ExcavatorMonthlyPanel
          monthKey="2026-10"
          excavators={EXCAVATORS}
          logs={LOGS}
          employees={EMPLOYEES}
          periodSummaries={SUMMARIES}
          busy={false}
          onToggleDay={onToggleDay}
        />
      </MemoryRouter>,
    );

    // Top summary card "รวมวันทำงานเครื่องจักร" must be removed
    expect(screen.queryByText('รวมวันทำงานเครื่องจักร')).not.toBeInTheDocument();

    // Driver OT KPI & overview total KPI (rental 3,800 + driver 700 + OT 900 = 5,400)
    expect(screen.getByText('OT คนขับรถ (จากเงินเดือน)')).toBeInTheDocument();
    expect(screen.getByText('900 บาท')).toBeInTheDocument();
    expect(screen.getByText('9 ชม. (งวด 1+2)')).toBeInTheDocument();
    expect(screen.getByText('รวมต้นทุนรถขุด (เข้าภาพรวม)')).toBeInTheDocument();
    expect(screen.getByText('5,400 บาท')).toBeInTheDocument();
    expect(screen.getByText('3,800 บาท')).toBeInTheDocument();
    expect(screen.getByText('700 บาท')).toBeInTheDocument();

    // Per-machine summary table follows รวมสุทธิ − หัก ค่าคนขับ = ค่าเช่ารถ and hides aggregate total days
    const summaryTable = screen.getAllByRole('table')[0];
    const summaryHeaders = within(summaryTable)
      .getAllByRole('columnheader')
      .map((th) => th.textContent?.trim());
    expect(summaryHeaders).toEqual([
      'รหัส / รุ่นเครื่องจักร',
      'คนขับประจำรถ',
      'รวมสุทธิ/วัน',
      'ค่าคนขับ/วัน',
      'วันทำงาน',
      'รวมสุทธิ',
      'หัก ค่าคนขับ',
      'หัก สำรองจ่ายเจ้าของรถ',
      'ค่าเช่ารถ',
      'OT งวด 1',
      'OT งวด 2',
      'รวม OT คนขับ',
      'จ่ายตรง(ไม่เข้าสมุด)',
      'จ่ายแล้ว',
    ]);

    const goldenRow = within(summaryTable).getByText('SK200-8 (น้องโกลเด้น)').closest('tr')!;
    const goldenCells = within(goldenRow).getAllByRole('cell');
    expect(goldenCells[2]).toHaveTextContent('4,500');
    expect(goldenCells[3]).toHaveTextContent('700');
    expect(goldenCells[4]).toHaveTextContent('1 วัน');
    expect(goldenCells[5]).toHaveTextContent('4,500');
    expect(goldenCells[6]).toHaveTextContent('-700');
    expect(goldenCells[7]).toHaveTextContent('0');
    expect(goldenCells[8]).toHaveTextContent('3,800');
    expect(goldenCells[9]).toHaveTextContent('400');
    expect(goldenCells[9]).toHaveTextContent('4 ชม.');
    expect(goldenCells[10]).toHaveTextContent('300');
    expect(goldenCells[10]).toHaveTextContent('3 ชม.');
    expect(goldenCells[11]).toHaveTextContent('700');
    expect(goldenCells[11]).toHaveTextContent('7 ชม.');

    const yakRow = within(summaryTable).getByText('SK200-10 (พี่ยักษ์ใหญ่)').closest('tr')!;
    const yakCells = within(yakRow).getAllByRole('cell');
    expect(yakCells[2]).toHaveTextContent('4,550');
    expect(yakCells[3]).toHaveTextContent('650');
    expect(yakCells[4]).toHaveTextContent('0 วัน');
    expect(yakCells[5]).toHaveTextContent('0');
    expect(yakCells[6]).toHaveTextContent('0');
    expect(yakCells[7]).toHaveTextContent('0');
    expect(yakCells[8]).toHaveTextContent('0');
    expect(yakCells[9]).toHaveTextContent('—');
    expect(yakCells[10]).toHaveTextContent('200');
    expect(yakCells[11]).toHaveTextContent('200');

    const partsRow = within(summaryTable)
      .getByText(/หัก อะไหล่รถแมคโคจากบัญชีบริษัท \(รวม 0 รายการ\)/)
      .closest('tr')!;
    const partsCells = within(partsRow).getAllByRole('cell');
    expect(partsCells[1]).toHaveTextContent('0');
    expect(partsCells[2]).toHaveTextContent('0');

    const totalRow = within(summaryTable).getByText('รวมทั้งสิ้น (2 คัน)').closest('tr')!;
    const totalCells = within(totalRow).getAllByRole('cell');
    expect(totalCells[1]).toHaveTextContent('—'); // no aggregate work days
    expect(totalCells[2]).toHaveTextContent('4,500');
    expect(totalCells[3]).toHaveTextContent('-700');
    expect(totalCells[4]).toHaveTextContent('0');
    expect(totalCells[5]).toHaveTextContent('3,800');
    expect(totalCells[6]).toHaveTextContent('400');
    expect(totalCells[7]).toHaveTextContent('500');
    expect(totalCells[8]).toHaveTextContent('900');

    // Link to manage OT on Payroll page
    const payrollLink = screen.getByRole('link', { name: /จัดการ OT หน้าเงินเดือน/ });
    expect(payrollLink).toHaveAttribute('href', '/payroll?month=2026-10');

    // Daily matrix keeps รวมวันทำงาน (วัน) per machine, without aggregate days in total columns
    const dailyTable = screen.getAllByRole('table')[1];
    const workDaysRow = within(dailyTable).getByText('รวมวันทำงาน (วัน)').closest('tr')!;
    const workDaysCells = within(workDaysRow).getAllByRole('cell');
    expect(workDaysCells.slice(-3).map((c) => c.textContent)).toEqual(['—', '—', '—']);

    const user = userEvent.setup();
    const toggleButtons = within(dailyTable).getAllByRole('button');
    await user.click(toggleButtons[0]);
    expect(onToggleDay).toHaveBeenCalledTimes(1);
  });

  it('excludes พ่อหลวงพูล SDLG (E6210H) from the top monthly summary table while keeping it in the half-month cutoff table below and daily grid', () => {
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const sdlgLogs: FaFleetLog[] = [
      ...LOGS,
      {
        id: 'f-sdlg-p1',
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
      {
        id: 'f-sdlg-p2',
        workDate: '2026-10-20',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({ kind: 'excavator_daily', driver: 'พี่นิก', driverWage: 700 }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
    ];

    render(
      <MemoryRouter>
        <ExcavatorMonthlyPanel
          monthKey="2026-10"
          excavators={[...EXCAVATORS, sdlgAsset]}
          logs={sdlgLogs}
          employees={EMPLOYEES}
          periodSummaries={[]}
          monthLedgerExpenses={[
            {
              id: 'led-parts-oct',
              date: '2026-10-12',
              description: 'กรองน้ำมันเครื่องแม็คโคร',
              categoryId: 'cat-excavator-parts',
              entryType: 'expense',
              quantity: 1,
              amount: 800,
              source: 'manual',
            },
          ]}
          busy={false}
          onToggleDay={vi.fn().mockResolvedValue(undefined)}
        />
      </MemoryRouter>,
    );

    // Top summary table omits พ่อหลวงพูล SDLG (E6210H) and sums ONLY the 2 monthly sand-yard excavators (3,800 - 800 parts = 3,000)
    const summaryTable = screen.getAllByRole('table')[0];
    expect(
      within(summaryTable).queryByText('พ่อหลวงพูล SDLG (E6210H)'),
    ).not.toBeInTheDocument();
    const monthlyFooter = within(summaryTable).getByText('รวมทั้งสิ้น (2 คัน)').closest('tr')!;
    const monthlyFooterCells = within(monthlyFooter).getAllByRole('cell');
    expect(monthlyFooterCells[2]).toHaveTextContent('4,500'); // gross of monthly machines only (not +9,400 SDLG)
    expect(monthlyFooterCells[3]).toHaveTextContent('-700'); // driver of monthly machines only
    expect(monthlyFooterCells[4]).toHaveTextContent('-800'); // parts deduction applied to sand-yard machines
    expect(monthlyFooterCells[5]).toHaveTextContent('3,000'); // 3,800 - 800 = 3,000 net payable for sand-yard machines

    const cutoffTable = screen.getByRole('table', {
      name: 'สรุปตัดรอบครึ่งเดือน พ่อหลวงพูล SDLG (E6210H)',
    });
    const headers = within(cutoffTable)
      .getAllByRole('columnheader')
      .map((th) => th.textContent?.trim());
    expect(headers).toEqual([
      'รอบตัดบัญชี',
      'วันทำงาน',
      'รวมสุทธิ',
      'หัก ค่าคนขับ',
      'หัก สำรองจ่ายเจ้าของรถ',
      'ค่าเช่ารถ',
      'OT คนขับ',
      'จ่ายตรง(ไม่เข้าสมุด)',
      'จ่ายแล้ว',
    ]);

    const p1Row = within(cutoffTable).getByText(/งวดที่ 1 \(วันที่ 1–15/).closest('tr')!;
    const p1Cells = within(p1Row).getAllByRole('cell');
    expect(p1Cells.slice(0, 7).map((td) => td.textContent?.trim())).toEqual([
      'งวดที่ 1 (วันที่ 1–15 ตุลาคม 2569)',
      '1 วัน',
      '4,700',
      '-700',
      '0',
      '4,000',
      '—',
    ]);

    const p2Row = within(cutoffTable).getByText(/งวดที่ 2 \(วันที่ 16–31/).closest('tr')!;
    const p2Cells = within(p2Row).getAllByRole('cell');
    expect(p2Cells.slice(0, 7).map((td) => td.textContent?.trim())).toEqual([
      'งวดที่ 2 (วันที่ 16–31 ตุลาคม 2569)',
      '1 วัน',
      '4,700',
      '-700',
      '0',
      '4,000',
      '—',
    ]);

    const totalRow = within(cutoffTable).getByText('รวมทั้งเดือน').closest('tr')!;
    const totalCells = within(totalRow).getAllByRole('cell');
    expect(totalCells.slice(0, 7).map((td) => td.textContent?.trim())).toEqual([
      'รวมทั้งเดือน',
      '2 วัน',
      '9,400',
      '-1,400',
      '0',
      '8,000',
      '0',
    ]);

    expect(screen.getByText('รวมงวด 1 (1–15)')).toBeInTheDocument();
    expect(screen.getByText('รวมงวด 2 (16–31)')).toBeInTheDocument();
  });

  it('calls onTogglePaid for both monthly excavators and half-month cutoff periods', async () => {
    const user = userEvent.setup();
    const onTogglePaid = vi.fn().mockResolvedValue(undefined);
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const combinedLogs: FaFleetLog[] = [
      ...LOGS,
      {
        id: 'f-sdlg-p1',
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
    ];

    render(
      <MemoryRouter>
        <ExcavatorMonthlyPanel
          monthKey="2026-10"
          excavators={[...EXCAVATORS, sdlgAsset]}
          logs={combinedLogs}
          employees={EMPLOYEES}
          periodSummaries={[]}
          busy={false}
          onToggleDay={vi.fn().mockResolvedValue(undefined)}
          onTogglePaid={onTogglePaid}
        />
      </MemoryRouter>,
    );

    await user.click(screen.getByLabelText('จ่ายแล้ว SK200-8 (น้องโกลเด้น)'));
    expect(onTogglePaid).toHaveBeenCalledWith(
      expect.objectContaining({
        asset: EXCAVATORS[0],
        paid: true,
      }),
    );

    await user.click(screen.getByLabelText('จ่ายแล้ว พ่อหลวงพูล SDLG (E6210H) งวดที่ 1'));
    expect(onTogglePaid).toHaveBeenCalledWith(
      expect.objectContaining({
        asset: sdlgAsset,
        half: '1-15',
        paid: true,
      }),
    );
  });

  it('calls onToggleRentalDirectPaid for monthly and half-month excavators and displays direct-paid badge', async () => {
    const user = userEvent.setup();
    const onToggleRentalDirectPaid = vi.fn().mockResolvedValue(undefined);
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const combinedLogs: FaFleetLog[] = [
      {
        ...LOGS[0],
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'ลุงสมจิตร',
          driverWage: 700,
          rentalDirectPaid: true,
        }),
      },
      {
        id: 'f-sdlg-p1',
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
    ];

    render(
      <MemoryRouter>
        <ExcavatorMonthlyPanel
          monthKey="2026-10"
          excavators={[...EXCAVATORS, sdlgAsset]}
          logs={combinedLogs}
          employees={EMPLOYEES}
          periodSummaries={[]}
          busy={false}
          onToggleDay={vi.fn().mockResolvedValue(undefined)}
          onToggleRentalDirectPaid={onToggleRentalDirectPaid}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('ค่าเช่าจ่ายตรง')).toBeInTheDocument();
    const goldenDirect = screen.getByLabelText('ค่าเช่ารถจ่ายตรง SK200-8 (น้องโกลเด้น)');
    expect(goldenDirect).toBeChecked();
    await user.click(goldenDirect);
    expect(onToggleRentalDirectPaid).toHaveBeenCalledWith(
      expect.objectContaining({
        asset: EXCAVATORS[0],
        rentalDirectPaid: false,
      }),
    );

    await user.click(screen.getByLabelText('ค่าเช่ารถจ่ายตรง พ่อหลวงพูล SDLG (E6210H) งวดที่ 1'));
    expect(onToggleRentalDirectPaid).toHaveBeenCalledWith(
      expect.objectContaining({
        asset: sdlgAsset,
        half: '1-15',
        rentalDirectPaid: true,
      }),
    );
  });

  it('displays non-parts owner-advance deductions and lets user link a non-parts ledger expense to deduct from an excavator', async () => {
    const user = userEvent.setup();
    const onSaveOwnerAdvance = vi.fn().mockResolvedValue(undefined);
    const logsWithAdv: FaFleetLog[] = [
      ...LOGS,
      {
        id: 'f-adv-1',
        workDate: '2026-10-23',
        assetId: EXCAVATORS[0].id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_owner_advance',
          description: 'เบิกเงินสดล่วงหน้าเจ้าของรถ',
          ledgerEntryId: 'led-existing-1',
        }),
        workDays: 0,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 2600,
        dailyRateSnapshot: 0,
        assetNameSnapshot: EXCAVATORS[0].name,
      },
    ];

    render(
      <MemoryRouter>
        <ExcavatorMonthlyPanel
          monthKey="2026-10"
          excavators={EXCAVATORS}
          logs={logsWithAdv}
          employees={EMPLOYEES}
          periodSummaries={[]}
          monthLedgerExpenses={[
            {
              id: 'led-non-part-adv',
              date: '2026-10-25',
              description: 'สำรองจ่ายค่าซ่อมภายนอก',
              categoryId: 'cat-general',
              entryType: 'expense',
              quantity: 1,
              amount: 1200,
              source: 'manual',
            },
          ]}
          busy={false}
          onToggleDay={vi.fn().mockResolvedValue(undefined)}
          onSaveOwnerAdvance={onSaveOwnerAdvance}
        />
      </MemoryRouter>,
    );

    // SK200-8 rental 3,800 - 2,600 = 1,200 net payable
    const summaryTable = screen.getAllByRole('table')[0];
    const goldenRow = within(summaryTable).getByText('SK200-8 (น้องโกลเด้น)').closest('tr')!;
    const goldenCells = within(goldenRow).getAllByRole('cell');
    expect(goldenCells[7]).toHaveTextContent('-2,600');
    expect(goldenCells[8]).toHaveTextContent('1,200');

    const advTable = screen.getByRole('table', { name: 'รายการหักสำรองจ่ายให้เจ้าของรถแม็คโคร' });
    expect(within(advTable).getByText('เบิกเงินสดล่วงหน้าเจ้าของรถ')).toBeInTheDocument();
    expect(within(advTable).getByText('23/10/2569')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '+ เพิ่มรายการหักเจ้าของรถ' }));
    const dialog = screen.getByRole('dialog', {
      name: 'เพิ่มรายการหักสำรองจ่ายให้เจ้าของรถแม็คโคร',
    });
    await user.selectOptions(
      within(dialog).getByLabelText('ดึงจากรายการในสมุดบัญชีเดือนนี้ (ไม่บังคับ)'),
      'led-non-part-adv',
    );
    await user.click(within(dialog).getByRole('button', { name: 'บันทึกยอดหักเจ้าของรถ' }));

    expect(onSaveOwnerAdvance).toHaveBeenCalledWith(
      expect.objectContaining({
        asset: EXCAVATORS[0],
        workDate: '2026-10-25',
        description: 'สำรองจ่ายค่าซ่อมภายนอก',
        amount: 1200,
        ledgerEntryId: 'led-non-part-adv',
      }),
    );
  });

  it('deducts all อะไหล่รถแมคโค ledger expenses (including previously linked ones using live ledger amounts) in a single summary row at the bottom of the 4-car table', () => {
    const logsWithOldPartAdv: FaFleetLog[] = [
      ...LOGS,
      {
        id: 'f-adv-old-part',
        workDate: '2026-10-10',
        assetId: EXCAVATORS[0].id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_owner_advance',
          description: 'การ์ดรถแมคโคร',
          ledgerEntryId: 'led-part-card',
        }),
        workDays: 0,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 2600, // stale snapshot amount
        dailyRateSnapshot: 0,
        assetNameSnapshot: EXCAVATORS[0].name,
      },
    ];

    render(
      <MemoryRouter>
        <ExcavatorMonthlyPanel
          monthKey="2026-10"
          excavators={EXCAVATORS}
          logs={logsWithOldPartAdv}
          employees={EMPLOYEES}
          periodSummaries={[]}
          monthLedgerExpenses={[
            {
              id: 'led-part-card',
              date: '2026-10-10',
              description: 'การ์ดรถแมคโคร',
              categoryId: 'cat-excavator-parts',
              entryType: 'expense',
              quantity: 1,
              amount: 1000, // updated live amount in บัญชีบริษัท
              source: 'manual',
            },
            {
              id: 'led-grease',
              date: '2026-10-13',
              description: 'จาระบีตราจระเข้',
              categoryId: 'cat-excavator-parts',
              entryType: 'expense',
              quantity: 1,
              amount: 850,
              source: 'manual',
            },
            {
              id: 'led-other',
              date: '2026-10-14',
              description: 'ค่าน้ำดื่ม',
              categoryId: 'cat-general',
              entryType: 'expense',
              quantity: 1,
              amount: 200,
              source: 'manual',
            },
          ]}
          busy={false}
          onToggleDay={vi.fn().mockResolvedValue(undefined)}
        />
      </MemoryRouter>,
    );

    // Rental 3,800 - all live parts (1,000 + 850 = 1,850) = 1,950 net rental payable; overview = 1,950 + 700 = 2,650
    expect(screen.getByText('1,950 บาท')).toBeInTheDocument();
    expect(screen.getByText('2,650 บาท')).toBeInTheDocument();
    expect(screen.getByText(/หักอะไหล่รถแมคโค -1,850/)).toBeInTheDocument();

    // Per-car row has 0 advance split; all parts (2 items = -1,850) are deducted in the summary row before รวมทั้งสิ้น
    const summaryTable = screen.getAllByRole('table')[0];
    const goldenRow = within(summaryTable).getByText('SK200-8 (น้องโกลเด้น)').closest('tr')!;
    const goldenCells = within(goldenRow).getAllByRole('cell');
    expect(goldenCells[7]).toHaveTextContent('0');
    expect(goldenCells[8]).toHaveTextContent('3,800');

    const partsSummaryRow = within(summaryTable)
      .getByText(/หัก อะไหล่รถแมคโคจากบัญชีบริษัท \(รวม 2 รายการ\)/)
      .closest('tr')!;
    const partsSummaryCells = within(partsSummaryRow).getAllByRole('cell');
    expect(partsSummaryCells[1]).toHaveTextContent('-1,850');
    expect(partsSummaryCells[2]).toHaveTextContent('-1,850');

    const totalRow = within(summaryTable).getByText(/รวมทั้งสิ้น/).closest('tr')!;
    expect(totalRow).toHaveTextContent('-1,850');
    expect(totalRow).toHaveTextContent('1,950');

    // Read-only itemized parts list displays both items without per-car dropdown
    const partsTable = screen.getByRole('table', {
      name: 'รายการอะไหล่รถแมคโคจากบัญชีบริษัทที่หักอัตโนมัติ',
    });
    expect(within(partsTable).getByText('การ์ดรถแมคโคร')).toBeInTheDocument();
    expect(within(partsTable).getByText('จาระบีตราจระเข้')).toBeInTheDocument();
    expect(within(partsTable).queryByText('ค่าน้ำดื่ม')).not.toBeInTheDocument();
    expect(within(partsTable).queryByLabelText(/ระบุคันรถ/)).not.toBeInTheDocument();
  });

  it('shows clear cashbook sync status on half-month excavator periods and allows 1-click bringing direct-paid periods back into /company-ledger', async () => {
    const user = userEvent.setup();
    const onToggleRentalDirectPaid = vi.fn().mockResolvedValue(undefined);
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const sdlgLogs: FaFleetLog[] = [
      {
        id: 'f-sdlg-dec-p1',
        workDate: '2026-12-05',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
      {
        id: 'f-sdlg-dec-p2',
        workDate: '2026-12-16',
        assetId: sdlgAsset.id,
        driverName: encodeFleetLogMeta({
          kind: 'excavator_daily',
          driver: 'พี่นิก',
          driverWage: 700,
          paid: true,
          rentalDirectPaid: true,
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 4000,
        dailyRateSnapshot: 4000,
        assetNameSnapshot: sdlgAsset.name,
      },
    ];

    render(
      <MemoryRouter>
        <ExcavatorMonthlyPanel
          monthKey="2026-12"
          excavators={[sdlgAsset]}
          logs={sdlgLogs}
          employees={EMPLOYEES}
          periodSummaries={[]}
          busy={false}
          onToggleDay={vi.fn().mockResolvedValue(undefined)}
          onTogglePaid={vi.fn().mockResolvedValue(undefined)}
          onToggleRentalDirectPaid={onToggleRentalDirectPaid}
        />
      </MemoryRouter>,
    );

    const halfTable = screen.getByRole('table', {
      name: 'สรุปตัดรอบครึ่งเดือน พ่อหลวงพูล SDLG (E6210H)',
    });
    // Period 1 (paid & NOT direct-paid): shows synced badge + link to /company-ledger?month=2026-12
    expect(within(halfTable).getByText('เข้าสมุดรายรับ-รายจ่ายแล้ว (16/12/2569)')).toBeInTheDocument();
    expect(within(halfTable).getByRole('link', { name: 'ดูในสมุด →' })).toHaveAttribute(
      'href',
      '/company-ledger?month=2026-12',
    );

    // Period 2 (direct-paid): warns clearly and lets user click นำเข้าสมุดรายรับ-รายจ่าย to clear rentalDirectPaid
    expect(within(halfTable).getByText('ไม่เข้าสมุดรายรับ-รายจ่าย')).toBeInTheDocument();
    await user.click(within(halfTable).getByRole('button', { name: 'นำเข้าสมุดรายรับ-รายจ่าย' }));
    expect(onToggleRentalDirectPaid).toHaveBeenCalledWith(
      expect.objectContaining({
        asset: sdlgAsset,
        half: '16-end',
        rentalDirectPaid: false,
      }),
    );
  });
});

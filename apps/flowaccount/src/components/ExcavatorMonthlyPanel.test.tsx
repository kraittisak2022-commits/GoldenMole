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
      'ค่าเช่ารถ',
      'OT งวด 1',
      'OT งวด 2',
      'รวม OT คนขับ',
    ]);

    const goldenRow = within(summaryTable).getByText('SK200-8 (น้องโกลเด้น)').closest('tr')!;
    const goldenCells = within(goldenRow).getAllByRole('cell');
    expect(goldenCells[2]).toHaveTextContent('4,500');
    expect(goldenCells[3]).toHaveTextContent('700');
    expect(goldenCells[4]).toHaveTextContent('1 วัน');
    expect(goldenCells[5]).toHaveTextContent('4,500');
    expect(goldenCells[6]).toHaveTextContent('-700');
    expect(goldenCells[7]).toHaveTextContent('3,800');
    expect(goldenCells[8]).toHaveTextContent('400');
    expect(goldenCells[8]).toHaveTextContent('4 ชม.');
    expect(goldenCells[9]).toHaveTextContent('300');
    expect(goldenCells[9]).toHaveTextContent('3 ชม.');
    expect(goldenCells[10]).toHaveTextContent('700');
    expect(goldenCells[10]).toHaveTextContent('7 ชม.');

    const yakRow = within(summaryTable).getByText('SK200-10 (พี่ยักษ์ใหญ่)').closest('tr')!;
    const yakCells = within(yakRow).getAllByRole('cell');
    expect(yakCells[2]).toHaveTextContent('4,550');
    expect(yakCells[3]).toHaveTextContent('650');
    expect(yakCells[4]).toHaveTextContent('0 วัน');
    expect(yakCells[5]).toHaveTextContent('0');
    expect(yakCells[6]).toHaveTextContent('0');
    expect(yakCells[7]).toHaveTextContent('0');
    expect(yakCells[8]).toHaveTextContent('—');
    expect(yakCells[9]).toHaveTextContent('200');
    expect(yakCells[10]).toHaveTextContent('200');

    const totalRow = within(summaryTable).getByText('รวมทั้งสิ้น (2 คัน)').closest('tr')!;
    const totalCells = within(totalRow).getAllByRole('cell');
    expect(totalCells[1]).toHaveTextContent('—'); // no aggregate work days
    expect(totalCells[2]).toHaveTextContent('4,500');
    expect(totalCells[3]).toHaveTextContent('-700');
    expect(totalCells[4]).toHaveTextContent('3,800');
    expect(totalCells[5]).toHaveTextContent('400');
    expect(totalCells[6]).toHaveTextContent('500');
    expect(totalCells[7]).toHaveTextContent('900');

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

  it('displays half-month cutoff breakdown (งวด 1–15 และ 16–สิ้นเดือน) for พ่อหลวงพูล SDLG (E6210H)', () => {
    const sdlgAsset: FaFleetAsset = {
      id: 'fleet-exc-sdlg',
      name: 'พ่อหลวงพูล SDLG (E6210H)',
      dailyRate: 4000,
      inactive: false,
    };
    const sdlgLogs: FaFleetLog[] = [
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
          busy={false}
          onToggleDay={vi.fn().mockResolvedValue(undefined)}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('ตัดรอบ งวด 1–15 และ 16–สิ้นเดือน')).toBeInTheDocument();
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
      'ค่าเช่ารถ',
      'OT คนขับ',
    ]);

    const p1Row = within(cutoffTable).getByText(/งวดที่ 1 \(วันที่ 1–15/).closest('tr')!;
    const p1Cells = within(p1Row).getAllByRole('cell');
    expect(p1Cells.map((td) => td.textContent?.trim())).toEqual([
      'งวดที่ 1 (วันที่ 1–15 ตุลาคม 2569)',
      '1 วัน',
      '4,700',
      '-700',
      '4,000',
      '—',
    ]);

    const p2Row = within(cutoffTable).getByText(/งวดที่ 2 \(วันที่ 16–31/).closest('tr')!;
    const p2Cells = within(p2Row).getAllByRole('cell');
    expect(p2Cells.map((td) => td.textContent?.trim())).toEqual([
      'งวดที่ 2 (วันที่ 16–31 ตุลาคม 2569)',
      '1 วัน',
      '4,700',
      '-700',
      '4,000',
      '—',
    ]);

    const totalRow = within(cutoffTable).getByText('รวมทั้งเดือน').closest('tr')!;
    const totalCells = within(totalRow).getAllByRole('cell');
    expect(totalCells.map((td) => td.textContent?.trim())).toEqual([
      'รวมทั้งเดือน',
      '2 วัน',
      '9,400',
      '-1,400',
      '8,000',
      '0',
    ]);

    expect(screen.getByText('รวมงวด 1 (1–15)')).toBeInTheDocument();
    expect(screen.getByText('รวมงวด 2 (16–31)')).toBeInTheDocument();
  });
});

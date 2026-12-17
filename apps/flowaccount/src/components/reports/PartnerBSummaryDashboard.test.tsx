import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PartnerBReportData, PartnerBSettlementConfig } from '../../lib/partnerBReport';
import PartnerBSummaryDashboard from './PartnerBSummaryDashboard';

function makeMockReport(overrides?: {
  monthKey?: string;
  daysCount?: number;
  fuel?: number;
  fleet?: number;
  payroll?: number;
  general?: number;
}): PartnerBReportData {
  const fuelTotal = overrides?.fuel ?? 975625;
  const fleetTotal = overrides?.fleet ?? 1037600;
  const payrollTotal = overrides?.payroll ?? 318625;
  const generalTotal = overrides?.general ?? 128072.58;
  const reportedTotal = Math.round((fuelTotal + fleetTotal + payrollTotal + generalTotal) * 100) / 100;
  const shareB = Math.round(reportedTotal * 50) / 100;

  return {
    monthKey: overrides?.monthKey ?? '2026-10',
    daysCount: overrides?.daysCount ?? 31,
    payroll: {
      monthlyStaff: [],
      dailyWorkers: [],
      actualTotal: payrollTotal,
      reportedTotal: payrollTotal,
      shareB: Math.round(payrollTotal * 50) / 100,
    },
    fleet: {
      excavators: [],
      trucks: [],
      actualTotal: fleetTotal,
      reportedTotal: fleetTotal,
      shareB: Math.round(fleetTotal * 50) / 100,
    },
    fuel: {
      items: [],
      totalLiters: 0,
      actualTotal: fuelTotal,
      reportedTotal: fuelTotal,
      shareB: Math.round(fuelTotal * 50) / 100,
    },
    general: {
      categoryGroups: [],
      items: [],
      actualTotal: generalTotal,
      reportedTotal: generalTotal,
      shareB: Math.round(generalTotal * 50) / 100,
    },
    totals: {
      actualTotal: reportedTotal,
      reportedTotal,
      actualShareB: shareB,
      reportedShareA: shareB,
      reportedShareB: shareB,
      profitFromB: 0,
      modifiedCount: 0,
      customCount: 0,
    },
  };
}

describe('PartnerBSummaryDashboard bilingual meeting settlement table', () => {
  it('renders bilingual Thai/Chinese meeting header, 5 columns, and exact running balance matching reference spreadsheet', () => {
    const report = makeMockReport();
    const settlement: PartnerBSettlementConfig = {
      meetingDate: '2026-11-19',
      openingReserve: 2289279.23,
      incomes: [
        {
          id: 'inc-gold-1',
          date: '2026-11-06',
          labelTh: 'ขายทอง วันที่ 6/11/69',
          labelZh: '黄金销售日期: 2026年11月6日',
          amount: 2342997,
        },
      ],
      teamBAdvance: 8900,
    };

    render(
      <PartnerBSummaryDashboard
        report={report}
        settlement={settlement}
        onSelectTab={vi.fn()}
      />,
    );

    const table = screen.getByRole('table', { name: 'ตารางสรุปหัวข้อการประชุม' });

    // Bilingual 2-line merged header
    expect(
      within(table).getByText(
        'หัวข้อการประชุม วันที่ 19 พฤศจิกายน 2569 (คิดเงินรอบวันที่ 1-31 ตุลาคม 69)',
      ),
    ).toBeInTheDocument();
    expect(
      within(table).getByText('会议议题 2026年11月19日 (结算周期: 10月1-31日)'),
    ).toBeInTheDocument();

    // 5 column headers
    expect(within(table).getByRole('columnheader', { name: 'รายการ (泰文 / 项目)' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: '清单 (中文 / 项目清单)' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'รับ (บาท) (收入/泰铢)' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'จ่าย (บาท) (支出/泰铢)' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'คงเหลือ (บาท) (余额/泰铢)' })).toBeInTheDocument();

    // Verify every row & running balance matches the spreadsheet to the satang
    const rows = within(table).getAllByRole('row');
    // 2 title rows + 1 column header row + 7 data rows + 1 footer row = 11 rows
    expect(rows).toHaveLength(11);

    const expectRowCells = (rowIndex: number, expected: string[]) => {
      const cells = within(rows[rowIndex]).getAllByRole('cell');
      expect(cells.map((c) => c.textContent?.trim() ?? '')).toEqual(expected);
    };

    expectRowCells(3, ['เงินที่กันส่วนกลางไว้', '总部预留资金', '', '', '2,289,279.23']);
    expectRowCells(4, [
      'ขายทอง วันที่ 6/11/69',
      '黄金销售日期: 2026年11月6日',
      '2,342,997.00',
      '',
      '4,632,276.23',
    ]);
    expectRowCells(5, ['ค่าน้ำมันเชื้อเพลิง', '燃油费', '', '975,625.00', '3,656,651.23']);
    expectRowCells(6, ['ค่าเช่ารถขุดและหกล้อ', '挖掘机及六轮车租赁费', '', '1,037,600.00', '2,619,051.23']);
    expectRowCells(7, ['ค่าแรง & เงินเดือนบุคลากร', '人工及员工薪资', '', '318,625.00', '2,300,426.23']);
    expectRowCells(8, ['ค่าใช้จ่ายทั่วไป & อะไหล่', '日常开支及配件费', '', '128,072.58', '2,172,353.65']);
    expectRowCells(9, ['ทีมบีสำรองจ่าย', 'B组垫付款', '', '8,900.00', '2,163,453.65']);
    expectRowCells(10, ['รวมทั้งสิ้น (合计)', '合计 (总计)', '2,342,997.00', '2,468,822.58', '2,163,453.65']);
  });

  it('navigates directly to fuel, fleet, payroll, and categories tabs when clicking the 4 live expense rows', async () => {
    const user = userEvent.setup();
    const onSelectTab = vi.fn();

    render(
      <PartnerBSummaryDashboard
        report={makeMockReport()}
        onSelectTab={onSelectTab}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ค่าน้ำมันเชื้อเพลิง' }));
    await user.click(screen.getByRole('button', { name: 'ค่าเช่ารถขุดและหกล้อ' }));
    await user.click(screen.getByRole('button', { name: 'ค่าแรง & เงินเดือนบุคลากร' }));
    await user.click(screen.getByRole('button', { name: 'ค่าใช้จ่ายทั่วไป & อะไหล่' }));

    expect(onSelectTab.mock.calls.map(([tab]) => tab)).toEqual([
      'fuel',
      'fleet',
      'payroll',
      'categories',
    ]);
  });

  it('allows editing meeting date, opening reserve, gold-sale income, and team B advance, and hides edit button in Party B preview mode', async () => {
    const user = userEvent.setup();
    const onSaveSettlement = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <PartnerBSummaryDashboard
        report={makeMockReport({ monthKey: '2026-11', daysCount: 30 })}
        settlement={{ meetingDate: '2026-12-03', openingReserve: 100000, incomes: [], teamBAdvance: 0 }}
        onSelectTab={vi.fn()}
        onSaveSettlement={onSaveSettlement}
      />,
    );

    await user.click(screen.getByRole('button', { name: /แก้ไขข้อมูลตารางสรุป/ }));
    const dialog = screen.getByRole('dialog', { name: 'แก้ไขข้อมูลตารางสรุปการประชุม' });

    const reserveInput = within(dialog).getByLabelText(/เงินที่กันส่วนกลางไว้/);
    await user.clear(reserveInput);
    await user.type(reserveInput, '2289279.23');

    const advanceInput = within(dialog).getByLabelText(/ทีมบีสำรองจ่าย/);
    await user.clear(advanceInput);
    await user.type(advanceInput, '8900');

    await user.click(within(dialog).getByRole('button', { name: /เพิ่มรายรับ/ }));
    const incomeDateInput = within(dialog).getByLabelText(/วันที่รายรับ #1/);
    await user.clear(incomeDateInput);
    await user.type(incomeDateInput, '2026-11-06');

    const incomeAmountInput = within(dialog).getByLabelText(/จำนวนเงินรายรับ #1/);
    await user.clear(incomeAmountInput);
    await user.type(incomeAmountInput, '2342997');

    await user.click(within(dialog).getByRole('button', { name: 'บันทึกข้อมูลตารางสรุป' }));

    expect(onSaveSettlement).toHaveBeenCalledWith(
      expect.objectContaining({
        meetingDate: '2026-12-03',
        openingReserve: 2289279.23,
        teamBAdvance: 8900,
        incomes: [
          expect.objectContaining({
            date: '2026-11-06',
            labelTh: 'ขายทอง วันที่ 06/11/2569',
            labelZh: '黄金销售日期: 2026年11月6日',
            amount: 2342997,
          }),
        ],
      }),
    );

    // In Party B preview mode, edit controls are completely hidden
    rerender(
      <PartnerBSummaryDashboard
        report={makeMockReport({ monthKey: '2026-11', daysCount: 30 })}
        settlement={{ meetingDate: '2026-12-03', openingReserve: 100000, incomes: [], teamBAdvance: 0 }}
        previewAsB
        onSelectTab={vi.fn()}
        onSaveSettlement={onSaveSettlement}
      />,
    );

    expect(screen.queryByRole('button', { name: /แก้ไขข้อมูลตารางสรุป/ })).not.toBeInTheDocument();
  });
});

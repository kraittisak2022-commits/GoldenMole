import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { parseMonthlyPeriodMeta, serializeMonthlyPeriodMeta } from '../lib/payrollMeta';
import type { FaEmployee, FaSalaryAdvance, FaWorkPeriodSummary } from '../types';
import MonthlyPayrollPanel from './MonthlyPayrollPanel';

const EMPLOYEES: FaEmployee[] = [
  { id: 'emp-m1', name: 'สมชาย บริหาร', type: 'monthly', basePay: 30000, inactive: false },
  { id: 'emp-m2', name: 'สุดา บัญชี', type: 'monthly', basePay: 18000, inactive: false },
  { id: 'emp-m3', name: 'ก้อง ช่างใหญ่', type: 'monthly', basePay: 20000, inactive: false },
];

const SUMMARIES: FaWorkPeriodSummary[] = [
  {
    id: 'wps-m1',
    periodKey: '2026-10:monthly',
    employeeId: 'emp-m1',
    paid: false,
    specialAmount: 0,
    advanceAmount: 0,
    notes: serializeMonthlyPeriodMeta({
      position: 'ผู้จัดการ',
      positionAllowance: 5000,
      otAmount: 0,
      otherIncome: 0,
      paidBy: 'A',
      note: '',
    }),
  },
  {
    id: 'wps-m2',
    periodKey: '2026-10:monthly',
    employeeId: 'emp-m2',
    paid: false,
    specialAmount: 0,
    advanceAmount: 0,
    notes: serializeMonthlyPeriodMeta({
      position: 'บัญชี',
      positionAllowance: 0,
      otAmount: 0,
      otherIncome: 0,
      paidBy: 'AB',
      note: '',
    }),
  },
];

const ADVANCES: FaSalaryAdvance[] = [
  {
    id: 'adv-1',
    advanceDate: '2026-10-15',
    employeeId: 'emp-m1',
    employeeName: 'สมชาย บริหาร',
    amount: 5000,
    notes: 'เบิก',
  },
];

describe('MonthlyPayrollPanel paying party (ฝ่ายที่ต้องจ่าย)', () => {
  it('displays party selector per employee, summarizes A/B/AB shares, and saves changes via onSaveSummary', async () => {
    const onSaveSummary = vi.fn().mockResolvedValue(undefined);

    render(
      <MonthlyPayrollPanel
        monthKey="2026-10"
        employees={EMPLOYEES}
        summaries={SUMMARIES}
        advances={ADVANCES}
        busy={false}
        onSaveSummary={onSaveSummary}
        onDeleteEmployee={vi.fn()}
        onOpenSlip={vi.fn()}
      />,
    );

    // Table header has ฝ่ายที่ต้องจ่าย
    const table = screen.getByRole('table');
    expect(within(table).getByText('ฝ่ายที่ต้องจ่าย')).toBeInTheDocument();

    // Party breakdown card: A = 35,000, B = 0, AB = 18,000 (9,000 each) -> shareA = 44,000, shareB = 9,000; unset = 20,000
    expect(screen.getByText('สรุปยอดเงินเดือนแยกตามฝ่ายที่ต้องจ่าย')).toBeInTheDocument();
    expect(screen.getByText(/ฝ่าย A 44,000/)).toBeInTheDocument();
    expect(screen.getByText(/ฝ่าย B 9,000/)).toBeInTheDocument();
    expect(screen.getByText(/ยังไม่ระบุฝ่าย 1 คน/)).toBeInTheDocument();

    // Verify current select values
    const selectM1 = screen.getByLabelText('ฝ่ายที่ต้องจ่าย สมชาย บริหาร') as HTMLSelectElement;
    const selectM2 = screen.getByLabelText('ฝ่ายที่ต้องจ่าย สุดา บัญชี') as HTMLSelectElement;
    const selectM3 = screen.getByLabelText('ฝ่ายที่ต้องจ่าย ก้อง ช่างใหญ่') as HTMLSelectElement;
    expect(selectM1.value).toBe('A');
    expect(selectM2.value).toBe('AB');
    expect(selectM3.value).toBe('');

    // Change emp-m3 from unset -> B
    const user = userEvent.setup();
    await user.selectOptions(selectM3, 'B');

    expect(onSaveSummary).toHaveBeenCalledTimes(1);
    const [savedEmp, patch] = onSaveSummary.mock.calls[0];
    expect(savedEmp.id).toBe('emp-m3');
    expect(parseMonthlyPeriodMeta(patch.notes).paidBy).toBe('B');

    // Clear emp-m1 from A -> ไม่ระบุ (null) while preserving position & allowance
    await user.selectOptions(selectM1, '');
    expect(onSaveSummary).toHaveBeenCalledTimes(2);
    const [clearedEmp, clearedPatch] = onSaveSummary.mock.calls[1];
    expect(clearedEmp.id).toBe('emp-m1');
    const clearedMeta = parseMonthlyPeriodMeta(clearedPatch.notes);
    expect(clearedMeta.paidBy).toBeNull();
    expect(clearedMeta.position).toBe('ผู้จัดการ');
    expect(clearedMeta.positionAllowance).toBe(5000);
  });

  it('tracks cash vs transfer per monthly employee and shows net cash/transfer totals', async () => {
    const user = userEvent.setup();
    const onChangePaymentMethod = vi.fn().mockResolvedValue(undefined);
    const summariesWithMethod: FaWorkPeriodSummary[] = [
      {
        ...SUMMARIES[0],
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้จัดการ',
          positionAllowance: 5000,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          paymentMethod: 'transfer',
          note: '',
        }),
      },
      {
        ...SUMMARIES[1],
        notes: serializeMonthlyPeriodMeta({
          position: 'บัญชี',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'AB',
          paymentMethod: 'cash',
          note: '',
        }),
      },
    ];

    render(
      <MonthlyPayrollPanel
        monthKey="2026-10"
        employees={EMPLOYEES}
        summaries={summariesWithMethod}
        advances={ADVANCES}
        busy={false}
        onSaveSummary={vi.fn().mockResolvedValue(undefined)}
        onChangePaymentMethod={onChangePaymentMethod}
        onDeleteEmployee={vi.fn()}
        onOpenSlip={vi.fn()}
      />,
    );

    // Cash = สุดา 18,000 (1 คน), Transfer = สมชาย 35,000 - 5,000 adv = 30,000 (1 คน), Unset = ก้อง 20,000 (1 คน)
    expect(screen.getByText(/เงินสด 1 คน · 18,000 บาท/)).toBeInTheDocument();
    expect(screen.getByText(/เงินโอน 1 คน · 30,000 บาท/)).toBeInTheDocument();
    expect(screen.getByText(/ยังไม่ระบุ 1 คน \(20,000 บาท\)/)).toBeInTheDocument();

    const selectM3 = screen.getByLabelText('ช่องทางรับเงิน ก้อง ช่างใหญ่') as HTMLSelectElement;
    await user.selectOptions(selectM3, 'cash');
    expect(onChangePaymentMethod).toHaveBeenCalledWith(EMPLOYEES[2], 'cash');
  });

  it('renders inline จ่ายแล้ว checkbox per monthly employee and saves paid status via onSaveSummary', async () => {
    const user = userEvent.setup();
    const onSaveSummary = vi.fn().mockResolvedValue(undefined);
    const summariesWithPaid: FaWorkPeriodSummary[] = [
      { ...SUMMARIES[0], paid: true },
      SUMMARIES[1],
    ];

    render(
      <MonthlyPayrollPanel
        monthKey="2026-10"
        employees={EMPLOYEES}
        summaries={summariesWithPaid}
        advances={ADVANCES}
        busy={false}
        onSaveSummary={onSaveSummary}
        onDeleteEmployee={vi.fn()}
        onOpenSlip={vi.fn()}
      />,
    );

    const paidM1 = screen.getByRole('checkbox', { name: 'จ่ายแล้ว สมชาย บริหาร' }) as HTMLInputElement;
    const paidM2 = screen.getByRole('checkbox', { name: 'จ่ายแล้ว สุดา บัญชี' }) as HTMLInputElement;
    expect(paidM1.checked).toBe(true);
    expect(paidM2.checked).toBe(false);

    await user.click(paidM2);
    expect(onSaveSummary).toHaveBeenCalledWith(EMPLOYEES[1], { paid: true });
  });

  it('renders inline จ่ายตรง checkbox per monthly employee, shows badge when active, and saves directPaid meta', async () => {
    const user = userEvent.setup();
    const onSaveSummary = vi.fn().mockResolvedValue(undefined);
    const summariesWithDirect: FaWorkPeriodSummary[] = [
      {
        ...SUMMARIES[0],
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้จัดการ',
          positionAllowance: 5000,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          directPaid: true,
          note: '',
        }),
      },
      SUMMARIES[1],
    ];

    render(
      <MonthlyPayrollPanel
        monthKey="2026-10"
        employees={EMPLOYEES}
        summaries={summariesWithDirect}
        advances={ADVANCES}
        busy={false}
        onSaveSummary={onSaveSummary}
        onDeleteEmployee={vi.fn()}
        onOpenSlip={vi.fn()}
      />,
    );

    const directM1 = screen.getByRole('checkbox', { name: 'จ่ายตรง สมชาย บริหาร' }) as HTMLInputElement;
    const directM2 = screen.getByRole('checkbox', { name: 'จ่ายตรง สุดา บัญชี' }) as HTMLInputElement;
    expect(directM1.checked).toBe(true);
    expect(directM2.checked).toBe(false);

    await user.click(directM2);
    expect(onSaveSummary).toHaveBeenCalledTimes(1);
    const [savedEmp, patch] = onSaveSummary.mock.calls[0];
    expect(savedEmp.id).toBe('emp-m2');
    const savedMeta = parseMonthlyPeriodMeta(patch.notes);
    expect(savedMeta.directPaid).toBe(true);
    expect(savedMeta.position).toBe('บัญชี');
    expect(savedMeta.paidBy).toBe('AB');
  });
});

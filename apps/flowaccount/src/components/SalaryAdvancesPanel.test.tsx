import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaEmployee, FaSalaryAdvance } from '../types';
import SalaryAdvancesPanel from './SalaryAdvancesPanel';

const listSalaryAdvances = vi.fn();
const saveSalaryAdvance = vi.fn();
const deleteSalaryAdvance = vi.fn();
const listEmployees = vi.fn();

vi.mock('../data/salaryAdvances', () => ({
  listSalaryAdvances: (...args: unknown[]) => listSalaryAdvances(...args),
  saveSalaryAdvance: (...args: unknown[]) => saveSalaryAdvance(...args),
  deleteSalaryAdvance: (...args: unknown[]) => deleteSalaryAdvance(...args),
}));

vi.mock('../data/employees', () => ({
  listEmployees: (...args: unknown[]) => listEmployees(...args),
}));

describe('SalaryAdvancesPanel', () => {
  let advancesDb: FaSalaryAdvance[];
  let employeesDb: FaEmployee[];

  beforeEach(() => {
    employeesDb = [
      { id: 'emp-m3', name: 'พี่เยม', type: 'monthly', basePay: 18000, inactive: false },
      { id: 'emp-w5', name: 'ลุงเลื่อน', type: 'daily', basePay: 500, inactive: false },
      { id: 'emp-d2', name: 'นุ', type: 'daily_driver', basePay: 600, inactive: false },
    ];
    advancesDb = [
      {
        id: 'adv-oct-1',
        advanceDate: '2026-10-31',
        employeeId: 'emp-m3',
        employeeName: 'พี่เยม',
        amount: 11500,
        notes: 'หักเบิกล่วงหน้า (พนักงานรายเดือน)',
      },
    ];

    listEmployees.mockReset();
    listSalaryAdvances.mockReset();
    saveSalaryAdvance.mockReset();
    deleteSalaryAdvance.mockReset();

    listEmployees.mockImplementation(async () => [...employeesDb]);
    listSalaryAdvances.mockImplementation(async () => [...advancesDb]);
    saveSalaryAdvance.mockImplementation(
      async (input: {
        id?: string;
        advanceDate: string;
        employeeId: string;
        employeeName: string;
        amount: number;
        notes?: string;
      }) => {
        const saved: FaSalaryAdvance = {
          id: input.id || `adv-new-${advancesDb.length + 1}`,
          advanceDate: input.advanceDate,
          employeeId: input.employeeId,
          employeeName: input.employeeName,
          amount: input.amount,
          notes: input.notes || '',
        };
        if (input.id && advancesDb.some((r) => r.id === input.id)) {
          advancesDb = advancesDb.map((r) => (r.id === input.id ? saved : r));
        } else {
          advancesDb = [saved, ...advancesDb];
        }
        return saved;
      },
    );
    deleteSalaryAdvance.mockImplementation(async (id: string) => {
      advancesDb = advancesDb.filter((r) => r.id !== id);
    });
  });

  it('does not reload when changing employee in modal, switches to saved advance month, and shows confirmation', async () => {
    const user = userEvent.setup();
    render(<SalaryAdvancesPanel onError={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('พี่เยม')).toBeInTheDocument();
    });

    const initialLoadCount = listSalaryAdvances.mock.calls.length;

    await user.click(screen.getByRole('button', { name: 'บันทึกเบิกเงิน' }));
    const dialog = screen.getByRole('dialog', { name: 'บันทึกรายการเบิกเงิน' });

    // Selecting another employee must NOT trigger extra reload calls
    await user.selectOptions(within(dialog).getByLabelText('รายชื่อคนเบิก'), 'emp-w5');
    expect(listSalaryAdvances).toHaveBeenCalledTimes(initialLoadCount);

    // Save an advance dated in November (2026-11-23) while currently viewing October (2026-10)
    const dateInput = within(dialog).getByLabelText('วันที่เบิก');
    await user.clear(dateInput);
    await user.type(dateInput, '2026-11-23');
    await user.type(within(dialog).getByLabelText('จำนวนเงินที่เบิก (บาท)'), '1000');
    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(saveSalaryAdvance).toHaveBeenCalledWith({
        id: undefined,
        advanceDate: '2026-11-23',
        employeeId: 'emp-w5',
        employeeName: 'ลุงเลื่อน',
        amount: 1000,
        notes: '',
        paymentChannel: 'bank',
      });
    });

    // Month automatically switches to 2026-11 so the saved row is immediately visible
    await waitFor(() => {
      expect(screen.getByText('ลุงเลื่อน')).toBeInTheDocument();
      expect(screen.getByText('23/11/2569')).toBeInTheDocument();
    });
    expect(screen.getByRole('status')).toHaveTextContent(/ลุงเลื่อน.*23\/11\/2569/);
  });

  it('allows editing an existing advance date and moves the view to the updated month without duplicating', async () => {
    const user = userEvent.setup();
    render(<SalaryAdvancesPanel onError={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('พี่เยม')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'แก้ไขรายการเบิก พี่เยม' }));
    const dialog = screen.getByRole('dialog', { name: 'แก้ไขรายการเบิกเงิน' });

    const dateInput = within(dialog).getByLabelText('วันที่เบิก');
    expect(dateInput).toHaveValue('31/10/2569');
    await user.clear(dateInput);
    await user.type(dateInput, '10/11/2569');
    await user.click(within(dialog).getByRole('button', { name: 'บันทึกการแก้ไข' }));

    await waitFor(() => {
      expect(saveSalaryAdvance).toHaveBeenCalledWith({
        id: 'adv-oct-1',
        advanceDate: '2026-11-10',
        employeeId: 'emp-m3',
        employeeName: 'พี่เยม',
        amount: 11500,
        notes: 'หักเบิกล่วงหน้า (พนักงานรายเดือน)',
        paymentChannel: 'bank',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('10/11/2569')).toBeInTheDocument();
      expect(screen.getByText('พี่เยม')).toBeInTheDocument();
    });
    expect(screen.getByRole('status')).toHaveTextContent(/พี่เยม.*10\/11\/2569/);
    expect(advancesDb).toHaveLength(1);
  });
});

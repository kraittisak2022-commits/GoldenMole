import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaEmployee, FaEmployeeSalaryReview } from '../types';
import MastersPage from './MastersPage';

let mockEmployees: FaEmployee[] = [];
let mockReviews: FaEmployeeSalaryReview[] = [];

const listEmployees = vi.fn();
const saveEmployee = vi.fn();
const setEmployeeInactive = vi.fn();
const updateEmployeeReviewSchedule = vi.fn();
const listEmployeeSalaryReviews = vi.fn();
const recordEmployeeSalaryReview = vi.fn();
const deleteEmployeeSalaryReview = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'admin-1', username: 'admin', displayName: 'ผู้ดูแลระบบ', role: 'admin' } }),
}));

vi.mock('../data/auditLogs', () => ({
  recordAuditLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../data/employees', () => ({
  listEmployees: (...args: unknown[]) => listEmployees(...args),
  saveEmployee: (...args: unknown[]) => saveEmployee(...args),
  setEmployeeInactive: (...args: unknown[]) => setEmployeeInactive(...args),
  updateEmployeeReviewSchedule: (...args: unknown[]) => updateEmployeeReviewSchedule(...args),
}));

vi.mock('../data/fleetAssets', () => ({
  listFleetAssets: () => Promise.resolve([]),
  saveFleetAsset: vi.fn(),
  setFleetAssetInactive: vi.fn(),
}));

vi.mock('../data/salaryReviews', () => ({
  listEmployeeSalaryReviews: (...args: unknown[]) => listEmployeeSalaryReviews(...args),
  recordEmployeeSalaryReview: (...args: unknown[]) => recordEmployeeSalaryReview(...args),
  deleteEmployeeSalaryReview: (...args: unknown[]) => deleteEmployeeSalaryReview(...args),
}));

describe('MastersPage salary raises and periodic reviews', () => {
  beforeEach(() => {
    mockEmployees = [
      {
        id: 'emp-1',
        name: 'น้องโจว์',
        type: 'monthly',
        basePay: 12000,
        inactive: false,
        hireDate: '2025-06-01',
        reviewIntervalMonths: 6,
        nextReviewDate: '2026-01-01', // overdue relative to today
      },
      {
        id: 'emp-2',
        name: 'ลุงหล้า',
        type: 'daily',
        basePay: 500,
        inactive: false,
        hireDate: null,
        reviewIntervalMonths: null,
        nextReviewDate: null,
      },
    ];
    mockReviews = [];

    listEmployees.mockImplementation(async () => mockEmployees.slice());
    listEmployeeSalaryReviews.mockImplementation(async () => mockReviews.slice());
    updateEmployeeReviewSchedule.mockImplementation(async (id: string, patch: Partial<FaEmployee>) => {
      mockEmployees = mockEmployees.map((e) => (e.id === id ? { ...e, ...patch } : e));
      return mockEmployees.find((e) => e.id === id)!;
    });
    recordEmployeeSalaryReview.mockImplementation(
      async (input: {
        employee: FaEmployee;
        reviewDate: string;
        effectiveDate: string;
        outcome: FaEmployeeSalaryReview['outcome'];
        newPay: number;
        reviewIntervalMonths: number | null;
        nextReviewDate: string | null;
        reason: string;
      }) => {
        const saved: FaEmployeeSalaryReview = {
          id: `srev-${mockReviews.length + 1}`,
          employeeId: input.employee.id,
          reviewDate: input.reviewDate,
          effectiveDate: input.effectiveDate,
          outcome: input.outcome,
          previousPay: input.employee.basePay,
          newPay: input.outcome === 'approved_raise' ? input.newPay : input.employee.basePay,
          deltaAmount:
            input.outcome === 'approved_raise' ? input.newPay - input.employee.basePay : 0,
          nextReviewDate: input.nextReviewDate,
          reason: input.reason,
        };
        mockReviews = [saved, ...mockReviews];
        mockEmployees = mockEmployees.map((e) =>
          e.id === input.employee.id
            ? {
                ...e,
                basePay: input.outcome === 'approved_raise' ? input.newPay : e.basePay,
                reviewIntervalMonths: input.reviewIntervalMonths,
                nextReviewDate: input.nextReviewDate,
              }
            : e,
        );
        return { review: saved, updatedEmployee: mockEmployees.find((e) => e.id === input.employee.id)! };
      },
    );
    deleteEmployeeSalaryReview.mockResolvedValue(mockEmployees[0]);
  });

  it('shows overdue review alerts, records an approved raise with effective date, and displays history', async () => {
    const user = userEvent.setup();
    render(<MastersPage />);

    // Overdue banner lists น้องโจว์
    await waitFor(() => {
      expect(
        screen.getByText(/รายชื่อพนักงานที่ถึงรอบ \/ ใกล้ถึงรอบพิจารณาเพิ่มเงิน \(1 คน\)/),
      ).toBeInTheDocument();
    });

    // Open salary review modal for น้องโจว์
    const joRow = screen.getByRole('cell', { name: /น้องโจว์/ }).closest('tr')!;
    await user.click(within(joRow).getByRole('button', { name: /ขึ้นเงิน \/ พิจารณา/ }));

    const dialog = screen.getByRole('dialog', { name: /พิจารณา \/ บันทึกขึ้นเงินเดือน — น้องโจว์/ });
    // Quick +2,000 raise pill
    await user.click(within(dialog).getByRole('button', { name: '+2,000' }));
    await user.type(
      within(dialog).getByLabelText('เหตุผล / หมายเหตุการพิจารณา'),
      'ปรับตามรอบ 6 เดือน',
    );
    await user.click(within(dialog).getByRole('button', { name: 'บันทึกผลการพิจารณา' }));

    await waitFor(() => {
      expect(recordEmployeeSalaryReview).toHaveBeenCalledWith(
        expect.objectContaining({
          employee: expect.objectContaining({ id: 'emp-1' }),
          outcome: 'approved_raise',
          newPay: 14000,
          reason: 'ปรับตามรอบ 6 เดือน',
        }),
      );
    });

    // Open history modal and verify the saved raise entry appears
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ประวัติ \(1\)/ })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /ประวัติ \(1\)/ }));

    const historyDialog = screen.getByRole('dialog', {
      name: /ประวัติขึ้นเงินเดือนและรอบพิจารณา — น้องโจว์/,
    });
    expect(within(historyDialog).getByText('อนุมัติขึ้นเงิน')).toBeInTheDocument();
    expect(within(historyDialog).getByText('ปรับตามรอบ 6 เดือน')).toBeInTheDocument();
    expect(within(historyDialog).getByText(/\+2,000/)).toBeInTheDocument();
  });

  it('lets user configure periodic review schedule on an unscheduled employee', async () => {
    const user = userEvent.setup();
    render(<MastersPage />);

    const laRow = (await screen.findByRole('cell', { name: /ลุงหล้า/ })).closest('tr')!;
    await user.click(within(laRow).getByRole('button', { name: /ตั้งรอบ/ }));

    const dialog = screen.getByRole('dialog', { name: /ตั้งรอบพิจารณาเพิ่มเงิน — ลุงหล้า/ });
    await user.type(within(dialog).getByLabelText('วันที่เริ่มงาน'), '2026-06-01');
    await user.selectOptions(within(dialog).getByLabelText('รอบพิจารณาเพิ่มเงิน'), '6');
    expect(within(dialog).getByLabelText('วันครบรอบพิจารณาถัดไป')).toHaveValue('01/12/2569');

    await user.click(within(dialog).getByRole('button', { name: 'บันทึกรอบพิจารณา' }));

    await waitFor(() => {
      expect(updateEmployeeReviewSchedule).toHaveBeenCalledWith('emp-2', {
        hireDate: '2026-06-01',
        reviewIntervalMonths: 6,
        nextReviewDate: '2026-12-01',
      });
    });
  });
});

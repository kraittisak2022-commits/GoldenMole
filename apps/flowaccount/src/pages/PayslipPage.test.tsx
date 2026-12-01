import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PayslipPage from './PayslipPage';

const getPayrollSlip = vi.fn();

vi.mock('../data/payroll', () => ({
  getPayrollSlip: (...args: unknown[]) => getPayrollSlip(...args),
}));

describe('PayslipPage A5 print setup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getPayrollSlip.mockResolvedValue({
      id: 'slip-1',
      employeeId: 'emp-oct-d02',
      employeeName: 'นุ',
      employeeType: 'daily_driver',
      payDate: '2026-12-01',
      basePay: 650,
      workDays: 15,
      otAmount: 1200,
      specialAmount: 0,
      total: 10950,
    });
  });

  it('applies A5 portrait @page print rule and payslip-sheet class on standalone payslip route', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/payroll/slip-1/payslip']}>
        <Routes>
          <Route path="/payroll/:id/payslip" element={<PayslipPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('ใบจ่ายเงินเดือนรายบุคคล')).toBeInTheDocument();
    });

    const pageStyle = document.querySelector('style[data-payslip-page-size="A5"]');
    expect(pageStyle).not.toBeNull();
    expect(pageStyle?.textContent).toContain('size: A5 portrait');
    expect(document.querySelector('.payslip-sheet')).not.toBeNull();

    unmount();
    expect(document.querySelector('style[data-payslip-page-size="A5"]')).toBeNull();
  });
});

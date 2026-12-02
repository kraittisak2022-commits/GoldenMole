import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import PayslipPage from '../../pages/PayslipPage';
import { ReportSignatureBlock } from './ReportHeaderBlock';

vi.mock('../../data/payroll', () => ({
  getPayrollSlip: vi.fn().mockResolvedValue({
    id: 'slip-1',
    payDate: '2026-10-15',
    employeeId: 'emp-1',
    employeeName: 'สมชาย',
    employeeType: 'daily',
    basePay: 500,
    workDays: 10,
    otAmount: 0,
    specialAmount: 0,
    total: 5000,
  }),
}));

describe('Mobile-responsive signature blocks (preserving print grids)', () => {
  it('stacks ReportSignatureBlock cleanly on mobile without fixed w-40 overflow while preserving print:grid-cols-3', () => {
    const { container } = render(
      <ReportSignatureBlock
        leftRole="ผู้จัดทำ"
        middleRole="ผู้ตรวจสอบ"
        rightRole="ผู้อนุมัติ"
      />,
    );

    const footer = container.querySelector('footer');
    expect(footer?.className).toContain('grid-cols-1');
    expect(footer?.className).toContain('sm:grid-cols-3');
    expect(footer?.className).toContain('print:grid-cols-3');

    const lines = Array.from(container.querySelectorAll('footer .border-b'));
    expect(lines).toHaveLength(3);
    for (const line of lines) {
      expect(line.className).toContain('w-full');
      expect(line.className).not.toMatch(/(^|\s)w-40(\s|$)/);
    }
  });

  it('uses responsive signature widths in PayslipPage without fixed w-40 overflow while preserving print:grid-cols-2', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/payroll/slip-1/payslip']}>
        <Routes>
          <Route path="/payroll/:id/payslip" element={<PayslipPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText('สมชาย');
    const signLabel = screen.getByText('ผู้รับเงิน');
    const signGrid = signLabel.parentElement;
    expect(signGrid?.className).toContain('print:grid-cols-2');
    expect(signGrid?.className).toContain('grid-cols-1');

    const lines = Array.from(container.querySelectorAll('.border-b.border-border')).filter(
      (el) => el.tagName === 'DIV',
    );
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) {
      expect(line.className).toContain('w-full');
      expect(line.className).not.toMatch(/(^|\s)w-40(\s|$)/);
    }
  });
});

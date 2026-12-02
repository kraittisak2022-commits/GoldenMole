import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import MonthlyPayrollPanel from './MonthlyPayrollPanel';
import NightGuardTablePanel from './NightGuardTablePanel';
import TruckRentalPanel from './TruckRentalPanel';

describe('Mobile table sticky column scoping and fleet segmented controls', () => {
  it('scopes MonthlyPayrollPanel sticky name column to md+ so mobile horizontal scroll never overlaps column 1', () => {
    render(
      <MemoryRouter>
        <MonthlyPayrollPanel
          monthKey="2026-10"
          employees={[
            { id: 'emp-m1', name: 'นภาพร ใจดี', type: 'monthly', basePay: 18000, inactive: false },
          ]}
          summaries={[]}
          advances={[]}
          busy={false}
          onSaveSummary={vi.fn()}
          onDeleteEmployee={vi.fn()}
          onOpenSlip={vi.fn()}
        />
      </MemoryRouter>,
    );

    const nameHeader = screen.getByRole('columnheader', { name: 'ชื่อ - สกุล' });
    expect(nameHeader.className).toContain('md:sticky');
    expect(nameHeader.className).toContain('md:left-0');
    expect(nameHeader.className).not.toMatch(/(^|\s)sticky(\s|$)/);

    const nameCell = screen.getByText('นภาพร ใจดี').closest('td');
    expect(nameCell?.className).toContain('md:sticky');
    expect(nameCell?.className).toContain('md:left-0');
    expect(nameCell?.className).not.toMatch(/(^|\s)sticky(\s|$)/);
  });

  it('scopes NightGuardTablePanel sticky name column to md+ so mobile horizontal scroll never overlaps earlier columns', () => {
    render(
      <NightGuardTablePanel
        monthKey="2026-10"
        half="1-15"
        rows={[
          {
            emp: { id: 'emp-ng1', name: 'ลุงดำ', type: 'daily', basePay: 400, inactive: false },
            meta: {
              otRate: 60,
              nightRate: 150,
              nightCount: 2,
              nightAmount: 300,
              nightDays: { '1': 150, '2': 150 },
              nightListed: true,
              note: '',
            },
            paymentMethod: 'cash',
            totals: {
              workedDays: 0,
              leaveDays: 0,
              regularWage: 0,
              otHours: 0,
              otAmount: 0,
              nightCount: 2,
              nightAmount: 300,
              specialAmount: 0,
              totalEarnings: 300,
              advanceAmount: 0,
              netPay: 300,
            },
          },
        ]}
        busy={false}
        onUpdateNight={vi.fn()}
      />,
    );

    const nameHeader = screen.getByRole('columnheader', { name: 'รายชื่อ' });
    expect(nameHeader.className).toContain('md:sticky');
    expect(nameHeader.className).not.toMatch(/(^|\s)sticky(\s|$)/);
  });

  it('uses mobile-friendly 2-column half-month selector and md:sticky name column in TruckRentalPanel', () => {
    render(
      <TruckRentalPanel
        monthKey="2026-10"
        half="1-15"
        onHalfChange={vi.fn()}
        trucks={[
          { id: 'truck-1', name: 'รถดั๊ม 1', dailyRate: 3500, inactive: false },
        ]}
        logs={[]}
        onReload={vi.fn()}
        onMessage={vi.fn()}
        onError={vi.fn()}
      />,
    );

    const halfGroup = screen.getByRole('group', { name: 'เลือกงวด' });
    expect(halfGroup.className).toContain('grid-cols-2');

    const nameHeaders = screen.getAllByRole('columnheader', { name: 'ชื่อรถ' });
    expect(nameHeaders[0].className).toContain('md:sticky');
    for (const h of nameHeaders) {
      expect(h.className).not.toMatch(/(^|\s)sticky(\s|$)/);
    }
  });
});

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { calcDailyPeriodTotals, type DailyPeriodMeta } from '../lib/payrollMeta';
import type { FaEmployee } from '../types';
import NightGuardTablePanel, { type NightGuardRowData } from './NightGuardTablePanel';

function makeRow(
  emp: FaEmployee,
  metaOverride?: Partial<DailyPeriodMeta>,
  paid = false,
): NightGuardRowData {
  const meta: DailyPeriodMeta = {
    otHours: 0,
    otRate: 100,
    otAmount: 0,
    nightCount: 0,
    nightRate: 200,
    nightAmount: 0,
    note: '',
    ...metaOverride,
  };
  const totals = calcDailyPeriodTotals({
    logs: [],
    meta,
    specialAmount: 0,
    advanceAmount: 0,
  });
  return {
    emp,
    summary: {
      id: `wps-${emp.id}`,
      periodKey: '2026-10:1-15',
      employeeId: emp.id,
      paid,
      specialAmount: 0,
      advanceAmount: 0,
      notes: '',
    },
    meta,
    totals,
  };
}

const EMP_1: FaEmployee = { id: 'e1', name: 'ลุงทองดี', type: 'daily', basePay: 500, inactive: false };
const EMP_2: FaEmployee = { id: 'e2', name: 'ประเสริฐ ขับดี', type: 'daily_driver', basePay: 650, inactive: false };
const EMP_3: FaEmployee = { id: 'e3', name: 'วิชัย ขยัน', type: 'daily', basePay: 500, inactive: false };
const EMP_MONTHLY: FaEmployee = { id: 'm1', name: 'พี่เยม', type: 'monthly', basePay: 23000, inactive: false };
const EMP_NIGHT_ONLY: FaEmployee = { id: 'emp-night-1', name: 'ลุงสม', type: 'daily', basePay: 0, inactive: false };

describe('NightGuardTablePanel', () => {
  it('shows only workers with night shifts and summarizes total nights and night pay', () => {
    const rows = [
      makeRow(EMP_1, { nightCount: 5, nightRate: 200, nightAmount: 1000 }, true),
      makeRow(EMP_2, { nightCount: 3, nightRate: 250, nightAmount: 750 }, false),
      makeRow(EMP_3, { nightCount: 0, nightRate: 200, nightAmount: 0 }, false),
    ];

    render(
      <NightGuardTablePanel
        monthKey="2026-10"
        half="1-15"
        rows={rows}
        busy={false}
        onUpdateNight={vi.fn()}
      />,
    );

    const table = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    expect(within(table).getByText('ลุงทองดี')).toBeInTheDocument();
    expect(within(table).getByText('ประเสริฐ ขับดี')).toBeInTheDocument();
    expect(within(table).queryByText('วิชัย ขยัน')).not.toBeInTheDocument();
    expect(within(table).getByText('รวมคนนอนเฝ้าท่า (2 คน)')).toBeInTheDocument();
    expect(within(table).getByText('1,750')).toBeInTheDocument();
  });

  it('edits nightCount and nightRate inline and recalculates nightAmount', async () => {
    const user = userEvent.setup();
    const onUpdateNight = vi.fn().mockResolvedValue(undefined);
    const rows = [makeRow(EMP_1, { nightCount: 5, nightRate: 200, nightAmount: 1000 })];

    render(
      <NightGuardTablePanel
        monthKey="2026-10"
        half="1-15"
        rows={rows}
        busy={false}
        onUpdateNight={onUpdateNight}
      />,
    );

    const nightsInput = screen.getByLabelText('คืนนอน (ตารางคนนอน) ลุงทองดี');
    await user.clear(nightsInput);
    await user.type(nightsInput, '7');
    await user.tab();

    expect(onUpdateNight).toHaveBeenCalledWith(EMP_1, {
      nightCount: 7,
      nightRate: 200,
      nightAmount: 1400,
    });

    const rateInput = screen.getByLabelText('เรทต่อคืน ลุงทองดี');
    await user.clear(rateInput);
    await user.type(rateInput, '250');
    await user.tab();

    expect(onUpdateNight).toHaveBeenLastCalledWith(EMP_1, {
      nightCount: 5,
      nightRate: 250,
      nightAmount: 1250,
    });
  });

  it('adds an existing worker to the night table with custom nights and rate', async () => {
    const user = userEvent.setup();
    const onUpdateNight = vi.fn().mockResolvedValue(undefined);
    const rows = [
      makeRow(EMP_1, { nightCount: 5, nightRate: 200, nightAmount: 1000 }),
      makeRow(EMP_3, { nightCount: 0, nightRate: 200, nightAmount: 0 }),
    ];

    render(
      <NightGuardTablePanel
        monthKey="2026-10"
        half="1-15"
        rows={rows}
        busy={false}
        onUpdateNight={onUpdateNight}
      />,
    );

    await user.selectOptions(screen.getByLabelText('เลือกคนงานเพื่อเพิ่มในตารางคนนอน'), 'e3');
    const nightsInput = screen.getByLabelText('จำนวนคืนที่นอน');
    await user.clear(nightsInput);
    await user.type(nightsInput, '4');
    const rateInput = screen.getByLabelText('เรทค่าคนนอนต่อคืน');
    await user.clear(rateInput);
    await user.type(rateInput, '250');
    await user.click(screen.getByRole('button', { name: 'เพิ่มคนนอน' }));

    expect(onUpdateNight).toHaveBeenCalledWith(EMP_3, {
      nightCount: 4,
      nightRate: 250,
      nightAmount: 1000,
    });
  });

  it('removes a worker from the night table by clearing nightCount and nightAmount to 0', async () => {
    const user = userEvent.setup();
    const onUpdateNight = vi.fn().mockResolvedValue(undefined);
    const rows = [makeRow(EMP_1, { nightCount: 5, nightRate: 250, nightAmount: 1250 })];

    render(
      <NightGuardTablePanel
        monthKey="2026-10"
        half="1-15"
        rows={rows}
        busy={false}
        onUpdateNight={onUpdateNight}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'เอา ลุงทองดี ออกจากตารางคนนอน' }));

    expect(onUpdateNight).toHaveBeenCalledWith(EMP_1, {
      nightCount: 0,
      nightRate: 250,
      nightAmount: 0,
    });
  });

  it('allows selecting a monthly employee, typing a brand-new external name, and toggling paid status', async () => {
    const user = userEvent.setup();
    const onUpdateNight = vi.fn().mockResolvedValue(undefined);
    const onAddCustomNightGuard = vi.fn().mockResolvedValue(undefined);
    const onTogglePaid = vi.fn().mockResolvedValue(undefined);
    const rows = [
      makeRow(EMP_NIGHT_ONLY, { nightCount: 4, nightRate: 200, nightAmount: 800 }, false),
      makeRow(EMP_MONTHLY, { nightCount: 0, nightRate: 200, nightAmount: 0 }, false),
    ];

    render(
      <NightGuardTablePanel
        monthKey="2026-10"
        half="1-15"
        rows={rows}
        busy={false}
        onUpdateNight={onUpdateNight}
        onAddCustomNightGuard={onAddCustomNightGuard}
        onTogglePaid={onTogglePaid}
      />,
    );

    const table = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    expect(within(table).getByText('ลุงสม')).toBeInTheDocument();
    expect(within(table).getByText('คนนอนเฝ้าท่า')).toBeInTheDocument();

    // Toggle paid status directly from the night-guard table (checkbox like daily schedule table)
    await user.click(within(table).getByLabelText('สถานะจ่ายค่าคนนอน ลุงสม'));
    expect(onTogglePaid).toHaveBeenCalledWith(EMP_NIGHT_ONLY, true);

    // Monthly employee is selectable in the dropdown with (รายเดือน) tag
    const select = screen.getByLabelText('เลือกคนงานเพื่อเพิ่มในตารางคนนอน');
    expect(within(select).getByRole('option', { name: 'พี่เยม (รายเดือน)' })).toBeInTheDocument();

    // Switch to custom-name mode and add a brand-new person not in the employee list
    await user.click(screen.getByRole('button', { name: /\+ พิมพ์ชื่อใหม่/ }));
    await user.type(screen.getByLabelText('ชื่อคนนอนเฝ้าท่าคนใหม่'), 'พี่เอก (ยามนอก)');
    const nightsInput = screen.getByLabelText('จำนวนคืนที่นอน');
    await user.clear(nightsInput);
    await user.type(nightsInput, '5');
    const rateInput = screen.getByLabelText('เรทค่าคนนอนต่อคืน');
    await user.clear(rateInput);
    await user.type(rateInput, '250');
    await user.click(screen.getByRole('button', { name: 'เพิ่มคนนอน' }));

    expect(onAddCustomNightGuard).toHaveBeenCalledWith({
      name: 'พี่เอก (ยามนอก)',
      nightCount: 5,
      nightRate: 250,
      nightAmount: 1250,
    });
  });

  it('renders day-by-day 1-15 columns like the daily schedule table, supports click-to-fill dates, and toggles showing all employees', async () => {
    const user = userEvent.setup();
    const onSetNightDay = vi.fn();
    const rows = [
      makeRow(EMP_1, {
        nightCount: 2,
        nightRate: 200,
        nightAmount: 400,
        nightDays: { '1': 200, '2': 200 },
      }),
      makeRow(EMP_3, { nightCount: 0, nightRate: 200, nightAmount: 0 }),
      makeRow(EMP_MONTHLY, { nightCount: 0, nightRate: 200, nightAmount: 0 }),
    ];

    render(
      <NightGuardTablePanel
        monthKey="2026-10"
        half="1-15"
        rows={rows}
        busy={false}
        onUpdateNight={vi.fn().mockResolvedValue(undefined)}
        onSetNightDay={onSetNightDay}
      />,
    );

    const table = screen.getByRole('table', { name: 'ตารางคนนอนเฝ้าท่า' });
    // Day headers 1..15 exist just like ตารางคนงานทั้งหมด
    expect(within(table).getByRole('columnheader', { name: '1' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: '15' })).toBeInTheDocument();
    expect(within(table).getByLabelText('คนนอน ลุงทองดี วันที่ 1')).toHaveValue('200');
    expect(within(table).getByLabelText('คนนอน ลุงทองดี วันที่ 3')).toHaveValue('');

    // Click empty date cell 3 -> quick-fills nightRate (200)
    await user.click(within(table).getByLabelText('คนนอน ลุงทองดี วันที่ 3'));
    expect(onSetNightDay).toHaveBeenCalledWith(EMP_1, 3, 200);

    // Toggle "แสดงทุกคนทั้งหมด" to reveal workers with 0 nights in the day-by-day grid
    expect(within(table).queryByText('วิชัย ขยัน')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /แสดงทุกคนทั้งหมด/ }));
    expect(within(table).getByText('วิชัย ขยัน')).toBeInTheDocument();
    expect(within(table).getByText('พี่เยม')).toBeInTheDocument();

    // Clicking date cell 1 on monthly employee พี่เยม fills 200 immediately
    await user.click(within(table).getByLabelText('คนนอน พี่เยม วันที่ 1'));
    expect(onSetNightDay).toHaveBeenLastCalledWith(EMP_MONTHLY, 1, 200);
  });

  it('auto-fills all period day cells in nightDays when entering full-period night count via form or inline input', async () => {
    const user = userEvent.setup();
    const onUpdateNight = vi.fn().mockResolvedValue(undefined);
    const onAddCustomNightGuard = vi.fn().mockResolvedValue(undefined);
    const rows = [
      makeRow(EMP_1, {
        nightCount: 1,
        nightRate: 200,
        nightAmount: 200,
        nightDays: { '1': 200 },
      }),
      makeRow(EMP_3, { nightCount: 0, nightRate: 200, nightAmount: 0 }),
    ];

    render(
      <NightGuardTablePanel
        monthKey="2026-10"
        half="1-15"
        rows={rows}
        busy={false}
        onUpdateNight={onUpdateNight}
        onAddCustomNightGuard={onAddCustomNightGuard}
      />,
    );

    const expectedAll15: Record<string, number> = {};
    for (let d = 1; d <= 15; d += 1) expectedAll15[String(d)] = 200;

    // 1. Editing inline คืน input on a row (even one with partial nightDays) to 15 auto-fills all 15 days
    const inlineCount = screen.getByLabelText('คืนนอน (ตารางคนนอน) ลุงทองดี');
    await user.clear(inlineCount);
    await user.type(inlineCount, '15');
    await user.tab();

    expect(onUpdateNight).toHaveBeenCalledWith(EMP_1, {
      nightCount: 15,
      nightRate: 200,
      nightAmount: 3000,
      nightDays: expectedAll15,
    });

    // 2. Adding an existing worker with 15 nights auto-fills all 15 days
    await user.selectOptions(screen.getByLabelText('เลือกคนงานเพื่อเพิ่มในตารางคนนอน'), 'e3');
    const addNights = screen.getByLabelText('จำนวนคืนที่นอน');
    await user.clear(addNights);
    await user.type(addNights, '15');
    await user.click(screen.getByRole('button', { name: 'เพิ่มคนนอน' }));

    expect(onUpdateNight).toHaveBeenLastCalledWith(EMP_3, {
      nightCount: 15,
      nightRate: 200,
      nightAmount: 3000,
      nightDays: expectedAll15,
    });

    // 3. Adding a new external worker with 15 nights passes nightDays for all 15 days
    await user.click(screen.getByRole('button', { name: /\+ พิมพ์ชื่อใหม่/ }));
    await user.type(screen.getByLabelText('ชื่อคนนอนเฝ้าท่าคนใหม่'), 'ลุงเต็มงวด');
    const addNightsCustom = screen.getByLabelText('จำนวนคืนที่นอน');
    await user.clear(addNightsCustom);
    await user.type(addNightsCustom, '15');
    await user.click(screen.getByRole('button', { name: 'เพิ่มคนนอน' }));

    expect(onAddCustomNightGuard).toHaveBeenCalledWith({
      name: 'ลุงเต็มงวด',
      nightCount: 15,
      nightRate: 200,
      nightAmount: 3000,
      nightDays: expectedAll15,
    });
  });
});

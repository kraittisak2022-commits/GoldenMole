import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { encodeFleetLogMeta } from '../lib/fleetMeta';
import type { FaFleetAsset, FaFleetLog } from '../types';
import TruckRentalPanel from './TruckRentalPanel';

const TRUCKS: FaFleetAsset[] = [
  { id: 'fleet-truck-10w-panom', name: 'รถนายกพนม', dailyRate: 5000, inactive: false },
  { id: 'fleet-truck-6w-a', name: 'รถหกล้อแดง', dailyRate: 3000, inactive: false },
];

const EXISTING_TRIP: FaFleetLog = {
  id: 'flog-tt-existing-1',
  workDate: '2026-11-03',
  assetId: 'fleet-truck-10w-panom',
  driverName: encodeFleetLogMeta({
    kind: 'truck_trip',
    periodKey: '2026-11:1-15',
    truckType: 'รถสิบล้อ',
    driver: 'พี่ไมค์',
    route: 'ไทวัสดุเชียงใหม่',
    advance: 500,
    note: 'ส่งของรอบเช้า',
  }),
  workDays: 1,
  otAmount: 0,
  incomeAmount: 0,
  totalCost: 5000,
  dailyRateSnapshot: 5000,
  assetNameSnapshot: 'รถนายกพนม',
};

describe('TruckRentalPanel per-trip editing', () => {
  it('opens edit modal pre-filled with existing trip values, submits with existing id, and resets cleanly for new trips', async () => {
    const user = userEvent.setup();
    const onAddTrip = vi.fn().mockResolvedValue(undefined);

    render(
      <TruckRentalPanel
        monthKey="2026-11"
        half="1-15"
        onHalfChange={vi.fn()}
        trucks={TRUCKS}
        logs={[EXISTING_TRIP]}
        busy={false}
        onToggleDaily={vi.fn().mockResolvedValue(undefined)}
        onAddTrip={onAddTrip}
        onDeleteLog={vi.fn().mockResolvedValue(undefined)}
        onAddTruck={vi.fn().mockResolvedValue(undefined)}
        onOpenSlip={vi.fn()}
      />,
    );

    const row = screen.getByText('ไทวัสดุเชียงใหม่').closest('tr')!;
    const editBtn = within(row).getByRole('button', { name: 'แก้ไข' });
    await user.click(editBtn);

    const dialog = screen.getByRole('dialog', {
      name: 'แก้ไขรายการค่าจ้างรถบรรทุก (รายเที่ยว)',
    });

    expect(within(dialog).getByLabelText('ชื่อรถบรรทุก')).toHaveValue('fleet-truck-10w-panom');
    expect(within(dialog).getByLabelText('วันที่วิ่งงาน')).toHaveValue('2026-11-03');
    expect(within(dialog).getByLabelText('คนขับ / ผู้รับจ้าง')).toHaveValue('พี่ไมค์');
    expect(within(dialog).getByLabelText('เส้นทาง / สถานที่ไป')).toHaveValue('ไทวัสดุเชียงใหม่');
    expect(within(dialog).getByLabelText('จำนวนเที่ยว')).toHaveValue(1);
    expect(within(dialog).getByLabelText('ค่าจ้าง/เที่ยว')).toHaveValue(5000);
    expect(within(dialog).getByLabelText('หักเบิกล่วงหน้า')).toHaveValue(500);
    expect(within(dialog).getByLabelText('หมายเหตุ')).toHaveValue('ส่งของรอบเช้า');

    // Update truck, route, trips, rate, advance, and note
    await user.selectOptions(within(dialog).getByLabelText('ชื่อรถบรรทุก'), 'fleet-truck-6w-a');
    const routeInput = within(dialog).getByLabelText('เส้นทาง / สถานที่ไป');
    await user.clear(routeInput);
    await user.type(routeInput, 'โฮมโปรเชียงใหม่');

    const tripsInput = within(dialog).getByLabelText('จำนวนเที่ยว');
    await user.clear(tripsInput);
    await user.type(tripsInput, '2');

    const rateInput = within(dialog).getByLabelText('ค่าจ้าง/เที่ยว');
    await user.clear(rateInput);
    await user.type(rateInput, '3500');

    const advInput = within(dialog).getByLabelText('หักเบิกล่วงหน้า');
    await user.clear(advInput);
    await user.type(advInput, '1000');

    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(onAddTrip).toHaveBeenCalledWith({
        id: 'flog-tt-existing-1',
        previousLog: EXISTING_TRIP,
        truck: TRUCKS[1],
        workDate: '2026-11-03',
        periodKey: '2026-11:1-15',
        driver: 'พี่ไมค์',
        route: 'โฮมโปรเชียงใหม่',
        trips: 2,
        ratePerTrip: 3500,
        advance: 1000,
        note: 'ส่งของรอบเช้า',
      });
    });

    // Opening "+ เพิ่มงานรายเที่ยว" afterwards must open in create mode with empty fields
    await user.click(screen.getByRole('button', { name: '+ เพิ่มงานรายเที่ยว' }));
    const createDialog = screen.getByRole('dialog', {
      name: 'เพิ่มรายการค่าจ้างรถบรรทุก (รายเที่ยว)',
    });
    expect(within(createDialog).getByLabelText('คนขับ / ผู้รับจ้าง')).toHaveValue('');
    expect(within(createDialog).getByLabelText('เส้นทาง / สถานที่ไป')).toHaveValue('');
    expect(within(createDialog).getByLabelText('หมายเหตุ')).toHaveValue('');
  });

  it('preserves a trip truck option even when the truck is no longer in the active trucks list', async () => {
    const user = userEvent.setup();
    const onAddTrip = vi.fn().mockResolvedValue(undefined);
    const archivedTruckTrip: FaFleetLog = {
      ...EXISTING_TRIP,
      id: 'flog-tt-archived',
      assetId: 'fleet-truck-retired',
      assetNameSnapshot: 'รถเก่าปลดระวาง',
    };

    render(
      <TruckRentalPanel
        monthKey="2026-11"
        half="1-15"
        onHalfChange={vi.fn()}
        trucks={TRUCKS}
        logs={[archivedTruckTrip]}
        busy={false}
        onToggleDaily={vi.fn().mockResolvedValue(undefined)}
        onAddTrip={onAddTrip}
        onDeleteLog={vi.fn().mockResolvedValue(undefined)}
        onAddTruck={vi.fn().mockResolvedValue(undefined)}
        onOpenSlip={vi.fn()}
      />,
    );

    const row = screen.getByText('รถเก่าปลดระวาง').closest('tr')!;
    await user.click(within(row).getByRole('button', { name: 'แก้ไข' }));

    const dialog = screen.getByRole('dialog', {
      name: 'แก้ไขรายการค่าจ้างรถบรรทุก (รายเที่ยว)',
    });
    expect(within(dialog).getByLabelText('ชื่อรถบรรทุก')).toHaveValue('fleet-truck-retired');

    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(onAddTrip).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'flog-tt-archived',
          truck: expect.objectContaining({
            id: 'fleet-truck-retired',
            name: 'รถเก่าปลดระวาง',
          }),
        }),
      );
    });
  });
});

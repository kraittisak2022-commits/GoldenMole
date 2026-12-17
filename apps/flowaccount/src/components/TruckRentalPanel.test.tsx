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
    expect(within(dialog).getByLabelText('วันที่วิ่งงาน')).toHaveValue('03/11/2569');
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

  it('shows monthly billing badge & full-month total for รถนายกพนม and toggles paid across both halves of the month', async () => {
    const user = userEvent.setup();
    const onTogglePaid = vi.fn().mockResolvedValue(undefined);
    const p1Log: FaFleetLog = {
      id: 'flog-panom-p1',
      workDate: '2026-11-05',
      assetId: 'fleet-truck-10w-panom',
      driverName: encodeFleetLogMeta({
        kind: 'truck_daily',
        truckType: 'รถสิบล้อ',
        paid: false,
        note: '',
      }),
      workDays: 1,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 5000,
      dailyRateSnapshot: 5000,
      assetNameSnapshot: 'รถนายกพนม',
    };
    const p2Log: FaFleetLog = {
      id: 'flog-panom-p2',
      workDate: '2026-11-20',
      assetId: 'fleet-truck-10w-panom',
      driverName: encodeFleetLogMeta({
        kind: 'truck_daily',
        truckType: 'รถสิบล้อ',
        paid: false,
        note: '',
      }),
      workDays: 1,
      otAmount: 0,
      incomeAmount: 0,
      totalCost: 5000,
      dailyRateSnapshot: 5000,
      assetNameSnapshot: 'รถนายกพนม',
    };

    render(
      <TruckRentalPanel
        monthKey="2026-11"
        half="1-15"
        onHalfChange={vi.fn()}
        trucks={TRUCKS}
        logs={[p1Log, p2Log]}
        busy={false}
        onToggleDaily={vi.fn().mockResolvedValue(undefined)}
        onTogglePaid={onTogglePaid}
        onAddTrip={vi.fn().mockResolvedValue(undefined)}
        onDeleteLog={vi.fn().mockResolvedValue(undefined)}
        onAddTruck={vi.fn().mockResolvedValue(undefined)}
        onOpenSlip={vi.fn()}
      />,
    );

    const panomRow = screen.getByText('รถนายกพนม').closest('tr')!;
    expect(within(panomRow).getByText('ทั้งเดือน')).toBeInTheDocument();
    expect(within(panomRow).getByText(/ทั้งเดือน 10,000/)).toBeInTheDocument();

    await user.click(screen.getByLabelText('รับเงินแล้ว รถนายกพนม'));
    expect(onTogglePaid).toHaveBeenCalledWith({
      truck: TRUCKS[0],
      periodLogs: [p1Log, p2Log],
      paid: true,
    });
  });

  it('supports recording half-day (ครึ่งวัน) and breakdown hourly billing with notes via the day editor modal, and displays half-day count and breakdown notes in the table', async () => {
    const user = userEvent.setup();
    const onToggleDaily = vi.fn().mockResolvedValue(undefined);

    const existingLogs: FaFleetLog[] = [
      {
        id: 'flog-6w-d1',
        workDate: '2026-11-01',
        assetId: 'fleet-truck-6w-a',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
          billingMode: 'daily',
          note: 'จ่ายแล้ว',
        }),
        workDays: 1,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 3000,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถหกล้อแดง',
      },
      {
        id: 'flog-6w-d2',
        workDate: '2026-11-02',
        assetId: 'fleet-truck-6w-a',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
          billingMode: 'half_day',
          manualAdjusted: true,
          note: 'มาครึ่งวันเช้า',
        }),
        workDays: 0.5,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 1500,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถหกล้อแดง',
      },
      {
        id: 'flog-6w-d3',
        workDate: '2026-11-03',
        assetId: 'fleet-truck-6w-a',
        driverName: encodeFleetLogMeta({
          kind: 'truck_daily',
          truckType: 'รถหกล้อ',
          paid: true,
          billingMode: 'hourly',
          hours: 3,
          hourlyRate: 375,
          manualAdjusted: true,
          note: 'รถเสีย ยางแตก',
        }),
        workDays: 0,
        otAmount: 0,
        incomeAmount: 0,
        totalCost: 1125,
        dailyRateSnapshot: 3000,
        assetNameSnapshot: 'รถหกล้อแดง',
      },
    ];

    render(
      <TruckRentalPanel
        monthKey="2026-11"
        half="1-15"
        onHalfChange={vi.fn()}
        trucks={TRUCKS}
        logs={existingLogs}
        busy={false}
        onToggleDaily={onToggleDaily}
        onAddTrip={vi.fn().mockResolvedValue(undefined)}
        onDeleteLog={vi.fn().mockResolvedValue(undefined)}
        onAddTruck={vi.fn().mockResolvedValue(undefined)}
        onOpenSlip={vi.fn()}
      />,
    );

    // Table shows ครึ่งวัน column header and per-row breakdown
    expect(screen.getByRole('columnheader', { name: 'ครึ่งวัน' })).toBeInTheDocument();
    const truckRow = screen.getByText('รถหกล้อแดง').closest('tr')!;
    expect(within(truckRow).getByText('1.5')).toBeInTheDocument();
    expect(within(truckRow).getByText('+3 ชม.')).toBeInTheDocument();
    expect(within(truckRow).getByText('5,625')).toBeInTheDocument();
    expect(within(truckRow).getByText(/วันที่ 2: มาครึ่งวันเช้า/)).toBeInTheDocument();
    expect(within(truckRow).getByText(/วันที่ 3: รถเสีย ยางแตก \(3 ชม\.\)/)).toBeInTheDocument();

    // Open Day Editor on an empty cell (day 4) -> pick ครึ่งวัน + note
    await user.click(screen.getByRole('button', { name: 'บันทึกค่าเช่า รถหกล้อแดง วันที่ 4' }));
    const dialog1 = screen.getByRole('dialog', { name: /บันทึกค่าเช่า · รถหกล้อแดง/ });
    await user.click(within(dialog1).getByRole('button', { name: /ครึ่งวัน/ }));
    await user.click(within(dialog1).getByRole('button', { name: 'มาครึ่งวันบ่าย' }));
    await user.click(within(dialog1).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(onToggleDaily).toHaveBeenCalledWith(
        expect.objectContaining({
          truck: TRUCKS[1],
          workDate: '2026-11-04',
          nextCost: 1500,
          workDays: 0.5,
          billingMode: 'half_day',
          note: 'มาครึ่งวันบ่าย',
        }),
      );
    });

    // Open Day Editor on day 5 -> pick รายชั่วโมง (รถเสีย), select 3 ชม., edit note
    await user.click(screen.getByRole('button', { name: 'บันทึกค่าเช่า รถหกล้อแดง วันที่ 5' }));
    const dialog2 = screen.getByRole('dialog', { name: /บันทึกค่าเช่า · รถหกล้อแดง/ });
    await user.click(within(dialog2).getByRole('button', { name: /รายชั่วโมง \(รถเสีย\)/ }));
    expect(within(dialog2).getByLabelText('ค่าเช่าต่อชั่วโมง (บาท)')).toHaveValue(375);
    await user.click(within(dialog2).getByRole('button', { name: '3 ชม.' }));
    expect(within(dialog2).getByText('1,125 บาท')).toBeInTheDocument();
    const noteInput = within(dialog2).getByLabelText('หมายเหตุ');
    await user.clear(noteInput);
    await user.type(noteInput, 'รถเสีย ไฮดรอลิกพัง');
    await user.click(within(dialog2).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(onToggleDaily).toHaveBeenCalledWith(
        expect.objectContaining({
          truck: TRUCKS[1],
          workDate: '2026-11-05',
          nextCost: 1125,
          workDays: 0,
          billingMode: 'hourly',
          hours: 3,
          hourlyRate: 375,
          note: 'รถเสีย ไฮดรอลิกพัง',
        }),
      );
    });

    // Open Day Editor on existing filled cell (day 1) -> clear day via ล้างวัน / ไม่วิ่ง
    await user.click(screen.getByRole('button', { name: 'บันทึกค่าเช่า รถหกล้อแดง วันที่ 1' }));
    const dialog3 = screen.getByRole('dialog', { name: /บันทึกค่าเช่า · รถหกล้อแดง/ });
    await user.click(within(dialog3).getByRole('button', { name: 'ล้างวัน / ไม่วิ่ง' }));

    await waitFor(() => {
      expect(onToggleDaily).toHaveBeenCalledWith(
        expect.objectContaining({
          truck: TRUCKS[1],
          workDate: '2026-11-01',
          existing: existingLogs[0],
          nextCost: 0,
        }),
      );
    });
  });

  it('allows editing truck name & daily rate, marking inactive trucks as hidden, and restoring hidden trucks', async () => {
    const user = userEvent.setup();
    const onUpdateTruck = vi.fn().mockResolvedValue(undefined);
    const onToggleTruckInactive = vi.fn().mockResolvedValue(undefined);
    const hiddenTruck: FaFleetAsset = {
      id: 'fleet-truck-oat',
      name: 'รถโอ๊ต',
      dailyRate: 3000,
      inactive: true,
    };

    render(
      <TruckRentalPanel
        monthKey="2026-12"
        half="1-15"
        onHalfChange={vi.fn()}
        trucks={TRUCKS}
        inactiveTrucks={[hiddenTruck]}
        logs={[]}
        busy={false}
        onToggleDaily={vi.fn().mockResolvedValue(undefined)}
        onAddTrip={vi.fn().mockResolvedValue(undefined)}
        onDeleteLog={vi.fn().mockResolvedValue(undefined)}
        onAddTruck={vi.fn().mockResolvedValue(undefined)}
        onUpdateTruck={onUpdateTruck}
        onToggleTruckInactive={onToggleTruckInactive}
        onOpenSlip={vi.fn()}
      />,
    );

    // Click truck name to open edit modal -> rename & change daily rate
    await user.click(screen.getByRole('button', { name: 'แก้ไขข้อมูลรถ รถหกล้อแดง' }));
    const editDialog = screen.getByRole('dialog', { name: 'แก้ไขข้อมูลรถ · รถหกล้อแดง' });
    const nameInput = within(editDialog).getByLabelText('ชื่อรถบรรทุก');
    const rateInput = within(editDialog).getByLabelText('ค่าเช่าต่อวัน (บาท)');
    await user.clear(nameInput);
    await user.type(nameInput, 'รถหกล้อคันใหม่');
    await user.clear(rateInput);
    await user.type(rateInput, '3200');
    await user.click(within(editDialog).getByRole('button', { name: 'บันทึกการแก้ไข' }));

    await waitFor(() => {
      expect(onUpdateTruck).toHaveBeenCalledWith({
        truck: TRUCKS[1],
        name: 'รถหกล้อคันใหม่',
        dailyRate: 3200,
      });
    });

    // Click truck name -> mark inactive (หยุดวิ่ง / ซ่อนรถคันนี้)
    await user.click(screen.getByRole('button', { name: 'แก้ไขข้อมูลรถ รถหกล้อแดง' }));
    const hideDialog = screen.getByRole('dialog', { name: 'แก้ไขข้อมูลรถ · รถหกล้อแดง' });
    await user.click(within(hideDialog).getByRole('button', { name: 'หยุดวิ่ง / ซ่อนรถคันนี้' }));

    await waitFor(() => {
      expect(onToggleTruckInactive).toHaveBeenCalledWith({
        truck: TRUCKS[1],
        inactive: true,
      });
    });

    // Expand hidden trucks strip -> restore รถโอ๊ต
    await user.click(screen.getByRole('button', { name: 'ดู / เปิดใช้งานกลับ' }));
    expect(screen.getByText('รถโอ๊ต')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'เปิดใช้งาน' }));

    await waitFor(() => {
      expect(onToggleTruckInactive).toHaveBeenCalledWith({
        truck: hiddenTruck,
        inactive: false,
      });
    });
  });
});

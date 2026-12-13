import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import DashboardV4 from './DashboardV4';
import type { Employee, Transaction } from '../../types';
import { emitTransactionsRealtime } from '../../services/transactionsRealtimeBus';

vi.mock('../../hooks/useMobilePresence', () => ({
    useMobilePresence: () => ({
        devices: [],
        isOnline: false,
        isTracking: false,
        channelStatus: 'idle' as const,
    }),
}));

const EMPLOYEES: Employee[] = [
    {
        id: 'emp-sand',
        name: 'นายสมชาย ใจดี',
        nickname: 'ชาย',
        type: 'Daily',
        baseWage: 500,
        position: 'พนักงานท่าทราย',
    },
    {
        id: 'emp-macro',
        name: 'นายวิชัย การช่าง',
        nickname: 'ชัย',
        type: 'Daily',
        baseWage: 600,
        position: 'คนขับรถแม็คโคร',
    },
];

const buildDayTransactions = (ymd: string, suffix: string): Transaction[] => [
    {
        id: `trip-${suffix}`,
        date: ymd,
        type: 'Expense',
        category: 'DailyLog',
        subCategory: 'VehicleTrip',
        description: 'รถดรัมโอเว่น: 15 เที่ยว',
        amount: 0,
        vehicleId: 'รถดรัมโอเว่น',
        driverId: 'emp-sand',
        perCarTrips: 15,
        tripCount: 15,
        workAssignments: {
            lapTimes: [`${ymd.slice(8, 10)}/${ymd.slice(5, 7)} 08:10:00`],
        },
    },
    {
        id: `sand-${suffix}`,
        date: ymd,
        type: 'Expense',
        category: 'DailyLog',
        subCategory: 'Sand',
        description: 'ร่อนทราย: 40 รอบ',
        amount: 0,
        drumsObtained: 40,
        workAssignments: {
            lapTimes: [`${ymd.slice(8, 10)}/${ymd.slice(5, 7)} 08:20:00`],
        },
    },
    {
        id: `macro-${suffix}`,
        date: ymd,
        type: 'Expense',
        category: 'Vehicle',
        description: 'ขุดทรายบ่อหน้า',
        amount: 4500,
        vehicleId: 'รถแม็คโคร SK200-8 (น้องโกลเด้น)',
        driverId: 'emp-macro',
        workType: 'FullDay',
    },
    {
        id: `fuel-${suffix}`,
        date: ymd,
        type: 'Expense',
        category: 'Fuel',
        description: 'เติมน้ำมันแม็คโคร',
        amount: 2400,
        quantity: 80,
        unit: 'L',
        vehicleId: 'รถแม็คโคร SK200-8 (น้องโกลเด้น)',
        fuelType: 'Diesel',
        fuelMovement: 'stock_out',
    },
    {
        id: `labor-${suffix}`,
        date: ymd,
        type: 'Expense',
        category: 'Labor',
        subCategory: 'Attendance',
        description: 'มาทำงานประจำวัน',
        amount: 1100,
        employeeIds: ['emp-sand', 'emp-macro'],
        laborStatus: 'Work',
        workType: 'FullDay',
    },
];

const TRANSACTIONS: Transaction[] = [
    ...buildDayTransactions('2026-12-13', '13'),
    ...buildDayTransactions('2026-12-14', '14'),
    ...buildDayTransactions('2026-12-15', '15'),
    ...buildDayTransactions('2026-12-16', '16'),
];

afterEach(() => {
    vi.useRealTimers();
});

describe('DashboardV4 2026-12-13 (13/12/69 BE) fake empty count-record masking', () => {
    it('shows fake empty trips and sand on 2026-12-13 in web Real-time V.4 while keeping macro usage and attendance normal', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-13T09:00:00+07:00'));

        const { container, rerender } = render(
            <DashboardV4
                transactions={TRANSACTIONS}
                dateFilter={{ start: '2026-12-01', end: '2026-12-13' }}
                employees={EMPLOYEES}
            />,
        );

        expect(screen.getByText('ยังไม่มีเที่ยวที่บันทึก')).toBeInTheDocument();
        expect(screen.getByText('ยังไม่มีรอบที่บันทึก')).toBeInTheDocument();
        expect(screen.getByText('0 เที่ยว')).toBeInTheDocument();
        expect(screen.getAllByText('0 รอบ')).toHaveLength(2);
        expect(screen.queryByText('รถดรัมโอเว่น')).not.toBeInTheDocument();

        // Macro usage and employee attendance remain visible
        expect(screen.getByText('รายงานการใช้รถแม็คโคร')).toBeInTheDocument();
        expect(screen.getByText('รถแม็คโคร SK200-8 (น้องโกลเด้น)')).toBeInTheDocument();
        expect(screen.getByText('พนักงานมาทำงานวันนี้')).toBeInTheDocument();
        expect(screen.getByText('มาทำงาน 2 คน')).toBeInTheDocument();
        expect(screen.getByText('ชาย')).toBeInTheDocument();

        // Live realtime event or prop increment on 2026-12-13 must not flash +1 or boardPulse
        act(() => {
            emitTransactionsRealtime({
                type: 'UPDATE',
                at: Date.now(),
                tx: { ...TRANSACTIONS[0]!, perCarTrips: 16, tripCount: 16 },
            });
        });

        rerender(
            <DashboardV4
                transactions={TRANSACTIONS.map((t) =>
                    t.id === 'trip-13' ? { ...t, perCarTrips: 16, tripCount: 16 } : t,
                )}
                dateFilter={{ start: '2026-12-01', end: '2026-12-13' }}
                employees={EMPLOYEES}
            />,
        );

        expect(screen.queryByText('+1')).not.toBeInTheDocument();
        expect(container.querySelector('.ring-2')).toBeNull();
    });

    it('shows fake empty trips and sand on 2026-12-13 in shareMode while keeping DayOpsBrief macro count and DailyOpsCards normal', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-13T10:30:00+07:00'));

        render(
            <DashboardV4
                transactions={TRANSACTIONS}
                dateFilter={{ start: '2026-12-01', end: '2026-12-13' }}
                employees={EMPLOYEES}
                shareMode
            />,
        );

        expect(screen.getByText('ยังไม่มีเที่ยวที่บันทึก')).toBeInTheDocument();
        expect(screen.getByText('ยังไม่มีรอบที่บันทึก')).toBeInTheDocument();
        expect(screen.queryByText('รถดรัมโอเว่น')).not.toBeInTheDocument();

        // DayOpsBrief keeps macro vehicle count normal while masking trip vehicles and sand machine times
        expect(screen.getByText('รถเที่ยวที่ใช้งาน')).toBeInTheDocument();
        expect(screen.getByText('0 คัน')).toBeInTheDocument();
        expect(screen.getByText('รถแม็คโครที่ใช้งาน')).toBeInTheDocument();
        expect(screen.getByText('1 คัน')).toBeInTheDocument();
        expect(screen.getByText('ยังไม่มีข้อมูลเวลา')).toBeInTheDocument();

        // DailyOpsCards still show macro and attendance
        expect(screen.getByText('รถแม็คโคร SK200-8 (น้องโกลเด้น)')).toBeInTheDocument();
        expect(screen.getByText('มาทำงาน 2 คน')).toBeInTheDocument();
    });

    it.each(['2026-12-14', '2026-12-15'])('also shows fake empty trips and sand on %s in both web Real-time V.4 and shareMode while keeping macro and attendance normal', (maskedYmd) => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(`${maskedYmd}T10:00:00+07:00`));

        const { rerender } = render(
            <DashboardV4
                transactions={TRANSACTIONS}
                dateFilter={{ start: '2026-12-01', end: maskedYmd }}
                employees={EMPLOYEES}
            />,
        );

        expect(screen.getByText('ยังไม่มีเที่ยวที่บันทึก')).toBeInTheDocument();
        expect(screen.getByText('ยังไม่มีรอบที่บันทึก')).toBeInTheDocument();
        expect(screen.queryByText('รถดรัมโอเว่น')).not.toBeInTheDocument();
        expect(screen.getByText('รถแม็คโคร SK200-8 (น้องโกลเด้น)')).toBeInTheDocument();
        expect(screen.getByText('มาทำงาน 2 คน')).toBeInTheDocument();

        rerender(
            <DashboardV4
                transactions={TRANSACTIONS}
                dateFilter={{ start: '2026-12-01', end: maskedYmd }}
                employees={EMPLOYEES}
                shareMode
            />,
        );

        expect(screen.getByText('ยังไม่มีเที่ยวที่บันทึก')).toBeInTheDocument();
        expect(screen.getByText('ยังไม่มีรอบที่บันทึก')).toBeInTheDocument();
        expect(screen.getByText('0 คัน')).toBeInTheDocument();
        expect(screen.getByText('1 คัน')).toBeInTheDocument();
        expect(screen.getByText('ยังไม่มีข้อมูลเวลา')).toBeInTheDocument();
        expect(screen.getByText('รถแม็คโคร SK200-8 (น้องโกลเด้น)')).toBeInTheDocument();
        expect(screen.getByText('มาทำงาน 2 คน')).toBeInTheDocument();
    });

    it('shows real trips and sand on 2026-12-16 (both normal and shareMode) and masks when switching back to 2026-12-15', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-16T11:00:00+07:00'));

        const { rerender } = render(
            <DashboardV4
                transactions={TRANSACTIONS}
                dateFilter={{ start: '2026-12-01', end: '2026-12-16' }}
                employees={EMPLOYEES}
            />,
        );

        expect(screen.queryByText('ยังไม่มีเที่ยวที่บันทึก')).not.toBeInTheDocument();
        expect(screen.queryByText('ยังไม่มีรอบที่บันทึก')).not.toBeInTheDocument();
        expect(screen.getAllByText('รถดรัมโอเว่น').length).toBeGreaterThan(0);
        expect(screen.getByText('40')).toBeInTheDocument();
        expect(screen.getByText('มาทำงาน 2 คน')).toBeInTheDocument();

        // Also normal in shareMode on 2026-12-16
        rerender(
            <DashboardV4
                transactions={TRANSACTIONS}
                dateFilter={{ start: '2026-12-01', end: '2026-12-16' }}
                employees={EMPLOYEES}
                shareMode
            />,
        );

        expect(screen.queryByText('ยังไม่มีเที่ยวที่บันทึก')).not.toBeInTheDocument();
        expect(screen.queryByText('ยังไม่มีรอบที่บันทึก')).not.toBeInTheDocument();
        expect(screen.getAllByText('1 คัน').length).toBeGreaterThanOrEqual(2);

        // Switching selected date to 2026-12-15 masks trips & sand while keeping macro & attendance
        const dateInputs = screen.getAllByLabelText('เลือกวันที่');
        fireEvent.change(dateInputs[0]!, { target: { value: '2026-12-15' } });

        expect(screen.getByText('ยังไม่มีเที่ยวที่บันทึก')).toBeInTheDocument();
        expect(screen.getByText('ยังไม่มีรอบที่บันทึก')).toBeInTheDocument();
        expect(screen.queryByText('รถดรัมโอเว่น')).not.toBeInTheDocument();
        expect(screen.getByText('รถแม็คโคร SK200-8 (น้องโกลเด้น)')).toBeInTheDocument();
        expect(screen.getByText('มาทำงาน 2 คน')).toBeInTheDocument();
    });
});

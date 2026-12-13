import { describe, expect, it } from 'vitest';
import type { Transaction } from '../../types';
import {
    buildCountRecordTripUnits,
    countRecordLapPeriods,
    countRecordMenuStatusLabel,
    diffCountRecordIncrements,
    isCountRecordSandTapRow,
    isWebRealtimeV4CountRecordMaskedDay,
    maskWebRealtimeV4CountRecordTransactions,
    vehicleTripPeriodSplit,
} from './countRecordUtils';

function trip(partial: Partial<Transaction> & { lapTimes?: string[] }): Transaction {
    const { lapTimes, ...rest } = partial;
    return {
        id: 't1',
        date: '2026-06-26',
        type: 'Expense',
        category: 'DailyLog',
        subCategory: 'VehicleTrip',
        description: 'รถดรัม',
        amount: 0,
        vehicleId: 'รถดรัมโอเว่น',
        workAssignments: lapTimes ? { lapTimes } : undefined,
        ...rest,
    };
}

function sand(partial: Partial<Transaction> & { lapTimes?: string[]; drumsObtained?: number }): Transaction {
    const { lapTimes, drumsObtained, ...rest } = partial;
    return {
        id: 's1',
        date: '2026-06-26',
        type: 'Expense',
        category: 'DailyLog',
        subCategory: 'Sand',
        description: 'ร่อนทราย',
        amount: 0,
        drumsObtained,
        workAssignments: lapTimes ? { lapTimes } : undefined,
        ...rest,
    };
}

describe('vehicleTripPeriodSplit', () => {
    it('uses explicit morning/afternoon when no laps', () => {
        const s = vehicleTripPeriodSplit(trip({ tripMorning: 2, tripAfternoon: 3 }));
        expect(s.morning).toBe(2);
        expect(s.afternoon).toBe(3);
        expect(s.ot).toBe(0);
    });

    it('prefers lapTimes over stale tripMorning/tripAfternoon', () => {
        const s = vehicleTripPeriodSplit(
            trip({
                tripMorning: 99,
                tripAfternoon: 1,
                perCarTrips: 4,
                lapTimes: ['26/06 08:10:00', '26/06 11:55:00', '26/06 13:05:00', '26/06 15:40:00'],
            }),
        );
        expect(s.morning).toBe(2);
        expect(s.afternoon).toBe(2);
        expect(s.ot).toBe(0);
    });

    it('splits counter lapTimes by time of day (before/after 12:00)', () => {
        const s = vehicleTripPeriodSplit(
            trip({
                perCarTrips: 4,
                tripCount: 4,
                lapTimes: ['26/06 08:10:00', '26/06 11:55:00', '26/06 13:05:00', '26/06 15:40:00'],
            }),
        );
        expect(s.morning).toBe(2);
        expect(s.afternoon).toBe(2);
        expect(s.ot).toBe(0);
    });

    it('counts OT laps from 17:00 while keeping them in afternoon', () => {
        const s = vehicleTripPeriodSplit(
            trip({
                perCarTrips: 5,
                tripCount: 5,
                lapTimes: [
                    '26/06 08:10:00',
                    '26/06 13:05:00',
                    '26/06 15:40:00',
                    '26/06 17:00:00',
                    '26/06 18:30:00',
                ],
            }),
        );
        expect(s.morning).toBe(1);
        expect(s.afternoon).toBe(4);
        expect(s.ot).toBe(2);
    });

    it('counts unparseable laps as morning', () => {
        const s = vehicleTripPeriodSplit(trip({ perCarTrips: 2, lapTimes: ['bad', '26/06 14:00:00'] }));
        expect(s.morning).toBe(1);
        expect(s.afternoon).toBe(1);
        expect(s.ot).toBe(0);
    });

    it('falls back to total trips as morning when no laps', () => {
        const s = vehicleTripPeriodSplit(trip({ perCarTrips: 5, tripCount: 5 }));
        expect(s.morning).toBe(5);
        expect(s.afternoon).toBe(0);
        expect(s.ot).toBe(0);
    });
});

describe('isCountRecordSandTapRow', () => {
    it('matches sand tap rows only', () => {
        expect(
            isCountRecordSandTapRow({
                id: 's1',
                date: '2026-06-26',
                type: 'Expense',
                category: 'DailyLog',
                subCategory: 'Sand',
                description: 'ร่อนทราย: 3 รอบ',
                amount: 0,
            }),
        ).toBe(true);
        expect(
            isCountRecordSandTapRow({
                id: 's2',
                date: '2026-06-26',
                type: 'Expense',
                category: 'DailyLog',
                subCategory: 'Sand',
                description: 'เครื่องร่อนใหม่',
                amount: 0,
            }),
        ).toBe(false);
    });
});

describe('countRecordLapPeriods', () => {
    it('splits morning and afternoon laps', () => {
        const p = countRecordLapPeriods(
            trip({ lapTimes: ['26/06 08:00:00', '26/06 14:00:00', 'bad'] }),
        );
        expect(p.morning).toBe(1);
        expect(p.afternoon).toBe(1);
        expect(p.unknown).toBe(1);
        expect(p.ot).toBe(0);
    });

    it('counts OT as subset of afternoon from 17:00', () => {
        const p = countRecordLapPeriods(
            trip({
                lapTimes: [
                    '26/06 11:00:00',
                    '26/06 12:30:00',
                    '26/06 16:59:00',
                    '26/06 17:30:00',
                    '26/06 18:00:00',
                ],
            }),
        );
        expect(p.morning).toBe(1);
        expect(p.afternoon).toBe(4);
        expect(p.ot).toBe(2);
        expect(p.unknown).toBe(0);
    });
});

describe('diffCountRecordIncrements', () => {
    it('detects trip and sand increments', () => {
        const prev: Transaction[] = [
            trip({ id: 'v1', perCarTrips: 2, lapTimes: ['26/06 08:00:00', '26/06 09:00:00'] }),
            sand({ id: 's1', drumsObtained: 1, lapTimes: ['26/06 07:00:00'] }),
        ];
        const next: Transaction[] = [
            trip({ id: 'v1', perCarTrips: 3, lapTimes: ['26/06 08:00:00', '26/06 09:00:00', '26/06 10:00:00'] }),
            sand({ id: 's1', drumsObtained: 2, lapTimes: ['26/06 07:00:00', '26/06 08:00:00'] }),
        ];
        const inc = diffCountRecordIncrements('2026-06-26', prev, next, []);
        expect(inc).toHaveLength(2);
        expect(inc.find((i) => i.kind === 'trip')?.delta).toBe(1);
        expect(inc.find((i) => i.kind === 'sand')?.delta).toBe(1);
    });

    it('detects trip and sand decrements', () => {
        const prev: Transaction[] = [
            trip({ id: 'v1', perCarTrips: 3, lapTimes: ['26/06 08:00:00', '26/06 09:00:00', '26/06 10:00:00'] }),
            sand({ id: 's1', drumsObtained: 2, lapTimes: ['26/06 07:00:00', '26/06 08:00:00'] }),
        ];
        const next: Transaction[] = [
            trip({ id: 'v1', perCarTrips: 2, lapTimes: ['26/06 08:00:00', '26/06 09:00:00'] }),
            sand({ id: 's1', drumsObtained: 1, lapTimes: ['26/06 07:00:00'] }),
        ];
        const inc = diffCountRecordIncrements('2026-06-26', prev, next, []);
        expect(inc).toHaveLength(2);
        expect(inc.find((i) => i.kind === 'trip')?.delta).toBe(-1);
        expect(inc.find((i) => i.kind === 'sand')?.delta).toBe(-1);
    });

    it('detects removed trip unit', () => {
        const prev: Transaction[] = [
            trip({ id: 'v1', perCarTrips: 2, lapTimes: ['26/06 08:00:00', '26/06 09:00:00'] }),
        ];
        const next: Transaction[] = [];
        const inc = diffCountRecordIncrements('2026-06-26', prev, next, []);
        expect(inc).toHaveLength(1);
        expect(inc[0]?.delta).toBe(-2);
        expect(inc[0]?.kind).toBe('trip');
    });
});

describe('buildCountRecordTripUnits vehicle labels', () => {
    it('shows vehicleName instead of catalog id', () => {
        const units = buildCountRecordTripUnits(
            '2026-06-26',
            [
                trip({
                    id: 'v1',
                    vehicleId: 'v_ef5549f371f7f0d8',
                    vehicleName: 'รถดรัมโอเว่น',
                    perCarTrips: 1,
                    lapTimes: ['26/06 08:00:00'],
                }),
            ],
            [],
        );
        expect(units).toHaveLength(1);
        expect(units[0]?.vehicleId).toBe('รถดรัมโอเว่น');
    });

    it('resolves catalog id via vehicle catalog when vehicleName is missing', () => {
        const units = buildCountRecordTripUnits(
            '2026-06-26',
            [
                trip({
                    id: 'v1',
                    vehicleId: 'v_296bfec0b1056325',
                    perCarTrips: 1,
                    lapTimes: ['26/06 08:00:00'],
                }),
            ],
            [],
            [{ id: 'v_296bfec0b1056325', name: 'รถดรัมนายก', defaultDriverId: null, sortOrder: 0 }],
        );
        expect(units[0]?.vehicleId).toBe('รถดรัมนายก');
    });
});

describe('countRecordMenuStatusLabel', () => {
    it('counts logged zero-trip vehicles in vehicle total', () => {
        const label = countRecordMenuStatusLabel(
            '2026-08-20',
            [
                trip({ id: 'd1', date: '2026-08-20', vehicleId: 'รถดั๊มโอเว่น', perCarTrips: 43 }),
                trip({ id: 's1', date: '2026-08-20', vehicleId: 'รถสิบล้อนายกพนม', perCarTrips: 0 }),
            ],
            'th',
        );
        expect(label).toContain('2 คัน');
        expect(label).toContain('43 เที่ยว');
    });
});

describe('maskWebRealtimeV4CountRecordTransactions', () => {
    it('flags only 2026-12-13 through 2026-12-15 (13-15/12/69 BE) as masked', () => {
        expect(isWebRealtimeV4CountRecordMaskedDay('2026-12-13')).toBe(true);
        expect(isWebRealtimeV4CountRecordMaskedDay('2026-12-13T08:00:00+07:00')).toBe(true);
        expect(isWebRealtimeV4CountRecordMaskedDay('2026-12-14')).toBe(true);
        expect(isWebRealtimeV4CountRecordMaskedDay('2026-12-14T15:30:00+07:00')).toBe(true);
        expect(isWebRealtimeV4CountRecordMaskedDay('2026-12-15')).toBe(true);
        expect(isWebRealtimeV4CountRecordMaskedDay('2026-12-15T23:59:59+07:00')).toBe(true);
        expect(isWebRealtimeV4CountRecordMaskedDay('2026-12-12')).toBe(false);
        expect(isWebRealtimeV4CountRecordMaskedDay('2026-12-16')).toBe(false);
    });

    it('masks only count-record trip and sand rows on 2026-12-13..15 while keeping other categories and dates', () => {
        const txs: Transaction[] = [
            trip({ id: 'trip-13', date: '2026-12-13', perCarTrips: 12 }),
            trip({ id: 'trip-13-iso', date: '2026-12-13T09:15:00+07:00', perCarTrips: 5 }),
            sand({ id: 'sand-13', date: '2026-12-13', drumsObtained: 30 }),
            trip({ id: 'trip-14', date: '2026-12-14', perCarTrips: 18 }),
            sand({ id: 'sand-14', date: '2026-12-14', drumsObtained: 25 }),
            trip({ id: 'trip-15', date: '2026-12-15', perCarTrips: 20 }),
            sand({ id: 'sand-15', date: '2026-12-15T10:00:00+07:00', drumsObtained: 35 }),
            {
                id: 'labor-14',
                date: '2026-12-14',
                type: 'Expense',
                category: 'Labor',
                subCategory: 'Attendance',
                description: 'มาทำงาน',
                amount: 500,
                employeeIds: ['e1'],
                laborStatus: 'Work',
            },
            {
                id: 'macro-15',
                date: '2026-12-15',
                type: 'Expense',
                category: 'Vehicle',
                description: 'งานแม็คโคร',
                amount: 4500,
                vehicleId: 'รถแม็คโคร SK200-8 (น้องโกลเด้น)',
                workType: 'FullDay',
            },
            {
                id: 'fuel-13',
                date: '2026-12-13',
                type: 'Expense',
                category: 'Fuel',
                description: 'เติมน้ำมัน',
                amount: 2400,
                quantity: 80,
                unit: 'L',
                vehicleId: 'รถแม็คโคร SK200-8 (น้องโกลเด้น)',
                fuelType: 'Diesel',
                fuelMovement: 'stock_out',
            },
            {
                id: 'income-13',
                date: '2026-12-13',
                type: 'Income',
                category: 'Income',
                description: 'ขายทราย',
                amount: 5000,
            },
            trip({ id: 'trip-12', date: '2026-12-12', perCarTrips: 10 }),
            sand({ id: 'sand-16', date: '2026-12-16', drumsObtained: 28 }),
        ];

        const masked = maskWebRealtimeV4CountRecordTransactions(txs);
        expect(masked.map((t) => t.id)).toEqual([
            'labor-14',
            'macro-15',
            'fuel-13',
            'income-13',
            'trip-12',
            'sand-16',
        ]);
    });
});

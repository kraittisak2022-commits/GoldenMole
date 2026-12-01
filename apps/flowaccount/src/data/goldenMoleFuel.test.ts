import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listGoldenMoleFuelRecords } from './goldenMoleFuel';

const fromMock = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

describe('listGoldenMoleFuelRecords', () => {
  beforeEach(() => {
    fromMock.mockReset();
  });

  it('queries October (2026-10) Fuel Expense transactions, excludes StockIn, and resolves vehicle catalog names', async () => {
    const gteMock = vi.fn();
    const lteMock = vi.fn();
    const txPage = [
      {
        id: 'in-1',
        date: '2026-10-01',
        type: 'Expense',
        category: 'Fuel',
        sub_category: 'StockIn',
        description: 'เพิ่มน้ำมันเข้าถัง: 12000 ลิตร (ดีเซล)',
        amount: 0,
        vehicle_id: null,
        vehicle_name: null,
        quantity: 12000,
        unit: 'L',
        unit_price: null,
        work_type: null,
        work_details: '10:30',
        fuel_type: 'Diesel',
        fuel_movement: 'stock_in',
        fuel_tank: 'main',
        created_at: '2026-10-01T03:30:00Z',
      },
      {
        id: 'car-1',
        date: '2026-10-06',
        type: 'Expense',
        category: 'Fuel',
        sub_category: 'Withdraw',
        description: 'เติมน้ำมันรถยนต์: รถสิบล้อ(นายก) 100 ลิตร',
        amount: 0,
        vehicle_id: 'v_mayor_truck',
        vehicle_name: null,
        quantity: 100,
        unit: 'L',
        unit_price: null,
        work_type: 'car',
        work_details: '08:00',
        fuel_type: 'Diesel',
        fuel_movement: 'stock_out',
        fuel_tank: 'main',
        created_at: '2026-10-06T01:00:00Z',
      },
      {
        id: 'wd-1',
        date: '2026-10-04',
        type: 'Expense',
        category: 'Fuel',
        sub_category: 'Withdraw',
        description: 'เบิกน้ำมัน: นายกเบิก 1200 ลิตร',
        amount: 0,
        vehicle_id: null,
        vehicle_name: null,
        quantity: 1200,
        unit: 'L',
        unit_price: null,
        work_type: 'mayor',
        work_details: '14:20',
        fuel_type: 'Diesel',
        fuel_movement: 'stock_out',
        fuel_tank: 'main',
        created_at: '2026-10-04T07:20:00Z',
      },
    ];

    fromMock.mockImplementation((table: string) => {
      if (table === 'vehicles') {
        return {
          select: () => Promise.resolve({ data: [{ id: 'v_mayor_truck', name: 'รถสิบล้อ(นายก)' }], error: null }),
        };
      }
      const chain = {
        select: () => chain,
        eq: () => chain,
        gte: (...args: unknown[]) => {
          gteMock(...args);
          return chain;
        },
        lte: (...args: unknown[]) => {
          lteMock(...args);
          return chain;
        },
        order: () => chain,
        range: () => Promise.resolve({ data: txPage, error: null }),
      };
      return chain;
    });

    const records = await listGoldenMoleFuelRecords();
    expect(gteMock).toHaveBeenCalledWith('date', '2026-10-01');
    expect(lteMock).toHaveBeenCalledWith('date', '2026-10-31');
    expect(records.map((r) => [r.id, r.category, r.subjectLabel, r.liters])).toEqual([
      ['wd-1', 'mayor_withdraw', 'นายกเบิก', 1200],
      ['car-1', 'mayor_truck', 'รถสิบล้อ(นายก)', 100],
    ]);
  });

  it('still loads October sales when vehicles lookup fails', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'vehicles') {
        return {
          select: () => Promise.resolve({ data: null, error: { message: 'vehicles unavailable' } }),
        };
      }
      const chain = {
        select: () => chain,
        eq: () => chain,
        gte: () => chain,
        lte: () => chain,
        order: () => chain,
        range: () =>
          Promise.resolve({
            data: [
              {
                id: 'wd-1',
                date: '2026-10-04',
                type: 'Expense',
                category: 'Fuel',
                sub_category: 'Withdraw',
                description: 'เบิกน้ำมัน: นายกเบิก 1200 ลิตร',
                amount: 0,
                vehicle_id: null,
                vehicle_name: null,
                quantity: 1200,
                unit: 'L',
                unit_price: null,
                work_type: 'mayor',
                work_details: '10:00',
                fuel_type: 'Diesel',
                fuel_movement: 'stock_out',
                fuel_tank: 'main',
                created_at: '2026-10-04T03:00:00Z',
              },
            ],
            error: null,
          }),
      };
      return chain;
    });

    const records = await listGoldenMoleFuelRecords();
    expect(records).toHaveLength(1);
    expect(records[0].category).toBe('mayor_withdraw');
  });

  it('throws when transactions query errors', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'vehicles') {
        return { select: () => Promise.resolve({ data: [], error: null }) };
      }
      const chain = {
        select: () => chain,
        eq: () => chain,
        gte: () => chain,
        lte: () => chain,
        order: () => chain,
        range: () => Promise.resolve({ data: null, error: { message: 'permission denied' } }),
      };
      return chain;
    });

    await expect(listGoldenMoleFuelRecords()).rejects.toThrow('permission denied');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listGoldenMoleLandItems } from './goldenMoleLand';

const mockFrom = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

describe('data/goldenMoleLand', () => {
  beforeEach(() => {
    mockFrom.mockReset();
  });

  it('fetches land_projects and linked Land transactions from GoldenMole tables', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'land_projects') {
        const orderCreated = vi.fn().mockResolvedValue({
          data: [
            {
              id: 'P1',
              name: 'แปลง A1',
              group_name: 'โครงการหนองจอก',
              seller_name: 'คุณสมศักดิ์',
              title_deed: '12345',
              rai: 5,
              ngan: 2,
              sq_wah: 50,
              full_price: 2000000,
              deposit: 50000,
              purchase_date: '2026-10-15',
              status: 'Deposit',
              details: '',
            },
          ],
          error: null,
        });
        const orderDate = vi.fn().mockReturnValue({ order: orderCreated });
        return { select: vi.fn().mockReturnValue({ order: orderDate }) };
      }

      if (table === 'transactions') {
        const orderDate = vi.fn().mockResolvedValue({
          data: [
            {
              id: 'tx-land-1',
              date: '2026-10-18',
              category: 'Land',
              sub_category: 'ค่าโอนที่ดิน',
              description: 'ค่าโอนที่ดิน (แปลง A1)',
              amount: 12000,
              project_id: 'P1',
            },
          ],
          error: null,
        });
        const eqType = vi.fn().mockReturnValue({ order: orderDate });
        const eqCat = vi.fn().mockReturnValue({ eq: eqType });
        return { select: vi.fn().mockReturnValue({ eq: eqCat }) };
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    const items = await listGoldenMoleLandItems();
    expect(items).toHaveLength(1);
    expect(items[0].deal.id).toBe('gm-land-P1');
    expect(items[0].deal.transferFeeTax).toBe(12000);
    expect(items[0].deal.totalExpense).toBe(2012000);
  });

  it('still returns land_projects if transactions query fails', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'land_projects') {
        const orderCreated = vi.fn().mockResolvedValue({
          data: [
            {
              id: 'P2',
              name: 'แปลง B',
              full_price: 400000,
              deposit: 0,
              purchase_date: '2026-11-01',
              status: 'Deposit',
            },
          ],
          error: null,
        });
        const orderDate = vi.fn().mockReturnValue({ order: orderCreated });
        return { select: vi.fn().mockReturnValue({ order: orderDate }) };
      }

      const orderDate = vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'transactions permission denied' },
      });
      const eqType = vi.fn().mockReturnValue({ order: orderDate });
      const eqCat = vi.fn().mockReturnValue({ eq: eqType });
      return { select: vi.fn().mockReturnValue({ eq: eqCat }) };
    });

    const items = await listGoldenMoleLandItems();
    expect(items).toHaveLength(1);
    expect(items[0].projectId).toBe('P2');
  });
});

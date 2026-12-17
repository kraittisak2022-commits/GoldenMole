import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPartnerBMonthConfig, savePartnerBMonthConfig } from './partnerBReport';

const fromMock = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

describe('partnerBReport data persistence', () => {
  beforeEach(() => {
    fromMock.mockReset();
    window.localStorage.clear();
  });

  it('saves normalized Partner B overrides and custom items to Supabase and falls back cleanly if table is missing', async () => {
    fromMock.mockReturnValueOnce({
      upsert: () => ({
        select: () => ({
          single: () =>
            Promise.resolve({
              data: null,
              error: { code: '42P01', message: 'relation "fa_partner_b_reports" does not exist' },
            }),
        }),
      }),
    });

    const saved = await savePartnerBMonthConfig({
      monthKey: '2026-12',
      config: {
        itemOverrides: {
          'fuel:led-1': { unitRate: 33.5 },
        },
        customItems: [
          {
            id: 'cust-1',
            section: 'general',
            date: '2026-12-03',
            categoryId: 'cat-parts',
            description: 'ค่าบริหารจัดการ',
            quantity: 1,
            amount: 2000,
          },
        ],
      },
      updatedBy: 'boss',
    });

    expect(saved.itemOverrides?.['fuel:led-1']?.unitRate).toBe(33.5);
    expect(saved.customItems).toHaveLength(1);

    fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({
              data: null,
              error: { code: '42P01', message: 'relation "fa_partner_b_reports" does not exist' },
            }),
        }),
      }),
    });

    const loaded = await getPartnerBMonthConfig('2026-12');
    expect(loaded.itemOverrides?.['fuel:led-1']?.unitRate).toBe(33.5);
    expect(loaded.customItems?.[0]?.amount).toBe(2000);
  });

  it('preserves and normalizes bilingual settlement dashboard fields across save and reload', async () => {
    fromMock.mockReturnValueOnce({
      upsert: () => ({
        select: () => ({
          single: () =>
            Promise.resolve({
              data: null,
              error: { code: '42P01', message: 'relation "fa_partner_b_reports" does not exist' },
            }),
        }),
      }),
    });

    const saved = await savePartnerBMonthConfig({
      monthKey: '2026-10',
      config: {
        itemOverrides: {},
        customItems: [],
        settlement: {
          meetingDate: '2026-11-19',
          openingReserve: 2289279.234,
          incomes: [
            {
              id: 'inc-gold-1',
              date: '2026-11-06',
              labelTh: 'ขายทอง วันที่ 6/11/69',
              labelZh: '黄金销售日期: 2026年11月6日',
              amount: 2342997,
            },
          ],
          teamBAdvance: 8900,
        },
      },
      updatedBy: 'boss',
    });

    expect(saved.settlement).toEqual({
      meetingDate: '2026-11-19',
      openingReserve: 2289279.23,
      incomes: [
        {
          id: 'inc-gold-1',
          date: '2026-11-06',
          labelTh: 'ขายทอง วันที่ 6/11/69',
          labelZh: '黄金销售日期: 2026年11月6日',
          amount: 2342997,
        },
      ],
      teamBAdvance: 8900,
    });

    fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({
              data: null,
              error: { code: '42P01', message: 'relation "fa_partner_b_reports" does not exist' },
            }),
        }),
      }),
    });

    const loaded = await getPartnerBMonthConfig('2026-10');
    expect(loaded.settlement).toEqual(saved.settlement);
  });
});

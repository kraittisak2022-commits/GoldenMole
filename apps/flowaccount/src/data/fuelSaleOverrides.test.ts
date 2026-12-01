import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteFuelSaleOverride,
  listFuelSaleOverrides,
  saveFuelSaleOverride,
} from './fuelSaleOverrides';

const fromMock = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

describe('fuelSaleOverrides', () => {
  beforeEach(() => {
    fromMock.mockReset();
    window.localStorage.clear();
  });

  it('reads, saves, and deletes overrides via Supabase when fa_fuel_sale_overrides exists', async () => {
    const upsertSingle = vi.fn().mockResolvedValue({
      data: { tx_id: 'tx-1', price_per_liter: 41.5, amount: 4150 },
      error: null,
    });
    const deleteEq = vi.fn().mockResolvedValue({ error: null });

    fromMock.mockImplementation(() => ({
      select: () =>
        Promise.resolve({
          data: [{ tx_id: 'tx-1', price_per_liter: 41.5, amount: 4150 }],
          error: null,
        }),
      upsert: () => ({ select: () => ({ single: upsertSingle }) }),
      delete: () => ({ eq: deleteEq }),
    }));

    const saved = await saveFuelSaleOverride({
      txId: 'tx-1',
      pricePerLiter: 41.5,
      amount: 4150,
      updatedBy: 'boss',
    });
    expect(saved).toEqual({ txId: 'tx-1', pricePerLiter: 41.5, amount: 4150 });

    const map = await listFuelSaleOverrides();
    expect(map['tx-1']).toEqual({ txId: 'tx-1', pricePerLiter: 41.5, amount: 4150 });

    await deleteFuelSaleOverride('tx-1');
    expect(deleteEq).toHaveBeenCalledWith('tx_id', 'tx-1');
  });

  it('falls back seamlessly to localStorage when the Supabase table is not migrated yet', async () => {
    const missingTableError = {
      code: 'PGRST205',
      message: "Could not find the table 'public.fa_fuel_sale_overrides' in the schema cache",
    };

    fromMock.mockImplementation(() => ({
      select: () => Promise.resolve({ data: null, error: missingTableError }),
      upsert: () => ({
        select: () => ({ single: () => Promise.resolve({ data: null, error: missingTableError }) }),
      }),
      delete: () => ({ eq: () => Promise.resolve({ error: missingTableError }) }),
    }));

    await saveFuelSaleOverride({ txId: 'tx-2', pricePerLiter: 40, amount: 4000 });
    const loaded = await listFuelSaleOverrides();
    expect(loaded['tx-2']).toEqual({ txId: 'tx-2', pricePerLiter: 40, amount: 4000 });

    await deleteFuelSaleOverride('tx-2');
    const afterDelete = await listFuelSaleOverrides();
    expect(afterDelete['tx-2']).toBeUndefined();
  });
});

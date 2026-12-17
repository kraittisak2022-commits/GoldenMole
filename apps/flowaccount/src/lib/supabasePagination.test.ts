import { describe, expect, it, vi } from 'vitest';
import { fetchAllSupabaseRows } from './supabasePagination';

describe('fetchAllSupabaseRows', () => {
  it('pages through all chunks when total rows exceed the 1,000-row Supabase cap', async () => {
    const page1 = Array.from({ length: 3 }, (_, i) => ({ id: `row-${i + 1}` }));
    const page2 = Array.from({ length: 3 }, (_, i) => ({ id: `row-${i + 4}` }));
    const page3 = [{ id: 'row-7' }];
    const pages = [page1, page2, page3];
    const rangeCalls: Array<[number, number]> = [];

    const buildQuery = vi.fn(() => ({
      range: (from: number, to: number) => {
        rangeCalls.push([from, to]);
        const idx = rangeCalls.length - 1;
        return Promise.resolve({ data: pages[idx] ?? [], error: null });
      },
      then: () => {
        throw new Error('should use range when available');
      },
    }));

    const rows = await fetchAllSupabaseRows<{ id: string }>(buildQuery, 3);
    expect(rows.map((r) => r.id)).toEqual([
      'row-1',
      'row-2',
      'row-3',
      'row-4',
      'row-5',
      'row-6',
      'row-7',
    ]);
    expect(rangeCalls).toEqual([
      [0, 2],
      [3, 5],
      [6, 8],
    ]);
  });

  it('throws on Supabase error during any page fetch', async () => {
    const buildQuery = () => ({
      range: () => Promise.resolve({ data: null, error: { message: 'boom' } }),
      then: () => Promise.resolve({ data: null, error: { message: 'boom' } }),
    });
    await expect(fetchAllSupabaseRows(buildQuery, 10)).rejects.toThrow('boom');
  });

  it('falls back cleanly when a mock query does not implement .range()', async () => {
    const rows = await fetchAllSupabaseRows<{ id: string }>(() =>
      Promise.resolve({ data: [{ id: 'mock-1' }], error: null }),
    );
    expect(rows).toEqual([{ id: 'mock-1' }]);
  });
});

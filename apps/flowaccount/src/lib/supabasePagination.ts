export const SUPABASE_PAGE_SIZE = 1000;
const MAX_PAGES = 100;

interface SupabaseListResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

interface SupabaseRangeableQuery<T> extends PromiseLike<SupabaseListResult<T>> {
  range?: (from: number, to: number) => PromiseLike<SupabaseListResult<T>>;
}

/**
 * Fetches every row from a Supabase/PostgREST query by paging in 1,000-row chunks.
 * Avoids Supabase's silent 1,000-row default response cap (e.g. `fa_work_logs` > 1,000 rows).
 * Falls back cleanly to single-shot execution if a unit-test mock omits `.range()`.
 */
export async function fetchAllSupabaseRows<T = Record<string, unknown>>(
  buildQuery: () => SupabaseRangeableQuery<T>,
  pageSize = SUPABASE_PAGE_SIZE,
): Promise<T[]> {
  const firstQuery = buildQuery();
  if (typeof firstQuery?.range !== 'function') {
    const { data, error } = await firstQuery;
    if (error) throw new Error(error.message);
    return (data || []) as T[];
  }

  const all: T[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const query = page === 0 ? firstQuery : buildQuery();
    const { data, error } = await query.range!(from, to);
    if (error) throw new Error(error.message);
    const batch = (data || []) as T[];
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  return all;
}

import { supabase } from '../lib/supabase';
import {
  GOLDENMOLE_FUEL_SALES_MONTH_KEY,
  transformGoldenMoleFuelRows,
  type GoldenMoleFuelDbRow,
  type GoldenMoleFuelRecord,
  type GoldenMoleVehicleRow,
} from '../lib/goldenMoleFuel';

const PAGE_SIZE = 1000;
const FUEL_TX_COLUMNS =
  'id, date, type, category, sub_category, description, amount, vehicle_id, vehicle_name, quantity, unit, unit_price, work_type, work_details, fuel_type, fuel_movement, fuel_tank, created_at';

function monthDateBounds(monthKey: string): { start: string; end: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
  };
}

async function fetchVehicleCatalog(): Promise<GoldenMoleVehicleRow[]> {
  const { data, error } = await supabase.from('vehicles').select('id, name');
  if (error || !data) return [];
  return data
    .map((row) => ({
      id: String((row as Record<string, unknown>).id ?? '').trim(),
      name: String((row as Record<string, unknown>).name ?? '').trim(),
    }))
    .filter((v) => v.id && v.name);
}

/**
 * Fetches October fuel transactions from the main GoldenMole database (`transactions` + `vehicles`)
 * and keeps only นายกเบิก and รถสิบล้อ(นายก).
 */
export async function listGoldenMoleFuelRecords(
  monthKey: string = GOLDENMOLE_FUEL_SALES_MONTH_KEY,
): Promise<GoldenMoleFuelRecord[]> {
  const { start, end } = monthDateBounds(monthKey);
  const vehiclesPromise = fetchVehicleCatalog();
  const rows: GoldenMoleFuelDbRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('transactions')
      .select(FUEL_TX_COLUMNS)
      .eq('category', 'Fuel')
      .eq('type', 'Expense')
      .gte('date', start)
      .lte('date', end)
      .order('date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      throw new Error(error.message);
    }

    const page = (data || []) as GoldenMoleFuelDbRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  const catalog = await vehiclesPromise;
  return transformGoldenMoleFuelRows(rows, catalog, monthKey);
}

import {
  transformGoldenMoleLandProjects,
  type GoldenMoleLandItem,
  type GoldenMoleLandProjectRow,
  type GoldenMoleLandTxRow,
} from '../lib/goldenMoleLand';
import { supabase } from '../lib/supabase';

const LAND_PROJECT_COLUMNS =
  'id, name, group_name, seller_name, title_deed, rai, ngan, sq_wah, full_price, deposit, purchase_date, status, details, created_at';

const LAND_TX_COLUMNS =
  'id, date, category, sub_category, description, amount, project_id';

/**
 * Fetches land projects and linked Land expense transactions from the main GoldenMole web app tables
 * (`land_projects` + `transactions` where category = 'Land').
 */
export async function listGoldenMoleLandItems(): Promise<GoldenMoleLandItem[]> {
  const [projectsRes, txsRes] = await Promise.all([
    supabase
      .from('land_projects')
      .select(LAND_PROJECT_COLUMNS)
      .order('purchase_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('transactions')
      .select(LAND_TX_COLUMNS)
      .eq('category', 'Land')
      .eq('type', 'Expense')
      .order('date', { ascending: true }),
  ]);

  if (projectsRes.error) {
    throw new Error(projectsRes.error.message);
  }

  const projects = (projectsRes.data || []) as GoldenMoleLandProjectRow[];
  const txs = txsRes.error ? [] : ((txsRes.data || []) as GoldenMoleLandTxRow[]);

  return transformGoldenMoleLandProjects(projects, txs);
}

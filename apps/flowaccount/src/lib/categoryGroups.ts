import { LAND_PROJECT_ZONES, type FaCategory } from '../types';

export const PROJECT_SORT_ORDER_MIN = 1000;

const KNOWN_PROJECT_CATEGORY_IDS = new Set<string>([
  'cat-ban-pkang',
  'cat-mae-suk',
]);

const KNOWN_PROJECT_NAMES = new Set<string>([
  ...LAND_PROJECT_ZONES,
  'บ้านพี่กั้ง',
]);

const PROJECT_NAME_PREFIX_RE = /^(โครงการ|แปลง|ไซต์|บ้านพี่|บ้านฮ่าง)/u;

const thCollator = new Intl.Collator('th', { sensitivity: 'base', numeric: true });

export function matchesAutoProjectHeuristic(cat: Pick<FaCategory, 'id' | 'name'>): boolean {
  if (KNOWN_PROJECT_CATEGORY_IDS.has(cat.id)) return true;
  const trimmed = cat.name.trim();
  if (!trimmed) return false;
  if (KNOWN_PROJECT_NAMES.has(trimmed)) return true;
  for (const zone of LAND_PROJECT_ZONES) {
    if (trimmed === zone || trimmed.startsWith(`${zone} `)) return true;
  }
  return PROJECT_NAME_PREFIX_RE.test(trimmed);
}

/**
 * Determines whether a category belongs to the "กลุ่มโครงการ / พื้นที่" section.
 * - `sortOrder >= 1000`: explicitly assigned to Project group by user
 * - `sortOrder < 0`: explicitly assigned to General group by user (overrides name heuristic)
 * - `0 <= sortOrder < 1000`: inferred automatically from project zones / naming conventions
 */
export function isProjectCategory(
  cat: Pick<FaCategory, 'id' | 'name'> & { sortOrder?: number },
): boolean {
  const order = Number(cat.sortOrder ?? 0);
  if (order >= PROJECT_SORT_ORDER_MIN) return true;
  if (order < 0) return false;
  return matchesAutoProjectHeuristic(cat);
}

export function resolveSortOrderForGroup(
  wantProject: boolean,
  currentSortOrder = 100,
): number {
  const base = Math.max(10, Math.abs(Math.round(currentSortOrder)) % PROJECT_SORT_ORDER_MIN || 100);
  return wantProject ? PROJECT_SORT_ORDER_MIN + base : -base;
}

export interface GroupedCategorySections<T> {
  income: T[];
  project: T[];
  expense: T[];
  both: T[];
}

export function groupCategoriesBySection<
  T extends Pick<FaCategory, 'id' | 'name' | 'kind'> & { sortOrder?: number },
>(categories: readonly T[]): GroupedCategorySections<T> {
  const sortAlpha = (list: T[]) =>
    [...list].sort((a, b) => thCollator.compare(a.name.trim(), b.name.trim()));

  const income: T[] = [];
  const project: T[] = [];
  const expense: T[] = [];
  const both: T[] = [];

  for (const cat of categories) {
    if (isProjectCategory(cat)) {
      project.push(cat);
    } else if (cat.kind === 'income') {
      income.push(cat);
    } else if (cat.kind === 'expense') {
      expense.push(cat);
    } else {
      both.push(cat);
    }
  }

  return {
    income: sortAlpha(income),
    project: sortAlpha(project),
    expense: sortAlpha(expense),
    both: sortAlpha(both),
  };
}

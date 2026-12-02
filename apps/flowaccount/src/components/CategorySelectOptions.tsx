import { useMemo } from 'react';
import { groupCategoriesBySection } from '../lib/categoryGroups';
import type { FaCategory } from '../types';

interface CategorySelectOptionsProps {
  categories: readonly FaCategory[];
  hiddenCategoryIds?: ReadonlySet<string>;
}

function formatCategoryOptionLabel(
  cat: FaCategory,
  hiddenCategoryIds?: ReadonlySet<string>,
): string {
  if (cat.archived) return `${cat.name} (ปิดใช้)`;
  if (hiddenCategoryIds?.has(cat.id)) return `${cat.name} (ซ่อนในเดือนนี้)`;
  return cat.name;
}

export default function CategorySelectOptions({
  categories,
  hiddenCategoryIds,
}: CategorySelectOptionsProps) {
  const grouped = useMemo(() => groupCategoriesBySection(categories), [categories]);

  const activeGroupsCount =
    (grouped.income.length > 0 ? 1 : 0) +
    (grouped.project.length > 0 ? 1 : 0) +
    (grouped.expense.length > 0 ? 1 : 0) +
    (grouped.both.length > 0 ? 1 : 0);

  if (activeGroupsCount <= 1 && grouped.project.length === 0) {
    const flat = [
      ...grouped.income,
      ...grouped.project,
      ...grouped.expense,
      ...grouped.both,
    ];
    return (
      <>
        {flat.map((c) => (
          <option key={c.id} value={c.id}>
            {formatCategoryOptionLabel(c, hiddenCategoryIds)}
          </option>
        ))}
      </>
    );
  }

  const hasProjects = grouped.project.length > 0;

  return (
    <>
      {grouped.income.length > 0 ? (
        <optgroup label="── รายรับ ──" className="fa-optgroup fa-optgroup-income">
          {grouped.income.map((c) => (
            <option key={c.id} value={c.id}>
              {formatCategoryOptionLabel(c, hiddenCategoryIds)}
            </option>
          ))}
        </optgroup>
      ) : null}

      {hasProjects ? (
        <optgroup label="── กลุ่มโครงการ / พื้นที่ ──" className="fa-optgroup fa-optgroup-project">
          {grouped.project.map((c) => (
            <option key={c.id} value={c.id}>
              {formatCategoryOptionLabel(c, hiddenCategoryIds)}
            </option>
          ))}
        </optgroup>
      ) : null}

      {grouped.expense.length > 0 ? (
        <optgroup
          label={hasProjects ? '── รายจ่ายทั่วไป ──' : '── รายจ่าย ──'}
          className="fa-optgroup fa-optgroup-expense"
        >
          {grouped.expense.map((c) => (
            <option key={c.id} value={c.id}>
              {formatCategoryOptionLabel(c, hiddenCategoryIds)}
            </option>
          ))}
        </optgroup>
      ) : null}

      {grouped.both.length > 0 ? (
        <optgroup label="── รับ/จ่าย ──" className="fa-optgroup fa-optgroup-both">
          {grouped.both.map((c) => (
            <option key={c.id} value={c.id}>
              {formatCategoryOptionLabel(c, hiddenCategoryIds)}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  );
}

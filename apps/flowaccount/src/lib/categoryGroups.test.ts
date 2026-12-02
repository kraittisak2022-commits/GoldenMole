import { describe, expect, it } from 'vitest';
import type { FaCategory } from '../types';
import {
  groupCategoriesBySection,
  isProjectCategory,
  resolveSortOrderForGroup,
} from './categoryGroups';

describe('categoryGroups', () => {
  it('auto-detects project categories from known IDs, land project zones, and โครงการ/บ้านพี่ prefixes', () => {
    expect(isProjectCategory({ id: 'cat-4fe5', name: 'โครงการต้นสา', sortOrder: 260 })).toBe(true);
    expect(isProjectCategory({ id: 'cat-ban-pkang', name: 'บ้านพี่กั้ง', sortOrder: 190 })).toBe(true);
    expect(isProjectCategory({ id: 'cat-mae-suk', name: 'แม่สุข', sortOrder: 200 })).toBe(true);
    expect(isProjectCategory({ id: 'cat-x1', name: 'วังมน', sortOrder: 100 })).toBe(true);
    expect(isProjectCategory({ id: 'cat-x2', name: 'แม่เลียบ', sortOrder: 100 })).toBe(true);

    expect(isProjectCategory({ id: 'cat-shipping', name: 'ค่าขนส่ง', sortOrder: 100 })).toBe(false);
    expect(isProjectCategory({ id: 'cat-salary', name: 'เงินเดือน', sortOrder: 160 })).toBe(false);
    expect(isProjectCategory({ id: 'cat-fuel', name: 'น้ำมัน', sortOrder: 180 })).toBe(false);
    expect(isProjectCategory({ id: 'cat-store', name: 'ร้านวัสดุก่อสร้าง', sortOrder: 270 })).toBe(
      false,
    );
  });

  it('allows explicit user override via sortOrder to mark any category as project or general', () => {
    const generalMadeProjectOrder = resolveSortOrderForGroup(true, 280);
    expect(
      isProjectCategory({
        id: 'cat-dev',
        name: 'พัฒนาพื้นที่',
        sortOrder: generalMadeProjectOrder,
      }),
    ).toBe(true);

    const projectMadeGeneralOrder = resolveSortOrderForGroup(false, 260);
    expect(
      isProjectCategory({
        id: 'cat-tansa',
        name: 'โครงการต้นสา',
        sortOrder: projectMadeGeneralOrder,
      }),
    ).toBe(false);
  });

  it('groups categories cleanly into income, project, general expense, and both sorted ก–ฮ within each group', () => {
    const sample: FaCategory[] = [
      { id: '1', name: 'น้ำมัน', kind: 'expense', archived: false, sortOrder: 180 },
      { id: '2', name: 'แม่สุข', kind: 'expense', archived: false, sortOrder: 200 },
      { id: '3', name: 'ค่าขนส่ง', kind: 'expense', archived: false, sortOrder: 100 },
      { id: '4', name: 'รายรับจากบัญชีบริษัท', kind: 'income', archived: false, sortOrder: 20 },
      { id: '5', name: 'โครงการต้นสา', kind: 'expense', archived: false, sortOrder: 260 },
      { id: '6', name: 'บ้านพี่กั้ง', kind: 'expense', archived: false, sortOrder: 190 },
      { id: '7', name: 'รายรับจากการขาย', kind: 'income', archived: false, sortOrder: 10 },
      { id: '8', name: 'รับจ่ายกลาง', kind: 'both', archived: false, sortOrder: 300 },
    ];

    const grouped = groupCategoriesBySection(sample);
    expect(grouped.income.map((c) => c.name)).toEqual(['รายรับจากการขาย', 'รายรับจากบัญชีบริษัท']);
    expect(grouped.project.map((c) => c.name)).toEqual(['โครงการต้นสา', 'บ้านพี่กั้ง', 'แม่สุข']);
    expect(grouped.expense.map((c) => c.name)).toEqual(['ค่าขนส่ง', 'น้ำมัน']);
    expect(grouped.both.map((c) => c.name)).toEqual(['รับจ่ายกลาง']);
  });
});

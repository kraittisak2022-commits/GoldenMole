import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaCategory } from '../types';
import CategoryManagerModal from './CategoryManagerModal';

const saveCategory = vi.fn();
const updateCategory = vi.fn();
const deleteCategory = vi.fn();
const restoreCategory = vi.fn();
const hideCategoryForMonth = vi.fn();
const restoreCategoryForMonth = vi.fn();

vi.mock('../data/categories', async () => {
  const actual = await vi.importActual<typeof import('../data/categories')>('../data/categories');
  return {
    ...actual,
    saveCategory: (...args: unknown[]) => saveCategory(...args),
    updateCategory: (...args: unknown[]) => updateCategory(...args),
    deleteCategory: (...args: unknown[]) => deleteCategory(...args),
    restoreCategory: (...args: unknown[]) => restoreCategory(...args),
  };
});

vi.mock('../data/monthHiddenCategories', () => ({
  hideCategoryForMonth: (...args: unknown[]) => hideCategoryForMonth(...args),
  restoreCategoryForMonth: (...args: unknown[]) => restoreCategoryForMonth(...args),
}));

const sampleCategories: FaCategory[] = [
  { id: 'cat-fuel', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
  { id: 'cat-income', name: 'รายรับงาน', kind: 'income', archived: false, sortOrder: 20 },
  { id: 'cat-old', name: 'หมวดเก่า', kind: 'expense', archived: true, sortOrder: 30 },
];

describe('CategoryManagerModal', () => {
  beforeEach(() => {
    saveCategory.mockReset();
    updateCategory.mockReset();
    deleteCategory.mockReset();
    restoreCategory.mockReset();
    hideCategoryForMonth.mockReset();
    restoreCategoryForMonth.mockReset();
  });

  it('adds a new category and notifies parent', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    const created: FaCategory = {
      id: 'cat-new',
      name: 'ค่าวัสดุก่อสร้าง',
      kind: 'expense',
      archived: false,
      sortOrder: 40,
    };
    saveCategory.mockResolvedValueOnce(created);

    render(
      <CategoryManagerModal
        open
        categories={sampleCategories}
        onClose={vi.fn()}
        onChanged={onChanged}
      />,
    );

    await user.type(screen.getByLabelText('ชื่อหมวดใหม่'), 'ค่าวัสดุก่อสร้าง');
    await user.click(screen.getByRole('button', { name: 'เพิ่มหมวด' }));

    await waitFor(() => {
      expect(saveCategory).toHaveBeenCalledWith({
        name: 'ค่าวัสดุก่อสร้าง',
        kind: 'expense',
        sortOrder: 40,
      });
    });
    expect(onChanged).toHaveBeenCalledWith({ created });
    expect(screen.getByRole('status')).toHaveTextContent('เพิ่มหมวด "ค่าวัสดุก่อสร้าง" แล้ว');
  });

  it('prevents adding a duplicate active category name', async () => {
    const user = userEvent.setup();
    render(
      <CategoryManagerModal
        open
        categories={sampleCategories}
        onClose={vi.fn()}
        onChanged={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText('ชื่อหมวดใหม่'), 'น้ำมันรถ');
    await user.click(screen.getByRole('button', { name: 'เพิ่มหมวด' }));

    expect(saveCategory).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('มีหมวดหมู่ "น้ำมันรถ" อยู่แล้ว');
  });

  it('edits an existing category name and kind inline', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    const updated: FaCategory = {
      id: 'cat-fuel',
      name: 'ค่าน้ำมันเชื้อเพลิง',
      kind: 'both',
      archived: false,
      sortOrder: 10,
    };
    updateCategory.mockResolvedValueOnce(updated);

    render(
      <CategoryManagerModal
        open
        categories={sampleCategories}
        onClose={vi.fn()}
        onChanged={onChanged}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'แก้ไขหมวด น้ำมันรถ' }));

    const nameInput = screen.getByLabelText('แก้ไขชื่อหมวดหมู่');
    expect(nameInput).toHaveValue('น้ำมันรถ');
    await user.clear(nameInput);
    await user.type(nameInput, 'ค่าน้ำมันเชื้อเพลิง');
    await user.selectOptions(screen.getByLabelText('แก้ไขประเภทหมวดหมู่'), 'both');
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(updateCategory).toHaveBeenCalledWith('cat-fuel', {
        name: 'ค่าน้ำมันเชื้อเพลิง',
        kind: 'both',
      });
    });
    expect(onChanged).toHaveBeenCalledWith({ updated });
    expect(screen.getByRole('status')).toHaveTextContent('แก้ไขหมวด "ค่าน้ำมันเชื้อเพลิง" แล้ว');
  });

  it('deletes an unused category after confirmation', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    deleteCategory.mockResolvedValueOnce('deleted');

    render(
      <CategoryManagerModal
        open
        categories={sampleCategories}
        onClose={vi.fn()}
        onChanged={onChanged}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ลบหมวด น้ำมันรถ' }));

    await waitFor(() => {
      expect(deleteCategory).toHaveBeenCalledWith('cat-fuel');
    });
    expect(onChanged).toHaveBeenCalledWith({ deletedId: 'cat-fuel' });
    expect(screen.getByRole('status')).toHaveTextContent('ลบหมวด "น้ำมันรถ" แล้ว');
    confirmSpy.mockRestore();
  });

  it('can show archived categories and restore one', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    restoreCategory.mockResolvedValueOnce(undefined);

    render(
      <CategoryManagerModal
        open
        categories={sampleCategories}
        onClose={vi.fn()}
        onChanged={onChanged}
      />,
    );

    expect(screen.queryByText('หมวดเก่า')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /แสดงหมวดที่ปิดใช้/ }));
    expect(screen.getByText('หมวดเก่า')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'เปิดใช้หมวด หมวดเก่า' }));

    await waitFor(() => {
      expect(restoreCategory).toHaveBeenCalledWith('cat-old');
    });
    expect(onChanged).toHaveBeenCalledWith({ restoredId: 'cat-old' });
  });

  it('locks รายรับจากการขาย and เงินเดือน so they cannot be deleted', () => {
    const lockedSample: FaCategory[] = [
      { id: 'cat-income-other', name: 'รายรับจากการขาย', kind: 'income', archived: false, sortOrder: 6 },
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 40 },
      { id: 'cat-supplies', name: 'ของใช้ทั่วไป', kind: 'expense', archived: false, sortOrder: 30 },
    ];

    render(
      <CategoryManagerModal
        open
        categories={lockedSample}
        onClose={vi.fn()}
        onChanged={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'ลบหมวด รายรับจากการขาย' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ลบหมวด เงินเดือน' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('หมวด รายรับจากการขาย ถูกล็อค ไม่สามารถลบได้')).toBeInTheDocument();
    expect(screen.getByLabelText('หมวด เงินเดือน ถูกล็อค ไม่สามารถลบได้')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ลบหมวด ของใช้ทั่วไป' })).toBeInTheDocument();
  });

  it('hides and restores categories per month without deleting globally when monthKey is set', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    hideCategoryForMonth.mockResolvedValueOnce(undefined);
    restoreCategoryForMonth.mockResolvedValueOnce(undefined);

    const monthCats: FaCategory[] = [
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-ban-pkang', name: 'บ้านพี่กั้ง', kind: 'expense', archived: false, sortOrder: 20 },
      { id: 'cat-mae-suk', name: 'แม่สุข', kind: 'expense', archived: false, sortOrder: 30 },
    ];

    render(
      <CategoryManagerModal
        open
        categories={monthCats}
        monthKey="2026-11"
        hiddenCategoryIds={['cat-mae-suk']}
        createdBy="boss"
        onClose={vi.fn()}
        onChanged={onChanged}
      />,
    );

    expect(screen.getByRole('dialog', { name: /จัดการหมวดหมู่ · พฤศจิกายน 2569/ })).toBeInTheDocument();
    // Locked category cannot be removed even in month mode
    expect(screen.queryByRole('button', { name: 'เอาหมวด เงินเดือน ออกจากเดือนนี้' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('หมวด เงินเดือน ถูกล็อค ไม่สามารถลบได้')).toBeInTheDocument();

    // Hide บ้านพี่กั้ง for November only (no global deleteCategory call)
    await user.click(screen.getByRole('button', { name: 'เอาหมวด บ้านพี่กั้ง ออกจากเดือนนี้' }));
    await waitFor(() => {
      expect(hideCategoryForMonth).toHaveBeenCalledWith('2026-11', 'cat-ban-pkang', {
        categoryName: 'บ้านพี่กั้ง',
        createdBy: 'boss',
      });
    });
    expect(deleteCategory).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalledWith({
      hiddenInMonth: { monthKey: '2026-11', categoryId: 'cat-ban-pkang' },
    });

    // Restore แม่สุข back into November
    await user.click(screen.getByRole('button', { name: 'นำหมวด แม่สุข กลับมาใช้ในเดือนนี้' }));
    await waitFor(() => {
      expect(restoreCategoryForMonth).toHaveBeenCalledWith('2026-11', 'cat-mae-suk');
    });
    expect(onChanged).toHaveBeenCalledWith({
      restoredInMonth: { monthKey: '2026-11', categoryId: 'cat-mae-suk' },
    });
  });

  it('separates income categories on top and sorts Thai ก–ฮ within each group', () => {
    const unsorted: FaCategory[] = [
      { id: 'c-exp-3', name: 'อะไหล่รถแมคโค', kind: 'expense', archived: false, sortOrder: 1 },
      { id: 'c-exp-2', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 2 },
      { id: 'c-inc-2', name: 'รายรับจากบัญชีบริษัท', kind: 'income', archived: false, sortOrder: 3 },
      { id: 'c-exp-1', name: 'ค่าขนส่ง', kind: 'expense', archived: false, sortOrder: 4 },
      { id: 'c-inc-1', name: 'รายรับจากการขาย', kind: 'income', archived: false, sortOrder: 5 },
    ];

    render(
      <CategoryManagerModal
        open
        categories={unsorted}
        onClose={vi.fn()}
        onChanged={vi.fn()}
      />,
    );

    const lists = screen.getAllByRole('list');
    expect(lists[0]).toHaveAccessibleName('หมวดหมู่รายรับ');
    expect(lists[1]).toHaveAccessibleName('หมวดหมู่รายจ่ายทั่วไป');

    const incomeText = Array.from(lists[0].querySelectorAll('li')).map((li) => li.textContent || '');
    expect(incomeText[0]).toContain('รายรับจากการขาย');
    expect(incomeText[1]).toContain('รายรับจากบัญชีบริษัท');

    const expenseText = Array.from(lists[1].querySelectorAll('li')).map((li) => li.textContent || '');
    expect(expenseText[0]).toContain('ค่าขนส่ง');
    expect(expenseText[1]).toContain('เงินเดือน');
    expect(expenseText[2]).toContain('อะไหล่รถแมคโค');
  });

  it('filters categories by quick search input when more than 5 categories exist', async () => {
    const user = userEvent.setup();
    const manyCats: FaCategory[] = [
      { id: 'c1', name: 'รายรับจากการขาย', kind: 'income', archived: false, sortOrder: 1 },
      { id: 'c2', name: 'รายรับจากบัญชีบริษัท', kind: 'income', archived: false, sortOrder: 2 },
      { id: 'c3', name: 'ค่าขนส่ง', kind: 'expense', archived: false, sortOrder: 3 },
      { id: 'c4', name: 'ค่าอาหาร', kind: 'expense', archived: false, sortOrder: 4 },
      { id: 'c5', name: 'ค่าสาธารณูปโภค', kind: 'expense', archived: false, sortOrder: 5 },
      { id: 'c6', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 6 },
    ];

    render(
      <CategoryManagerModal
        open
        categories={manyCats}
        monthKey="2026-10"
        onClose={vi.fn()}
        onChanged={vi.fn()}
      />,
    );

    const searchInput = screen.getByLabelText('ค้นหาหมวดหมู่');
    await user.type(searchInput, 'อาหาร');
    expect(screen.getByText('ค่าอาหาร')).toBeInTheDocument();
    expect(screen.queryByText('ค่าขนส่ง')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'ล้างคำค้นหา' }));
    expect(screen.getByText('ค่าขนส่ง')).toBeInTheDocument();
  });
});

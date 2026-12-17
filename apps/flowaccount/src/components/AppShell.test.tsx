import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AppShell from './AppShell';

const signOut = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { username: 'boss', displayName: 'คุณกบ', role: 'SuperAdmin' },
    signIn: vi.fn(),
    signOut: (...args: unknown[]) => signOut(...args),
  }),
}));

function renderShell(initialPath = '/ledger') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route index element={<div>หน้าแดชบอร์ด</div>} />
          <Route path="ledger" element={<div>หน้ารายรับ-รายจ่าย</div>} />
          <Route path="payroll" element={<div>หน้าเงินเดือน</div>} />
          <Route path="payroll/:id/payslip" element={<div>หน้าสลิปพิมพ์</div>} />
          <Route path="reimbursements" element={<div>หน้าเบิกสำรองจ่าย</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('AppShell mobile header and Hamburger Drawer', () => {
  beforeEach(() => {
    signOut.mockReset();
    document.body.style.overflow = '';
  });

  it('renders clean mobile header with Hamburger button and active page title, without inline 10-link strip or bottom nav', () => {
    renderShell('/ledger');

    const menuBtn = screen.getByRole('button', { name: 'เปิดเมนูนำทาง' });
    expect(menuBtn).toBeInTheDocument();
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    expect(menuBtn.className).toContain('min-h-11');
    expect(menuBtn.className).toContain('min-w-11');

    // Header has safe-area top inset and no cramped inline mobile nav strip
    const header = menuBtn.closest('header');
    expect(header?.className).toContain('safe-area-inset-top');
    expect(screen.queryByRole('navigation', { name: 'เมนูมือถือ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'เมนูล่าง' })).not.toBeInTheDocument();
  });

  it('opens accessible Hamburger Drawer with all 10 menu items in exact order, locks body scroll, and closes on navigation or Escape', async () => {
    const user = userEvent.setup();
    renderShell('/ledger');

    await user.click(screen.getByRole('button', { name: 'เปิดเมนูนำทาง' }));

    const drawer = screen.getByRole('dialog', { name: 'เมนูนำทาง' });
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(document.body.style.overflow).toBe('hidden');
    expect(within(drawer).getByText('คุณกบ')).toBeInTheDocument();

    const links = within(drawer).getAllByRole('link');
    expect(links.map((el) => el.textContent?.trim())).toEqual([
      'แดชบอร์ด',
      'บัญชีบริษัท',
      'รายรับ-รายจ่าย',
      'เป๋าตัง',
      'โครงการ',
      'เงินเดือน',
      'ต้นทุนรถ',
      'ซื้อน้ำมัน',
      'เบิกสำรองจ่าย',
      'ซื้อขายที่ดิน',
      'สรุปรายรับ-จ่าย',
      'ฝ่าย A และ B (ฝั่ง B)',
      'รายงาน',
      'ข้อมูลหลัก',
      'ประวัติการแก้ไข',
    ]);

    // Closing with Escape restores scroll lock
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'เมนูนำทาง' })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');

    // Re-open and navigate to another route -> auto-closes drawer
    await user.click(screen.getByRole('button', { name: 'เปิดเมนูนำทาง' }));
    const reopened = screen.getByRole('dialog', { name: 'เมนูนำทาง' });
    await user.click(within(reopened).getByRole('link', { name: 'เบิกสำรองจ่าย' }));

    expect(screen.queryByRole('dialog', { name: 'เมนูนำทาง' })).not.toBeInTheDocument();
    expect(screen.getByText('หน้าเบิกสำรองจ่าย')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('bypasses shell chrome on print routes like payslip', () => {
    renderShell('/payroll/123/payslip');
    expect(screen.getByText('หน้าสลิปพิมพ์')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'เปิดเมนูนำทาง' })).not.toBeInTheDocument();
  });

  it('closes the mobile drawer and unlocks body scroll when viewport crosses md (>= 768px)', async () => {
    const user = userEvent.setup();
    let mediaListener: ((e: MediaQueryListEvent) => void) | null = null;
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: (_event: string, cb: (e: MediaQueryListEvent) => void) => {
        mediaListener = cb;
      },
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderShell('/ledger');
      await user.click(screen.getByRole('button', { name: 'เปิดเมนูนำทาง' }));
      expect(screen.getByRole('dialog', { name: 'เมนูนำทาง' })).toBeInTheDocument();
      expect(document.body.style.overflow).toBe('hidden');

      act(() => {
        mediaListener?.({ matches: true } as MediaQueryListEvent);
      });

      await screen.findByRole('button', { name: 'เปิดเมนูนำทาง' });
      expect(screen.queryByRole('dialog', { name: 'เมนูนำทาง' })).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe('');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

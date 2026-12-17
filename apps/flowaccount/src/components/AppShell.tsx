import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Banknote,
  BookOpen,
  ClipboardList,
  FileText,
  FolderKanban,
  Fuel,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  Tags,
  Truck,
  Users,
  Wallet,
  WalletCards,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import Button from './ui/Button';

const navItems = [
  { to: '/', label: 'แดชบอร์ด', icon: LayoutDashboard, end: true },
  { to: '/ledger', label: 'บัญชีบริษัท', icon: Banknote },
  { to: '/company-ledger', label: 'รายรับ-รายจ่าย', icon: BookOpen },
  { to: '/wallet', label: 'เป๋าตัง', icon: WalletCards },
  { to: '/projects', label: 'โครงการ', icon: FolderKanban },
  { to: '/payroll', label: 'เงินเดือน', icon: Wallet },
  { to: '/fleet', label: 'ต้นทุนรถ', icon: Truck },
  { to: '/fuel', label: 'ซื้อน้ำมัน', icon: Fuel },
  { to: '/reimbursements', label: 'เบิกสำรองจ่าย', icon: ClipboardList },
  { to: '/land', label: 'ซื้อขายที่ดิน', icon: Landmark },
  { to: '/categories', label: 'สรุปรายรับ-จ่าย', icon: Tags },
  { to: '/partner-b', label: 'ฝ่าย A และ B (ฝั่ง B)', icon: Scale },
  { to: '/reports', label: 'รายงาน', icon: FileText },
  { to: '/masters', label: 'ข้อมูลหลัก', icon: Users },
  { to: '/audit-logs', label: 'ประวัติการแก้ไข', icon: History },
];

function resolveActiveNavLabel(pathname: string): string {
  const match = navItems.find((item) =>
    item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`),
  );
  return match?.label ?? 'FlowAccount';
}

export default function AppShell() {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isPrint = location.pathname.includes('/payslip') || location.pathname.includes('/statement');
  const activeLabel = resolveActiveNavLabel(location.pathname);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);

    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 768px)') : null;
    const onMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) setDrawerOpen(false);
    };
    if (mq?.matches) setDrawerOpen(false);
    mq?.addEventListener?.('change', onMediaChange);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      mq?.removeEventListener?.('change', onMediaChange);
    };
  }, [drawerOpen]);

  if (isPrint) {
    return (
      <div className="min-h-screen bg-white text-ink">
        <Outlet />
      </div>
    );
  }

  return (
    <div className="min-h-screen min-h-[100dvh] bg-page text-ink print:bg-white">
      <div className="flex min-h-screen min-h-[100dvh]">
        <aside className="hidden w-60 shrink-0 border-r border-border bg-surface md:flex md:flex-col print:hidden">
          <div className="border-b border-border px-5 py-5">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">GoldenMole</p>
            <h1 className="mt-1 text-lg font-semibold text-ink">FlowAccount</h1>
          </div>
          <nav className="flex flex-1 flex-col gap-1 p-3" aria-label="เมนูหลัก">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    [
                      'flex min-h-11 items-center gap-3 rounded-DEFAULT px-3 text-sm transition-colors duration-200',
                      isActive
                        ? 'bg-slate-100 font-medium text-ink'
                        : 'text-muted hover:bg-slate-50 hover:text-ink',
                    ].join(' ')
                  }
                >
                  <Icon size={18} aria-hidden />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-border bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur-md md:static md:bg-surface md:pt-0 print:hidden">
            <div className="flex min-h-14 items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-3">
              <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="เปิดเมนูนำทาง"
                  aria-expanded={drawerOpen}
                  className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-DEFAULT border border-border bg-surface text-ink transition-colors hover:bg-slate-50 active:bg-slate-100"
                >
                  <Menu size={20} aria-hidden />
                </button>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-medium uppercase tracking-wider text-muted">
                    FlowAccount
                  </p>
                  <p className="truncate text-sm font-semibold leading-tight text-ink">
                    {activeLabel}
                  </p>
                </div>
              </div>

              <div className="ml-auto flex shrink-0 items-center gap-3">
                <div className="hidden text-right sm:block">
                  <p className="text-sm font-medium text-ink">{user?.displayName}</p>
                  <p className="text-xs text-muted">{user?.role}</p>
                </div>
                <Button
                  variant="secondary"
                  onClick={signOut}
                  aria-label="ออกจากระบบ"
                  className="min-h-11 px-3 sm:px-4"
                >
                  <LogOut size={16} aria-hidden />
                  <span className="hidden sm:inline">ออกจากระบบ</span>
                </Button>
              </div>
            </div>
          </header>

          <main className="min-w-0 flex-1 px-3 py-4 sm:p-6 print:p-0">
            <Outlet />
          </main>
        </div>
      </div>

      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex md:hidden print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="เมนูนำทาง"
        >
          <div
            className="absolute inset-0 bg-ink/40 backdrop-blur-[1px]"
            aria-hidden="true"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-surface pt-[env(safe-area-inset-top)] shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3.5">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                  GoldenMole
                </p>
                <p className="truncate text-base font-semibold text-ink">FlowAccount</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="ปิดเมนูนำทาง"
                className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-DEFAULT text-muted transition-colors hover:bg-slate-100 hover:text-ink"
              >
                <X size={20} aria-hidden />
              </button>
            </div>

            {user ? (
              <div className="border-b border-border bg-slate-50/70 px-4 py-2.5">
                <p className="truncate text-sm font-medium text-ink">{user.displayName}</p>
                <p className="truncate text-xs text-muted">{user.role}</p>
              </div>
            ) : null}

            <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3" aria-label="เมนูนำทางมือถือ">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      [
                        'flex min-h-11 items-center gap-3 rounded-DEFAULT px-3 text-sm transition-colors duration-200',
                        isActive
                          ? 'bg-sky-50 font-medium text-accent'
                          : 'text-ink/80 hover:bg-slate-50 hover:text-ink',
                      ].join(' ')
                    }
                  >
                    <Icon size={18} className="shrink-0" aria-hidden />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Button
                variant="secondary"
                className="w-full justify-center"
                onClick={() => {
                  setDrawerOpen(false);
                  void signOut();
                }}
              >
                <LogOut size={16} aria-hidden />
                ออกจากระบบ
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

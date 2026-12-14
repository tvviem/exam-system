import { Link, useMatches, useRouterState } from '@tanstack/react-router';
import {
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  DatabaseBackup,
  Ellipsis,
  FileText,
  Gamepad2,
  History,
  Library,
  type LucideIcon,
  Mail,
  MailPlus,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  UserCog,
  UserRound,
  Users,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Me } from '../auth';
import { Dialog } from '.';
import { BrandMark } from './brand';

// Khung ứng dụng thích ứng (docs/ui-design.md mục 9): ≥ 1024 px thanh bên; dưới đó thanh tab dưới đáy.

export interface NavItem {
  to: string;
  /** Khóa i18n đầy đủ và nhãn ngắn cho thanh tab dưới đáy. */
  label: string;
  short: string;
  icon: LucideIcon;
}

export function navFor(me: Me): NavItem[] {
  if (me.isAdmin) {
    return [
      { to: '/admin/users', label: 'admin.nav.users', short: 'nav.short.users', icon: Users },
      {
        to: '/admin/account-requests',
        label: 'nav.accountRequests',
        short: 'nav.short.accountRequests',
        icon: ClipboardList,
      },
      {
        to: '/admin/invitations',
        label: 'admin.nav.invitations',
        short: 'nav.short.invitations',
        icon: MailPlus,
      },
      { to: '/admin/units', label: 'admin.nav.units', short: 'nav.short.units', icon: Building2 },
      {
        to: '/admin/grading-delegates',
        label: 'admin.nav.gradingDelegates',
        short: 'nav.short.gradingDelegates',
        icon: UserCog,
      },
      {
        to: '/admin/login-events',
        label: 'admin.nav.loginEvents',
        short: 'nav.short.loginEvents',
        icon: History,
      },
      {
        to: '/admin/audit-logs',
        label: 'admin.nav.auditLogs',
        short: 'nav.short.auditLogs',
        icon: ScrollText,
      },
      {
        to: '/admin/mail-queue',
        label: 'admin.nav.mailQueue',
        short: 'nav.short.mailQueue',
        icon: Mail,
      },
      {
        to: '/admin/backup',
        label: 'admin.nav.backup',
        short: 'nav.short.backup',
        icon: DatabaseBackup,
      },
    ];
  }
  if (me.roleTags.includes('examiner')) {
    return [
      {
        to: '/examiner/questions',
        label: 'nav.questionBank',
        short: 'nav.short.questionBank',
        icon: Library,
      },
      {
        to: '/examiner/exams',
        label: 'nav.exams',
        short: 'nav.short.exams',
        icon: FileText,
      },
      {
        to: '/examiner/sessions',
        label: 'nav.sessions',
        short: 'nav.short.sessions',
        icon: CalendarClock,
      },
      { to: '/examiner/games', label: 'nav.games', short: 'nav.short.games', icon: Gamepad2 },
      {
        to: '/examiner/account-requests',
        label: 'nav.accountRequests',
        short: 'nav.short.accountRequests',
        icon: ClipboardList,
      },
    ];
  }
  if (me.roleTags.includes('candidate')) {
    // Người dự thi luôn thấy chỗ quay về Phiên thi, kể cả khi đang xem Tài khoản (Q283): tránh bối rối trước giờ thi.
    return [
      { to: '/take', label: 'nav.takeHome', short: 'nav.short.take', icon: ClipboardCheck },
      { to: '/play', label: 'nav.play', short: 'nav.short.play', icon: Gamepad2 },
      { to: '/account', label: 'nav.myAccount', short: 'nav.short.account', icon: UserRound },
    ];
  }
  return [];
}

const linkBase =
  'inline-flex items-center gap-3 rounded-lg px-3 text-sm font-medium text-fg-muted hover:bg-primary-soft hover:text-fg [&.active]:bg-primary-soft [&.active]:text-on-primary-soft';

const COLLAPSED_KEY = 'exam.sidebar.collapsed';

/** Nhớ lựa chọn ẩn/hiện thanh bên theo từng trình duyệt; bộ nhớ bị chặn thì vẫn dùng được, chỉ không nhớ. */
function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setCollapsed((current) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, current ? '0' : '1');
      } catch {
        // Không lưu được thì thôi.
      }
      return !current;
    });
  return [collapsed, toggle] as const;
}

/** Thanh trên cùng, thanh bên (≥ 1024 px, ẩn được để nới chỗ soạn), thanh tab dưới đáy (< 1024 px). */
export function AppShell({
  items,
  variant = 'sidebar',
  actions,
  children,
}: {
  items: NavItem[];
  /** `top`: ít mục (Người dự thi) nên không dùng thanh bên, đặt liên kết ngay cạnh logo trên máy tính. */
  variant?: 'sidebar' | 'top';
  /** Chuông thông báo và menu tài khoản. */
  actions: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const topNav = variant === 'top' && items.length > 0;
  const sidebar = items.length > 0 && !collapsed && !topNav;
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  // Thanh tab tối đa 5 mục (Material): nhiều hơn thì mục cuối là "Thêm" mở danh sách còn lại.
  const bottomItems = items.length > 5 ? items.slice(0, 4) : items;
  const overflow = items.length > 5 ? items.slice(4) : [];
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const moreActive = overflow.some((item) => pathname.startsWith(item.to));
  // Trang khai báo `staticData: { wide: true }` thì nội dung được rộng tới 1600 px (Q107).
  const wide = useMatches({ select: (matches) => matches.some((m) => m.staticData?.wide) });
  // Màn làm bài tự dựng thanh trên và thanh dưới của nó (Q238): bỏ khung chung để dành chỗ cho đồng hồ và nút Nộp bài.
  const bare = useMatches({ select: (matches) => matches.some((m) => m.staticData?.bare) });

  if (bare) return <>{children}</>;

  return (
    <>
      {items.length > 0 && !topNav && (
        <aside
          id="app-sidebar"
          className={`fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-border bg-surface ${sidebar ? 'lg:flex' : ''}`}
        >
          <Brand className="h-(--app-header-h) px-4 text-sm" />
          <nav
            aria-label={t('nav.main')}
            className="flex flex-1 flex-col gap-1 overflow-y-auto p-3"
          >
            {items.map(({ to, label, icon: Icon }) => (
              <Link key={to} to={to} className={`${linkBase} min-h-12 pointer-fine:min-h-10`}>
                <Icon aria-hidden className="size-5 shrink-0" />
                {t(label)}
              </Link>
            ))}
          </nav>
        </aside>
      )}

      <div className={sidebar ? 'lg:pl-72' : ''}>
        <header className="sticky top-0 z-20 border-b border-border bg-surface">
          <div className="flex h-(--app-header-h) items-center gap-3 px-4 md:px-6 lg:px-8">
            {items.length > 0 && !topNav && (
              <button
                type="button"
                aria-controls="app-sidebar"
                aria-expanded={!collapsed}
                aria-label={collapsed ? t('nav.showSidebar') : t('nav.hideSidebar')}
                title={collapsed ? t('nav.showSidebar') : t('nav.hideSidebar')}
                onClick={toggleCollapsed}
                className="hidden size-12 cursor-pointer items-center justify-center rounded-lg text-fg-muted hover:bg-primary-soft hover:text-fg lg:inline-flex pointer-fine:size-10"
              >
                <ToggleIcon aria-hidden className="size-5" />
              </button>
            )}
            <Brand className={sidebar ? 'lg:hidden' : ''} />
            {topNav && (
              <nav aria-label={t('nav.main')} className="ml-2 hidden items-center gap-1 lg:flex">
                {items.map(({ to, label, icon: Icon }) => (
                  <Link key={to} to={to} className={`${linkBase} min-h-12`}>
                    <Icon aria-hidden className="size-5 shrink-0" />
                    {t(label)}
                  </Link>
                ))}
              </nav>
            )}
            <div className="ml-auto flex items-center gap-1">{actions}</div>
          </div>
        </header>
        <main
          className={`mx-auto px-4 py-6 pb-[calc(var(--app-tabbar-h)+3rem)] md:px-6 lg:px-8 lg:pb-10 ${wide ? 'max-w-[100rem]' : 'max-w-6xl'}`}
        >
          {children}
        </main>
      </div>

      {items.length > 0 && (
        <nav
          aria-label={t('nav.main')}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          <ul className="mx-auto grid max-w-xl grid-flow-col auto-cols-fr">
            {bottomItems.map(({ to, short, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="flex min-h-(--app-tabbar-h) flex-col items-center justify-center gap-1 px-1 text-[13px] font-medium text-fg-muted [&.active]:text-primary"
                >
                  <Icon aria-hidden className="size-6" />
                  <span className="text-center leading-tight">{t(short)}</span>
                </Link>
              </li>
            ))}
            {overflow.length > 0 && (
              <li>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen(true)}
                  className={`flex min-h-(--app-tabbar-h) w-full cursor-pointer flex-col items-center justify-center gap-1 px-1 text-[13px] font-medium ${moreActive ? 'text-primary' : 'text-fg-muted'}`}
                >
                  <Ellipsis aria-hidden className="size-6" />
                  {t('nav.more')}
                </button>
              </li>
            )}
          </ul>
        </nav>
      )}
      <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title={t('nav.more')}>
        <ul className="flex flex-col gap-1">
          {overflow.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <Link
                to={to}
                onClick={() => setMoreOpen(false)}
                className={`${linkBase} min-h-12 w-full text-base`}
              >
                <Icon aria-hidden className="size-5 shrink-0" />
                {t(label)}
              </Link>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}

function Brand({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`flex min-h-11 min-w-0 items-center ${className}`}>
      <BrandMark />
    </Link>
  );
}

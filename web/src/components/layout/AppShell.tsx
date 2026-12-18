import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { PiArrowLeftLight } from 'react-icons/pi';
import { Link, useBack, useLocation, useNavigate } from '../../lib/router';
import { useQuery } from '@tanstack/react-query';
import * as authApi from '../../api/auth.api';
import * as dashboardApi from '../../api/dashboard.api';
import { useAuth } from '../../hooks/useAuth';
import { Icons, type IconName } from './icons';
import { ThemeToggle } from '../ThemeToggle';
import { BrandMark, PORTAL_FONT } from '../../auth/AuthLayout';
import { UserCapsule } from './UserCapsule';
import { confirmDanger } from '../../lib/alerts';

/** One sidebar entry; sub-functions live inside section pages as tabs/actions. */
export interface NavNode {
  label: string;
  to?: string;
  icon?: IconName;
  badge?: 'ekyc';
  children?: NavNode[];
}

interface NavGroup {
  category: string;
  items: NavNode[];
}

const NAV_GROUPS: Record<string, NavGroup[]> = {
  ADMIN: [
    {
      category: 'Core Services',
      items: [
        { label: 'Dashboard', icon: 'dashboard', to: '/' },
        { label: 'CRS Synchronization', icon: 'sync', to: '/admin/crs' },
      ],
    },
    {
      category: 'Portals & Inventory',
      items: [
        { label: 'Agency Management', icon: 'agencies', to: '/admin/agencies' },
        { label: 'Agent Management', icon: 'agents', to: '/admin/agents' },
        { label: 'Resort Management', icon: 'resorts', to: '/admin/resorts' },
        { label: 'Pricing Management', icon: 'pricing', to: '/admin/pricing' },
        { label: 'Channel Inventory', icon: 'resorts', to: '/admin/inventory' },
      ],
    },
    {
      category: 'Operations',
      items: [
        { label: 'Booking Management', icon: 'bookings', to: '/admin/bookings' },
        { label: 'eKYC & Documents', icon: 'shield', badge: 'ekyc', to: '/applications' },
      ],
    },
    {
      category: 'Finance & Analytics',
      items: [
        { label: 'Finance & Ledger', icon: 'finance', to: '/admin/finance' },
        { label: 'Reports & Analytics', icon: 'reports', to: '/reports' },
      ],
    },
    {
      category: 'System Configuration',
      items: [
        { label: 'Notification Center', icon: 'bell', to: '/admin/notifications' },
        { label: 'Integrations', icon: 'integrations', to: '/admin/integrations' },
        { label: 'Audit Logs', icon: 'activity', to: '/audit' },
        { label: 'Security Controls', icon: 'lock', to: '/admin/security' },
        { label: 'System Settings', icon: 'settings', to: '/admin/settings' },
        { label: 'Support Ticket', icon: 'support', to: '/admin/support' },
      ],
    },
  ],
  VERIFIER: [
    {
      category: 'Overview',
      items: [
        { label: 'Dashboard', icon: 'dashboard', to: '/' },
        { label: 'Applications', icon: 'agencies', to: '/applications' },
        { label: 'Audit Logs', icon: 'activity', to: '/audit' },
      ],
    },
  ],
  AGENCY: [
    {
      category: 'Core Services',
      items: [
        { label: 'Dashboard', icon: 'dashboard', to: '/' },
        { label: 'Resort Search', icon: 'search', to: '/book' },
      ],
    },
    {
      category: 'Management',
      items: [
        { label: 'Agent Management', icon: 'agents', to: '/agency/agents' },
        { label: 'Booking Management', icon: 'bookings', to: '/agency/bookings' },
        { label: 'Guest Management', icon: 'agencies', to: '/agency/guests' },
      ],
    },
    {
      category: 'Finance & Reports',
      items: [
        { label: 'Payments & Credit', icon: 'finance', to: '/agency/payments' },
        { label: 'Reports & Ledger', icon: 'reports', to: '/agency/reports' },
      ],
    },
    {
      category: 'Account & Support',
      items: [
        { label: 'Notifications', icon: 'bell', to: '/agency/notifications' },
        { label: 'Profile & Company', icon: 'shield', to: '/agency/profile' },
        { label: 'Account Settings', icon: 'lock', to: '/agency/settings' },
        { label: 'Support Ticket', icon: 'support', to: '/agency/support' },
      ],
    },
  ],
  AGENT: [
    {
      category: 'Core Services',
      items: [
        { label: 'Dashboard', icon: 'dashboard', to: '/' },
        { label: 'Search & Book', icon: 'search', to: '/book' },
      ],
    },
    {
      category: 'Operational Logs',
      items: [
        { label: 'Booking Management', icon: 'bookings', to: '/agent/bookings' },
        { label: 'Guest Management', icon: 'agencies', to: '/agent/guests' },
      ],
    },
    {
      category: 'Preferences & Support',
      items: [
        { label: 'Notifications', icon: 'bell', to: '/agent/notifications' },
        { label: 'Profile & Company', icon: 'agents', to: '/agent/profile' },
        { label: 'Support Helpdesk', icon: 'support', to: '/agent/support' },
      ],
    },
  ],
};

/** Icons for the group main links in the sidebar. */
const GROUP_ICONS: Record<string, IconName> = {
  'Core Services': 'dashboard',
  'Portals & Inventory': 'resorts',
  Operations: 'bookings',
  'Finance & Analytics': 'finance',
  'System Configuration': 'settings',
  Overview: 'dashboard',
  Management: 'agents',
  'Finance & Reports': 'finance',
  'Account & Support': 'shield',
  'Operational Logs': 'bookings',
  'Preferences & Support': 'settings',
};

const AGENT_MOBILE_NAV = [
  { label: 'Home', icon: 'dashboard' as const, to: '/' },
  { label: 'Book', icon: 'search' as const, to: '/book' },
  { label: 'Bookings', icon: 'bookings' as const, to: '/agent/bookings' },
  { label: 'Profile', icon: 'agents' as const, to: '/agent/profile' },
];

let savedScrollTop = 0;

export function AppShell({ children, title: _title }: { children: ReactNode; title?: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, clearSession } = useAuth();
  const groups = NAV_GROUPS[user?.role ?? ''] ?? [];
  // The menu: Dashboard as a direct link, then each group as a main link whose pages are its
  // sub-links. A group left with a single page shows that page directly instead of a one-item folder.
  const nodes = useMemo<NavNode[]>(() => {
    const menu: NavNode[] = [];
    for (const group of groups) {
      const pages = group.items.filter((item) => {
        if (item.to === '/') {
          menu.push(item);
          return false;
        }
        return true;
      });
      if (pages.length === 1) menu.push(pages[0]);
      else if (pages.length > 1) menu.push({ label: group.category, icon: GROUP_ICONS[group.category] ?? 'dashboard', children: pages });
    }
    return menu;
  }, [groups]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Command palette options and features suggestion lookup
  const suggestedCommands = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    const list: { label: string; category: string; icon: string; action: () => void }[] = [];

    // Auto-map sidebar navigation routes
    nodes.forEach((n) => {
      if (n.to) {
        list.push({
          label: n.label,
          category: 'Navigation',
          icon: n.icon ?? 'dashboard',
          action: () => navigate(n.to ?? '#'),
        });
      }
      n.children?.forEach((c) => {
        if (c.to) {
          list.push({
            label: `${n.label} → ${c.label}`,
            category: 'Navigation',
            icon: c.icon ?? n.icon ?? 'dashboard',
            action: () => navigate(c.to ?? '#'),
          });
        }
      });
    });

    // Theme switching control action
    list.push({
      label: 'Toggle Light / Dark Mode',
      category: 'Preferences',
      icon: 'dashboard',
      action: () => {
        const btn = document.querySelector('[aria-label="Toggle theme"], button.theme-toggle-btn') as HTMLButtonElement | null;
        if (btn) {
          btn.click();
        } else {
          const isDark = document.documentElement.classList.toggle('dark');
          localStorage.setItem('theme', isDark ? 'dark' : 'light');
        }
      },
    });

    // Session log out action
    list.push({
      label: 'Sign Out / Log Out',
      category: 'Session',
      icon: 'logout',
      action: handleLogout,
    });

    // Quick admin functions
    if (user?.role === 'ADMIN' || user?.role === 'VERIFIER') {
      list.push({
        label: 'Create Agency Profile',
        category: 'Quick Action',
        icon: 'agencies',
        action: () => navigate('/admin/agencies?action=create'),
      });
      list.push({
        label: 'Pending Registration Approvals',
        category: 'Quick Action',
        icon: 'agencies',
        action: () => navigate('/admin/agencies?tab=pending'),
      });
    }

    // Quick agent functions
    if (user?.role === 'AGENT' || user?.role === 'AGENCY') {
      list.push({
        label: 'Book Overnight Stay',
        category: 'Quick Action',
        icon: 'search',
        action: () => navigate('/book'),
      });
    }

    return list
      .filter((item) => item.label.toLowerCase().includes(q) || item.category.toLowerCase().includes(q))
      .slice(0, 6);
  }, [searchQuery, nodes, user, navigate]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setSearchQuery(params.get('search') ?? '');
  }, [location.search, location.pathname]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setShowSuggestions(false);
    if (user?.role === 'ADMIN' || user?.role === 'VERIFIER') {
      navigate(`/admin/agencies?search=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate(`/book?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const { data: summary } = useQuery({
    queryKey: ['admin-summary'],
    queryFn: dashboardApi.getAdminSummary,
    enabled: user?.role === 'ADMIN',
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const ekycCount = summary?.approvals?.ekycPending ?? 0;

  // --- Active-route detection (query-aware for tab/action leaves) ---
  const activePath = location.pathname;
  const current = activePath + location.search;
  const leafActive = (to?: string): boolean => {
    if (!to) return false;
    if (to.includes('?')) return to === current;
    // A detail page (e.g. /admin/resorts/2) keeps its list's link highlighted.
    return to === activePath || (to !== '/' && activePath.startsWith(`${to}/`));
  };
  // Without an earlier page (reload, direct link), a detail page goes back to its list, others to the dashboard.
  const parentList = groups.flatMap((g) => g.items).find((item) => item.to && item.to !== '/' && activePath.startsWith(`${item.to}/`));
  const goBack = useBack(activePath === '/' ? null : (parentList?.to ?? '/'));
  const nodeActive = (n: NavNode): boolean =>
    leafActive(n.to) || (n.children?.some(nodeActive) ?? false);

  // --- Accordion open state ---
  const nodeId = (label: string, parentId: string) => (parentId ? `${parentId}/${label}` : label);
  const activeOpenIds = (list: NavNode[], parentId = ''): string[] => {
    const ids: string[] = [];
    for (const n of list) {
      if (!n.children) continue;
      const id = nodeId(n.label, parentId);
      if (nodeActive(n)) {
        ids.push(id);
        ids.push(...activeOpenIds(n.children, id));
      }
    }
    return ids;
  };

  const [open, setOpen] = useState<Set<string>>(() => new Set(activeOpenIds(nodes)));

  // Accordion: only the current page's group is open after a navigation.
  useEffect(() => {
    setOpen(new Set(activeOpenIds(nodes)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, location.pathname, location.search]);

  // Clicking an open group closes it, including the current page's group. Opening a group closes
  // every other group (its own parents stay open).
  function toggleOpen(id: string) {
    setOpen((p) => {
      if (p.has(id)) return new Set([...p].filter((o) => o !== id && !o.startsWith(`${id}/`)));
      const parents = id.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'));
      return new Set([...parents, id]);
    });
  }

  // Every logout control asks first.
  async function handleLogout() {
    setShowSuggestions(false);
    if (!(await confirmDanger('Log out?', 'You will need to sign in again to continue.', 'Log out'))) return;
    try {
      await authApi.logout();
    } finally {
      clearSession();
      navigate('/login');
    }
  }

  const navItemBase = 'flex h-10 items-center gap-2.5 rounded-xl px-3 text-[14px] transition-colors';
  const navSubItemBase = 'flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-[13px] transition-colors';
  const navIdle = 'text-[var(--ink)] hover:bg-[var(--inner)]';
  const navActive = 'bg-[var(--primary)] text-[var(--on-primary)]';

  // --- Expanded (accordion) rendering ---
  function renderNode(node: NavNode, parentId: string, depth: number): ReactNode {
    const id = nodeId(node.label, parentId);
    const Icon = node.icon ? Icons[node.icon] : null;
    const showBadge = node.badge === 'ekyc' && ekycCount > 0;

    if (node.children) {
      const isOpen = open.has(id);
      const active = nodeActive(node);
      return (
        <div key={id}>
          <button onClick={() => toggleOpen(id)} aria-expanded={isOpen} className={`${navItemBase} w-full ${active ? 'font-medium' : ''} ${navIdle}`}>
            {Icon ? <Icon className="h-[18px] w-[18px] shrink-0" /> : <span className="w-1" />}
            <span className="flex-1 truncate text-left font-semibold">{node.label}</span>
            {showBadge && <span className="text-xs tabular-nums text-[var(--muted)]">{ekycCount}</span>}
            <Icons.chevronDown className={`h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform ${isOpen ? '' : '-rotate-90'}`} />
          </button>
          {isOpen && (
            <div className="ml-[22px] mt-1 space-y-1 border-l border-[var(--line)] pl-1.5">
              {node.children.map((c) => renderNode(c, id, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    const active = leafActive(node.to);
    // Sub-links (inside a group) are a step smaller than main links.
    const sub = depth > 0;
    return (
      <Link
        key={id}
        to={node.to ?? '#'}
        className={`${sub ? navSubItemBase : navItemBase} ${active ? navActive : navIdle}`}
      >
        {Icon ? (
          <Icon className={`${sub ? 'h-4 w-4' : 'h-[18px] w-[18px]'} shrink-0`} />
        ) : (
          <span className={`ml-1 h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-current' : 'bg-[var(--line)]'}`} />
        )}
        <span className="flex-1 truncate font-semibold">{node.label}</span>
        {showBadge && (
          <span className={`text-xs tabular-nums ${active ? 'opacity-80' : 'text-[var(--muted)]'}`}>{ekycCount}</span>
        )}
      </Link>
    );
  }

  const renderSidebar = () => (
    <>
      {/* Brand */}
      <div className="flex items-center gap-1 px-5 pb-4 pt-8">
        {/* --ink is near-black on the light theme and light on the dark one, so the logo stays visible. */}
        <span className="flex h-11 w-11 shrink-0 items-center justify-center text-[var(--ink)]">
          <BrandMark className="h-11 w-9" />
        </span>
        <div className="min-w-0 flex-1 pt-2.5 leading-tight">
          <div className="text-[22px] font-bold text-[var(--ink)]">Parakkat</div>
          <div className="text-xs text-[var(--muted)]">B2B Portal</div>
        </div>
      </div>


      <nav
        ref={(el) => {
          if (el) el.scrollTop = savedScrollTop;
        }}
        onScroll={(e) => {
          savedScrollTop = e.currentTarget.scrollTop;
        }}
        className="custom-scrollbar flex-1 space-y-2 overflow-y-auto px-3 pb-3"
      >
        {nodes.map((n) => renderNode(n, '', 0))}
      </nav>


      {user && <UserCapsule user={user} onLogout={handleLogout} />}
    </>
  );

  const roundButton =
    'flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--ink)] transition-colors hover:bg-[var(--inner)]';

  return (
    <div className="portal flex min-h-screen" style={PORTAL_FONT}>
      {/* Desktop sidebar: a floating rounded card */}
      <aside
        className="fixed bottom-3 left-3 top-3 z-30 hidden flex-col rounded-[28px] bg-[var(--surface)] w-[264px] lg:flex"
      >
        {renderSidebar()}
      </aside>

      {/* Mobile drawer (always full labels, disabled for agents as they have bottom nav) */}
      {mobileOpen && user?.role !== 'AGENT' && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute bottom-2 left-2 top-2 flex w-[272px] flex-col rounded-[24px] bg-[var(--surface)] shadow-xl">
            {renderSidebar()}
          </aside>
        </div>
      )}

      {/* Main column — min-w-0 lets wide children (tables, etc.) scroll
          within their own overflow container instead of widening the page. */}
      <div
        className="flex min-h-screen min-w-0 flex-1 flex-col lg:ml-[276px]"
      >
        <header className="sticky top-0 z-20 flex items-center gap-2.5 bg-[var(--canvas)] px-3 py-3 sm:px-4 lg:px-6 lg:pt-4">
          {user?.role !== 'AGENT' && (
            <button className={`${roundButton} lg:hidden`} onClick={() => setMobileOpen(true)} aria-label="Menu">
              <Icons.menu className="h-5 w-5" />
            </button>
          )}
          {goBack && (
            <button
              onClick={goBack}
              aria-label="Back to previous page"
              title="Back to previous page"
              className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--surface)] text-sm text-[var(--ink)] transition-colors hover:bg-[var(--inner)] sm:pl-4 sm:pr-5"
            >
              <PiArrowLeftLight aria-hidden className="h-[18px] w-[18px]" />
              <span className="hidden sm:inline">Back</span>
            </button>
          )}
          <div className="relative min-w-0 flex-1 sm:ml-auto sm:flex-none">
            <form
              onSubmit={handleSearchSubmit}
              className="flex h-11 items-center gap-2.5 rounded-full bg-[var(--surface)] px-4 text-sm sm:w-[340px]"
            >
              <Icons.search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 250)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="Search"
                className="w-full border-0 !bg-transparent py-0.5 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
            </form>

            {showSuggestions && searchQuery.trim() && suggestedCommands.length > 0 && (
              <div className="fixed inset-x-3 top-[60px] z-50 mt-2 rounded-[20px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:w-full bg-[var(--surface)] p-2 shadow-xl animate-fade-up">
                <div className="px-2.5 py-1 text-xs text-[var(--muted)]">Features & options</div>
                <div className="space-y-0.5">
                  {suggestedCommands.map((cmd, index) => {
                    const Icon = Icons[cmd.icon as keyof typeof Icons] || Icons.dashboard;
                    return (
                      <button
                        key={index}
                        type="button"
                        onClick={() => {
                          setShowSuggestions(false);
                          setSearchQuery('');
                          cmd.action();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left text-sm text-[var(--ink)] transition-colors hover:bg-[var(--inner)]"
                      >
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--inner)] text-[var(--muted)]">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{cmd.label}</div>
                          <div className="text-xs text-[var(--muted)]">{cmd.category}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <button className={`${roundButton} relative`} aria-label="Notifications">
              <Icons.bell className="h-[18px] w-[18px]" />
            </button>
          </div>
        </header>

        <main className={`flex-1 px-3 pt-1 sm:px-4 lg:px-6 ${user?.role === 'AGENT' ? 'pb-24 lg:pb-6' : 'pb-6'}`}>{children}</main>
      </div>

      {/* Bottom nav for agents on small screens */}
      {user?.role === 'AGENT' && (
        <div className="fixed inset-x-4 bottom-4 z-40 lg:hidden">
          <nav className="mx-auto flex h-16 max-w-md items-center justify-around rounded-full bg-[var(--surface)] px-2 shadow-lg">
            {AGENT_MOBILE_NAV.map((item) => {
              const active = leafActive(item.to);
              const Icon = Icons[item.icon];
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className={`flex h-12 w-16 flex-col items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="mb-0.5 h-5 w-5" />
                  <span className="text-[10px]">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );
}

import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { PiArrowLeftLight, PiKeyLight } from 'react-icons/pi';
import { Link, useBack, useLocation, useNavigate } from '../../lib/router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as authApi from '../../api/auth.api';
import * as dashboardApi from '../../api/dashboard.api';
import { useAuth } from '../../hooks/useAuth';
import { usePendingRegistrations } from '../../hooks/usePendingRegistrations';
import { startNewSessionSlot } from '../../store/sessionSlot';
import { isSessionSharedWithOtherTabs } from '../../store/sessionTabs';
import { Icons, type IconName } from './icons';
import { ThemeToggle } from '../ThemeToggle';
import { MobileMenu } from './MobileMenu';
import { BrandMark } from '../../auth/AuthLayout';
import { UserCapsule } from './UserCapsule';
import { AssistantButton, AssistantPanel } from './Assistant';
import { confirmDanger } from '../../lib/alerts';
import { findRooms, looksLikeRoomNumber, roomNumbersQuery, roomPath } from '../../shared/roomSearch';

/** One sidebar entry; sub-functions live inside section pages as tabs/actions. */
export interface NavNode {
  label: string;
  to?: string;
  icon?: IconName;
  badge?: 'ekyc' | 'registrations';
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
      ],
    },
    {
      category: 'Quick Booking',
      items: [{ label: 'Quick Booking', icon: 'quickBooking', to: '/admin/quick-booking' }],
    },
    {
      category: 'Allocation',
      items: [{ label: 'Allocation Chart', icon: 'bookings', to: '/admin/allocation-chart' }],
    },
    {
      category: 'Agencies & Agents',
      items: [
        { label: 'Agency Management', icon: 'agencies', to: '/admin/agencies', badge: 'registrations' },
        { label: 'Agent Management', icon: 'agents', to: '/admin/agents' },
      ],
    },
    {
      category: 'User Management',
      items: [
        { label: 'Users', icon: 'users', to: '/admin/users' },
        { label: 'Coupons', icon: 'ticket', to: '/admin/coupons' },
        { label: 'Incentives', icon: 'incentive', to: '/admin/incentives' },
        { label: 'Activity Log', icon: 'activity', to: '/admin/activity' },
      ],
    },
    {
      category: 'Properties & Pricing',
      items: [
        { label: 'Property Management', icon: 'resorts', to: '/admin/resorts' },
        { label: 'Pricing Management', icon: 'pricing', to: '/admin/pricing' },
        { label: 'Channel Inventory', icon: 'resorts', to: '/admin/inventory' },
      ],
    },
    // Hidden for now at the resort's request: Operations (Booking Management, eKYC & Documents)
    // and Finance & Analytics (Finance & Ledger, Reports & Analytics). Their pages still work by address.
    {
      category: 'System Configuration',
      items: [
        { label: 'Notification Center', icon: 'bell', to: '/admin/notifications' },
        { label: 'Integrations', icon: 'integrations', to: '/admin/integrations' },
        { label: 'CRS Synchronization', icon: 'sync', to: '/admin/crs' },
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
        { label: 'Property Search', icon: 'search', to: '/book' },
      ],
    },
    {
      category: 'Properties',
      items: [{ label: 'Properties', icon: 'resorts', to: '/properties' }],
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
      category: 'Properties',
      items: [{ label: 'Properties', icon: 'resorts', to: '/properties' }],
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

/** Makes the fine lines of the icon set bolder, to match the bold text of the sidebar links. */
const BOLD_ICON = 'stroke-current [stroke-width:9]';

/** Icons for the group main links in the sidebar. */
const GROUP_ICONS: Record<string, IconName> = {
  'Core Services': 'dashboard',
  'Agencies & Agents': 'agencies',
  'User Management': 'users',
  'Properties & Pricing': 'resorts',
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
  { label: 'Dashboard', icon: 'dashboard' as const, to: '/' },
  { label: 'Properties', icon: 'resorts' as const, to: '/properties' },
  { label: 'Book', icon: 'quickBooking' as const, to: '/book' },
  { label: 'Bookings', icon: 'bookings' as const, to: '/agent/bookings' },
  { label: 'Profile', icon: 'agents' as const, to: '/agent/profile' },
];

/** Phone tab bars for admins (sales staff too) and agencies; 'menu' opens the full side menu. */
type MobileTab = { label: string; icon: IconName; to?: string; badge?: 'registrations' };
const ADMIN_MOBILE_NAV: MobileTab[] = [
  { label: 'Dashboard', icon: 'dashboard', to: '/' },
  { label: 'Agencies', icon: 'agencies', to: '/admin/agencies', badge: 'registrations' },
  { label: 'Book', icon: 'quickBooking', to: '/admin/quick-booking' },
  { label: 'Agents', icon: 'agents', to: '/admin/agents' },
  { label: 'Pricing', icon: 'pricing', to: '/admin/pricing' },
];
const AGENCY_MOBILE_NAV: MobileTab[] = [
  { label: 'Dashboard', icon: 'dashboard', to: '/' },
  { label: 'Bookings', icon: 'bookings', to: '/agency/bookings' },
  { label: 'Book', icon: 'quickBooking', to: '/book' },
  { label: 'Payments', icon: 'finance', to: '/agency/payments' },
  { label: 'Agents', icon: 'agents', to: '/agency/agents' },
];

let savedScrollTop = 0;

/** `onBack` replaces where the Back button goes, for a page that opens a view inside itself. */
/** Pages that show the room search in the top bar. */
const SEARCH_PAGES = ['/admin/users', '/admin/agencies', '/admin/agents', '/agency/agents', '/admin/bookings', '/agency/bookings', '/agent/bookings', '/properties', '/admin/resorts', '/admin/room-status', '/admin/inventory', '/admin/pricing', '/admin/allocation-chart'];

/** List pages whose own list the top search filters, with the words shown in the box. */
const LIST_SEARCH: [path: string, placeholder: string][] = [
  ['/admin/users', 'Search users'],
  ['/admin/agencies', 'Search agencies'],
  ['/admin/agents', 'Search agents'],
  ['/agency/agents', 'Search agents'],
  ['/admin/bookings', 'Search bookings'],
  ['/agency/bookings', 'Search bookings'],
  ['/agent/bookings', 'Search bookings'],
];

/** Three right-aligned lines of different lengths, like the menu button in shopping apps. */
function MenuLines() {
  return (
    <svg viewBox="0 0 22 16" className="h-4 w-[22px]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
      <path d="M9 2h11M3 8h17M7 14h13" />
    </svg>
  );
}

export function AppShell({ children, title: _title, onBack }: { children: ReactNode; title?: string; onBack?: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, clearSession } = useAuth();
  // Signing in returns only the basics, so whether an admin is sales staff is read from the profile.
  const { data: profile } = useQuery({ queryKey: ['me', user?.id], queryFn: authApi.getMe, enabled: user?.role === 'ADMIN' && user.staffRole === undefined, staleTime: 5 * 60_000 });
  const staffRole = user?.staffRole ?? profile?.staffRole ?? null;
  // Users are for full admins only; settings also for a Sales Executive. Kept stable between renders: a new list
  // every render would reset the open menu groups on every render, over and over.
  const groups = useMemo(() => {
    const all = NAV_GROUPS[user?.role ?? ''] ?? [];
    if (!staffRole) return all;
    return all
      .map((g) => (staffRole !== 'SALES_EXECUTIVE' && g.category === 'System Configuration' ? { ...g, items: g.items.filter((i) => i.to === '/admin/crs') } : g))
      .map((g) => (g.category === 'User Management' ? { ...g, items: g.items.filter((i) => i.to !== '/admin/users' && i.to !== '/admin/activity') } : g));
  }, [user?.role, staffRole]);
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
  const closeMobileMenu = useCallback(() => setMobileOpen(false), []);
  // Phones: the logo slides away once the page is scrolled; the bell and menu button stay.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Rooms by number, or by the name of their category
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'ADMIN';
  // The room search sits only on pages about rooms and booking; other pages have their own search.
  const listSearch = LIST_SEARCH.find(([p]) => location.pathname === p);
  const showSearch = SEARCH_PAGES.some((p) => (p === '/' ? location.pathname === '/' : location.pathname === p || location.pathname.startsWith(`${p}/`)));
  const canFindRooms = isAdmin || user?.role === 'AGENCY' || user?.role === 'AGENT';
  const { data: roomNumbers } = useQuery({ ...roomNumbersQuery, enabled: canFindRooms && searchQuery.trim() !== '' });
  const foundRooms = useMemo(() => findRooms(roomNumbers ?? [], searchQuery).slice(0, 6), [roomNumbers, searchQuery]);
  const severalProperties = new Set(roomNumbers?.map((t) => t.resortId)).size > 1;
  const noSuchRoom = !!roomNumbers && foundRooms.length === 0 && looksLikeRoomNumber(searchQuery);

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

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    if (listSearch) {
      // On a list page the box searches that list.
      setShowSuggestions(false);
      navigate(`${listSearch[0]}?search=${encodeURIComponent(searchQuery.trim())}`);
      setSearchQuery('');
      return;
    }
    if (canFindRooms) {
      // Enter can come before the room numbers have loaded.
      const found = findRooms(await queryClient.ensureQueryData(roomNumbersQuery).catch(() => []), searchQuery);
      // Two properties can have a room with the same number: then the list under the box lets people choose.
      const room = (found[0]?.exact && !found[1]?.exact) || found.length === 1 ? found[0] : undefined;
      if (room) {
        setShowSuggestions(false);
        setSearchQuery('');
        navigate(roomPath(room, isAdmin));
        return;
      }
      // Several rooms start with this number, or none does: the list under the box says so.
      if (looksLikeRoomNumber(searchQuery)) {
        setShowSuggestions(true);
        return;
      }
    }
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
  const registrationCount = usePendingRegistrations();
  /** The number shown beside a link; a group shows the total of its links. */
  function badgeCount(node: NavNode): number {
    if (node.children) return node.children.reduce((sum, c) => sum + badgeCount(c), 0);
    if (node.badge === 'ekyc') return ekycCount;
    if (node.badge === 'registrations') return registrationCount;
    return 0;
  }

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
  const goToPrevious = useBack(activePath === '/' ? null : (parentList?.to ?? '/'));
  const goBack = onBack ?? goToPrevious;
  // Phones show Back only on a page inside a list, such as a property or an application.
  const isDetail = !!onBack || !!parentList;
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
      if (await isSessionSharedWithOtherTabs()) {
        // Another tab still uses this sign-in: leave it alone and only detach this tab. The last tab
        // to log out ends the session on the server.
        startNewSessionSlot();
      } else {
        await authApi.logout();
      }
    } finally {
      clearSession();
      navigate('/login');
    }
  }

  const navItemBase = 'flex h-10 items-center gap-2.5 rounded-xl px-3 text-[15px] transition-colors';
  const navSubItemBase = 'flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-[14px] transition-colors';
  const navIdle = 'text-[var(--ink)] hover:bg-[var(--inner)]';
  const navActive = 'bg-[var(--primary)] text-[var(--on-primary)]';

  // --- Expanded (accordion) rendering ---
  function renderNode(node: NavNode, parentId: string, depth: number): ReactNode {
    const id = nodeId(node.label, parentId);
    const Icon = node.icon ? Icons[node.icon] : null;
    const count = badgeCount(node);
    const showBadge = count > 0;

    if (node.children) {
      const isOpen = open.has(id);
      const active = nodeActive(node);
      return (
        <div key={id}>
          <button onClick={() => toggleOpen(id)} aria-expanded={isOpen} className={`${navItemBase} w-full ${active ? 'font-medium' : ''} ${navIdle}`}>
            {Icon ? <Icon className={`h-[22px] w-[22px] shrink-0 ${BOLD_ICON}`} /> : <span className="w-1" />}
            <span className="flex-1 truncate text-left font-semibold">{node.label}</span>
            {showBadge && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d93036] px-1.5 text-[11px] font-bold tabular-nums text-white">{count}</span>}
            <Icons.chevronDown className={`h-3.5 w-3.5 shrink-0 ${BOLD_ICON} text-[var(--muted)] transition-transform ${isOpen ? '' : '-rotate-90'}`} />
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
          <Icon className={`${sub ? 'h-5 w-5' : 'h-[22px] w-[22px]'} shrink-0 ${BOLD_ICON}`} />
        ) : (
          <span className={`ml-1 h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-current' : 'bg-[var(--line)]'}`} />
        )}
        <span className="flex-1 truncate font-semibold">{node.label}</span>
        {showBadge && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d93036] px-1.5 text-[11px] font-bold tabular-nums text-white">{count}</span>
        )}
      </Link>
    );
  }

  const hasAssistant = user?.role === 'ADMIN' || user?.role === 'AGENCY' || user?.role === 'AGENT';
  const renderSidebar = () => (
    <>
      {/* Brand */}
      <div className="flex items-center gap-1.5 px-5 pb-6 pt-6">
        {/* --ink is near-black on the light theme and light on the dark one, so the logo stays visible. */}
        <span className="flex h-16 w-14 shrink-0 items-center justify-center text-[var(--ink)]">
          <BrandMark className="h-16 w-[52px]" />
        </span>
        <div className="min-w-0 flex-1 pt-[30px] leading-tight">
          <div className="text-[25px] font-bold leading-none text-[var(--ink)]">Parakkat</div>
          <div className="-mt-0.5 text-xs text-[var(--muted)]">B2B Portal</div>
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


      {hasAssistant && <AssistantButton onOpen={() => setMobileOpen(false)} />}
      {user && <UserCapsule user={user} onLogout={handleLogout} />}
    </>
  );

  return (
    <div className="portal flex min-h-screen">
      {/* Desktop sidebar: a floating rounded card */}
      <aside
        className="fixed bottom-3 left-3 top-3 z-30 hidden flex-col rounded-[28px] bg-[var(--surface)] w-[264px] lg:flex"
      >
        {renderSidebar()}
      </aside>

      {/* Mobile drawer (always full labels, disabled for agents as they have bottom nav) */}
      {mobileOpen && user && (
        <MobileMenu
          user={user}
          nodes={nodes}
          badgeCount={badgeCount}
          isActive={leafActive}
          onClose={closeMobileMenu}
          onLogout={handleLogout}
          hasAssistant={hasAssistant}
        />
      )}

      {/* Main column — min-w-0 lets wide children (tables, etc.) scroll
          within their own overflow container instead of widening the page. */}
      <div
        className="flex min-h-screen min-w-0 flex-1 flex-col lg:ml-[276px]"
      >
        <header
          className={`portal-topbar sticky top-0 z-20 flex items-center gap-2.5 px-3 py-3 transition-colors duration-300 sm:px-4 lg:bg-[var(--canvas)] lg:px-6 lg:pt-4 ${
            scrolled ? 'pointer-events-none bg-transparent [&_button]:pointer-events-auto [&_input]:pointer-events-auto [&_a]:pointer-events-auto [&_[role=dialog]]:pointer-events-auto' : 'bg-[var(--canvas)]'
          }`}
        >
          {goBack && (
            <button
              onClick={goBack}
              aria-label="Back to previous page"
              title="Back to previous page"
              className={`${isDetail ? "flex w-11 border border-[var(--line)] lg:w-auto lg:border-0" : "hidden lg:flex"} h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--surface)] text-sm text-[var(--ink)] transition-colors hover:bg-[var(--inner)] lg:pl-4 lg:pr-5`}
            >
              <PiArrowLeftLight aria-hidden className="h-5 w-5 lg:h-[18px] lg:w-[18px]" />
              <span className="hidden lg:inline">Back</span>
            </button>
          )}
          {showSearch ? (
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
                placeholder={listSearch ? listSearch[1] : canFindRooms ? 'Room no. or page' : 'Search rooms'}
                aria-label={listSearch ? listSearch[1] : canFindRooms ? 'Enter a room number or a page name' : 'Search rooms'}
                className="w-full border-0 !bg-transparent py-0.5 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
            </form>

            {showSuggestions && !listSearch && searchQuery.trim() && (suggestedCommands.length > 0 || foundRooms.length > 0 || noSuchRoom) && (
              <div className="fixed inset-x-3 top-[60px] z-50 mt-2 rounded-[20px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:w-full bg-[var(--surface)] p-2 shadow-xl animate-fade-up">
                {foundRooms.length > 0 && (
                  <>
                    <div className="px-2.5 py-1 text-xs text-[var(--muted)]">Rooms</div>
                    {foundRooms.map((found) => (
                      <button
                        key={`${found.type.resortId}/${found.type.roomTypeId}/${found.room?.key ?? ''}`}
                        type="button"
                        onClick={() => {
                          setShowSuggestions(false);
                          setSearchQuery('');
                          navigate(roomPath(found, isAdmin));
                        }}
                        className="flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left text-sm text-[var(--ink)] transition-colors hover:bg-[var(--inner)]"
                      >
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--inner)] text-[var(--muted)]">
                          {found.room ? <PiKeyLight aria-hidden className="h-4 w-4" /> : <Icons.resorts className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{found.room ? `Room ${found.room.code}` : found.type.roomTypeName}</div>
                          <div className="truncate text-xs text-[var(--muted)]">{[found.room ? found.type.roomTypeName : `Category, ${found.type.rooms.length} room${found.type.rooms.length === 1 ? '' : 's'}`, severalProperties && found.type.resortName].filter(Boolean).join(' · ')}</div>
                        </div>
                      </button>
                    ))}
                  </>
                )}
                {noSuchRoom && <p role="status" className="px-2.5 py-2 text-sm text-[var(--ink)]">No room with this number</p>}
                {suggestedCommands.length > 0 && <div className="px-2.5 py-1 text-xs text-[var(--muted)]">Features & options</div>}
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
          ) : (
            <div className="flex min-w-0 flex-1 items-center">
              <Link
                to="/"
                className={`flex min-w-0 items-center gap-1.5 text-[var(--ink)] transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:hidden ${scrolled ? 'pointer-events-none -translate-y-3 opacity-0' : 'translate-y-0 opacity-100'}`}
                aria-label="Parakkat B2B Portal, dashboard"
                aria-hidden={scrolled || undefined}
                tabIndex={scrolled ? -1 : undefined}
              >
                <BrandMark className="h-11 w-9 shrink-0" />
                <span className="min-w-0 pt-3 leading-none">
                  <span className="block text-lg font-bold leading-tight">Parakkat</span>
                  <span className="-mt-1 block text-[11px] leading-none text-[var(--muted)]">B2B Portal</span>
                </span>
              </Link>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden lg:block"><ThemeToggle /></div>
            <button
              className="flex h-11 w-14 shrink-0 items-center justify-center rounded-full border border-black/[0.06] bg-white/80 text-[#151515] shadow-[0_2px_12px_rgba(0,0,0,0.08)] backdrop-blur-xl backdrop-saturate-150 transition-colors hover:bg-white/95 dark:border-white/10 dark:bg-[#1b1b1d]/75 dark:text-white dark:hover:bg-[#1b1b1d]/90 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Menu"
            >
              <MenuLines />
            </button>
          </div>
        </header>

        <main className={`portal-main flex-1 px-3 pt-6 sm:px-4 lg:px-6 ${user?.role === 'AGENT' || user?.role === 'AGENCY' || user?.role === 'ADMIN' ? 'pb-28 lg:pb-6' : 'pb-6'}`}>{children}</main>
      </div>

      {hasAssistant && <AssistantPanel />}

      {/* Phone tab bar, like a shopping app: agents, agencies and admins each get their own. */}
      {(() => {
        const tabs: MobileTab[] = user?.role === 'AGENT' ? AGENT_MOBILE_NAV : user?.role === 'AGENCY' ? AGENCY_MOBILE_NAV : user?.role === 'ADMIN' ? ADMIN_MOBILE_NAV : [];
        if (tabs.length === 0) return null;
        return (
          // A floating bar with a round notch cut in its middle, where Book sits as a raised button.
          <div className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 [filter:drop-shadow(0_0_1px_rgb(0_0_0/0.35))_drop-shadow(0_6px_16px_rgb(0_0_0/0.10))] lg:hidden">
            <nav className="relative mx-auto max-w-lg">
              <div aria-hidden className="absolute inset-0 rounded-[24px] bg-[var(--surface)] [-webkit-mask:radial-gradient(circle_36px_at_50%_0,transparent_35px,#000_36px)] [mask:radial-gradient(circle_36px_at_50%_0,transparent_35px,#000_36px)]" />
              <div className="relative flex h-16 items-stretch justify-around px-1">
                {tabs.map((item, i) => {
                  const active = item.to ? leafActive(item.to) : mobileOpen;
                  const Icon = Icons[item.icon];
                  const count = item.badge === 'registrations' ? registrationCount : 0;
                  const centre = i === Math.floor(tabs.length / 2);
                  const body = centre ? (
                    <>
                      <span className={`-mt-7 flex h-14 w-14 items-center justify-center rounded-full ring-4 ring-[var(--canvas)] transition-colors ${active ? 'bg-[#eef36b] text-[#151515]' : 'bg-[#151515] text-white'}`}>
                        <Icon className="h-6 w-6" />
                      </span>
                      <span className={`mt-0.5 text-[11px] ${active ? 'font-bold text-[var(--ink)]' : 'text-[var(--muted)]'}`}>{item.label}</span>
                    </>
                  ) : (
                    <>
                      <span className={`relative flex h-8 w-11 items-center justify-center rounded-full transition-colors ${active ? 'bg-[var(--accent-fill)] text-[#151515]' : 'text-[var(--muted)]'}`}>
                        <Icon className="h-5 w-5" />
                        {count > 0 && (
                          <span className="absolute right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#d93036] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[var(--surface)]">{count}</span>
                        )}
                      </span>
                      <span className={`mt-0.5 text-[11px] leading-tight ${active ? 'font-bold text-[var(--ink)]' : 'text-[var(--muted)]'}`}>{item.label}</span>
                    </>
                  );
                  const cls = 'flex min-w-0 flex-1 flex-col items-center justify-center';
                  return item.to ? (
                    <Link key={item.label} to={item.to} className={cls} aria-current={active ? 'page' : undefined}>{body}</Link>
                  ) : (
                    <button key={item.label} type="button" onClick={() => setMobileOpen(true)} className={cls} aria-label="Open menu">{body}</button>
                  );
                })}
              </div>
            </nav>
          </div>
        );
      })()}
    </div>
  );
}

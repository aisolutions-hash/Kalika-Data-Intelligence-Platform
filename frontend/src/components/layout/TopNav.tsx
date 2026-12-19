import {
  Bell,
  BrainCircuit,
  ChevronDown,
  Database,
  FileBarChart2,
  LogOut,
  Menu,
  Network,
  Search,
  Settings,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ADMIN_ITEMS,
  DATA_MANAGEMENT_ITEMS,
  GRAPH_INTELLIGENCE_ITEMS,
  MAIN_NAV_ITEMS,
  REPORT_ITEMS,
  RL_ITEMS,
  type NavGroup,
  type NavItem,
} from '@/config/navigation';
import { Popover } from '@/components/ui/Popover';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Badge';
import { useAuth } from '@/context/AuthContext';
import { useGcs } from '@/context/GcsContext';
import { cn } from '@/lib/utils';
import { BrandLink } from './Brand';
import { GlobalSearch } from './GlobalSearch';
import { MobileDrawer } from './MobileDrawer';

interface GroupDropdownProps {
  label: string;
  icon: LucideIcon;
  items: NavItem[];
  open: boolean;
  active: boolean;
  onToggle: () => void;
  onClose: () => void;
}

function GroupDropdown({ label, icon: Icon, items, open, active, onToggle, onClose }: GroupDropdownProps) {
  if (items.length === 0) return null;
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`${label} menu`}
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-medium transition-all duration-200 xl:px-3',
          active || open
            ? 'bg-ink text-white shadow-[0_4px_12px_-6px_rgba(17,26,46,0.9)]'
            : 'text-ink-muted hover:bg-line-soft hover:text-ink',
        )}
      >
        <Icon size={13} /> {label}
        <ChevronDown size={12} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      <Popover open={open} onClose={onClose} align="left" className="w-[264px]">
        <p className="caps-label px-3 pb-1.5 pt-2">{label}</p>
        {items.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            onClick={onClose}
            className={({ isActive }) =>
              cn(
                'flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors',
                isActive ? 'bg-brand-sky text-brand' : 'text-ink-soft hover:bg-line-soft',
              )
            }
          >
            <item.icon size={14} className="mt-0.5 shrink-0" />
            <span>
              <span className="block text-xs font-medium">{item.label}</span>
              <span className="mt-0.5 block text-2xs leading-relaxed text-ink-faint">{item.description}</span>
            </span>
          </NavLink>
        ))}
      </Popover>
    </div>
  );
}

const GROUPS: Array<{ id: NavGroup; label: string; icon: LucideIcon; items: NavItem[] }> = [
  { id: 'data-management', label: 'Data Management', icon: Database, items: DATA_MANAGEMENT_ITEMS },
  { id: 'graph-intelligence', label: 'Graph Intelligence', icon: Network, items: GRAPH_INTELLIGENCE_ITEMS },
  { id: 'reinforcement-learning', label: 'RL', icon: BrainCircuit, items: RL_ITEMS },
  { id: 'reports', label: 'Reports', icon: FileBarChart2, items: REPORT_ITEMS },
  { id: 'administration', label: 'Admin', icon: Settings, items: ADMIN_ITEMS },
];

export function TopNav() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [popover, setPopover] = useState<'notifications' | 'profile' | NavGroup | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { authEnabled, authenticated, email, role, hasMinRole, logout } = useAuth();
  const { state: gcsState } = useGcs();

  useEffect(() => {
    setPopover(null);
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((current) => !current);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const initials = email ? email.slice(0, 2).toUpperCase() : 'KA';
  const hideNavLinks = authEnabled && !authenticated;

  const handleLogout = async () => {
    setPopover(null);
    await logout();
    navigate('/login');
  };

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-line bg-surface/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[68px] max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
          <div className="flex shrink-0 items-center gap-3">
            {!hideNavLinks && (
              <button
                type="button"
                aria-label="Open navigation"
                onClick={() => setDrawerOpen(true)}
                className="flex h-9 w-9 items-center justify-center rounded-control text-ink-soft transition-colors hover:bg-line-soft lg:hidden"
              >
                <Menu size={19} />
              </button>
            )}
            <BrandLink />
          </div>

          {!hideNavLinks && (
            <nav aria-label="Primary" className="hidden items-center gap-0.5 lg:flex">
              {MAIN_NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/'}
                  className={({ isActive }) =>
                    cn(
                      'whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-all duration-200',
                      isActive
                        ? 'bg-ink text-white shadow-[0_4px_12px_-6px_rgba(17,26,46,0.9)]'
                        : 'text-ink-muted hover:bg-line-soft hover:text-ink',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              {GROUPS.map((group) => {
                const permitted = group.items.filter((item) => !item.minRole || hasMinRole(item.minRole));
                const active = permitted.some((item) => item.path === location.pathname);
                return (
                  <GroupDropdown
                    key={group.id}
                    label={group.label}
                    icon={group.icon}
                    items={permitted}
                    open={popover === group.id}
                    active={active}
                    onToggle={() => setPopover((current) => (current === group.id ? null : group.id))}
                    onClose={() => setPopover(null)}
                  />
                );
              })}
            </nav>
          )}

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            {!hideNavLinks && (
              <Button
                variant="icon"
                aria-label="Global search"
                onClick={() => setSearchOpen(true)}
              >
                <Search size={17} strokeWidth={1.9} />
              </Button>
            )}

            <div className="relative">
              <Button
                variant="icon"
                aria-label="Notifications"
                aria-expanded={popover === 'notifications'}
                onClick={() => setPopover((current) => (current === 'notifications' ? null : 'notifications'))}
                className="relative"
              >
                <Bell size={17} strokeWidth={1.9} />
                {gcsState === 'error' && (
                  <span className="absolute right-[9px] top-[8px] h-1.5 w-1.5 rounded-full bg-negative ring-2 ring-surface" />
                )}
                {gcsState === 'ready' && (
                  <span className="absolute right-[9px] top-[8px] h-1.5 w-1.5 rounded-full bg-positive ring-2 ring-surface" />
                )}
              </Button>
              <Popover
                open={popover === 'notifications'}
                onClose={() => setPopover(null)}
                className="w-[min(88vw,300px)]"
              >
                <p className="px-3 pb-2 pt-1.5 text-xs font-semibold text-ink">System Status</p>
                <div className="space-y-2 rounded-lg border border-line bg-canvas/70 px-3 py-3 text-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted">GCS bucket</span>
                    <StatusBadge tone={gcsState === 'ready' ? 'positive' : gcsState === 'error' ? 'negative' : 'neutral'}>
                      {gcsState === 'ready' ? 'Connected' : gcsState === 'error' ? 'Unavailable' : 'Checking'}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted">Auth mode</span>
                    <StatusBadge tone={authEnabled ? 'brand' : 'neutral'}>
                      {authEnabled ? `JWT (${role})` : 'Local dev'}
                    </StatusBadge>
                  </div>
                  {!hideNavLinks && (
                    <button
                      type="button"
                      onClick={() => {
                        setPopover(null);
                        navigate('/admin/health');
                      }}
                      className="mt-1 block w-full rounded-lg bg-surface px-2.5 py-1.5 text-center font-medium text-brand hover:bg-brand-sky"
                    >
                      Open System Health →
                    </button>
                  )}
                </div>
              </Popover>
            </div>

            <div className="relative">
              <button
                type="button"
                aria-label="User profile"
                aria-expanded={popover === 'profile'}
                onClick={() => setPopover((current) => (current === 'profile' ? null : 'profile'))}
                className="ml-0.5 flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand to-chart-violet text-[11px] font-semibold text-white ring-2 ring-white transition-transform duration-200 hover:scale-105"
              >
                {initials}
              </button>
              <Popover
                open={popover === 'profile'}
                onClose={() => setPopover(null)}
                className="w-[min(88vw,270px)]"
              >
                <div className="flex items-center gap-3 px-3 py-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand to-chart-violet text-[11px] font-semibold text-white">
                    {initials}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-ink">
                      {email ?? 'Kalika Workspace'}
                    </span>
                    <span className="block text-2xs capitalize text-ink-faint">
                      {authEnabled ? `${role} · Authenticated` : 'Local mode · Auth disabled'}
                    </span>
                  </span>
                </div>
                <div className="my-1 h-px bg-line-soft" />
                {!hideNavLinks && (
                  <>
                    <NavLink
                      to="/admin/roles"
                      onClick={() => setPopover(null)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-2xs text-ink-soft hover:bg-line-soft"
                    >
                      <ShieldCheck size={13} className="text-brand" /> Roles & Permissions
                      <StatusBadge tone="brand" className="ml-auto capitalize">{role}</StatusBadge>
                    </NavLink>
                    <NavLink
                      to="/admin/health"
                      onClick={() => setPopover(null)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-2xs text-ink-soft hover:bg-line-soft"
                    >
                      <Settings size={13} className="text-brand" /> System Health
                    </NavLink>
                  </>
                )}
                {authEnabled && authenticated && (
                  <>
                    <div className="my-1 h-px bg-line-soft" />
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-2xs font-medium text-negative hover:bg-negative-soft/60"
                    >
                      <LogOut size={13} /> Sign out
                    </button>
                  </>
                )}
              </Popover>
            </div>
          </div>
        </div>
      </header>

      <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

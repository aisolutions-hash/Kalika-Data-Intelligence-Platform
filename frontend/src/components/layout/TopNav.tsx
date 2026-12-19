import { Bell, ChevronDown, Database, Menu, Network, Search, Settings2, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { DATA_MANAGEMENT_ITEMS, GRAPH_INTELLIGENCE_ITEMS, MAIN_NAV_ITEMS, type NavItem } from '@/config/navigation';
import { Popover } from '@/components/ui/Popover';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Badge';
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
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`${label} menu`}
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-all duration-200 xl:px-3.5',
          active || open
            ? 'bg-ink text-white shadow-[0_4px_12px_-6px_rgba(17,26,46,0.9)]'
            : 'text-ink-muted hover:bg-line-soft hover:text-ink',
        )}
      >
        <Icon size={13} /> {label}
        <ChevronDown size={12} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      <Popover open={open} onClose={onClose} align="left" className="w-[248px]">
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

export function TopNav() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [popover, setPopover] = useState<'notifications' | 'profile' | 'data' | 'graph' | null>(null);
  const location = useLocation();
  const inDataManagement = DATA_MANAGEMENT_ITEMS.some((item) => item.path === location.pathname);
  const inGraphIntelligence = GRAPH_INTELLIGENCE_ITEMS.some((item) => item.path === location.pathname);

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

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-line bg-surface/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[68px] max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setDrawerOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-control text-ink-soft transition-colors hover:bg-line-soft lg:hidden"
            >
              <Menu size={19} />
            </button>
            <BrandLink />
          </div>

          <nav aria-label="Primary" className="hidden items-center gap-0.5 lg:flex">
            {MAIN_NAV_ITEMS.map((item, index) => (
              <span key={item.path} className="contents">
                <NavLink
                  to={item.path}
                  end={item.path === '/'}
                  className={({ isActive }) =>
                    cn(
                      'whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-all duration-200 xl:px-3.5',
                      // Compact laptop nav: two group dropdowns need the space.
                      index >= 2 && 'hidden xl:inline-flex',
                      isActive
                        ? 'bg-ink text-white shadow-[0_4px_12px_-6px_rgba(17,26,46,0.9)]'
                        : 'text-ink-muted hover:bg-line-soft hover:text-ink',
                    )
                  }
                >
                  {item.label}
                </NavLink>
                {index === 0 && (
                  <>
                    <GroupDropdown
                      label="Data Management"
                      icon={Database}
                      items={DATA_MANAGEMENT_ITEMS}
                      open={popover === 'data'}
                      active={inDataManagement}
                      onToggle={() => setPopover((current) => (current === 'data' ? null : 'data'))}
                      onClose={() => setPopover(null)}
                    />
                    <GroupDropdown
                      label="Graph Intelligence"
                      icon={Network}
                      items={GRAPH_INTELLIGENCE_ITEMS}
                      open={popover === 'graph'}
                      active={inGraphIntelligence}
                      onToggle={() => setPopover((current) => (current === 'graph' ? null : 'graph'))}
                      onClose={() => setPopover(null)}
                    />
                  </>
                )}
              </span>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <Button
              variant="icon"
              aria-label="Global search"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={17} strokeWidth={1.9} />
            </Button>

            <div className="relative">
              <Button
                variant="icon"
                aria-label="Notifications"
                aria-expanded={popover === 'notifications'}
                onClick={() => setPopover((current) => (current === 'notifications' ? null : 'notifications'))}
                className="relative"
              >
                <Bell size={17} strokeWidth={1.9} />
                <span className="absolute right-[9px] top-[8px] h-1.5 w-1.5 rounded-full bg-brand ring-2 ring-surface" />
              </Button>
              <Popover
                open={popover === 'notifications'}
                onClose={() => setPopover(null)}
                className="w-[min(88vw,290px)]"
              >
                <p className="px-3 pb-2 pt-1.5 text-xs font-semibold text-ink">Notifications</p>
                <div className="rounded-lg border border-dashed border-line bg-canvas/60 px-3 py-6 text-center">
                  <Bell size={16} className="mx-auto mb-2 text-ink-faint" />
                  <p className="text-xs font-medium text-ink-soft">You're all caught up</p>
                  <p className="mt-1 text-2xs leading-relaxed text-ink-faint">
                    Pipeline, processing and training alerts will appear here once data services are connected.
                  </p>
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
                KA
              </button>
              <Popover
                open={popover === 'profile'}
                onClose={() => setPopover(null)}
                className="w-[min(88vw,250px)]"
              >
                <div className="flex items-center gap-3 px-3 py-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand to-chart-violet text-[11px] font-semibold text-white">
                    KA
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-ink">Kalika Workspace</span>
                    <span className="block text-2xs text-ink-faint">Enterprise · Admin</span>
                  </span>
                </div>
                <div className="my-1 h-px bg-line-soft" />
                <div className="flex items-center gap-2 px-3 py-2 text-2xs text-ink-muted">
                  <UserRound size={13} /> Profile settings
                  <StatusBadge tone="neutral" className="ml-auto">Later phase</StatusBadge>
                </div>
                <div className="flex items-center gap-2 px-3 py-2 text-2xs text-ink-muted">
                  <Settings2 size={13} /> Workspace preferences
                  <StatusBadge tone="neutral" className="ml-auto">Later phase</StatusBadge>
                </div>
                <div className="my-1 h-px bg-line-soft" />
                <div className="flex items-start gap-2 px-3 py-2 text-2xs leading-relaxed text-ink-faint">
                  <ShieldCheck size={13} className="mt-0.5 shrink-0" />
                  Authentication and role management are introduced with the data services.
                </div>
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

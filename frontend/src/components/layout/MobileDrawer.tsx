import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Database, X } from 'lucide-react';
import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ADMIN_ITEMS,
  DATA_MANAGEMENT_ITEMS,
  GRAPH_INTELLIGENCE_ITEMS,
  MAIN_NAV_ITEMS,
  REPORT_ITEMS,
  RL_ITEMS,
} from '@/config/navigation';
import { StatusBadge } from '@/components/ui/Badge';
import { useAuth } from '@/context/AuthContext';
import { useGcs } from '@/context/GcsContext';
import { cn } from '@/lib/utils';
import { Brand } from './Brand';

interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function MobileDrawer({ open, onClose }: MobileDrawerProps) {
  const reduced = useReducedMotion();
  const { state } = useGcs();
  const { hasMinRole } = useAuth();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  const sections = [
    { label: 'Workspace', items: MAIN_NAV_ITEMS },
    { label: 'Data Management', items: DATA_MANAGEMENT_ITEMS },
    { label: 'Graph Intelligence', items: GRAPH_INTELLIGENCE_ITEMS },
    { label: 'Reinforcement Learning', items: RL_ITEMS },
    { label: 'Reports', items: REPORT_ITEMS },
    { label: 'Administration', items: ADMIN_ITEMS },
  ]
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.minRole || hasMinRole(item.minRole)),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 z-[60] bg-ink/30 backdrop-blur-[2px] lg:hidden"
          />
          <motion.aside
            key="drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            initial={reduced ? { opacity: 0 } : { x: '-100%' }}
            animate={reduced ? { opacity: 1 } : { x: 0 }}
            exit={reduced ? { opacity: 0 } : { x: '-100%' }}
            transition={{ duration: reduced ? 0.15 : 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-0 left-0 top-0 z-[61] flex w-[min(86vw,320px)] flex-col border-r border-line bg-surface shadow-popover lg:hidden"
          >
            <div className="flex h-[68px] items-center justify-between border-b border-line px-5">
              <Brand />
              <button
                type="button"
                aria-label="Close navigation"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-line-soft"
              >
                <X size={17} />
              </button>
            </div>

            <nav aria-label="Primary" className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
              {sections.map((section) => (
                <div key={section.label} className="mb-4">
                  <p className="caps-label mb-3 px-3">{section.label}</p>
                  <div className="space-y-1">
                    {section.items.map((item) => (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        end={item.path === '/'}
                        onClick={onClose}
                        className={({ isActive }) =>
                          cn(
                            'flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors',
                            isActive ? 'bg-ink text-white' : 'text-ink-soft hover:bg-line-soft',
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <item.icon size={17} className={cn('mt-0.5 shrink-0', isActive ? 'text-white' : 'text-brand')} />
                            <span className="min-w-0">
                              <span className="block text-sm font-medium">{item.label}</span>
                              <span className={cn('mt-0.5 block text-2xs leading-relaxed', isActive ? 'text-white/60' : 'text-ink-faint')}>
                                {item.description}
                              </span>
                            </span>
                          </>
                        )}
                      </NavLink>
                    ))}
                  </div>
                </div>
              ))}
            </nav>

            <div className="border-t border-line px-5 py-4">
              <div className="flex items-center gap-2.5 rounded-xl bg-canvas px-3 py-3">
                <Database size={15} className="text-brand" />
                <div className="min-w-0">
                  <p className="text-2xs font-medium text-ink-soft">kalika_enterprises</p>
                  <p className="text-2xs text-ink-faint">GCS source</p>
                </div>
                <StatusBadge
                  tone={state === 'ready' ? 'positive' : state === 'error' ? 'negative' : 'neutral'}
                  className="ml-auto"
                >
                  {state === 'ready'
                    ? 'Connected'
                    : state === 'error'
                      ? 'Error'
                      : state === 'loading'
                        ? 'Connecting'
                        : 'Not connected'}
                </StatusBadge>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

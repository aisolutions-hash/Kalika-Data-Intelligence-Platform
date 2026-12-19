import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { VISIBLE_NAV_ITEMS } from '@/config/navigation';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';

interface GlobalSearchProps {
  open: boolean;
  onClose: () => void;
}

/** Searches real navigation destinations; dataset search arrives with the data pipeline. */
export function GlobalSearch({ open, onClose }: GlobalSearchProps) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const { hasMinRole } = useAuth();

  useEffect(() => {
    if (open) {
      setQuery('');
      const timer = window.setTimeout(() => input.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  const results = useMemo(
    () =>
      VISIBLE_NAV_ITEMS.filter(
        (item) =>
          (!item.minRole || hasMinRole(item.minRole)) &&
          `${item.label} ${item.description}`.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [query, hasMinRole],
  );

  const go = (path: string) => {
    navigate(path);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Search Kalika AI" description="Navigate across your workspace.">
      <div className="flex items-center gap-2.5 rounded-control border border-line bg-canvas px-3 py-2.5 focus-within:border-brand/40">
        <Search size={15} className="text-ink-faint" />
        <input
          ref={input}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && results[0]) go(results[0].path);
          }}
          placeholder="Search pages and modules…"
          className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-ink-faint"
          aria-label="Search pages"
        />
        {query && (
          <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
            <X size={14} className="text-ink-faint hover:text-ink" />
          </button>
        )}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={query}
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="mt-4"
        >
          <p className="caps-label mb-2">Destinations</p>
          {results.length > 0 ? (
            <div className="space-y-1">
              {results.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => go(item.path)}
                  className="group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-line-soft"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-brand">
                    <item.icon size={14} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium text-ink">{item.label}</span>
                    <span className="block truncate text-2xs text-ink-faint">{item.description}</span>
                  </span>
                  <ArrowUpRight size={13} className="text-ink-faint opacity-0 transition-opacity group-hover:opacity-100" />
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-2xs text-ink-faint">
              No matching destinations.
            </p>
          )}
          <p className="mt-4 border-t border-line-soft pt-3 text-2xs leading-relaxed text-ink-faint">
            Use Data Explorer or Entity Explorer to search individual GCS objects and graph entities.
          </p>
        </motion.div>
      </AnimatePresence>
    </Modal>
  );
}

import { Download, Info, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { Popover } from '@/components/ui/Popover';
import { StatusBadge } from '@/components/ui/Badge';
import { CardHeader } from '@/components/ui/Card';

interface WidgetMenuProps {
  widgetName: string;
  description: string;
  onMenuClick?: () => void;
  onRefresh?: () => void;
}

/** Reusable card header with anchored widget actions. */
export function WidgetHeader({
  widgetName,
  description,
  onMenuClick,
  onRefresh,
  ...headerProps
}: WidgetMenuProps & Omit<React.ComponentProps<typeof CardHeader>, 'title' | 'onMenuClick'>) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <CardHeader
        title={widgetName}
        onMenuClick={() => {
          setOpen((current) => !current);
          onMenuClick?.();
        }}
        {...headerProps}
      />
      <Popover open={open} onClose={() => setOpen(false)} className="w-[224px]">
        <div className="flex items-start gap-2 px-2.5 py-2">
          <Info size={13} className="mt-0.5 shrink-0 text-brand" />
          <p className="text-2xs leading-relaxed text-ink-muted">{description}</p>
        </div>
        <div className="my-1 h-px bg-line-soft" />
        {onRefresh && (
          <button
            type="button"
            onClick={() => {
              onRefresh();
              setOpen(false);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-2xs font-medium text-ink-soft transition-colors hover:bg-line-soft"
          >
            <RotateCw size={13} /> Refresh widget
          </button>
        )}
        <div className="flex items-center gap-2 px-2.5 py-2 text-2xs text-ink-faint">
          <Download size={13} /> Export data
          <StatusBadge tone="neutral" className="ml-auto">Later phase</StatusBadge>
        </div>
      </Popover>
    </div>
  );
}

import { Check, Plus } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/Badge';

const WIDGETS = [
  'Data Storage Overview',
  'File Distribution',
  'Data Processing Activity',
  'Data Growth',
  'Temporal Graph Insights',
  'Reinforcement Learning Overview',
  'AI Insights',
  'Recent Activity',
];

interface AddWidgetModalProps {
  open: boolean;
  onClose: () => void;
}

export function AddWidgetModal({ open, onClose }: AddWidgetModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add widget"
      description="Custom layouts are enabled once the analytics API delivers data."
    >
      <div className="space-y-1">
        {WIDGETS.map((widget) => (
          <div
            key={widget}
            className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-positive-soft text-positive">
              <Check size={13} />
            </span>
            <span className="flex-1 text-xs font-medium text-ink-soft">{widget}</span>
            <StatusBadge tone="neutral">On dashboard</StatusBadge>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-start gap-2 rounded-lg bg-canvas px-3 py-3 text-2xs leading-relaxed text-ink-faint">
        <Plus size={13} className="mt-0.5 shrink-0" />
        All eight overview widgets are already part of the default layout. Additional widget types will be
        available in a later phase.
      </div>
    </Modal>
  );
}

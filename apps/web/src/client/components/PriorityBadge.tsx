import { AlertCircle, ArrowDown, ArrowUp, Minus, SignalHigh } from 'lucide-react';
import type { Priority } from '@humanzee/core';

const PRIORITY_META: Record<
  Priority,
  { label: string; badgeClass: string; icon: typeof AlertCircle }
> = {
  urgent: {
    label: 'Urgent',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    icon: AlertCircle,
  },
  high: {
    label: 'High',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: ArrowUp,
  },
  medium: {
    label: 'Medium',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    icon: SignalHigh,
  },
  low: {
    label: 'Low',
    badgeClass: 'bg-zinc-700/40 text-zinc-300 border-zinc-700',
    icon: ArrowDown,
  },
  none: {
    label: 'None',
    badgeClass: 'bg-zinc-800/60 text-zinc-500 border-zinc-800',
    icon: Minus,
  },
};

export function PriorityBadge({
  priority,
  compact = false,
}: {
  priority: Priority;
  compact?: boolean;
}) {
  const meta = PRIORITY_META[priority];
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
      title={`Priority: ${meta.label}`}
    >
      <Icon className="h-3 w-3" />
      {!compact && <span>{meta.label}</span>}
    </span>
  );
}

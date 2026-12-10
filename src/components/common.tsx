import * as React from 'react';
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';
import { Skeleton } from './ui/card';

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-x-6 gap-y-3', className)}>
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow mb-2">{eyebrow}</p> : null}
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-lede">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-1.5 pt-1">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'dot-grid relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-[12px] border border-dashed border-[var(--border-strong)] px-8 py-14 text-center',
        className,
      )}
    >
      <div className="relative grid size-11 place-items-center rounded-[11px] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elevation-1)]">
        <Icon className="size-[18px] text-[var(--accent)]" />
      </div>
      <div className="space-y-1">
        <p className="text-[13px] font-medium tracking-[-0.01em] text-[var(--foreground)]">{title}</p>
        {description ? (
          <p className="mx-auto max-w-[38ch] text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Algo ha ido mal.';
  return (
    <div className="flex items-start gap-3 rounded-[10px] border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger-soft)_70%,transparent)] px-4 py-3">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--danger)]" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-[12px] font-medium text-[var(--foreground)]">{message}</p>
        {onRetry ? (
          <Button variant="ghost" size="sm" onClick={onRetry} className="-ml-2">
            Reintentar
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function LoadingRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="rounded-[10px] border border-[var(--border)] px-4 py-3.5">
          <Skeleton className="h-3 w-1/4" />
          <Skeleton className="mt-2.5 h-2.5 w-3/5" />
        </div>
      ))}
    </div>
  );
}

export function LoadingBlock({ label = 'Cargando' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-[11.5px] text-[var(--foreground-muted)]">
      <Loader2 className="size-3.5 animate-spin" />
      {label}…
    </div>
  );
}

export function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
}: {
  label: string;
  value: number | string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'default' | 'accent';
}) {
  return (
    <div className="group relative overflow-hidden rounded-[11px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 shadow-[var(--elevation-1)] transition-colors hover:border-[var(--border-strong)]">
      <div className="flex items-start justify-between gap-2">
        <span className="section-label">{label}</span>
        <Icon
          className={cn(
            'size-3.5',
            tone === 'accent' ? 'text-[var(--accent)]' : 'text-[var(--foreground-subtle)]',
          )}
        />
      </div>
      <p className="stat-value mt-2.5">{value}</p>
      {hint ? <p className="mt-2 text-[10.5px] text-[var(--foreground-subtle)]">{hint}</p> : null}
    </div>
  );
}

export function SectionTitle({
  title,
  action,
  className,
}: {
  title: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-2.5 flex items-center justify-between gap-2', className)}>
      <h2 className="section-label">{title}</h2>
      {action}
    </div>
  );
}

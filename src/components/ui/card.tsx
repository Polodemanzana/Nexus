import * as React from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'card-library rounded-[11px] border border-[var(--border)] bg-[var(--surface)]',
        'transition-[border-color,box-shadow,background-color,transform] duration-200',
        'hover:-translate-y-[1px] hover:shadow-[var(--elevation-2)]',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex items-start justify-between gap-3 px-4 pb-2.5 pt-3.5', className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        'text-[12.5px] font-semibold tracking-[-0.006em] text-[var(--foreground)]',
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('text-[11.5px] leading-relaxed text-[var(--foreground-muted)]', className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-4 pb-4', className)} {...props} />;
}

export function Separator({
  orientation = 'horizontal',
  className,
}: {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={cn(
        'bg-[var(--border)]',
        orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px',
        className,
      )}
    />
  );
}

export function Badge({
  className,
  variant = 'default',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: 'default' | 'accent' | 'success' | 'warning' | 'danger' | 'outline' | 'info';
}) {
  const styles: Record<string, string> = {
    default: 'bg-[var(--surface-3)] text-[var(--foreground-muted)] border-transparent',
    accent: 'bg-[var(--accent-soft)] text-[var(--accent)] border-transparent',
    success: 'bg-transparent text-[var(--success)] border-[color-mix(in_srgb,var(--success)_28%,transparent)]',
    warning: 'bg-[var(--warning-soft)] text-[var(--warning)] border-transparent',
    danger: 'bg-[var(--danger-soft)] text-[var(--danger)] border-transparent',
    outline: 'bg-transparent text-[var(--foreground-muted)] border-[var(--border)]',
    info: 'bg-transparent text-[var(--info)] border-[color-mix(in_srgb,var(--info)_28%,transparent)]',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-[1px] text-[10px] font-medium tracking-[0.01em]',
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-md bg-[var(--surface-3)]',
        'after:absolute after:inset-0 after:animate-[sheen_1.6s_ease-in-out_infinite] after:bg-gradient-to-r after:from-transparent after:via-white/5 after:to-transparent',
        className,
      )}
    />
  );
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--surface-3)] px-1 font-sans text-[10px] font-medium text-[var(--foreground-muted)]',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block size-3.5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent',
        className,
      )}
      aria-hidden="true"
    />
  );
}

import * as React from 'react';
import { cn } from '@/lib/utils';

const base = [
  'flex w-full rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)]/70 px-3 py-1.5',
  'text-[12.5px] text-[var(--foreground)] transition-[border-color,background-color,box-shadow] duration-150',
  'placeholder:text-[var(--foreground-subtle)]',
  'hover:border-[var(--border-strong)]',
  'focus-visible:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] focus-visible:bg-[var(--surface)] focus-visible:outline-none',
  'focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_14%,transparent)]',
  'disabled:cursor-not-allowed disabled:opacity-50',
].join(' ');

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn(base, 'h-8', className)} {...props} />
  ),
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(base, 'min-h-20 resize-y py-2 leading-relaxed', className)}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn('text-[11px] font-medium tracking-[0.005em] text-[var(--foreground-muted)]', className)}
    {...props}
  />
));
Label.displayName = 'Label';

export function Field({
  label,
  hint,
  htmlFor,
  children,
  className,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? (
        <p className="text-[10.5px] leading-snug text-[var(--foreground-subtle)]">{hint}</p>
      ) : null}
    </div>
  );
}

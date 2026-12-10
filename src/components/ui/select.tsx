import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export const Select = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;

export function SelectTrigger({
  className,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        'flex h-8 w-full items-center justify-between gap-2 rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)]/70 px-2.5',
        'text-[12px] text-[var(--foreground)] transition-[border-color,background-color] duration-150',
        'hover:border-[var(--border-strong)]',
        'data-[placeholder]:text-[var(--foreground-subtle)]',
        'focus-visible:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] focus-visible:outline-none',
        'focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_14%,transparent)]',
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon>
        <ChevronDown className="size-3.5 text-[var(--foreground-subtle)]" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({
  className,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position="popper"
        sideOffset={5}
        className={cn(
          'z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--elevation-3)]',
          'data-[state=open]:animate-[scale-in_120ms_ease-out]',
          className,
        )}
        {...props}
      >
        <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({
  className,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'relative flex cursor-pointer select-none items-center gap-2 rounded-[6px] py-[6px] pl-7 pr-2 text-[12px] text-[var(--foreground)] outline-none data-[highlighted]:bg-[var(--surface-3)] data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      <span className="absolute left-2 flex size-3.5 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check className="size-3 text-[var(--accent)]" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

export function SelectLabel({ children }: { children: React.ReactNode }) {
  return (
    <SelectPrimitive.Label className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-[var(--foreground-subtle)]">
      {children}
    </SelectPrimitive.Label>
  );
}

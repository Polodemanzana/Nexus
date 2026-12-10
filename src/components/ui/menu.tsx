import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;

export function MenuContent({
  className,
  children,
  align = 'end',
  sideOffset = 6,
}: {
  className?: string;
  children: React.ReactNode;
  align?: 'start' | 'center' | 'end';
  sideOffset?: number;
}) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'z-50 min-w-[184px] overflow-hidden rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface)] p-1',
          'shadow-[var(--elevation-3)] data-[state=open]:animate-[scale-in_120ms_ease-out]',
          className,
        )}
      >
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

export function MenuItem({
  className,
  icon: Icon,
  children,
  destructive,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenu.Item> & {
  icon?: React.ComponentType<{ className?: string }>;
  destructive?: boolean;
}) {
  return (
    <DropdownMenu.Item
      className={cn(
        'flex cursor-pointer select-none items-center gap-2 rounded-[6px] px-2 py-[6px] text-[12px] outline-none transition-colors',
        destructive
          ? 'text-[var(--danger)] data-[highlighted]:bg-[var(--danger-soft)]'
          : 'text-[var(--foreground)] data-[highlighted]:bg-[var(--surface-3)]',
        'data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      {Icon ? <Icon className="size-3.5 text-[var(--foreground-subtle)]" /> : null}
      {children}
    </DropdownMenu.Item>
  );
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="my-1 h-px bg-[var(--border)]" />;
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <DropdownMenu.Label className="px-2 pb-1 pt-1.5 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-[var(--foreground-subtle)]">
      {children}
    </DropdownMenu.Label>
  );
}

export function MenuCheckboxItem({
  checked,
  onCheckedChange,
  children,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu.CheckboxItem
      checked={checked}
      onCheckedChange={onCheckedChange}
      onSelect={(event) => event.preventDefault()}
      className="flex cursor-pointer select-none items-center gap-2 rounded-[6px] px-2 py-[6px] text-[12px] text-[var(--foreground)] outline-none data-[highlighted]:bg-[var(--surface-3)]"
    >
      <span className="flex size-3.5 items-center justify-center rounded-[3px] border border-[var(--border-strong)] data-[state=checked]:border-[var(--accent)] data-[state=checked]:bg-[var(--accent)] data-[state=checked]:text-[var(--accent-foreground)]">
        <DropdownMenu.ItemIndicator>
          <Check className="size-2.5" />
        </DropdownMenu.ItemIndicator>
      </span>
      {children}
    </DropdownMenu.CheckboxItem>
  );
}

import * as AlertDialog from '@radix-ui/react-alert-dialog';
import * as React from 'react';
import { Button } from './button';
import { cn } from '@/lib/utils';

/**
 * Confirmation dialog for destructive actions. The app never deletes data on a
 * single accidental click: every destructive path goes through this.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Eliminar',
  destructive = true,
  onConfirm,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  busy?: boolean;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px] data-[state=open]:animate-[fade-in_140ms_ease-out]" />
        <AlertDialog.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-[380px] -translate-x-1/2 -translate-y-1/2',
            'rounded-[14px] border border-[var(--border-strong)] bg-[var(--surface)] p-5 shadow-[var(--elevation-3)]',
            'data-[state=open]:animate-[scale-in_150ms_cubic-bezier(0.2,0.7,0.3,1)]',
          )}
        >
          <AlertDialog.Title className="text-[14px] font-semibold tracking-[-0.012em] text-[var(--foreground)]">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-2 text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
              {description}
            </div>
          </AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button variant="secondary" size="sm" disabled={busy}>
                Cancelar
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button
                variant={destructive ? 'danger' : 'default'}
                size="sm"
                disabled={busy}
                onClick={(event) => {
                  event.preventDefault();
                  onConfirm();
                }}
              >
                {confirmLabel}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

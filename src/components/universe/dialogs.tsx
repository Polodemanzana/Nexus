import * as React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { REGIONS } from '@/features/universe/regions';
import { cn } from '@/lib/utils';
import type { UniverseNodeKind } from '@/types';

export interface PickerOption {
  id: string;
  label: string;
  kind: UniverseNodeKind;
}

const KIND_LABEL: Record<UniverseNodeKind, string> = {
  note: 'nota',
  project: 'proyecto',
  resource: 'recurso',
  snippet: 'bóveda',
  concept: 'concepto',
  asset: 'ficha',
};

/** Small searchable picker used for manual note and concept links. */
export function PickerDialog({
  open,
  onOpenChange,
  title,
  hint,
  options,
  onPick,
  pending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  hint?: string;
  options: PickerOption[];
  onPick: (id: string) => void;
  pending?: boolean;
}) {
  const [term, setTerm] = React.useState('');
  React.useEffect(() => {
    if (open) setTerm('');
  }, [open]);

  const filtered = React.useMemo(() => {
    const clean = term.trim().toLowerCase();
    const list = clean
      ? options.filter((option) => option.label.toLowerCase().includes(clean))
      : options;
    return list.slice(0, 40);
  }, [options, term]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {hint ? <p className="text-[11.5px] text-[var(--foreground-muted)]">{hint}</p> : null}
        </DialogHeader>
        <div className="space-y-2 p-4">
          <Input
            autoFocus
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Buscar…"
            className="h-8 text-xs"
            aria-label="Buscar opciones"
          />
          <div className="max-h-72 space-y-0.5 overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="px-2 py-6 text-center text-[11.5px] text-[var(--foreground-subtle)]">
                Nada coincide.
              </p>
            ) : null}
            {filtered.map((option) => (
              <button
                key={option.id}
                type="button"
                disabled={pending}
                onClick={() => onPick(option.id)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--foreground)] disabled:opacity-50"
              >
                <span className="truncate">{option.label}</span>
                <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wide text-[var(--foreground-subtle)]">
                  {KIND_LABEL[option.kind]}
                </span>
              </button>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ConceptDialog({
  open,
  onOpenChange,
  initial,
  pending,
  error,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: { name: string; description: string; region: string } | null;
  pending?: boolean;
  error?: string | null;
  onSubmit: (input: { name: string; description: string; region: string }) => void;
}) {
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [region, setRegion] = React.useState('general');

  React.useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? '');
    setDescription(initial?.description ?? '');
    setRegion(initial?.region ?? 'general');
  }, [open, initial]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{initial ? 'Editar concepto' : 'Nuevo concepto'}</DialogTitle>
          <p className="text-[11.5px] text-[var(--foreground-muted)]">
            Un concepto es una idea o tema propio. Une notas sin cambiar su texto.
          </p>
        </DialogHeader>
        <form
          className="space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit({ name, description, region });
          }}
        >
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--foreground-muted)]">Nombre</span>
            <Input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Confianza cero"
              className="h-8 text-xs"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--foreground-muted)]">Descripción</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              placeholder="Qué significa este concepto en tus notas."
              className="w-full resize-none rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-2 text-xs text-[var(--foreground)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]/40"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--foreground-muted)]">Región</span>
            <div className="flex flex-wrap gap-1">
              {REGIONS.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setRegion(entry.id)}
                  className={cn(
                    'rounded-md border px-2 py-1 text-[10.5px] transition-colors',
                    region === entry.id
                      ? 'border-[var(--border-strong)] bg-[var(--surface-3)] text-[var(--foreground)]'
                      : 'border-[var(--border)] text-[var(--foreground-subtle)] hover:text-[var(--foreground)]',
                  )}
                >
                  <span className="mr-1 inline-block size-1.5 rounded-full align-middle" style={{ background: entry.color }} />
                  {entry.name}
                </button>
              ))}
            </div>
          </label>
          {error ? <p className="text-[11px] text-[var(--danger)]">{error}</p> : null}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={pending || !name.trim()}>
              {initial ? 'Guardar concepto' : 'Crear concepto'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

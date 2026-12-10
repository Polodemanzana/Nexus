import * as React from 'react';
import { Search } from 'lucide-react';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useNotes } from '@/hooks/useNotes';
import { truncate } from '@/lib/utils';

/** Reusable picker used to relate resources and vault entries to notes. */
export function LinkNoteDialog({
  open,
  onOpenChange,
  title = 'Vincular una nota',
  excluded = [],
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  excluded?: string[];
  onPick: (noteId: string, noteTitle: string) => void;
}) {
  const [term, setTerm] = React.useState('');
  const notes = useNotes({ search: term || null, limit: 15 });

  React.useEffect(() => {
    if (open) setTerm('');
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
            <Input
              autoFocus
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="Buscar notas…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <div className="max-h-64 space-y-0.5 overflow-y-auto">
            {(notes.data ?? [])
              .filter((note) => !excluded.includes(note.id))
              .map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onPick(note.id, note.title)}
                  className="block w-full rounded px-2 py-1.5 text-left hover:bg-[var(--surface-2)]"
                >
                  <span className="block truncate text-[12px] text-[var(--foreground)]">{note.title}</span>
                  <span className="block truncate text-[10px] text-[var(--foreground-subtle)]">
                    {truncate(note.content, 90) || 'Nota vacía'}
                  </span>
                </button>
              ))}
            {notes.isSuccess && (notes.data ?? []).length === 0 ? (
              <p className="px-2 py-3 text-[11px] text-[var(--foreground-subtle)]">Ninguna nota coincide.</p>
            ) : null}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

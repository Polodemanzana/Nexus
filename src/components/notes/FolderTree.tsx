import * as React from 'react';
import { ChevronRight, Folder, FolderOpen, FolderPlus, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { ConfirmDialog } from '@/components/ui/confirm';
import { useFolderMutations, useFolders } from '@/hooks/useLibrary';
import { cn } from '@/lib/utils';
import type { FolderNode } from '@/types';
import { toast } from 'sonner';

export function FolderTree({
  selected,
  onSelect,
  onCount,
}: {
  selected: string | null;
  onSelect: (id: string | null) => void;
  onCount?: (total: number) => void;
}) {
  const folders = useFolders();
  const { create, rename, remove } = useFolderMutations();
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [dialog, setDialog] = React.useState<
    | { mode: 'create'; parentId: string | null; name: string }
    | { mode: 'rename'; id: string; name: string }
    | null
  >(null);
  const [deleteTarget, setDeleteTarget] = React.useState<FolderNode | null>(null);

  const total = React.useMemo(
    () => (folders.data ?? []).reduce((sum, node) => sum + node.note_count + descendants(node).reduce((acc, child) => acc + child.note_count, 0), 0),
    [folders.data],
  );
  React.useEffect(() => onCount?.(total), [total, onCount]);

  const submitDialog = async () => {
    if (!dialog) return;
    const name = dialog.name.trim();
    if (!name) {
      toast.error('Pon un nombre a la carpeta.');
      return;
    }
    try {
      if (dialog.mode === 'create') {
        const id = await create.mutateAsync({ name, parentId: dialog.parentId });
        if (dialog.parentId) setExpanded((current) => ({ ...current, [dialog.parentId as string]: true }));
        onSelect(id);
      } else {
        await rename.mutateAsync({ id: dialog.id, name });
      }
      setDialog(null);
      toast.success(dialog.mode === 'create' ? `Carpeta «${name}» creada.` : 'Carpeta renombrada.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar la carpeta.');
    }
  };

  const renderNode = (node: FolderNode, depth: number) => {
    const isOpen = expanded[node.id] ?? depth < 1;
    const hasChildren = node.children.length > 0;
    const active = selected === node.id;
    return (
      <div key={node.id}>
        <div
          className={cn(
            'group flex items-center gap-1 rounded-md pr-1 text-[12px] transition-colors',
            active
              ? 'bg-[var(--surface-3)] text-[var(--foreground)]'
              : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]',
          )}
          style={{ paddingLeft: 4 + depth * 10 }}
        >
          <button
            type="button"
            onClick={() => setExpanded((current) => ({ ...current, [node.id]: !isOpen }))}
            className={cn('grid size-4 shrink-0 place-items-center rounded text-[var(--foreground-subtle)]', !hasChildren && 'opacity-0')}
            aria-label={isOpen ? 'Contraer carpeta' : 'Expandir carpeta'}
            tabIndex={hasChildren ? 0 : -1}
          >
            <ChevronRight className={cn('size-3 transition-transform', isOpen && 'rotate-90')} />
          </button>
          <button type="button" onClick={() => onSelect(node.id)} className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left">
            {isOpen && hasChildren ? (
              <FolderOpen className="size-3.5 shrink-0 text-[var(--foreground-subtle)]" />
            ) : (
              <Folder className="size-3.5 shrink-0 text-[var(--foreground-subtle)]" />
            )}
            <span className="truncate">{node.name}</span>
            {node.note_count > 0 ? (
              <span className="ml-auto shrink-0 pr-1 text-[10px] tabular-nums text-[var(--foreground-subtle)]">
                {node.note_count}
              </span>
            ) : null}
          </button>
          <Menu>
            <MenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                aria-label={`Acciones de ${node.name}`}
              >
                <MoreHorizontal className="size-3" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem icon={Plus} onSelect={() => setDialog({ mode: 'create', parentId: node.id, name: '' })}>
                Nueva subcarpeta
              </MenuItem>
              {!node.is_system ? (
                <MenuItem icon={Pencil} onSelect={() => setDialog({ mode: 'rename', id: node.id, name: node.name })}>
                  Renombrar
                </MenuItem>
              ) : null}
              <MenuSeparator />
              <MenuItem icon={Trash2} destructive onSelect={() => setDeleteTarget(node)} disabled={Boolean(node.is_system)}>
                Eliminar carpeta
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
        {isOpen && hasChildren ? node.children.map((child) => renderNode(child, depth + 1)) : null}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between px-1 pb-1">
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
          Carpetas
        </span>
        <button
          type="button"
          onClick={() => setDialog({ mode: 'create', parentId: null, name: '' })}
          className="grid size-5 place-items-center rounded text-[var(--foreground-subtle)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
          aria-label="Nueva carpeta"
        >
          <FolderPlus className="size-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-px overflow-y-auto">
        <button
          type="button"
          onClick={() => onSelect(null)}
          className={cn(
            'flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-[12px] transition-colors',
            selected === null
              ? 'bg-[var(--surface-3)] text-[var(--foreground)]'
              : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]',
          )}
        >
          <Folder className="size-3.5 text-[var(--foreground-subtle)]" />
          Todas las notas
        </button>
        {folders.isPending ? <p className="px-2 py-2 text-[11px] text-[var(--foreground-subtle)]">Cargando…</p> : null}
        {(folders.data ?? []).map((node) => renderNode(node, 0))}
      </div>

      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? undefined : setDialog(null))}>
        <DialogContent size="sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{dialog?.mode === 'rename' ? 'Renombrar carpeta' : 'Nueva carpeta'}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <Input
              autoFocus
              value={dialog?.name ?? ''}
              onChange={(event) =>
                setDialog((current) => (current ? { ...current, name: event.target.value } : current))
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submitDialog();
              }}
              placeholder="p. ej. Redes"
            />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => void submitDialog()} disabled={create.isPending || rename.isPending}>
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteTarget(null))}
        title={`¿Eliminar «${deleteTarget?.name ?? ''}»?`}
        description="La carpeta se elimina y sus notas pasan a Todas las notas. Las notas no se borran."
        confirmLabel="Eliminar carpeta"
        onConfirm={() => {
          if (!deleteTarget) return;
          remove.mutate(deleteTarget.id, {
            onSuccess: () => {
              if (selected === deleteTarget.id) onSelect(null);
              setDeleteTarget(null);
              toast.success('Carpeta eliminada.');
            },
            onError: (error) => toast.error(error.message),
          });
        }}
        busy={remove.isPending}
      />
    </div>
  );
}

function descendants(node: FolderNode): FolderNode[] {
  return node.children.flatMap((child) => [child, ...descendants(child)]);
}

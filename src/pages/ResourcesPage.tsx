import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { ExternalLink, Link2, MoreHorizontal, Plus, Search, SquareLibrary, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent } from '@/components/ui/card';
import { Input, Textarea, Field } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { ConfirmDialog } from '@/components/ui/confirm';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/common';
import { TagInput } from '@/components/TagInput';
import { LinkNoteDialog } from '@/components/LinkNoteDialog';
import { useResourceMutations, useResources } from '@/hooks/useVault';
import { cn, formatDate } from '@/lib/utils';
import type { ResourceSummary } from '@/types';
import { toast } from 'sonner';

const CATEGORIES = ['article', 'documentation', 'tutorial', 'video', 'pdf', 'reference', 'tool', 'other'];

const CATEGORY_LABELS: Record<string, string> = {
  article: 'Artículo',
  documentation: 'Documentación',
  tutorial: 'Tutorial',
  video: 'Vídeo',
  pdf: 'PDF',
  reference: 'Referencia',
  tool: 'Herramienta',
  other: 'Otros',
};

function categoryLabel(value: string): string {
  return CATEGORY_LABELS[value] ?? value;
}

interface Draft {
  id?: string;
  title: string;
  url: string;
  description: string;
  category: string;
  tags: string[];
}

const EMPTY: Draft = { title: '', url: '', description: '', category: 'article', tags: [] };

export function ResourcesPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = React.useState('');
  const [category, setCategory] = React.useState('all');
  const [draft, setDraft] = React.useState<Draft | null>(params.get('new') === '1' ? EMPTY : null);
  const [deleteTarget, setDeleteTarget] = React.useState<ResourceSummary | null>(null);
  const [linkTarget, setLinkTarget] = React.useState<ResourceSummary | null>(null);

  const resources = useResources({ category, search });
  const mutations = useResourceMutations();
  const focus = params.get('focus');

  const close = () => {
    setDraft(null);
    if (params.get('new')) {
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.url.trim()) {
      toast.error('La URL es obligatoria.');
      return;
    }
    try {
      if (draft.id) {
        await mutations.update.mutateAsync({
          id: draft.id,
          patch: {
            title: draft.title,
            url: draft.url,
            description: draft.description,
            category: draft.category,
            tags: draft.tags,
          },
        });
        toast.success('Recurso actualizado.');
      } else {
        await mutations.create.mutateAsync({
          title: draft.title.trim() || draft.url.trim(),
          url: draft.url,
          description: draft.description,
          category: draft.category,
          tags: draft.tags,
        });
        toast.success('Recurso guardado.');
      }
      close();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el recurso.');
    }
  };

  const list = resources.data ?? [];

  return (
    <div className="page space-y-5">
      <PageHeader
        eyebrow="Espacio de trabajo"
        title="Recursos"
        description="Enlaces, documentación y referencias. Guardados en local y legibles sin conexión."
        actions={
          <Button size="sm" onClick={() => setDraft(EMPTY)}>
            <Plus className="size-3.5" />
            Guardar un recurso
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar título, descripción o URL…"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="h-8 w-[148px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las categorías</SelectItem>
            {CATEGORIES.map((item) => (
              <SelectItem key={item} value={item}>
                {categoryLabel(item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {resources.isError ? <ErrorState error={resources.error} onRetry={() => void resources.refetch()} /> : null}
      {resources.isPending ? <LoadingRows rows={3} /> : null}

      {resources.isSuccess && list.length === 0 ? (
        <EmptyState
          icon={SquareLibrary}
          title="No hay recursos guardados"
          description="Guarda un artículo, un tutorial o un vídeo al que quieras volver. NEXUS detecta URL duplicadas."
          action={
            <Button size="sm" onClick={() => setDraft(EMPTY)}>
              <Plus className="size-3.5" />
              Guardar un recurso
            </Button>
          }
        />
      ) : null}

      <div className="grid gap-2">
        {list.map((resource) => (
          <Card
            key={resource.id}
            className={cn('group', focus === resource.id && 'border-[var(--accent)]/60')}
          >
            <CardContent className="flex flex-wrap items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <a
                    href={resource.url}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-[12.5px] font-medium text-[var(--foreground)] hover:underline"
                  >
                    {resource.title}
                  </a>
                  <ExternalLink className="size-3 shrink-0 text-[var(--foreground-subtle)]" />
                  <Badge variant="outline">{categoryLabel(resource.category)}</Badge>
                </div>
                <p className="mt-0.5 truncate font-mono text-[10.5px] text-[var(--foreground-subtle)]">{resource.url}</p>
                {resource.description ? (
                  <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
                    {resource.description}
                  </p>
                ) : null}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {resource.tags.map((tag) => (
                    <span key={tag} className="rounded-xs bg-[var(--surface-3)] px-1 py-px text-[10px] text-[var(--foreground-muted)]">
                      #{tag}
                    </span>
                  ))}
                  <span className="text-[10px] text-[var(--foreground-subtle)]">
                    guardado {formatDate(resource.created_at)}
                  </span>
                </div>
              </div>
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Acciones de ${resource.title}`}>
                    <MoreHorizontal className="size-3.5" />
                  </Button>
                </MenuTrigger>
                <MenuContent>
                  <MenuItem
                    onSelect={() =>
                      setDraft({
                        id: resource.id,
                        title: resource.title,
                        url: resource.url,
                        description: resource.description,
                        category: resource.category,
                        tags: resource.tags,
                      })
                    }
                  >
                    Editar
                  </MenuItem>
                  <MenuItem icon={Link2} onSelect={() => setLinkTarget(resource)}>
                    Vincular a una nota
                  </MenuItem>
                  <MenuItem
                    icon={ExternalLink}
                    onSelect={() => window.open(resource.url, '_blank', 'noopener,noreferrer')}
                  >
                    Abrir en el navegador
                  </MenuItem>
                  <MenuItem
                    icon={Trash2}
                    destructive
                    onSelect={() => setDeleteTarget(resource)}
                  >
                    Eliminar
                  </MenuItem>
                </MenuContent>
              </Menu>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={draft !== null} onOpenChange={(open) => (open ? undefined : close())}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{draft?.id ? 'Editar recurso' : 'Guardar un recurso'}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {draft ? (
              <>
                <Field label="URL" hint="http o https. Las URL duplicadas se rechazan.">
                  <Input
                    autoFocus
                    value={draft.url}
                    onChange={(event) => setDraft({ ...draft, url: event.target.value })}
                    placeholder="https://example.com/article"
                    inputMode="url"
                  />
                </Field>
                <Field label="Título">
                  <Input
                    value={draft.title}
                    onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                    placeholder="Opcional: se usa la URL si está vacío"
                  />
                </Field>
                <Field label="Descripción">
                  <Textarea
                    value={draft.description}
                    onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                    className="min-h-16"
                    placeholder="¿Por qué lo guardas? ¿Qué tiene de útil?"
                  />
                </Field>
                <Field label="Categoría">
                  <Select value={draft.category} onValueChange={(value) => setDraft({ ...draft, category: value })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map((item) => (
                        <SelectItem key={item} value={item}>
                          {categoryLabel(item)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Etiquetas">
                  <TagInput value={draft.tags} onChange={(tags) => setDraft({ ...draft, tags })} />
                </Field>
              </>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={close}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={mutations.create.isPending || mutations.update.isPending}>
              Guardar recurso
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LinkNoteDialog
        open={linkTarget !== null}
        onOpenChange={(open) => (open ? undefined : setLinkTarget(null))}
        title="Vincular este recurso a una nota"
        onPick={(noteId) => {
          if (!linkTarget) return;
          mutations.linkNote.mutate(
            { resourceId: linkTarget.id, noteId },
            {
              onSuccess: () => {
                toast.success('Recurso vinculado a la nota.');
                setLinkTarget(null);
              },
              onError: (error) => toast.error(error.message),
            },
          );
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteTarget(null))}
        title="¿Eliminar este recurso?"
        description={`«${deleteTarget?.title ?? ''}» se elimina de la biblioteca.`}
        onConfirm={() =>
          deleteTarget &&
          mutations.remove.mutate(deleteTarget.id, {
            onSuccess: () => {
              toast.success('Recurso eliminado.');
              setDeleteTarget(null);
            },
            onError: (error) => toast.error(error.message),
          })
        }
      />
    </div>
  );
}

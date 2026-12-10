import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Boxes, Copy, FilePlus2, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Textarea, Field } from '@/components/ui/input';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { ConfirmDialog } from '@/components/ui/confirm';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/common';
import { useTemplateMutations, useTemplates } from '@/hooks/useLibrary';
import { useNoteMutations } from '@/hooks/useNotes';
import { truncate } from '@/lib/utils';
import type { Template } from '@/types';
import { toast } from 'sonner';

interface Draft {
  id?: string;
  name: string;
  description: string;
  content: string;
}

const EMPTY: Draft = { name: '', description: '', content: '# {{title}}\n\n' };

export function TemplatesPage() {
  const templates = useTemplates();
  const mutations = useTemplateMutations();
  const createNote = useNoteMutations().create;
  const navigate = useNavigate();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Template | null>(null);

  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      toast.error('Pon un nombre a la plantilla.');
      return;
    }
    try {
      if (draft.id) {
        await mutations.update.mutateAsync({
          id: draft.id,
          patch: { name: draft.name, description: draft.description, content: draft.content },
        });
        toast.success('Plantilla actualizada.');
      } else {
        await mutations.create.mutateAsync(draft);
        toast.success('Plantilla creada.');
      }
      setDraft(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar la plantilla.');
    }
  };

  const useTemplate = (template: Template) => {
    createNote.mutate(
      {
        title: 'Nota sin título',
        content: template.content.replaceAll('{{title}}', 'Nota sin título'),
      },
      {
        onSuccess: (id) => navigate(`/notes/${id}`),
        onError: (error) => toast.error(error.message),
      },
    );
  };

  return (
    <div className="page space-y-5">
      <PageHeader
        eyebrow="Biblioteca"
        title="Plantillas"
        description="Estructuras reutilizables para notas. {{title}} se sustituye por el título de la nota."
        actions={
          <Button size="sm" onClick={() => setDraft(EMPTY)}>
            <Plus className="size-3.5" />
            Nueva plantilla
          </Button>
        }
      />

      {templates.isError ? <ErrorState error={templates.error} onRetry={() => void templates.refetch()} /> : null}
      {templates.isPending ? <LoadingRows rows={3} /> : null}

      {templates.isSuccess && (templates.data ?? []).length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No hay plantillas"
          description="Crea una plantilla una vez y empieza cada nota con la estructura correcta."
          action={
            <Button size="sm" onClick={() => setDraft(EMPTY)}>
              <Plus className="size-3.5" /> Nueva plantilla
            </Button>
          }
        />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(templates.data ?? []).map((template) => (
          <Card key={template.id} className="flex flex-col">
            <CardContent className="flex flex-1 flex-col gap-2 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-[13px] font-medium text-[var(--foreground)]">{template.name}</h3>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--foreground-muted)]">
                    {template.description}
                  </p>
                </div>
                <Menu>
                  <MenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Acciones de ${template.name}`}>
                      <MoreHorizontal className="size-3.5" />
                    </Button>
                  </MenuTrigger>
                  <MenuContent>
                    <MenuItem
                      icon={Pencil}
                      onSelect={() =>
                        setDraft({
                          id: template.id,
                          name: template.name,
                          description: template.description,
                          content: template.content,
                        })
                      }
                    >
                      Editar
                    </MenuItem>
                    <MenuItem
                      icon={Copy}
                      onSelect={() =>
                        mutations.duplicate.mutate(template.id, {
                          onSuccess: () => toast.success('Plantilla duplicada.'),
                          onError: (error) => toast.error(error.message),
                        })
                      }
                    >
                      Duplicar
                    </MenuItem>
                    <MenuItem icon={Trash2} destructive onSelect={() => setDeleteTarget(template)}>
                      Eliminar
                    </MenuItem>
                  </MenuContent>
                </Menu>
              </div>

              <pre className="line-clamp-5 flex-1 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface-2)] p-2 font-mono text-[10.5px] leading-relaxed text-[var(--foreground-muted)]">
                {truncate(template.content, 320)}
              </pre>

              <div className="flex items-center justify-between">
                <span className="text-[10px] text-[var(--foreground-subtle)]">
                  {template.is_system ? 'Integrada' : 'Personalizada'}
                </span>
                <Button variant="secondary" size="sm" className="h-7 text-[11px]" onClick={() => useTemplate(template)}>
                  <FilePlus2 className="size-3" />
                  Usar plantilla
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={draft !== null} onOpenChange={(open) => (open ? undefined : setDraft(null))}>
        <DialogContent size="lg" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{draft?.id ? 'Editar plantilla' : 'Nueva plantilla'}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {draft ? (
              <>
                <Field label="Nombre">
                  <Input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                </Field>
                <Field label="Descripción">
                  <Input
                    value={draft.description}
                    onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                  />
                </Field>
                <Field label="Contenido" hint="Markdown. Usa {{title}} donde deba ir el título de la nota.">
                  <Textarea
                    value={draft.content}
                    onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                    className="min-h-72 font-mono text-[12px]"
                    spellCheck={false}
                  />
                </Field>
              </>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => void save()}>
              Guardar plantilla
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteTarget(null))}
        title={`¿Eliminar «${deleteTarget?.name ?? ''}»?`}
        description="La plantilla se elimina. Las notas creadas a partir de ella no se ven afectadas."
        onConfirm={() =>
          deleteTarget &&
          mutations.remove.mutate(deleteTarget.id, {
            onSuccess: () => {
              toast.success('Plantilla eliminada.');
              setDeleteTarget(null);
            },
            onError: (error) => toast.error(error.message),
          })
        }
      />
    </div>
  );
}

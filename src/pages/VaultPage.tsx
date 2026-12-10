import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Copy, Link2, MoreHorizontal, Plus, Search, Terminal, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, Kbd } from '@/components/ui/card';
import { Input, Textarea, Field } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { ConfirmDialog } from '@/components/ui/confirm';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/common';
import { TagInput } from '@/components/TagInput';
import { LinkNoteDialog } from '@/components/LinkNoteDialog';
import { repos } from '@/services/repos';
import { useQueryClient } from '@tanstack/react-query';
import { useSnippetMutations, useSnippets } from '@/hooks/useVault';
import { SNIPPET_CATEGORIES, SNIPPET_KINDS, snippetCategoryLabel, snippetKindLabel } from '@/data/repos/snippets';
import { cn, formatDate } from '@/lib/utils';
import type { SnippetSummary } from '@/types';
import { toast } from 'sonner';

const LANGUAGES = ['bash', 'powershell', 'yaml', 'json', 'sql', 'python', 'javascript', 'typescript', 'dockerfile', 'ini', 'text'];

interface Draft {
  id?: string;
  name: string;
  description: string;
  language: string;
  category: string;
  kind: string;
  code: string;
  tags: string[];
}

const EMPTY: Draft = {
  name: '',
  description: '',
  language: 'bash',
  category: 'linux',
  kind: 'snippet',
  code: '',
  tags: [],
};

export function VaultPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = React.useState('');
  const [category, setCategory] = React.useState('all');
  const [language, setLanguage] = React.useState('all');
  const [kind, setKind] = React.useState('all');
  const [draft, setDraft] = React.useState<Draft | null>(params.get('new') === '1' ? EMPTY : null);
  const [deleteTarget, setDeleteTarget] = React.useState<SnippetSummary | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [linkTarget, setLinkTarget] = React.useState<SnippetSummary | null>(null);
  const queryClient = useQueryClient();

  const snippets = useSnippets({ category, language, kind, search });
  const mutations = useSnippetMutations();
  const focus = params.get('focus');

  const closeDialog = () => {
    setDraft(null);
    if (params.get('new')) {
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      toast.error('Pon un nombre a la entrada.');
      return;
    }
    try {
      if (draft.id) {
        await mutations.update.mutateAsync({
          id: draft.id,
          patch: {
            name: draft.name,
            description: draft.description,
            language: draft.language,
            category: draft.category,
            kind: draft.kind,
            code: draft.code,
            tags: draft.tags,
          },
        });
        toast.success('Guardado.');
      } else {
        await mutations.create.mutateAsync(draft);
        toast.success('Añadido a la Bóveda técnica.');
      }
      closeDialog();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar la entrada.');
    }
  };

  const list = snippets.data ?? [];
  const focused = focus ? list.find((item) => item.id === focus) : undefined;

  return (
    <div className="page space-y-5">
      <PageHeader
        eyebrow="Espacio de trabajo"
        title="Bóveda técnica"
        description="Comandos, scripts, configuración y procedimientos. Cada entrada se puede buscar y copiar."
        actions={
          <Button size="sm" onClick={() => setDraft(EMPTY)}>
            <Plus className="size-3.5" />
            Nueva entrada
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar nombre, código o descripción…"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="h-8 w-[148px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las categorías</SelectItem>
            {SNIPPET_CATEGORIES.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={language} onValueChange={setLanguage}>
          <SelectTrigger className="h-8 w-[132px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los lenguajes</SelectItem>
            {LANGUAGES.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={kind} onValueChange={setKind}>
          <SelectTrigger className="h-8 w-[132px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los tipos</SelectItem>
                                    {SNIPPET_KINDS.map((item) => (
                          <SelectItem key={item} value={item}>
                            {snippetKindLabel(item)}
                          </SelectItem>
                        ))}
          </SelectContent>
        </Select>
      </div>

      {snippets.isError ? <ErrorState error={snippets.error} onRetry={() => void snippets.refetch()} /> : null}
      {snippets.isPending ? <LoadingRows rows={4} /> : null}

      {snippets.isSuccess && list.length === 0 ? (
        <EmptyState
          icon={Terminal}
          title="La bóveda está vacía"
          description="Guarda un comando que siempre olvidas, un script que reutilizas o una solución que te costó horas encontrar."
          action={
            <Button size="sm" onClick={() => setDraft(EMPTY)}>
              <Plus className="size-3.5" />
              Añadir la primera entrada
            </Button>
          }
        />
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {list.map((snippet) => (
          <Card
            key={snippet.id}
            className={cn('overflow-hidden', focused?.id === snippet.id && 'border-[var(--accent)]/60')}
          >
            <CardContent className="space-y-2 p-3">
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() =>
                    setDraft({
                      id: snippet.id,
                      name: snippet.name,
                      description: snippet.description,
                      language: snippet.language,
                      category: snippet.category,
                      kind: snippet.kind,
                      code: snippet.code,
                      tags: snippet.tags,
                    })
                  }
                >
                  <span className="block truncate text-[13px] font-medium text-[var(--foreground)]">{snippet.name}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-[var(--foreground-muted)]">
                    {snippet.description || 'Sin descripción'}
                  </span>
                </button>
                <Badge variant="accent">{snippetCategoryLabel(snippet.category)}</Badge>
                <Menu>
                  <MenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Acciones de ${snippet.name}`}>
                      <MoreHorizontal className="size-3.5" />
                    </Button>
                  </MenuTrigger>
                  <MenuContent>
                    <MenuItem
                      icon={Terminal}
                      onSelect={() =>
                        setDraft({
                          id: snippet.id,
                          name: snippet.name,
                          description: snippet.description,
                          language: snippet.language,
                          category: snippet.category,
                          kind: snippet.kind,
                          code: snippet.code,
                          tags: snippet.tags,
                        })
                      }
                    >
                      Editar
                    </MenuItem>
                    <MenuItem icon={Copy} onSelect={() => void navigator.clipboard.writeText(snippet.code)}>
                      Copiar código
                    </MenuItem>
                    <MenuItem icon={Link2} onSelect={() => setLinkTarget(snippet)}>
                      Vincular a una nota
                    </MenuItem>
                    <MenuItem icon={Trash2} destructive onSelect={() => setDeleteTarget(snippet)}>
                      Eliminar
                    </MenuItem>
                  </MenuContent>
                </Menu>
              </div>

              {snippet.code ? (
                <div className="group relative overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface-2)]">
                  <div className="flex items-center justify-between border-b border-[var(--border)] px-2 py-1">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--foreground-subtle)]">
                      {snippet.language}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void navigator.clipboard.writeText(snippet.code).then(() => {
                          setCopied(snippet.id);
                          toast.success('Código copiado.');
                          setTimeout(() => setCopied(null), 1200);
                        })
                      }
                      className="flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-[var(--foreground-muted)] hover:bg-[var(--surface-3)] hover:text-[var(--foreground)]"
                    >
                      {copied === snippet.id ? <Check className="size-2.5" /> : <Copy className="size-2.5" />}
                      {copied === snippet.id ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <pre className="max-h-44 overflow-auto p-2.5 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
                    <code>{snippet.code.length > 1200 ? `${snippet.code.slice(0, 1200)}…` : snippet.code}</code>
                  </pre>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-1.5">
                {snippet.tags.map((tag) => (
                  <span key={tag} className="rounded-xs bg-[var(--surface-3)] px-1 py-px text-[10px] text-[var(--foreground-muted)]">
                    #{tag}
                  </span>
                ))}
                <span className="ml-auto text-[10px] text-[var(--foreground-subtle)]">{formatDate(snippet.updated_at)}</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={draft !== null} onOpenChange={(open) => (open ? undefined : closeDialog())}>
        <DialogContent size="lg" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{draft?.id ? 'Editar entrada' : 'Nueva entrada de la bóveda'}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {draft ? (
              <>
                <Field label="Nombre">
                  <Input
                    autoFocus
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    placeholder="p. ej. Reiniciar una unidad systemd que ha fallado"
                  />
                </Field>
                <Field label="Descripción">
                  <Textarea
                    value={draft.description}
                    onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                    placeholder="Cuándo usarlo, qué hace y a qué hay que prestar atención."
                    className="min-h-16"
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Categoría">
                    <Select value={draft.category} onValueChange={(value) => setDraft({ ...draft, category: value })}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SNIPPET_CATEGORIES.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Lenguaje">
                    <Select value={draft.language} onValueChange={(value) => setDraft({ ...draft, language: value })}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LANGUAGES.map((item) => (
                          <SelectItem key={item} value={item}>
                            {item}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Tipo">
                    <Select value={draft.kind} onValueChange={(value) => setDraft({ ...draft, kind: value })}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SNIPPET_KINDS.map((item) => (
                          <SelectItem key={item} value={item}>
                            {snippetKindLabel(item)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                <Field label="Código" hint="Ctrl+Intro guarda. El código se almacena tal cual.">
                  <Textarea
                    value={draft.code}
                    onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                    onKeyDown={(event) => {
                      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') void save();
                    }}
                    placeholder={'# command\nsudo systemctl restart nginx'}
                    className="min-h-40 font-mono text-[12px]"
                    spellCheck={false}
                  />
                </Field>
                <Field label="Etiquetas">
                  <TagInput value={draft.tags} onChange={(tags) => setDraft({ ...draft, tags })} />
                </Field>
              </>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <span className="mr-auto text-[10px] text-[var(--foreground-subtle)]">
              <Kbd>Ctrl</Kbd> + <Kbd>Intro</Kbd> para guardar
            </span>
            <Button variant="ghost" size="sm" onClick={closeDialog}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={mutations.create.isPending || mutations.update.isPending}>
              Guardar entrada
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LinkNoteDialog
        open={linkTarget !== null}
        onOpenChange={(open) => (open ? undefined : setLinkTarget(null))}
        title="Vincular esta entrada a una nota"
        onPick={(noteId) => {
          if (!linkTarget) return;
          void repos()
            .snippets.linkNote(linkTarget.id, noteId)
            .then(async () => {
              await queryClient.invalidateQueries({ queryKey: ['snippets'] });
              toast.success('Entrada vinculada a la nota.');
              setLinkTarget(null);
            })
            .catch((error: Error) => toast.error(error.message));
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteTarget(null))}
        title={`¿Eliminar «${deleteTarget?.name ?? ''}»?`}
        description="La entrada se elimina de la bóveda. Esto no se puede deshacer."
        onConfirm={() =>
          deleteTarget &&
          mutations.remove.mutate(deleteTarget.id, {
            onSuccess: () => {
              toast.success('Entrada eliminada.');
              setDeleteTarget(null);
            },
            onError: (error) => toast.error(error.message),
          })
        }
      />
    </div>
  );
}

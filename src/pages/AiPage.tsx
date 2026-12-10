import * as React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Copy,
  Database,
  Loader2,
  MessageSquarePlus,
  Send,
  Settings2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Spinner } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MarkdownView } from '@/components/MarkdownView';
import { EmptyState } from '@/components/common';
import { useWikiNavigation } from '@/hooks/useWikiNavigation';
import { useAiChat, useAiIndexMutation, useAiInsight, useAiStatus, useConversations, useMessages } from '@/hooks/useAi';
import { repos } from '@/services/repos';
import { cn, modifierKey, relativeTime } from '@/lib/utils';
import type { AiSource } from '@/types';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/services/repos';

const SUGGESTIONS = [
  '¿Qué dicen mis notas sobre redes con Docker?',
  'Resume todo lo que sé sobre Nginx.',
  '¿Qué notas mencionan copias de seguridad y cómo funcionan?',
  'Explica los comandos de mi bóveda para systemd.',
];

export function AiPage() {
  const status = useAiStatus();
  const conversations = useConversations();
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const messages = useMessages(activeId);
  const chat = useAiChat();
  const insight = useAiInsight();
  const index = useAiIndexMutation();
  const openWiki = useWikiNavigation();
  const [input, setInput] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [duplicates, setDuplicates] = React.useState<
    { a: string; b: string; titleA: string; titleB: string; score: number }[] | null
  >(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.data, chat.isPending]);

  const send = async (question: string) => {
    const text = question.trim();
    if (!text || chat.isPending) return;
    setError(null);
    setInput('');
    try {
      const result = await chat.mutateAsync({ question: text, conversationId: activeId ?? undefined });
      setActiveId(result.conversationId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.aiMessages(result.conversationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.aiConversations });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'La solicitud de IA falló.');
      if (activeId) await queryClient.invalidateQueries({ queryKey: queryKeys.aiMessages(activeId) });
    }
  };

  const providerLabel =
    status.data?.provider === 'ollama'
      ? 'Ollama'
      : status.data?.provider === 'openai-compatible'
        ? 'API externa'
        : 'sin proveedor';

  const aiOn = Boolean(status.data?.enabled && status.data?.provider !== 'none');

  return (
    <div className="flex h-full min-h-0">
      <aside className="hidden w-[236px] shrink-0 flex-col border-r border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-2)_22%,transparent)] md:flex">
        <div className="flex h-[52px] items-center justify-between border-b border-[var(--border)] px-3.5">
          <span className="section-label">Conversaciones</span>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              setActiveId(null);
              setError(null);
              setInput('');
            }}
            aria-label="Nueva conversación"
          >
            <MessageSquarePlus className="size-3.5" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5">
          {(conversations.data ?? []).map((conversation) => (
            <div
              key={conversation.id}
              className={cn(
                'group flex items-center gap-1 rounded-md px-2 py-1.5 transition-colors',
                activeId === conversation.id ? 'bg-[var(--surface-3)]' : 'hover:bg-[var(--surface-2)]',
              )}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveId(conversation.id);
                  setError(null);
                }}
                className="min-w-0 flex-1 text-left"
              >
                <span className="block truncate text-[11.5px] text-[var(--foreground)]">{conversation.title}</span>
                <span className="block text-[10px] text-[var(--foreground-subtle)]">
                  {relativeTime(conversation.updated_at)}
                </span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await repos().ai.removeConversation(conversation.id);
                    if (activeId === conversation.id) setActiveId(null);
                    void queryClient.invalidateQueries({ queryKey: queryKeys.aiConversations });
                  } catch (cause) {
                    toast.error(cause instanceof Error ? cause.message : 'No se pudo eliminar.');
                  }
                }}
                className="opacity-0 text-[var(--foreground-subtle)] hover:text-[var(--danger)] group-hover:opacity-100"
                aria-label="Eliminar conversación"
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          ))}
          {conversations.isSuccess && conversations.data.length === 0 ? (
            <p className="px-2 py-3 text-[11px] text-[var(--foreground-subtle)]">
              Aún no hay conversaciones. Haz una pregunta para empezar una.
            </p>
          ) : null}
        </div>
        <div className="space-y-1 border-t border-[var(--border)] p-2">
          <Button
            variant="secondary"
            size="sm"
            className="w-full justify-start text-[11px]"
            onClick={() =>
              index.mutate(undefined, {
                onSuccess: (result) =>
                  toast.success(`Indexadas ${result.notes} notas (${result.chunks} fragmentos, ${result.model}).`),
                onError: (cause) => toast.error(cause.message),
              })
            }
            disabled={index.isPending}
          >
            {index.isPending ? <Spinner className="size-3" /> : <Database className="size-3.5" />}
            Reindexar biblioteca
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-[11px]"
            onClick={() =>
              insight.mutate(
                { mode: 'duplicates' },
                {
                  onSuccess: (result) => {
                    setDuplicates((result.pairs as typeof duplicates) ?? []);
                    if (!(result.pairs as unknown[])?.length) {
                      toast.message(String(result.note ?? 'No se encontraron notas casi duplicadas.'));
                    }
                  },
                  onError: (cause) => toast.error(cause.message),
                },
              )
            }
            disabled={insight.isPending}
          >
            <Copy className="size-3.5" />
            Buscar duplicados
          </Button>
          <Link
            to="/settings"
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] text-[var(--foreground-subtle)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
          >
            <Settings2 className="size-3" />
            Ajustes de IA
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="chrome flex h-[52px] flex-wrap items-center gap-2 border-b border-[var(--border)] px-5">
          <div className="flex items-center gap-2">
            <span className="grid size-[26px] place-items-center rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)]">
              <Bot className="size-3.5 text-[var(--accent)]" />
            </span>
            <span className="text-[13px] font-semibold tracking-[-0.01em]">NEXUS IA</span>
          </div>
          <Badge variant={aiOn ? 'accent' : 'outline'}>
            {aiOn ? `${providerLabel} · ${status.data?.chatModel}` : 'Solo recuperación'}
          </Badge>
          {status.data && status.data.indexedNotes > 0 ? (
            <span className="text-[10.5px] text-[var(--foreground-subtle)]">
              {status.data.indexedNotes} notas · {status.data.indexedChunks} fragmentos indexados
            </span>
          ) : (
            <span className="text-[10.5px] text-[var(--warning)]">Biblioteca aún sin indexar</span>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-7 text-[11px]"
            onClick={() => {
              setActiveId(null);
              setError(null);
            }}
          >
            <MessageSquarePlus className="size-3" />
            Nuevo chat
          </Button>
        </div>

        {!aiOn ? (
          <div className="flex items-start gap-2 border-b border-[var(--border)] bg-[var(--surface-2)]/60 px-4 py-2">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-[var(--warning)]" />
            <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
              NEXUS IA no está generando respuestas. La recuperación sigue funcionando y muestra los fragmentos más relevantes.{' '}
              <Link to="/settings" className="text-[var(--accent)] hover:underline">
                Configura un proveedor
              </Link>{' '}
              (Ollama en local o una API). El texto de las notas nunca sale de este equipo sin tu permiso.
            </p>
          </div>
        ) : status.data?.providerReachable === false ? (
          <div className="flex items-start gap-2 border-b border-[var(--border)] bg-[var(--surface-2)]/60 px-4 py-2">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-[var(--warning)]" />
            <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
              El proveedor en <span className="font-mono">{status.data.baseUrl}</span> no respondió. Comprueba que
              el servicio esté en marcha y prueba la conexión en Configuración.
            </p>
          </div>
        ) : null}

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {!activeId && !chat.isPending ? (
            <div className="mx-auto max-w-2xl space-y-6 pt-10">
              <div className="space-y-2 text-center">
                <span className="mx-auto grid size-11 place-items-center rounded-[11px] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elevation-1)]">
                  <Sparkles className="size-[18px] text-[var(--accent)]" />
                </span>
                <h1 className="page-title">Pregunta a tus propias notas</h1>
                <p className="mx-auto max-w-[48ch] text-[12px] leading-relaxed text-[var(--foreground-muted)]">
                  Las respuestas usan solo los fragmentos recuperados de tu biblioteca. Cada respuesta indica sus
                  fuentes y, si las notas no contienen la respuesta, NEXUS lo dice.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void send(suggestion)}
                    className="group flex items-center gap-2 rounded-[9px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface)_60%,transparent)] px-3 py-2.5 text-left text-[11.5px] leading-snug text-[var(--foreground-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
                  >
                    <Sparkles className="size-3 shrink-0 text-[var(--foreground-subtle)] transition-colors group-hover:text-[var(--accent)]" />
                    {suggestion}
                  </button>
                ))}
              </div>
              {status.data && status.data.indexedChunks === 0 ? (
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[11px] text-[var(--foreground-muted)]">
                  La biblioteca aún no tiene fragmentos.{' '}
                  <button
                    type="button"
                    className="font-medium text-[var(--accent)] hover:underline"
                    onClick={() =>
                      index.mutate(undefined, {
                        onSuccess: (result) => toast.success(`Indexados ${result.chunks} fragmentos.`),
                        onError: (cause) => toast.error(cause.message),
                      })
                    }
                  >
                    Indexar ahora
                  </button>
                  .
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="mx-auto max-w-3xl space-y-4">
            {(messages.data ?? []).map((message) => (
              <div key={message.id} className={cn('space-y-1.5', message.role === 'user' && 'flex flex-col items-end')}>
                <div
                  className={cn(
                    'max-w-full rounded-[10px] px-3.5 py-2.5',
                    message.role === 'user'
                      ? 'border border-[var(--border-strong)] bg-[var(--surface-3)] text-[var(--foreground)]'
                      : 'border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elevation-1)]',
                  )}
                >
                  {message.role === 'assistant' ? (
                    <MarkdownView content={message.content} onOpenNote={(title) => void openWiki(title)} />
                  ) : (
                    <p className="whitespace-pre-wrap text-[12.5px]">{message.content}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--foreground-subtle)]">
                  <span>{relativeTime(message.created_at)}</span>
                  {message.model && message.model !== 'none' ? <span>· {message.model}</span> : null}
                  {message.role === 'assistant' && message.sources.length > 0 ? (
                    <>
                      <span>· {message.sources.length} fuentes</span>
                      <div className="flex flex-wrap gap-1">
                        {message.sources.map((source, index) => (
                          <SourceChip
                            key={source.id}
                            source={source}
                            index={index + 1}
                            onOpen={() => void openWiki(source.title)}
                          />
                        ))}
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
            ))}

            {chat.isPending ? (
              <div className="flex items-center gap-2 text-[11.5px] text-[var(--foreground-muted)]">
                <Loader2 className="size-3.5 animate-spin" />
                Buscando en tus notas y consultando al modelo…
              </div>
            ) : null}

            {error ? (
              <div className="rounded-md border border-[var(--danger)]/40 bg-[var(--danger-soft)]/40 px-3 py-2 text-[11.5px] text-[var(--foreground)]">
                <p className="font-medium text-[var(--danger)]">La solicitud falló</p>
                <p className="mt-0.5 leading-relaxed text-[var(--foreground-muted)]">{error}</p>
              </div>
            ) : null}
          </div>
        </div>

        <div className="border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-2)_30%,transparent)] px-4 py-3">
          <div className="mx-auto flex max-w-3xl items-end gap-2">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void send(input);
                }
              }}
              placeholder="Pregunta sobre tus notas…"
              rows={2}
              className="min-h-11 flex-1 resize-none rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[var(--foreground)] placeholder:text-[var(--foreground-subtle)] transition-[border-color,box-shadow] hover:border-[var(--border-strong)] focus:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] focus:outline-none focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_12%,transparent)]"
            />
            <Button size="md" onClick={() => void send(input)} disabled={!input.trim() || chat.isPending}>
              {chat.isPending ? <Spinner className="size-3.5" /> : <Send className="size-3.5" />}
              Preguntar
            </Button>
          </div>
          <p className="mx-auto mt-1.5 max-w-3xl text-[10px] text-[var(--foreground-subtle)]">
            Intro envía · Mayús+Intro añade una línea · {modifierKey()}+K busca en la biblioteca
          </p>
        </div>
      </div>

      <Dialog open={duplicates !== null} onOpenChange={(open) => (open ? undefined : setDuplicates(null))}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Posibles notas duplicadas</DialogTitle>
            <p className="text-[11px] text-[var(--foreground-muted)]">
              Basado en una similitud de embeddings de 0,86 o superior. Revísalas antes de eliminar nada.
            </p>
          </DialogHeader>
          <DialogBody className="space-y-1.5">
            {duplicates?.length === 0 ? (
              <EmptyState
                icon={Copy}
                title="No se encontraron casi duplicados"
                description="O la biblioteca está limpia, o primero necesita un índice."
              />
            ) : (
              duplicates?.map((pair) => (
                <div key={`${pair.a}-${pair.b}`} className="rounded-md border border-[var(--border)] px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-left text-[12px] text-[var(--foreground)] hover:underline"
                      onClick={() => void openWiki(pair.titleA)}
                    >
                      {pair.titleA}
                    </button>
                    <Badge variant="warning">{pair.score.toFixed(2)}</Badge>
                  </div>
                  <button
                    type="button"
                    className="mt-0.5 block w-full truncate text-left text-[11.5px] text-[var(--foreground-muted)] hover:underline"
                    onClick={() => void openWiki(pair.titleB)}
                  >
                    {pair.titleB}
                  </button>
                </div>
              ))
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SourceChip({ source, index, onOpen }: { source: AiSource; index: number; onOpen: () => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        onDoubleClick={onOpen}
        className="rounded-xs border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--foreground-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
        title="Haz clic para ver una vista previa; doble clic para abrir la nota"
      >
        [{index}] {source.title}
      </button>
      {open ? (
        <div className="absolute bottom-full right-0 z-20 mb-1 w-64 rounded-md border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl">
          <p className="mb-1 text-[10.5px] font-medium text-[var(--foreground)]">{source.title}</p>
          <p className="line-clamp-6 text-[10.5px] leading-relaxed text-[var(--foreground-muted)]">{source.excerpt}</p>
          <button
            type="button"
            onClick={onOpen}
            className="mt-1.5 text-[10.5px] font-medium text-[var(--accent)] hover:underline"
          >
            Abrir nota
          </button>
        </div>
      ) : null}
    </div>
  );
}

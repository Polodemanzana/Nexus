import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/card';
import { MarkdownView } from '@/components/MarkdownView';
import { useWikiNavigation } from '@/hooks/useWikiNavigation';
import { COMPANION_PERSONALITY_LABELS } from '@/data/repos/companion';
import { cn, relativeTime } from '@/lib/utils';
import type { CompanionIntent, CompanionMessage } from '@/types';
import { CompanionAvatar } from './CompanionAvatar';
import { useCompanion } from './CompanionContext';

const QUICK_ACTIONS: { label: string; intent: CompanionIntent }[] = [
  { label: 'Sincronización', intent: 'sync' },
  { label: 'Documentación pendiente', intent: 'pending' },
  { label: 'Proyectos', intent: 'projects' },
  { label: 'Proponer relaciones', intent: 'relations' },
  { label: 'Ayuda aquí', intent: 'section' },
];

/**
 * The companion lives in a discreet floating button, available on every screen.
 * It opens a panel with the conversation, citations and quick actions. The dock
 * never blocks the page: it is a panel, not a modal.
 */
export function CompanionDock() {
  const { config, messages, open, setOpen, send, isSending, error, requiresConfirmation, mode } = useCompanion();
  const [input, setInput] = React.useState('');
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const openWiki = useWikiNavigation();

  const name = config?.name ?? 'Ordis';
  const avatar = config?.avatar ?? 'orbe';

  React.useEffect(() => {
    if (!open) return;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [open, messages.length, isSending]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const submit = async (question: string, intent: CompanionIntent = 'chat') => {
    const text = question.trim();
    if (!text || isSending) return;
    setInput('');
    await send({ question: text, intent });
  };

  const runIntent = async (intent: CompanionIntent) => {
    if (isSending) return;
    await send({ intent, ...(intent === 'relations' ? { confirm: false } : {}) });
  };

  const confirmRelations = async () => {
    if (isSending) return;
    await send({ intent: 'relations', confirm: true });
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--accent)_38%,var(--border))] bg-[color-mix(in_srgb,var(--surface)_92%,transparent)] py-1.5 pl-1.5 pr-3 shadow-[var(--elevation-2)] backdrop-blur transition-[border-color,transform] hover:-translate-y-0.5 hover:border-[var(--accent)]"
        aria-label={`Abrir a ${name}`}
        title={`${name} · ${config ? COMPANION_PERSONALITY_LABELS[config.personality] : 'compañero'}`}
      >
        <CompanionAvatar avatar={avatar} size={30} animated={config?.animations ?? true} state="idle" />
        <span className="text-[11px] font-medium text-[var(--foreground-muted)] transition-colors group-hover:text-[var(--foreground)]">
          {name}
        </span>
        <span className="size-1.5 rounded-full bg-[var(--success)] motion-pulse" aria-hidden="true" />
      </button>
    );
  }

  return (
    <aside
      role="dialog"
      aria-label={`Conversación con ${name}`}
      className="fixed bottom-4 right-4 z-50 flex h-[min(620px,calc(100vh-2rem))] w-[min(400px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[14px] border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--elevation-3)] animate-[slide-up_200ms_ease-out]"
    >
      <header className="wood-grain flex shrink-0 items-center gap-2.5 border-b border-[var(--border)] px-3 py-2.5">
        <CompanionAvatar avatar={avatar} size={34} animated={config?.animations ?? true} state={isSending ? 'thinking' : 'idle'} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-[var(--foreground)]">{name}</p>
          <p className="truncate text-[10px] text-[var(--foreground-subtle)]">
            {config ? COMPANION_PERSONALITY_LABELS[config.personality] : 'Compañero'} · NEXUS
          </p>
        </div>
        <Badge variant={mode === 'full' ? 'accent' : 'outline'} title={mode === 'full' ? 'Responde un proveedor de IA con tus notas' : 'Sin modelo: solo lectura de tus datos'}>
          {mode === 'full' ? 'IA conectada' : mode === 'limited' ? 'Modo lectura' : '…'}
        </Badge>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="grid size-6 place-items-center rounded-[5px] text-[var(--foreground-subtle)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--foreground)]"
          aria-label="Cerrar el asistente"
        >
          <X className="size-3.5" />
        </button>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {messages.length === 0 && !isSending ? (
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/50 px-3 py-2.5">
            <p className="text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
              Pregúntame por tus notas. Cito siempre las que uso, y si no hay nada guardado te lo digo.
              Sin proveedor configurado funciono en modo lectura.
            </p>
          </div>
        ) : null}

        {messages.map((message) => (
          <MessageBubble
            key={message.id}
            message={message}
            animated={config?.animations ?? true}
            avatar={avatar}
            onOpenNote={(title) => void openWiki(title)}
            onOpenSource={(id) => navigate(`/notes/${id}`)}
          />
        ))}

        {isSending ? (
          <p className="flex items-center gap-1.5 text-[10.5px] text-[var(--foreground-subtle)]">
            <Loader2 className="size-3 animate-spin" />
            Buscando en tu biblioteca…
          </p>
        ) : null}

        {requiresConfirmation ? (
          <div className="rounded-[9px] border border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] bg-[var(--accent-soft)]/40 px-2.5 py-2">
            <p className="text-[10.5px] leading-relaxed text-[var(--foreground-muted)]">
              Se guardarán propuestas pendientes. No se creará ningún enlace hasta que las aceptes.
            </p>
            <Button size="sm" className="mt-1.5 h-6 text-[10.5px]" onClick={() => void confirmRelations()} disabled={isSending}>
              Sí, calcular propuestas
            </Button>
          </div>
        ) : null}

        {error ? (
          <p className="rounded-[8px] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--danger-soft)]/50 px-2.5 py-2 text-[10.5px] leading-relaxed text-[var(--foreground)]">
            {error}
          </p>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-[var(--border)] px-2.5 py-2">
        <div className="mb-1.5 flex gap-1 overflow-x-auto pb-0.5">
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action.intent}
              type="button"
              onClick={() => void runIntent(action.intent)}
              disabled={isSending}
              className={cn(
                'shrink-0 rounded-full border border-[var(--border)] px-2 py-[3px] text-[10px] text-[var(--foreground-muted)] transition-colors',
                'hover:border-[var(--border-strong)] hover:text-[var(--foreground)] disabled:opacity-50',
              )}
            >
              {action.label}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-1.5">
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void submit(input);
              }
            }}
            rows={1}
            placeholder="Pregunta sobre tus notas…"
            aria-label="Pregunta al compañero"
            className="max-h-24 min-h-8 flex-1 resize-none rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)]/70 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-[var(--foreground)] placeholder:text-[var(--foreground-subtle)] focus:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] focus:outline-none"
          />
          <Button size="icon-sm" onClick={() => void submit(input)} disabled={!input.trim() || isSending} aria-label="Enviar">
            <Send className="size-3.5" />
          </Button>
        </div>
        <p className="mt-1 text-[9.5px] text-[var(--foreground-subtle)]">
          Intro envía · Mayús+Intro añade una línea · Nunca modifica tus notas
        </p>
      </div>
    </aside>
  );
}

function MessageBubble({
  message,
  animated,
  avatar,
  onOpenNote,
  onOpenSource,
}: {
  message: CompanionMessage;
  animated: boolean;
  avatar: 'orbe' | 'fragmento' | 'brujula' | 'pluma';
  onOpenNote: (title: string) => void;
  onOpenSource: (id: string) => void;
}) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[86%] rounded-[10px] rounded-br-[3px] border border-[var(--border-strong)] bg-[var(--surface-3)] px-2.5 py-1.5">
          <p className="whitespace-pre-wrap text-[11.5px] leading-relaxed text-[var(--foreground)]">{message.content}</p>
        </div>
      </div>
    );
  }

  const accent = message.kind === 'milestone' || message.kind === 'greeting';

  return (
    <div className="flex gap-2">
      <CompanionAvatar avatar={avatar} size={22} animated={animated} state="idle" className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div
          className={cn(
            'rounded-[10px] rounded-tl-[3px] border px-2.5 py-1.5',
            accent
              ? 'border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)]/25'
              : 'border-[var(--border)] bg-[var(--surface-2)]/45',
          )}
        >
          <MarkdownView
            content={message.content}
            className="prose-nexus text-[11.5px] leading-relaxed"
            onOpenNote={onOpenNote}
          />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[9.5px] text-[var(--foreground-subtle)]">
          <span>{relativeTime(message.created_at)}</span>
          {message.model && message.model !== 'none' ? <span>· {message.model}</span> : null}
          {message.sources.map((source) => (
            <button
              key={`${message.id}-${source.index}`}
              type="button"
              onClick={() => onOpenSource(source.entity_id)}
              title={source.excerpt}
              className="rounded-[3px] border border-[var(--border)] px-1 py-[1px] text-[9.5px] text-[var(--foreground-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              [{source.index}] {source.title}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

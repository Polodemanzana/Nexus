import * as React from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  Heading1,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Quote,
  SquareCode,
  Table,
} from 'lucide-react';
import { MarkdownView } from '@/components/MarkdownView';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { cn, countWords } from '@/lib/utils';
import { activeWikiQuery } from '@/lib/wikilinks';
import { useNoteTitles } from '@/hooks/useLibrary';
import { useWikiNavigation } from '@/hooks/useWikiNavigation';

type Mode = 'edit' | 'split' | 'preview';

export function MarkdownEditor({
  value,
  onChange,
  mode,
  placeholder = 'Empieza a escribir. Se admite Markdown. Escribe [[ para enlazar otra nota.',
  minHeight = 420,
  status,
  className,
  autoFocus,
}: {
  value: string;
  onChange: (next: string) => void;
  mode: Mode;
  placeholder?: string;
  minHeight?: number;
  status?: React.ReactNode;
  className?: string;
  autoFocus?: boolean;
}) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const [suggestion, setSuggestion] = React.useState<{ query: string; start: number; cursor: number } | null>(null);
  const [activeOption, setActiveOption] = React.useState(0);
  const titles = useNoteTitles();
  const openNote = useWikiNavigation();

  const options = React.useMemo(() => {
    if (!suggestion) return [];
    const term = suggestion.query.trim().toLowerCase();
    const all = titles.data ?? [];
    const filtered = term ? all.filter((note) => note.title.toLowerCase().includes(term)) : all;
    return filtered.slice(0, 8);
  }, [suggestion, titles.data]);

  const apply = (transform: (selected: string) => { text: string; caret?: number }) => {
    const node = ref.current;
    if (!node) return;
    const start = node.selectionStart;
    const end = node.selectionEnd;
    const selected = value.slice(start, end);
    const result = transform(selected);
    const next = value.slice(0, start) + result.text + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      node.focus();
      const caret = start + (result.caret ?? result.text.length);
      node.setSelectionRange(caret, caret);
    });
  };

  const wrap = (before: string, after = before, placeholderText = 'texto') =>
    apply((selected) => {
      const body = selected || placeholderText;
      return { text: `${before}${body}${after}`, caret: before.length + body.length };
    });

  const prefixLine = (prefix: string) =>
    apply((selected) => {
      const body = selected || 'elemento';
      const lines = body.split('\n').map((line) => `${prefix}${line}`);
      return { text: lines.join('\n') };
    });

  const insertBlock = (text: string) => apply(() => ({ text }));

  const insertWikiLink = (title: string) => {
    if (!suggestion) return;
    const node = ref.current;
    const next = `${value.slice(0, suggestion.start)}[[${title}]]${value.slice(suggestion.cursor)}`;
    onChange(next);
    setSuggestion(null);
    requestAnimationFrame(() => {
      if (!node) return;
      const caret = suggestion.start + title.length + 4;
      node.focus();
      node.setSelectionRange(caret, caret);
    });
  };

  const updateSuggestion = (text: string, cursor: number) => {
    const active = activeWikiQuery(text, cursor);
    if (!active) {
      setSuggestion(null);
      return;
    }
    setSuggestion({ query: active.query.replace(/^\|/, ''), start: active.start, cursor });
    setActiveOption(0);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const node = event.currentTarget;
    const meta = event.ctrlKey || event.metaKey;

    if (suggestion && options.length) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveOption((current) => (current + 1) % options.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveOption((current) => (current - 1 + options.length) % options.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        insertWikiLink(options[activeOption]?.title ?? '');
        return;
      }
      if (event.key === 'Escape') {
        setSuggestion(null);
        return;
      }
    }

    if (meta && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      wrap('**');
    } else if (meta && event.key.toLowerCase() === 'i') {
      event.preventDefault();
      wrap('_');
    } else if (meta && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      wrap('[', '](url)', 'texto');
    } else if (meta && event.key === '`') {
      event.preventDefault();
      wrap('`');
    } else if (event.key === 'Tab') {
      event.preventDefault();
      const start = node.selectionStart;
      const next = `${value.slice(0, start)}  ${value.slice(node.selectionEnd)}`;
      onChange(next);
      requestAnimationFrame(() => node.setSelectionRange(start + 2, start + 2));
    }
  };

  const words = countWords(value);
  const showEditor = mode !== 'preview';
  const showPreview = mode !== 'edit';

  return (
    <div
      className={cn(
        'flex min-h-0 flex-col overflow-hidden rounded-[11px] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elevation-1)]',
        className,
      )}
    >
      {showEditor ? (
        <div className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-2">
          <ToolButton label="Título 1" onClick={() => prefixLine('# ')} icon={Heading1} />
          <ToolButton label="Título 2" onClick={() => prefixLine('## ')} icon={Heading2} />
          <Divider />
          <ToolButton label="Negrita (Ctrl+B)" onClick={() => wrap('**', '**', 'negrita')} icon={Bold} />
          <ToolButton label="Cursiva (Ctrl+I)" onClick={() => wrap('_', '_', 'cursiva')} icon={Italic} />
          <ToolButton label="Código en línea" onClick={() => wrap('`', '`', 'código')} icon={Code} />
          <Divider />
          <ToolButton label="Lista con viñetas" onClick={() => prefixLine('- ')} icon={List} />
          <ToolButton label="Lista numerada" onClick={() => prefixLine('1. ')} icon={ListOrdered} />
          <ToolButton label="Lista de tareas" onClick={() => prefixLine('- [ ] ')} icon={CheckSquare} />
          <ToolButton label="Cita" onClick={() => prefixLine('> ')} icon={Quote} />
          <Divider />
          <ToolButton
            label="Bloque de código"
            onClick={() => insertBlock('\n```bash\n# command\n```\n')}
            icon={SquareCode}
          />
          <ToolButton
            label="Tabla"
            onClick={() => insertBlock('\n| Columna | Columna |\n| ------ | ------ |\n|        |        |\n')}
            icon={Table}
          />
          <ToolButton label="Enlace (Ctrl+K)" onClick={() => wrap('[', '](url)', 'texto')} icon={LinkIcon} />
          <ToolButton
            label="Imagen"
            onClick={() => insertBlock('\n![descripción](https://ejemplo.com/imagen.png)\n')}
            icon={ImageIcon}
          />
          <ToolButton
            label="Enlazar una nota"
            onClick={() => insertBlock('[[Note title]]')}
            icon={LinkIcon}
            text="[[ ]]"
          />
          <div className="ml-auto flex items-center gap-3 pl-2 pr-1 text-[10.5px] tabular-nums text-[var(--foreground-subtle)]">
            <span>{words} palabras</span>
            <span>{value.length} caracteres</span>
            {status}
          </div>
        </div>
      ) : null}

      <div className={cn('grid min-h-0 flex-1', showEditor && showPreview ? 'grid-cols-2 divide-x divide-[var(--border)]' : 'grid-cols-1')}>
        {showEditor ? (
          <div className="relative flex min-h-0 flex-col">
            <textarea
              ref={ref}
              value={value}
              autoFocus={autoFocus}
              spellCheck={false}
              onChange={(event) => {
                onChange(event.target.value);
                updateSuggestion(event.target.value, event.target.selectionStart);
              }}
              onClick={(event) => updateSuggestion(value, event.currentTarget.selectionStart)}
              onKeyDown={onKeyDown}
              onBlur={() => setTimeout(() => setSuggestion(null), 150)}
              placeholder={placeholder}
              style={{ minHeight }}
              className="h-full w-full resize-none bg-transparent px-6 py-5 font-mono text-[13px] leading-[1.85] tracking-[0.002em] text-[var(--foreground)] placeholder:text-[var(--foreground-subtle)] focus:outline-none"
              aria-label="Editor de Markdown"
            />
            {suggestion ? (
              <div className="absolute bottom-3 left-3 z-20 w-64 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-xl">
                <p className="border-b border-[var(--border)] px-2 py-1 text-[10px] uppercase tracking-wider text-[var(--foreground-subtle)]">
                  Enlazar una nota
                </p>
                {options.length === 0 ? (
                  <p className="px-2 py-2 text-[11px] text-[var(--foreground-muted)]">
                    Ninguna nota coincide. Sigue escribiendo o créala después.
                  </p>
                ) : (
                  options.map((note, index) => (
                    <button
                      key={note.id}
                      type="button"
                      onMouseDown={(event) => {
                        event.preventDefault();
                        insertWikiLink(note.title);
                      }}
                      className={cn(
                        'block w-full truncate px-2 py-1.5 text-left text-[12px]',
                        index === activeOption
                          ? 'bg-[var(--surface-3)] text-[var(--foreground)]'
                          : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-2)]',
                      )}
                    >
                      {note.title}
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {showPreview ? (
          <div className="scroll-thin min-h-0 overflow-y-auto px-7 py-5" style={{ minHeight }}>
            {value.trim() ? (
              <MarkdownView content={value} onOpenNote={(title) => void openNote(title)} />
            ) : (
              <p className="text-xs text-[var(--foreground-subtle)]">Todavía no hay nada que previsualizar.</p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ToolButton({
  label,
  onClick,
  icon: Icon,
  text,
}: {
  label: string;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  text?: string;
}) {
  return (
    <Tooltip content={label}>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onClick}
        aria-label={label}
        className="shrink-0 text-[var(--foreground-muted)]"
      >
        {text ? <span className="font-mono text-[10px]">{text}</span> : <Icon className="size-3.5" />}
      </Button>
    </Tooltip>
  );
}

function Divider() {
  return <span className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border)]" />;
}

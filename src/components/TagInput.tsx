import * as React from 'react';
import { Plus, X } from 'lucide-react';
import { useTags } from '@/hooks/useLibrary';
import { parseTags } from '@/lib/utils';

export function TagInput({
  value,
  onChange,
  placeholder = 'Añadir una etiqueta…',
  disabled,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = React.useState('');
  const tags = useTags();
  const suggestions = React.useMemo(() => {
    const term = draft.trim().toLowerCase();
    if (!term) return [];
    return (tags.data ?? [])
      .filter((tag) => tag.name.includes(term) && !value.includes(tag.name))
      .slice(0, 5);
  }, [draft, tags.data, value]);

  const add = (input: string) => {
    const next = parseTags(input).filter((tag) => !value.includes(tag));
    if (next.length) onChange([...value, ...next]);
    setDraft('');
  };

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-1">
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-xs bg-[var(--surface-3)] px-1.5 py-0.5 text-[10.5px] text-[var(--foreground-muted)]"
          >
            #{tag}
            <button
              type="button"
              onClick={() => onChange(value.filter((item) => item !== tag))}
              className="text-[var(--foreground-subtle)] hover:text-[var(--danger)]"
              aria-label={`Quitar la etiqueta ${tag}`}
              disabled={disabled}
            >
              <X className="size-2.5" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault();
              add(draft);
            } else if (event.key === 'Backspace' && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => draft.trim() && add(draft)}
          placeholder={value.length ? '' : placeholder}
          className="h-5 min-w-24 flex-1 bg-transparent text-[11.5px] text-[var(--foreground)] placeholder:text-[var(--foreground-subtle)] focus:outline-none"
          aria-label="Etiquetas"
        />
        <Plus className="size-3 text-[var(--foreground-subtle)]" />
      </div>
      {suggestions.length > 0 ? (
        <div className="absolute left-0 top-full z-20 mt-1 w-48 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)] shadow-xl">
          {suggestions.map((tag) => (
            <button
              key={tag.id}
              type="button"
              onMouseDown={(event) => {
                event.preventDefault();
                add(tag.name);
              }}
              className="block w-full px-2 py-1 text-left text-[11.5px] text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
            >
              #{tag.name}
              <span className="ml-1 text-[10px] text-[var(--foreground-subtle)]">{tag.note_count}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

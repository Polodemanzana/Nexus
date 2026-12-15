import * as React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Ban,
  Bot,
  Check,
  Code2,
  ExternalLink,
  FileText,
  FolderKanban,
  Link2,
  Link2Off,
  Pencil,
  Server,
  Sparkles,
  SquareLibrary,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { UniverseData, UniverseEdge, UniverseNode, UniverseNodeKind } from '@/types';
import { REGION_BY_ID } from '@/features/universe/regions';

const KIND_ICON: Record<UniverseNodeKind, typeof FileText> = {
  note: FileText,
  project: FolderKanban,
  resource: SquareLibrary,
  snippet: Code2,
  concept: Sparkles,
  asset: Server,
};

const KIND_LABEL: Record<UniverseNodeKind, string> = {
  note: 'Nota',
  project: 'Proyecto',
  resource: 'Recurso',
  snippet: 'Entrada de la bóveda',
  concept: 'Concepto',
  asset: 'Ficha de infraestructura',
};

const EDGE_LABEL: Record<UniverseEdge['kind'], string> = {
  link: 'Enlace wiki',
  manual: 'Enlace manual',
  ai: 'Enlace de IA',
  project: 'Nota del proyecto',
  resource: 'Nota del recurso',
  snippet: 'Entrada de la bóveda',
  concept: 'Concepto',
  infra: 'Relación de infraestructura',
  suggestion: 'Propuesta pendiente',
};

const EDGE_COLOR: Record<UniverseEdge['kind'], string> = {
  link: 'var(--foreground-subtle)',
  manual: 'var(--accent)',
  ai: 'var(--info)',
  project: '#9fb9c4',
  resource: '#9db08c',
  snippet: '#c99a88',
  concept: '#d9b36c',
  infra: '#7fb2a3',
  suggestion: 'var(--warning)',
};

export function NodePanel({
  node,
  data,
  busy,
  onClose,
  onOpen,
  onSelect,
  onRemoveLink,
  onEditConcept,
  onDeleteConcept,
  onConnect,
  onAccept,
  onDismiss,
}: {
  node: UniverseNode;
  data: UniverseData;
  busy: boolean;
  onClose: () => void;
  onOpen: (node: UniverseNode) => void;
  onSelect: (id: string) => void;
  onRemoveLink: (edge: UniverseEdge) => void;
  onEditConcept: () => void;
  onDeleteConcept: () => void;
  onConnect: () => void;
  onAccept: (suggestionId: string) => void;
  onDismiss: (suggestionId: string) => void;
}) {
  const region = REGION_BY_ID.get(node.region);
  const Icon = KIND_ICON[node.kind];
  const accent = region?.color ?? '#a3937f';
  const byId = React.useMemo(() => new Map(data.nodes.map((item) => [item.id, item])), [data.nodes]);

  // A reciprocal pair (A→B and B→A) is still two stored rows, but it reads as
  // one relation in the panel.
  const relations = React.useMemo(() => {
    const seen = new Map<string, UniverseEdge>();
    for (const edge of data.edges) {
      if (edge.kind === 'suggestion') continue;
      if (edge.source !== node.id && edge.target !== node.id) continue;
      const other = edge.source === node.id ? edge.target : edge.source;
      const key = `${edge.kind}:${other}`;
      if (!seen.has(key)) seen.set(key, edge);
    }
    return [...seen.values()];
  }, [data.edges, node.id]);
  const suggestions = data.edges.filter(
    (edge) => edge.kind === 'suggestion' && (edge.source === node.id || edge.target === node.id),
  );

  const canRemove = (edge: UniverseEdge) =>
    (edge.kind === 'manual' || edge.kind === 'ai') && node.kind === 'note';
  const canUnlinkConceptNote = (edge: UniverseEdge) => node.kind === 'concept' && edge.kind === 'concept';
  const canUnlinkConcepts = (edge: UniverseEdge) =>
    node.kind === 'concept' &&
    edge.kind === 'concept' &&
    byId.get(edge.source === node.id ? edge.target : edge.source)?.kind === 'concept';

  return (
    <aside className="card-library absolute right-0 top-0 z-20 flex h-full w-[360px] animate-[panel-in_240ms_cubic-bezier(0.16,0.84,0.3,1)] flex-col border-l border-l-[var(--brass-line)] bg-[color-mix(in_srgb,var(--surface)_92%,transparent)] shadow-[-30px_0_70px_-50px_rgba(0,0,0,0.9)] backdrop-blur-xl">
      <div className="shrink-0 border-b border-[var(--border)] px-4 pb-3 pt-3.5">
        <div className="flex items-start gap-2.5">
          <div
            className="mt-px grid size-8 shrink-0 place-items-center rounded-[8px] border"
            style={{
              background: `color-mix(in srgb, ${accent} 14%, transparent)`,
              borderColor: `color-mix(in srgb, ${accent} 32%, transparent)`,
              color: accent,
            }}
          >
            <Icon className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold leading-snug tracking-[-0.012em] text-[var(--foreground)]">
              {node.label}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-[9.5px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">
              <span>{KIND_LABEL[node.kind]}</span>
              <span className="size-[3px] rounded-full bg-[var(--border-strong)]" />
              <span className="normal-case tracking-normal" style={{ color: accent }}>
                {region?.name}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="grid size-6 shrink-0 place-items-center rounded-[5px] text-[var(--foreground-subtle)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--foreground)]"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="scroll-thin min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        <p
          className={cn(
            'break-words text-[11.5px] leading-[1.75]',
            node.excerpt ? 'text-[var(--foreground-muted)]' : 'italic text-[var(--foreground-subtle)]',
          )}
        >
          {node.excerpt ? plainExcerpt(node.excerpt) : 'Sin descripción todavía.'}
        </p>

        {node.tags.length ? (
          <div className="flex flex-wrap gap-1">
            {node.tags.slice(0, 12).map((tag) => (
              <span
                key={tag}
                className="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-[2px] text-[10px] text-[var(--foreground-muted)]"
              >
                #{tag}
              </span>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-1.5">
          {node.kind !== 'concept' ? (
            <Button size="sm" variant="secondary" onClick={() => onOpen(node)}>
              <ExternalLink />
              Abrir
            </Button>
          ) : null}
          {node.kind === 'note' || node.kind === 'concept' ? (
            <Button size="sm" variant="secondary" onClick={onConnect} disabled={busy}>
              <Link2 />
              {node.kind === 'note' ? 'Conectar' : 'Añadir nota'}
            </Button>
          ) : null}
          {node.kind === 'concept' ? (
            <>
              <Button size="sm" variant="ghost" onClick={onEditConcept} disabled={busy}>
                <Pencil />
                Editar
              </Button>
              <Button size="sm" variant="danger-ghost" onClick={onDeleteConcept} disabled={busy}>
                <Trash2 />
                Eliminar
              </Button>
            </>
          ) : null}
        </div>

        <section>
          <p className="mb-2 flex items-center gap-1.5">
            <ArrowLeftRight className="size-3 text-[var(--foreground-subtle)]" />
            <span className="section-label">Relaciones</span>
            <span className="rounded-[3px] bg-[var(--surface-3)] px-1 text-[9px] tabular-nums text-[var(--foreground-subtle)]">
              {relations.length}
            </span>
          </p>
          {relations.length === 0 ? (
            <p className="rounded-[8px] border border-dashed border-[var(--border)] px-3 py-3 text-center text-[10.5px] text-[var(--foreground-subtle)]">
              Aún no hay relaciones guardadas.
            </p>
          ) : null}
          <ul className="space-y-[2px]">
            {relations.map((edge) => {
              const outgoing = edge.source === node.id;
              const other = byId.get(outgoing ? edge.target : edge.source);
              if (!other) return null;
              const removable = canRemove(edge) || canUnlinkConceptNote(edge) || canUnlinkConcepts(edge);
              return (
                <li key={edge.id} className="group flex items-center gap-2 rounded-[6px] px-1.5 py-[5px] transition-colors hover:bg-[var(--surface-2)]">
                  {outgoing ? (
                    <ArrowUpRight className="size-3 shrink-0 text-[var(--foreground-subtle)]" />
                  ) : (
                    <ArrowDownLeft className="size-3 shrink-0 text-[var(--foreground-subtle)]" />
                  )}
                  <button
                    type="button"
                    onClick={() => onSelect(other.id)}
                    className="min-w-0 flex-1 text-left"
                    title={EDGE_LABEL[edge.kind]}
                  >
                    <span className="block truncate text-[11.5px] text-[var(--foreground-muted)] transition-colors group-hover:text-[var(--foreground)]">
                      {other.label}
                    </span>
                    <span className="mt-[1px] flex items-center gap-1 text-[9px] text-[var(--foreground-subtle)]">
                      <span
                        className="size-[3px] rounded-full"
                        style={{ background: EDGE_COLOR[edge.kind] }}
                      />
                      {EDGE_LABEL[edge.kind]}
                    </span>
                  </button>
                  {removable ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRemoveLink(edge)}
                      aria-label={`Quitar la relación con ${other.label}`}
                      className="rounded p-1 text-[var(--foreground-subtle)] opacity-0 transition-opacity hover:text-[var(--danger)] group-hover:opacity-100"
                    >
                      <Link2Off className="size-3" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        {suggestions.length ? (
          <section className="rounded-[10px] border border-dashed border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--warning-soft)_45%,transparent)] p-2.5">
            <p className="mb-2 flex items-center gap-1.5">
              <Bot className="size-3 text-[var(--warning)]" />
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--warning)]">
                Propuestas de IA
              </span>
            </p>
            <div className="space-y-1.5">
              {suggestions.map((edge) => {
                const other = byId.get(edge.source === node.id ? edge.target : edge.source);
                if (!other) return null;
                return (
                  <div key={edge.id} className="rounded-[7px] border border-[var(--border)] bg-[var(--surface)] p-2">
                    <p className="truncate text-[11.5px] text-[var(--foreground)]">{other.label}</p>
                    <p className="mt-0.5 text-[9.5px] text-[var(--foreground-subtle)]">
                      {edge.reason ?? 'Texto parecido'}
                      {typeof edge.score === 'number' ? ` · ${edge.score.toFixed(2)}` : ''}
                    </p>
                    <div className="mt-1.5 flex gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => edge.suggestionId && onAccept(edge.suggestionId)}
                      >
                        <Check />
                        Aceptar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => edge.suggestionId && onDismiss(edge.suggestionId)}
                      >
                        <Ban />
                        Descartar
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-1.5 text-[9.5px] leading-relaxed text-[var(--foreground-subtle)]">
              No se guarda nada hasta que aceptes. Una propuesta no es una relación.
            </p>
          </section>
        ) : null}
      </div>
    </aside>
  );
}

/** Strip markdown noise from the stored excerpt so the panel reads cleanly. */
function plainExcerpt(text: string): string {
  const clean = text
    .split(/\n\s*\|/)[0]!
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > 260 ? `${clean.slice(0, 259)}…` : clean || 'Sin descripción todavía.';
}

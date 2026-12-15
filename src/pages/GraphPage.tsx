import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';
import { Crosshair, Loader2, Maximize2, Network, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { useGraph } from '@/hooks/useWorkspace';
import { useEagleVision } from '@/features/eagleVision/EagleVisionContext';
import { useEagleVisionData } from '@/features/eagleVision/useEagleVisionData';
import { computeEagleHighlights } from '@/features/eagleVision/perception';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { cn } from '@/lib/utils';
import type { EntityKind } from '@/types';

const COLORS: Record<EntityKind, string> = {
  note: '#c9b08a',
  project: '#8fa9b8',
  tag: '#c9a45c',
  resource: '#8fa98a',
  snippet: '#c98b7a',
  folder: '#b3a48f',
  asset: '#7fb2a3',
};

const LABELS: { kind: EntityKind; label: string }[] = [
  { kind: 'note', label: 'Notas' },
  { kind: 'project', label: 'Proyectos' },
  { kind: 'tag', label: 'Etiquetas' },
  { kind: 'resource', label: 'Recursos' },
  { kind: 'snippet', label: 'Fragmentos' },
  { kind: 'asset', label: 'Infraestructura' },
];

export function GraphPage() {
  const graph = useGraph();
  const eagle = useEagleVision();
  const eagleData = useEagleVisionData(eagle.active || eagle.phase !== 'idle');
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const container = React.useRef<HTMLDivElement>(null);
  const cy = React.useRef<Core | null>(null);
  const [visible, setVisible] = React.useState<Record<EntityKind, boolean>>({
    note: true,
    project: true,
    tag: true,
    resource: true,
    snippet: true,
    folder: true,
    asset: true,
  });
  const [search, setSearch] = React.useState('');
  const [selectedId] = React.useState<string | null>(null);

  const elements = React.useMemo<ElementDefinition[]>(() => {
    if (!graph.data) return [];
    const nodes = graph.data.nodes
      .filter((node) => visible[node.kind])
      .map((node) => ({
        data: {
          id: node.id,
          label: node.label,
          kind: node.kind,
          color: COLORS[node.kind],
          size: node.kind === 'note' ? 16 : node.kind === 'project' ? 20 : 13,
        },
      }));
    const ids = new Set(nodes.map((node) => node.data.id));
    const edges = graph.data.edges
      .filter((edge) => ids.has(edge.source) && ids.has(edge.target))
      .map((edge) => ({
        data: { id: edge.id, source: edge.source, target: edge.target, kind: edge.kind },
      }));
    return [...nodes, ...edges];
  }, [graph.data, visible]);

  React.useEffect(() => {
    if (!container.current) return;
    const dark = document.documentElement.classList.contains('dark');
    const labelColor = dark ? '#efe3ce' : '#2c2017';
    const outlineColor = dark ? '#140d09' : '#f1e7d6';
    const instance = cytoscape({
      container: container.current,
      elements,
      minZoom: 0.15,
      maxZoom: 2.5,
      wheelSensitivity: 0.2,
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            'font-size': 10,
            'font-family': 'Inter, system-ui, sans-serif',
            color: labelColor,
            'text-valign': 'bottom',
            'text-margin-y': 4,
            'text-max-width': '96px',
            'text-wrap': 'ellipsis',
            'text-outline-color': outlineColor,
            'text-outline-width': 2.5,
            'background-color': 'data(color)',
            width: 'data(size)',
            height: 'data(size)',
            'border-width': 1.5,
            'border-color': outlineColor,
            'transition-property': 'opacity, border-color, background-color',
            'transition-duration': 180,
          },
        },
        {
          selector: 'node[kind = "tag"]',
          style: { shape: 'round-diamond', width: 12, height: 12, 'font-size': 8 },
        },
        { selector: 'node[kind = "project"]', style: { shape: 'round-rectangle', width: 20, height: 16 } },
        { selector: 'node[kind = "resource"]', style: { shape: 'round-octagon', width: 15, height: 15 } },
        { selector: 'node[kind = "snippet"]', style: { shape: 'triangle', width: 14, height: 14 } },
        {
          selector: 'edge',
          style: {
            width: 1,
            'line-color': 'rgba(150,155,170,0.28)',
            'curve-style': 'bezier',
            'target-arrow-shape': 'none',
            'transition-property': 'opacity, line-color, width',
            'transition-duration': 180,
          },
        },
        { selector: 'edge[kind = "link"]', style: { 'line-color': 'rgba(198,167,106,0.55)', width: 1.4 } },
        { selector: 'edge[kind = "tag"]', style: { 'line-color': 'rgba(201,164,92,0.3)' } },
        { selector: '.dimmed', style: { opacity: 0.15 } },
        { selector: '.highlighted', style: { 'border-width': 3, 'border-color': '#d8bb80' } },
        { selector: 'node.ev-focus', style: { 'border-width': 3, 'border-color': '#cfe3ff', 'background-color': '#5fb3ff', 'text-opacity': 1 } },
        { selector: 'node.ev-direct', style: { 'border-width': 2, 'border-color': '#5fb3ff', 'background-color': '#7fc9ff', 'text-opacity': 1, opacity: 1 } },
        { selector: 'node.ev-indirect', style: { 'border-color': '#5fb3ff', 'border-opacity': 0.6, opacity: 0.8 } },
        { selector: 'node.ev-mode', style: { 'border-color': '#5fb3ff' } },
        { selector: 'node.ev-dim', style: { opacity: 0.12 } },
        { selector: 'edge.ev-edge-direct', style: { 'line-color': '#5fb3ff', width: 2, opacity: 0.9 } },
        { selector: 'edge.ev-edge-dim', style: { opacity: 0.04 } },
      ],
      layout: {
        name: 'cose',
        animate: false,
        padding: 60,
        nodeRepulsion: () => 60000,
        idealEdgeLength: () => 110,
        componentSpacing: 80,
        gravity: 0.6,
      },
    });
    instance.fit(undefined, 60);

    instance.on('tap', 'node', (event) => {
      const data = event.target.data() as { id: string; kind: EntityKind };
      switch (data.kind) {
        case 'note':
          navigate(`/notes/${data.id}`);
          break;
        case 'project':
          navigate(`/projects/${data.id}`);
          break;
        case 'resource':
          navigate(`/resources?focus=${data.id}`);
          break;
        case 'snippet':
          navigate(`/vault?focus=${data.id}`);
          break;
        case 'tag':
          navigate(`/notes?tag=${encodeURIComponent(event.target.data('label').replace(/^#/, ''))}`);
          break;
        case 'asset':
          navigate(`/infra?asset=${data.id}`);
          break;
        default:
          break;
      }
    });

    instance.on('mouseover', 'node', () => {
      if (container.current) container.current.style.cursor = 'pointer';
    });
    instance.on('mouseout', 'node', () => {
      if (container.current) container.current.style.cursor = 'grab';
    });

    cy.current = instance;
    (window as unknown as { __nexusCy?: typeof instance }).__nexusCy = instance;
    return () => {
      instance.destroy();
      cy.current = null;
      delete (window as unknown as { __nexusCy?: typeof instance }).__nexusCy;
    };
  }, [elements, navigate]);

  React.useEffect(() => {
    if (!cy.current) return;
    const instance = cy.current;
    const term = search.trim().toLowerCase();
    instance.batch(() => {
      instance.elements().removeClass('dimmed highlighted');
      if (!term) return;
      instance.nodes().forEach((node) => {
        const label = String(node.data('label')).toLowerCase();
        if (label.includes(term)) node.addClass('highlighted');
        else node.addClass('dimmed');
      });
    });
  }, [search, elements]);

  React.useEffect(() => {
    // Canvas colours must be concrete values: CSS variables do not resolve here.
    const instance = cy.current;
    if (!instance) return;
    const dark = preferences.theme === 'dark' ||
      (preferences.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const labelColor = dark ? '#efe3ce' : '#2c2017';
    const outlineColor = dark ? '#140d09' : '#f1e7d6';
    instance.nodes().style({ color: labelColor, 'text-outline-color': outlineColor, 'border-color': outlineColor });
    instance.style().update();
  }, [preferences.theme, elements]);

  React.useEffect(() => {
    const instance = cy.current;
    if (!instance || !graph.data) return;
    instance.elements().removeClass('ev-focus ev-direct ev-indirect ev-mode ev-dim ev-edge-direct ev-edge-dim');
    if (!eagle.active) return;

    const highlight = computeEagleHighlights(
      graph.data,
      eagleData.items?.[eagle.mode] ?? [],
      eagle.selectedItem,
      selectedId,
    );
    const focusId = highlight.focusId;
    const direct = new Set(highlight.direct);
    const indirect = new Set(highlight.indirect);
    const modeNodes = new Set(highlight.modeNodes);

    instance.nodes().forEach((el) => {
      const id = el.id();
      el.addClass('ev-dim');
      if (modeNodes.has(id)) { el.removeClass('ev-dim'); el.addClass('ev-mode'); }
      if (indirect.has(id)) { el.removeClass('ev-dim'); el.addClass('ev-indirect'); }
      if (direct.has(id)) { el.removeClass('ev-dim'); el.addClass('ev-direct'); }
      if (focusId && id === focusId) { el.removeClass('ev-dim'); el.addClass('ev-focus'); }
    });
    instance.edges().forEach((el) => {
      const s = el.source().id();
      const t = el.target().id();
      const relevant = (id: string) =>
        id === focusId || direct.has(id) || indirect.has(id) || modeNodes.has(id);
      if (relevant(s) && relevant(t)) el.addClass('ev-edge-direct');
      else el.addClass('ev-edge-dim');
    });
  }, [eagle.active, eagle.mode, eagle.selectedItem, eagleData.items, selectedId, graph.data]);

  const nodeCount = elements.filter((element) => !('source' in element.data)).length;
  const edgeCount = elements.length - nodeCount;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="chrome space-y-3 border-b border-[var(--border)] px-5 py-4">
        <PageHeader
          eyebrow="Explorar"
          title="Grafo de conocimiento"
          description="La vista clásica de nodos. Cada arista es una relación guardada: enlaces, etiquetas, notas de proyectos y recursos."
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => cy.current?.fit(undefined, 40)}>
                <Maximize2 className="size-3.5" />
                Ajustar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  cy.current?.layout({ name: 'cose', animate: true, padding: 40, idealEdgeLength: () => 90 }).run()
                }
              >
                <Crosshair className="size-3.5" />
                Redistribuir
              </Button>
            </>
          }
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Resaltar nodos…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          {LABELS.map((item) => (
            <button
              key={item.kind}
              type="button"
              onClick={() => setVisible((current) => ({ ...current, [item.kind]: !current[item.kind] }))}
              className={cn(
                'flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors',
                visible[item.kind]
                  ? 'border-[var(--border-strong)] text-[var(--foreground)]'
                  : 'border-[var(--border)] text-[var(--foreground-subtle)]',
              )}
            >
              <span className="size-2 rounded-full" style={{ background: COLORS[item.kind] }} />
              {item.label}
            </button>
          ))}
          <span className="ml-auto text-[10.5px] text-[var(--foreground-subtle)]">
            {nodeCount} nodos · {edgeCount} relaciones
          </span>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        {graph.isPending ? (
          <div className="flex h-full items-center justify-center gap-2 text-xs text-[var(--foreground-muted)]">
            <Loader2 className="size-3.5 animate-spin" /> Construyendo el grafo…
          </div>
        ) : null}
        {graph.isError ? (
          <div className="p-5">
            <ErrorState error={graph.error} onRetry={() => void graph.refetch()} />
          </div>
        ) : null}
        {graph.isSuccess && nodeCount === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Network}
              title="Aún no hay relaciones"
              description="Enlaza notas con [[dobles corchetes]], añade etiquetas o vincula notas a un proyecto. El grafo solo muestra conexiones reales."
            />
          </div>
        ) : null}
        <div ref={container} className="h-full w-full" />
      </div>
    </div>
  );
}

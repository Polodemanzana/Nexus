import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';
import { toast } from 'sonner';
import {
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Minus,
  Orbit,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState } from '@/components/common';
import { NodePanel } from '@/components/universe/NodePanel';
import { ConceptDialog, PickerDialog } from '@/components/universe/dialogs';
import { useUniverse, useUniverseMutations } from '@/hooks/useUniverse';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { useEagleVision } from '@/features/eagleVision/EagleVisionContext';
import { useEagleVisionData } from '@/features/eagleVision/useEagleVisionData';
import { computeEagleHighlights } from '@/features/eagleVision/perception';
import { REGIONS, REGION_BY_ID } from '@/features/universe/regions';
import {
  blobPath,
  computeLayout,
  dustPoints,
  hashUnit,
  toScreen,
  type UniverseLayout,
} from '@/features/universe/layout';
import { cn } from '@/lib/utils';
import type { UniverseEdge, UniverseNode, UniverseNodeKind } from '@/types';

const KIND_COLOR: Record<UniverseNodeKind, string> = {
  note: '#d9cbaf',
  project: '#9fb9c4',
  resource: '#9db08c',
  snippet: '#c99a88',
  concept: '#d9b36c',
  asset: '#7fb2a3',
};

/** The light theme needs darker fills to stay legible on parchment. */
const LIGHT_KIND_COLOR: Record<UniverseNodeKind, string> = {
  note: '#8a7150',
  project: '#4e7486',
  resource: '#5f7b55',
  snippet: '#a4614c',
  concept: '#9a7226',
  asset: '#3f7367',
};

/** Shapes are the second channel of meaning, after colour. */
const KIND_SHAPE: Record<UniverseNodeKind, string> = {
  note: 'ellipse',
  project: 'round-rectangle',
  resource: 'diamond',
  snippet: 'round-tag',
  concept: 'ellipse',
  asset: 'round-hexagon',
};

const KIND_LABEL: Record<UniverseNodeKind, string> = {
  note: 'Notas',
  project: 'Proyectos',
  resource: 'Recursos',
  snippet: 'Bóveda',
  concept: 'Conceptos',
  asset: 'Infraestructura',
};

/** Alternating label side keeps neighbours from stacking the same way. */
const hashtag = (id: string) => hashUnit(`${id}-label`) > 0.55;

const BUDGET = 3000;
const HARD_BUDGET = 12000;

export function UniversePage() {
  const universe = useUniverse();
  const mutations = useUniverseMutations();
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const eagle = useEagleVision();
  const eagleData = useEagleVisionData(eagle.active || eagle.phase !== 'idle');

  const container = React.useRef<HTMLDivElement>(null);
  const cy = React.useRef<Core | null>(null);
  const layoutRef = React.useRef<UniverseLayout | null>(null);
  const viewportRef = React.useRef<{ pan: { x: number; y: number }; zoom: number } | null>(null);
  const fittedRef = React.useRef(false);
  const interactedRef = React.useRef(false);
  const fitVisibleRef = React.useRef<(() => void) | null>(null);

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [regionId, setRegionId] = React.useState<string | null>(null);
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  const [search, setSearch] = React.useState('');
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [viewport, setViewport] = React.useState({ x: 0, y: 0, zoom: 0.2 });
  const labelBucket = React.useRef(-1);
  const [showAll, setShowAll] = React.useState(false);
  const [conceptDialog, setConceptDialog] = React.useState<{ open: boolean; editing: UniverseNode | null }>({
    open: false,
    editing: null,
  });
  const [conceptError, setConceptError] = React.useState<string | null>(null);
  const [picker, setPicker] = React.useState<{ open: boolean; kind: 'note' | 'concept' }>({
    open: false,
    kind: 'note',
  });

  const data = universe.data;
  const dark = React.useMemo(() => {
    if (preferences.theme === 'system') {
      return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return preferences.theme === 'dark';
  }, [preferences.theme]);

  const palette = dark ? KIND_COLOR : LIGHT_KIND_COLOR;

  const layout = React.useMemo(() => {
    if (!data) return null;
    return computeLayout(data.nodes, REGIONS.map((region) => region.id));
  }, [data]);
  layoutRef.current = layout;

  // Landmarks are the few items that represent a region on the overview: the
  // most connected notes, every concept, and projects. Everything else appears
  // when you enter the region, so a 5,000-note library still opens fast.
  const landmarks = React.useMemo(() => {
    const ids = new Set<string>();
    if (!data) return ids;
    const byRegion = new Map<string, typeof data.nodes>();
    for (const node of data.nodes) {
      const list = byRegion.get(node.region) ?? [];
      list.push(node);
      byRegion.set(node.region, list);
    }
    for (const list of byRegion.values()) {
      const ordered = [...list].sort((a, b) => b.degree - a.degree);
      for (const node of ordered.slice(0, 5)) ids.add(node.id);
      for (const node of ordered) {
        if (node.kind === 'concept' || node.kind === 'project') ids.add(node.id);
      }
    }
    return ids;
  }, [data]);

  const elements = React.useMemo<ElementDefinition[]>(() => {
    if (!data || !layout) return [];
    const budget = showAll ? HARD_BUDGET : BUDGET;
    const nodes = [...data.nodes]
      .sort((a, b) => b.degree - a.degree)
      .slice(0, budget)
      .filter((node) => !hidden.has(node.region));
    const ids = new Set(nodes.map((node) => node.id));
    const nodeElements = nodes.map((node) => {
      const point = layout.nodes.get(node.id) ?? { x: 0, y: 0 };
      const base =
        node.kind === 'concept' ? 16 : node.kind === 'project' ? 13 : node.kind === 'resource' ? 11 : 8;
      const size = Math.max(base, Math.min(32, base + Math.sqrt(node.degree) * 4.6));
      return {
        data: {
          id: node.id,
          label: node.label,
          kind: node.kind,
          region: node.region,
          color: dark ? KIND_COLOR[node.kind] : LIGHT_KIND_COLOR[node.kind],
          regionColor: REGION_BY_ID.get(node.region)?.color ?? '#a3937f',
          shape: KIND_SHAPE[node.kind],
          size,
        },
        classes: [
          `kind-${node.kind}`,
          hashtag(node.id) ? 'lab-top' : '',
          landmarks.has(node.id) ? 'landmark' : '',
        ]
          .filter(Boolean)
          .join(' '),
        position: point,
      } satisfies ElementDefinition;
    });
    const edgeElements = data.edges
      .filter((edge) => ids.has(edge.source) && ids.has(edge.target))
      .map((edge) => ({
        data: {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          kind: edge.kind,
        },
      })) satisfies ElementDefinition[];
    return [...nodeElements, ...edgeElements];
  }, [data, layout, hidden, showAll, landmarks, dark]);

  /**
   * Frames a set of nodes inside the area that the side rail and the legend do
   * not cover. A plain fit() centres on the full canvas, which put nodes under
   * the rail.
   */
  function frameFor(instance: Core, eles: cytoscape.Collection) {
    const bb = eles.boundingBox();
    const padLeft = Math.min(252, instance.width() * 0.28);
    const padRight = Math.min(56, instance.width() * 0.05);
    const padTop = Math.min(34, instance.height() * 0.05);
    const padBottom = Math.min(74, instance.height() * 0.1);
    const width = Math.max(120, instance.width() - padLeft - padRight);
    const height = Math.max(120, instance.height() - padTop - padBottom);
          const zoom = Math.min(
        width / Math.max(bb.w, 1),
        height / Math.max(bb.h, 1),
        1.35,
      );
    return {
      zoom,
      pan: {
        x: padLeft + (width - bb.w * zoom) / 2 - bb.x1 * zoom,
        y: padTop + (height - bb.h * zoom) / 2 - bb.y1 * zoom,
      },
    };
  }

  function fitVisible(instance: Core, eles?: cytoscape.Collection) {
    const target = eles ?? instance.nodes().filter((element) => !element.hasClass('hide'));
    if (!target.length) return;
    const frame = frameFor(instance, target);
    instance.zoom(frame.zoom);
    instance.pan(frame.pan);
    setViewport({ x: frame.pan.x, y: frame.pan.y, zoom: frame.zoom });
  }

  /* ---------------------------------------------------------- canvas setup */

  React.useEffect(() => {
    const node = container.current;
    if (!node || !data) return;

    const outline = dark ? '#140d09' : '#f1e7d6';
    const labelColor = dark ? '#efe3ce' : '#2c2017';
    const instance = cytoscape({
      container: node,
      elements,
      minZoom: 0.04,
      maxZoom: 4,
      wheelSensitivity: 0.18,
      hideEdgesOnViewport: true,
      textureOnViewport: true,
      motionBlur: false,
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            shape: 'data(shape)' as cytoscape.Css.NodeShape,
            'font-size': 9.5,
            'font-family': 'Inter, system-ui, sans-serif',
            'font-weight': 400,
            color: labelColor,
            'text-valign': 'bottom',
            'text-margin-y': 6,
            'text-max-width': '112px',
            'text-wrap': 'ellipsis',
            'text-outline-color': outline,
            'text-outline-width': 3,
            'text-outline-opacity': 0.9,
            'text-opacity': 0,
            'background-color': 'data(color)',
            'background-opacity': dark ? 0.88 : 0.92,
            'border-width': 1.6,
            'border-color': 'data(regionColor)',
            'border-opacity': dark ? 0.55 : 0.45,
            'corner-radius': '4px',
            'transition-property': 'opacity, border-width, border-color, background-color',
            'transition-duration': 180,
          },
        },
        {
          selector: 'node.kind-concept',
          style: {
            'border-width': 2,
            'border-color': '#d9b36c',
            'border-opacity': 1,
            'background-opacity': 0.96,
            'underlay-color': '#d9b36c',
            'underlay-opacity': 0.16,
            'underlay-padding': 7,
            'font-size': 10.5,
            'font-weight': 600,
          },
        },
        {
          selector: 'node.kind-project',
          style: { 'font-weight': 600, 'font-size': 10 },
        },
        {
          selector: 'node.label-on',
          style: { 'text-opacity': 1 },
        },
        {
          selector: 'node.lab-top',
          style: { 'text-valign': 'top', 'text-margin-y': -6 },
        },
        {
          selector: 'node.hub',
          style: { 'text-opacity': 1, 'font-size': 10, 'font-weight': 600 },
        },
        {
          selector: 'node.selected',
          style: {
            'border-width': 2.4,
            'border-color': dark ? '#f6ecd8' : '#3a2a1e',
            'border-opacity': 1,
            'text-opacity': 1,
            'font-size': 11.5,
            'font-weight': 600,
            'underlay-color': dark ? '#f6ecd8' : '#3a2a1e',
            'underlay-opacity': 0.06,
            'underlay-padding': 6,
            'z-index': 30,
          },
        },
        {
          selector: 'node.dim',
          style: { opacity: 0.12 },
        },
        {
          selector: 'node.region-dim',
          style: { opacity: 0.16 },
        },
        {
          selector: 'edge',
          style: {
            width: 0.8,
            'line-color': dark ? 'rgba(150,160,185,0.2)' : 'rgba(80,88,105,0.22)',
            'curve-style': 'bezier',
            'control-point-step-size': 52,
            'control-point-weight': 0.55,
            'target-arrow-shape': 'none',
            'transition-property': 'opacity, width, line-color',
            'transition-duration': 180,
          },
        },
        {
          selector: 'edge[kind = "link"]',
          style: { 'line-color': dark ? 'rgba(217,203,175,0.3)' : 'rgba(122,87,48,0.3)', width: 1 },
        },
        {
          selector: 'edge[kind = "manual"]',
          style: {
            'line-color': dark ? 'rgba(198,167,106,0.8)' : 'rgba(122,87,48,0.8)',
            width: 1.5,
            'line-style': 'solid',
            'target-arrow-shape': 'triangle',
            'target-arrow-color': dark ? 'rgba(198,167,106,0.8)' : 'rgba(122,87,48,0.8)',
            'arrow-scale': 0.55,
          },
        },
        {
          selector: 'edge[kind = "ai"]',
          style: {
            'line-color': dark ? 'rgba(155,182,201,0.75)' : 'rgba(63,98,120,0.7)',
            width: 1.4,
            'line-style': 'dotted',
            'target-arrow-shape': 'triangle',
            'target-arrow-color': dark ? 'rgba(155,182,201,0.75)' : 'rgba(63,98,120,0.7)',
            'arrow-scale': 0.5,
          },
        },
        { selector: 'edge[kind = "project"]', style: { 'line-color': 'rgba(159,185,196,0.42)', width: 1.1 } },
        { selector: 'edge[kind = "resource"]', style: { 'line-color': 'rgba(157,176,140,0.4)', width: 1.1 } },
        { selector: 'edge[kind = "snippet"]', style: { 'line-color': 'rgba(201,154,136,0.36)', width: 1 } },
        { selector: 'edge[kind = "concept"]', style: { 'line-color': 'rgba(217,179,108,0.48)', width: 1.2 } },
        {
          selector: 'edge[kind = "suggestion"]',
          style: {
            'line-color': 'rgba(217,179,108,0.95)',
            'line-style': 'dashed',
            'line-dash-pattern': [5, 6],
            width: 1.2,
            opacity: 0.85,
          },
        },
        {
          selector: 'edge.hot',
          style: { width: 1.9, opacity: 1, 'z-index': 20 },
        },
        { selector: 'edge.dim', style: { opacity: 0.05 } },
        { selector: '.hide', style: { display: 'none' } },
        { selector: 'node.ev-focus', style: { 'background-color': '#5fb3ff', 'border-color': '#cfe3ff', 'border-width': 3, 'underlay-color': '#5fb3ff', 'underlay-opacity': 0.4, 'underlay-padding': 10, 'text-opacity': 1, opacity: 1 } },
        { selector: 'node.ev-direct', style: { 'background-color': '#7fc9ff', 'border-color': '#5fb3ff', 'border-width': 2, 'text-opacity': 1, opacity: 1 } },
        { selector: 'node.ev-indirect', style: { 'background-color': '#3a5a8a', 'border-color': '#5fb3ff', 'border-opacity': 0.6, opacity: 0.8 } },
        { selector: 'node.ev-mode', style: { 'border-color': '#5fb3ff', 'border-width': 1.8 } },
        { selector: 'node.ev-dim', style: { opacity: 0.12 } },
        { selector: 'edge.ev-edge-direct', style: { 'line-color': '#5fb3ff', width: 2, opacity: 0.9 } },
        { selector: 'edge.ev-edge-dim', style: { opacity: 0.04 } },
      ],
      layout: { name: 'preset', fit: false, padding: 70 },
    });

    instance.batch(() => {
      instance.nodes().forEach((element) => {
        if (Number(element.data('size')) >= 16) element.addClass('hub');
      });
    });

    // Cytoscape measures its container once. The page can be laid out before
    // the flex area has a height (first paint, sidebar collapse, window
    // resize), so keep the canvas in sync and fit once a real box exists.
    // The fit is deferred one frame: the level effect below applies the
    // landmark classes first, and the camera must ignore hidden nodes.
    const fitView = () => {
      instance.resize();
      if (node.clientHeight <= 0 || node.clientWidth <= 0) return;
      if (viewportRef.current && !interactedRef.current) {
        instance.viewport(viewportRef.current);
        fittedRef.current = true;
        return;
      }
      // A window resize before the user explores: keep the map framed instead
      // of leaving it at the old zoom.
      if (fittedRef.current && !interactedRef.current) {
        fitVisible(instance);
      }
    };
    const observer = new ResizeObserver(fitView);
    observer.observe(node);
    fitView();

    const markInteraction = () => {
      interactedRef.current = true;
    };
    node.addEventListener('wheel', markInteraction, { passive: true });
    node.addEventListener('pointerdown', markInteraction);
    node.addEventListener('touchstart', markInteraction, { passive: true });

    const commitViewport = () => {
      const next = { pan: instance.pan(), zoom: instance.zoom() };
      viewportRef.current = next;
      setViewport({ x: next.pan.x, y: next.pan.y, zoom: next.zoom });
      applyLabelPolicy(instance);
    };

    let frame = 0;
    const onViewport = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        commitViewport();
      });
    };

    instance.on('viewport', onViewport);
    commitViewport();

    instance.on('tap', 'node', (event) => {
      const id = String(event.target.id());
      setSelectedId(id);
      const node = data.nodes.find((item) => item.id === id);
      if (node?.kind === 'concept') {
        setRegionId(null);
        instance.animate({
          center: { eles: event.target },
          zoom: Math.max(instance.zoom(), 1.15),
          duration: 380,
          easing: 'ease-in-out-cubic',
        });
      }
    });

    instance.on('dbltap', 'node', (event) => {
      const node = data.nodes.find((item) => item.id === event.target.id());
      if (node) openNode(node);
    });

    instance.on('tap', (event) => {
      if (event.target === instance) setSelectedId(null);
    });

    instance.on('tap', 'edge', (event) => {
      const kind = String(event.target.data('kind'));
      if (kind !== 'suggestion') return;
      const source = String(event.target.data('source'));
      setSelectedId(source);
    });

    instance.on('mouseover', 'node', () => {
      if (container.current) container.current.style.cursor = 'pointer';
    });
    instance.on('mouseout', 'node', () => {
      if (container.current) container.current.style.cursor = 'grab';
    });

    cy.current = instance;
    fitVisibleRef.current = () => fitVisible(instance);
    // Debug handle for development and for automated checks (`#/universe?debug`
    // style hashes). It is not part of the app contract.
    if (import.meta.env.DEV || window.location.search.includes('debug')) {
      (window as unknown as { __nexusCy?: Core }).__nexusCy = instance;
    }
    return () => {
      observer.disconnect();
      node.removeEventListener('wheel', markInteraction);
      node.removeEventListener('pointerdown', markInteraction);
      node.removeEventListener('touchstart', markInteraction);
      instance.destroy();
      cy.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elements, data, dark]);

  /* --------------------------------------------------- selection layers */

  React.useEffect(() => {
    const instance = cy.current;
    if (!instance) return;
    const selected = selectedId ? instance.getElementById(selectedId) : null;
    const selectedKind = selected?.nonempty() ? String(selected.data('kind')) : null;
    const conceptLevel = selectedKind === 'concept';

    instance.batch(() => {
      instance.elements().removeClass('dim region-dim selected hot hide label-on');
      const allNodes = instance.nodes();
      const allowed = new Set<string>();

      // Level 1: only landmarks. Level 2: a region plus its direct neighbours.
      // Level 3 (a concept): its neighbourhood only. `showAll` overrides 1.
      if (conceptLevel && selected?.nonempty()) {
        selected.closedNeighborhood().nodes().forEach((element) => {
          allowed.add(element.id());
        });
      } else if (regionId) {
        const inRegion = allNodes.filter((element) => element.data('region') === regionId);
        inRegion.union(inRegion.closedNeighborhood().nodes()).forEach((element) => {
          allowed.add(element.id());
        });
      } else if (!showAll) {
        allNodes.forEach((element) => {
          if (element.hasClass('landmark')) allowed.add(element.id());
        });
      } else {
        allNodes.forEach((element) => {
          allowed.add(element.id());
        });
      }

      allNodes.forEach((element) => {
        if (!allowed.has(element.id())) element.addClass('hide');
      });
      instance.edges().forEach((edge) => {
        if (!allowed.has(edge.source().id()) || !allowed.has(edge.target().id())) edge.addClass('hide');
      });

      if (conceptLevel && selected?.nonempty()) {
        selected.addClass('selected');
        selected.closedNeighborhood().edges().addClass('hot');
      } else if (selectedId && selected?.nonempty()) {
        const neighbourhood = selected.closedNeighborhood();
        selected.addClass('selected');
        neighbourhood.edges().addClass('hot');
        allNodes.not(neighbourhood.nodes()).addClass('dim');
        instance.edges().not(neighbourhood.edges()).addClass('dim');
      }

      applyLabelPolicy(instance);
    });

    // First real layout: fit the level that is visible now (landmarks, a
    // region, or a concept neighbourhood). Later level changes animate the
    // camera from their own handlers.
    if (!fittedRef.current && instance.width() > 0 && instance.height() > 0) {
      fitVisible(instance);
      fittedRef.current = true;
      setViewport({
        x: instance.pan().x,
        y: instance.pan().y,
        zoom: instance.zoom(),
      });
    }
  }, [selectedId, regionId, elements, showAll]);

  /* --------------------------------------------------- Eagle Vision highlight */
  React.useEffect(() => {
    const instance = cy.current;
    if (!instance || !data) return;
    instance.elements().removeClass('ev-focus ev-direct ev-indirect ev-mode ev-dim ev-edge-direct ev-edge-dim');

    if (!eagle.active) return;

    const highlight = computeEagleHighlights(
      data,
      eagleData.items?.[eagle.mode] ?? [],
      eagle.selectedItem,
      selectedId,
      (edge) => (edge as { kind?: string }).kind !== 'suggestion',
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
  }, [eagle.active, eagle.mode, eagle.selectedItem, eagleData.items, selectedId, data]);

  /* ------------------------------------------------------------- helpers */

  function applyLabelPolicy(instance: Core) {
    const zoom = instance.zoom();
    // Level 1 names only the anchors of a region; a region view names every
    // item once the camera is close enough to separate the text.
    if (!regionId) {
      instance.nodes().forEach((element) => {
        const important =
          Number(element.data('size')) >= 15 ||
          element.hasClass('kind-concept') ||
          element.hasClass('kind-project');
        if (important) element.addClass('label-on');
        else element.removeClass('label-on');
      });
    } else if (zoom >= 0.7) {
      instance.nodes().addClass('label-on');
    } else {
      instance.nodes().removeClass('label-on');
    }

    // Canvas text scales with the camera. Compensate it in steps so a name is
    // readable when the whole universe is on screen, without a style write on
    // every wheel tick.
    const bucket = Math.round(1 / Math.max(zoom, 0.3) * 2) / 2;
    if (bucket === labelBucket.current) return;
    labelBucket.current = bucket;
    const size = Math.min(24, Math.max(9.5, 9.5 * Math.min(bucket, 2.4)));
    instance.nodes().style({ 'font-size': `${size}px` });
  }

  function openNode(node: UniverseNode) {
    switch (node.kind) {
      case 'note':
        navigate(`/notes/${node.id}`);
        break;
      case 'project':
        navigate(`/projects/${node.id}`);
        break;
      case 'resource':
        navigate(`/resources?focus=${node.id}`);
        break;
      case 'snippet':
        navigate(`/vault?focus=${node.id}`);
        break;
      case 'asset':
        navigate(`/infra?asset=${node.id}`);
        break;
      default:
        setSelectedId(node.id);
    }
  }

  function selectNode(id: string, options: { center?: boolean; openRegion?: boolean } = {}) {
    const instance = cy.current;
    const node = data?.nodes.find((item) => item.id === id);
    if (!instance || !node) return;
    setSelectedId(id);
    if (options.openRegion) setRegionId(null);
    if (node.region !== regionId && options.center) setRegionId(node.region);
    instance.animate({
      center: { eles: instance.getElementById(id) },
      zoom: Math.max(instance.zoom(), 1.05),
      duration: 420,
      easing: 'ease-in-out-cubic',
    });
  }

  function focusRegion(id: string) {
    const instance = cy.current;
    if (!instance || !layout) return;
    setRegionId(id);
    setSelectedId(null);
    const members = instance.nodes().filter((element) => element.data('region') === id && !element.hasClass('hide'));
    if (members.length) {
      const frame = frameFor(instance, members);
      instance.animate({
        zoom: frame.zoom,
        pan: frame.pan,
        duration: 520,
        easing: 'ease-in-out-cubic',
      });
    } else {
      const geometry = layout.regions.find((region) => region.id === id);
      if (geometry) {
        instance.animate({
          pan: {
            x: instance.width() / 2 - geometry.x * 0.9,
            y: instance.height() / 2 - geometry.y * 0.9,
          },
          zoom: 0.9,
          duration: 520,
          easing: 'ease-in-out-cubic',
        });
      }
    }
  }

  function resetView() {
    const instance = cy.current;
    if (!instance) return;
    setRegionId(null);
    setSelectedId(null);
    window.setTimeout(() => {
      const target = instance.nodes().filter((element) => !element.hasClass('hide'));
      if (!target.length) return;
      const frame = frameFor(instance, target);
      instance.animate({
        zoom: frame.zoom,
        pan: frame.pan,
        duration: 520,
        easing: 'ease-in-out-cubic',
      });
    }, 30);
  }

  function zoomBy(factor: number) {
    const instance = cy.current;
    if (!instance) return;
    instance.animate({ zoom: instance.zoom() * factor, duration: 220 }, { easing: 'ease-out' });
  }

  const selectedNode = React.useMemo(
    () => (data && selectedId ? data.nodes.find((node) => node.id === selectedId) ?? null : null),
    [data, selectedId],
  );

  const visibleNodeCount = React.useMemo(() => {
    if (!data) return 0;
    return data.nodes.filter((node) => !hidden.has(node.region)).length;
  }, [data, hidden]);

  const suggestions = data ? data.totals.suggestions : 0;

  const searchMatches = React.useMemo(() => {
    if (!data) return [];
    const term = search.trim().toLowerCase();
    if (term.length < 2) return [];
    return data.nodes
      .filter((node) => node.label.toLowerCase().includes(term))
      .slice(0, 8);
  }, [data, search]);

  /* ------------------------------------------------------------ handlers */

  async function submitConcept(input: { name: string; description: string; region: string }) {
    setConceptError(null);
    try {
      if (conceptDialog.editing) {
        await mutations.updateConcept.mutateAsync({ id: conceptDialog.editing.id, patch: input });
      } else {
        const id = await mutations.createConcept.mutateAsync(input);
        setSelectedId(id);
      }
      setConceptDialog({ open: false, editing: null });
      toast.success(conceptDialog.editing ? 'Concepto actualizado' : 'Concepto creado');
    } catch (error) {
      setConceptError(error instanceof Error ? error.message : 'No se guardó el concepto.');
    }
  }

  async function handleRemoveLink(edge: UniverseEdge) {
    const node = selectedNode;
    if (!node) return;
    try {
      if (edge.kind === 'manual' || edge.kind === 'ai') {
        await mutations.removeNoteLink.mutateAsync({ sourceId: edge.source, targetId: edge.target });
        toast.success('Conexión eliminada');
        return;
      }
      if (edge.kind === 'concept') {
        const other = edge.source === node.id ? edge.target : edge.source;
        const otherNode = data?.nodes.find((item) => item.id === other);
        if (node.kind === 'concept' && otherNode?.kind === 'concept') {
          await mutations.unlinkConcepts.mutateAsync({
            sourceId: edge.source,
            targetId: edge.target,
          });
        } else if (node.kind === 'concept') {
          await mutations.unlinkConceptNote.mutateAsync({ conceptId: node.id, noteId: other });
        }
        toast.success('Conexión eliminada');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se eliminó la conexión.');
    }
  }

  async function handlePickerPick(id: string) {
    const node = selectedNode;
    if (!node) return;
    try {
      if (node.kind === 'concept') {
        const other = data?.nodes.find((item) => item.id === id);
        if (other?.kind === 'concept') {
          await mutations.linkConcepts.mutateAsync({ sourceId: node.id, targetId: id });
        } else {
          await mutations.linkConceptNote.mutateAsync({ conceptId: node.id, noteId: id });
        }
      } else {
        await mutations.linkNotes.mutateAsync({ sourceId: node.id, targetId: id });
      }
      setPicker({ open: false, kind: 'note' });
      toast.success('Conexión creada');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se creó la conexión.');
    }
  }

  async function runSuggestions() {
    try {
      const result = await mutations.suggest.mutateAsync();
      if (result.message) toast.info(result.message);
      else toast.success(`${result.created} propuesta${result.created === 1 ? '' : 's'} generada${result.created === 1 ? '' : 's'}. Revísalas en el mapa.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'La generación de propuestas falló.');
    }
  }

  const pickerOptions = React.useMemo(() => {
    if (!data || !selectedNode) return [];
    if (selectedNode.kind === 'concept') {
      const linked = new Set(
        data.edges
          .filter((edge) => edge.kind === 'concept' && (edge.source === selectedNode.id || edge.target === selectedNode.id))
          .map((edge) => (edge.source === selectedNode.id ? edge.target : edge.source)),
      );
      return data.nodes
        .filter((node) => node.id !== selectedNode.id && !linked.has(node.id))
        .filter((node) => node.kind === 'note' || node.kind === 'concept')
        .map((node) => ({ id: node.id, label: node.label, kind: node.kind }));
    }
    const linked = new Set(
      data.edges
        .filter((edge) => edge.source === selectedNode.id || edge.target === selectedNode.id)
        .map((edge) => (edge.source === selectedNode.id ? edge.target : edge.source)),
    );
    return data.nodes
      .filter((node) => node.kind === 'note' && node.id !== selectedNode.id && !linked.has(node.id))
      .map((node) => ({ id: node.id, label: node.label, kind: node.kind as UniverseNodeKind }));
  }, [data, selectedNode]);

  const busy =
    mutations.createConcept.isPending ||
    mutations.updateConcept.isPending ||
    mutations.linkNotes.isPending ||
    mutations.linkConceptNote.isPending ||
    mutations.linkConcepts.isPending ||
    mutations.unlinkConceptNote.isPending ||
    mutations.unlinkConcepts.isPending ||
    mutations.removeNoteLink.isPending ||
    mutations.acceptSuggestion.isPending ||
    mutations.dismissSuggestion.isPending ||
    mutations.suggest.isPending;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="chrome relative z-30 flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--border)] px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-1">
          <span className="mr-1 grid size-[26px] place-items-center rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)]">
            <Sparkles className="size-3 text-[var(--accent)]" />
          </span>
          <button
            type="button"
            onClick={resetView}
            className={cn(
              'rounded-[5px] px-1.5 py-0.5 text-[12.5px] transition-colors hover:bg-[var(--surface-2)]',
              regionId ? 'text-[var(--foreground-muted)]' : 'font-medium text-[var(--foreground)]',
            )}
          >
            Universo
          </button>
          {regionId ? (
            <>
              <ChevronRight className="size-3 shrink-0 text-[var(--foreground-subtle)]" />
              <button
                type="button"
                onClick={() => focusRegion(regionId)}
                className="flex items-center gap-1.5 rounded-[5px] px-1.5 py-0.5 text-[12.5px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-2)]"
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ background: REGION_BY_ID.get(regionId)?.color }}
                />
                {REGION_BY_ID.get(regionId)?.name}
              </button>
            </>
          ) : null}
          {selectedNode ? (
            <>
              <ChevronRight className="size-3 shrink-0 text-[var(--foreground-subtle)]" />
              <span className="max-w-[200px] truncate px-1.5 text-[12.5px] text-[var(--foreground-muted)]">
                {selectedNode.label}
              </span>
            </>
          ) : null}
        </div>

        <div className="relative ml-2 w-60">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && searchMatches[0]) {
                selectNode(searchMatches[0].id, { center: true, openRegion: true });
                setSearchOpen(false);
              }
              if (event.key === 'Escape') setSearchOpen(false);
            }}
            placeholder="Buscar una nota o concepto…"
            className="h-[28px] pl-8 text-[11.5px]"
            aria-label="Buscar un nodo en el universo"
          />
          {searchOpen && searchMatches.length ? (
            <div className="absolute left-0 top-[34px] z-40 w-72 overflow-hidden rounded-[9px] border border-[var(--border-strong)] bg-[var(--surface)] p-1 shadow-[var(--elevation-3)]">
              {searchMatches.map((match) => (
                <button
                  key={match.id}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    selectNode(match.id, { center: true, openRegion: true });
                    setSearchOpen(false);
                    setSearch('');
                  }}
                  className="flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[11.5px] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--foreground)]"
                >
                  <span
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ background: palette[match.kind] }}
                  />
                  <span className="truncate">{match.label}</span>
                  <span className="ml-auto shrink-0 text-[9px] uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
                    {KIND_LABEL[match.kind]}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-[10px] tabular-nums text-[var(--foreground-subtle)] lg:inline">
            {data ? `${visibleNodeCount} nodos · ${data.totals.edges} relaciones` : ''}
          </span>
          {data && visibleNodeCount > BUDGET && !showAll ? (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="text-[10px] text-[var(--warning)] underline decoration-dotted underline-offset-2 hover:text-[var(--foreground)]"
            >
              Mostrando {BUDGET} de {visibleNodeCount} · mostrar todo
            </button>
          ) : null}
          <Button
            variant={eagle.active ? 'secondary' : 'ghost'}
            size="sm"
            className="gap-1.5"
            onClick={eagle.toggle}
            title="Activar Eagle Vision"
          >
            <Eye />
            Eagle Vision
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5"
            onClick={runSuggestions}
            disabled={mutations.suggest.isPending}
            title="Propone notas relacionadas a partir del índice de IA. No se guarda nada sin tu aprobación."
          >
            {mutations.suggest.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
            Sugerencias
            {suggestions > 0 ? (
              <span className="ml-0.5 rounded-[3px] bg-[var(--warning-soft)] px-1 text-[9.5px] font-semibold text-[var(--warning)]">
                {suggestions}
              </span>
            ) : null}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setConceptError(null);
              setConceptDialog({ open: true, editing: null });
            }}
          >
            <Plus />
            Nuevo concepto
          </Button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden bg-[var(--background)]">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: dark
              ? 'radial-gradient(920px 640px at 30% 20%, rgba(198,167,106,0.07), transparent 70%), radial-gradient(780px 540px at 78% 62%, rgba(143,174,134,0.055), transparent 72%)'
              : 'radial-gradient(920px 640px at 30% 20%, rgba(122,87,48,0.07), transparent 70%), radial-gradient(780px 540px at 78% 62%, rgba(74,98,71,0.055), transparent 72%)',
          }}
          aria-hidden="true"
        />
        {/* Soft regions behind the graph. */}
        {layout && data ? (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500"
            aria-hidden="true"
          >
            <defs>
              {REGIONS.map((region) => (
                <radialGradient key={region.id} id={`region-${region.id}`} cx="50%" cy="48%" r="54%">
                  <stop offset="0%" stopColor={region.color} stopOpacity={dark ? 0.2 : 0.14} />
                  <stop offset="52%" stopColor={region.color} stopOpacity={dark ? 0.075 : 0.055} />
                  <stop offset="86%" stopColor={region.color} stopOpacity={dark ? 0.02 : 0.015} />
                  <stop offset="100%" stopColor={region.color} stopOpacity={0} />
                </radialGradient>
              ))}
            </defs>
            <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`}>
              {layout.regions.map((region) => {
                const definition = REGION_BY_ID.get(region.id);
                if (!definition) return null;
                const dim = hidden.has(region.id);
                const focused = !regionId || regionId === region.id;
                const radius = region.radius * 1.2;
                const count = data.regions.find((entry) => entry.id === region.id)?.count ?? 0;
                if (count === 0) return null;
                return (
                  <g
                    key={region.id}
                    opacity={dim ? 0.15 : focused ? 1 : 0.4}
                    style={{ transition: 'opacity 400ms ease' }}
                  >
                    <path
                      d={blobPath(region.id, region.x, region.y, radius)}
                      fill={`url(#region-${region.id})`}
                      stroke={definition.color}
                      strokeOpacity={focused ? 0.14 : 0.07}
                      strokeWidth={1.2 / viewport.zoom}
                    />
                    {focused
                      ? dustPoints(region.id, region.x, region.y, radius * 0.92, 9).map((dot, index) => (
                          <circle
                            key={index}
                            cx={dot.x}
                            cy={dot.y}
                            r={dot.r / Math.max(viewport.zoom, 0.5)}
                            fill={definition.color}
                            opacity={dot.o}
                          />
                        ))
                      : null}
                  </g>
                );
              })}
            </g>
          </svg>
        ) : null}

        <div ref={container} className="h-full w-full" style={{ cursor: 'grab' }} />

        {/* Region labels stay readable at any zoom. */}
        {layout && viewport.zoom > 0.03 ? (
          <div className="pointer-events-none absolute inset-0">
            {layout.regions.map((region) => {
              const definition = REGION_BY_ID.get(region.id);
              if (!definition) return null;
              const point = toScreen(
                { x: region.x, y: region.y - region.radius * 0.98 },
                { x: viewport.x, y: viewport.y },
                viewport.zoom,
              );
              const hiddenRegion = hidden.has(region.id);
              const count = data?.regions.find((entry) => entry.id === region.id)?.count ?? 0;
              return (
                <button
                  key={region.id}
                  type="button"
                  onClick={() => focusRegion(region.id)}
                  className={cn(
                    'pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-[3px] text-[10px]',
                    'backdrop-blur-md transition-[background-color,border-color,color,opacity] duration-200',
                    hiddenRegion
                      ? 'border-[var(--border)] bg-[var(--surface)]/40 text-[var(--foreground-subtle)]'
                      : regionId === region.id
                        ? 'border-[var(--border-strong)] bg-[var(--surface)]/95 font-medium text-[var(--foreground)] shadow-[var(--elevation-2)]'
                        : 'border-[var(--border)] bg-[var(--surface)]/70 text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]',
                  )}
                  style={{
                    left: point.x,
                    top: point.y,
                    opacity: viewport.zoom > 2.4 && regionId !== region.id ? 0.35 : hiddenRegion ? 0.4 : 1,
                  }}
                  title={`${definition.name} — ${count} elementos. ${definition.description}`}
                >
                  <span className="size-1.5 rounded-full" style={{ background: definition.color }} />
                  {definition.name}
                  <span className="rounded-[3px] bg-[var(--surface-3)] px-1 text-[9px] tabular-nums text-[var(--foreground-subtle)]">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Region rail: hide and show territories. */}
        <div className="absolute left-3 top-3 z-10 w-[198px] overflow-hidden rounded-[11px] border border-[var(--border)] bg-[var(--surface)]/72 text-[11px] shadow-[var(--elevation-2)] backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-[7px]">
            <span className="section-label">Territorios</span>
            <span className="text-[9px] tabular-nums text-[var(--foreground-subtle)]">
              {data?.regions.length ?? 0}
            </span>
          </div>
          <div className="scroll-thin max-h-[42vh] overflow-y-auto p-1">
            {(data?.regions ?? REGIONS.map((region) => ({ ...region, count: 0 }))).map((region) => {
              const isHidden = hidden.has(region.id);
              const active = regionId === region.id;
              return (
                <div
                  key={region.id}
                  data-active={active}
                  className={cn(
                    'group flex items-center gap-1.5 rounded-[6px] px-1.5 py-[4px] transition-colors',
                    active ? 'bg-[var(--surface-3)]' : 'hover:bg-[var(--surface-2)]',
                    isHidden && 'opacity-40',
                  )}
                >
                  <span
                    className="size-[5px] shrink-0 rounded-full"
                    style={{ background: region.color, boxShadow: `0 0 6px ${region.color}66` }}
                  />
                  <button
                    type="button"
                    onClick={() => focusRegion(region.id)}
                    className="min-w-0 flex-1 truncate text-left text-[11px] text-[var(--foreground-muted)] transition-colors group-hover:text-[var(--foreground)]"
                  >
                    {region.name}
                  </button>
                  <span className="text-[9px] tabular-nums text-[var(--foreground-subtle)]">{region.count}</span>
                  <button
                    type="button"
                    aria-label={isHidden ? `Mostrar ${region.name}` : `Ocultar ${region.name}`}
                    onClick={() =>
                      setHidden((current) => {
                        const next = new Set(current);
                        if (next.has(region.id)) next.delete(region.id);
                        else next.add(region.id);
                        return next;
                      })
                    }
                    className="text-[var(--foreground-subtle)] opacity-0 transition-opacity hover:text-[var(--foreground)] group-hover:opacity-100"
                  >
                    {isHidden ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Legend */}
        <div className="absolute bottom-3 left-3 z-10 flex flex-col gap-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface)]/72 px-2.5 py-2 text-[9.5px] shadow-[var(--elevation-2)] backdrop-blur-xl">
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[var(--foreground-muted)]">
            {(Object.keys(KIND_LABEL) as UniverseNodeKind[]).map((kind) => (
              <span key={kind} className="flex items-center gap-[5px]">
                <span
                  className={cn(
                    'size-[6px] shrink-0',
                    kind === 'project' && 'rounded-[1.5px]',
                    kind === 'resource' && 'rotate-45 rounded-[1px]',
                    kind === 'concept' && 'rounded-full ring-1 ring-[#d9b36c]/60 ring-offset-1 ring-offset-transparent',
                    kind === 'snippet' && 'rounded-[2px]',
                    kind === 'note' && 'rounded-full',
                  )}
                  style={{ background: palette[kind] }}
                />
                {KIND_LABEL[kind]}
              </span>
            ))}
          </div>
          <div className="h-px w-full bg-[var(--border)]" />
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[var(--foreground-subtle)]">
            <span className="flex items-center gap-1.5">
              <span className="h-px w-5 bg-[color-mix(in_srgb,var(--foreground-muted)_45%,transparent)]" />
              wiki
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-[1.5px] w-5 rounded bg-[var(--accent)]/80" />
              manual
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0 w-5 border-t border-dashed border-[#d9b36c]/90" />
              Propuesta de IA
            </span>
          </div>
        </div>

        {/* Zoom controls */}
        <div
          className="absolute bottom-3 z-10 flex flex-col overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface)]/75 shadow-[var(--elevation-2)] backdrop-blur-xl transition-[right] duration-300"
          style={{ right: selectedNode && data ? 368 : 12 }}
        >
          <ZoomButton label="Acercar" onClick={() => zoomBy(1.35)}>
            <Plus />
          </ZoomButton>
          <span className="mx-auto h-px w-5 bg-[var(--border)]" />
          <ZoomButton label="Alejar" onClick={() => zoomBy(1 / 1.35)}>
            <Minus />
          </ZoomButton>
          <span className="mx-auto h-px w-5 bg-[var(--border)]" />
          <ZoomButton label="Ajustar todo el universo" onClick={resetView}>
            <Maximize2 />
          </ZoomButton>
          <ZoomButton
            label="Centrar en la selección"
            onClick={() => {
              const instance = cy.current;
              if (selectedId) selectNode(selectedId, { center: true });
              else if (instance)
                instance.animate({
                  pan: { x: instance.width() / 2, y: instance.height() / 2 },
                  zoom: 0.35,
                  duration: 400,
                });
            }}
          >
            <Compass />
          </ZoomButton>
        </div>

        {universe.isPending ? (
          <div className="absolute inset-0 z-0 flex items-center justify-center gap-2 text-xs text-[var(--foreground-muted)]">
            <Loader2 className="size-3.5 animate-spin" />
            Dibujando tu universo…
          </div>
        ) : null}
        {universe.isError ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-6">
            <ErrorState error={universe.error} onRetry={() => void universe.refetch()} />
          </div>
        ) : null}
        {!universe.isPending && !universe.isError && (data?.nodes.length ?? 0) === 0 ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-6">
            <EmptyState
              icon={Compass}
              title="Aún no hay nodos en el universo"
              description="Crea una nota, un proyecto o un concepto para que aparezca aquí. El universo solo muestra datos reales."
            />
          </div>
        ) : null}

        {selectedNode && data ? (
          <NodePanel
            node={selectedNode}
            data={data}
            busy={busy}
            onClose={() => setSelectedId(null)}
            onOpen={openNode}
            onSelect={(id) => selectNode(id, { center: true })}
            onRemoveLink={handleRemoveLink}
            onEditConcept={() =>
              setConceptDialog({
                open: true,
                editing: selectedNode,
              })
            }
            onDeleteConcept={() => {
              if (!window.confirm(`¿Eliminar el concepto «${selectedNode.label}»? Se quitan sus vínculos con notas; las notas permanecen.`)) return;
              mutations.removeConcept.mutate(selectedNode.id, {
                onSuccess: () => {
                  setSelectedId(null);
                  toast.success('Concepto eliminado');
                },
                onError: (error) => toast.error(error.message),
              });
            }}
            onConnect={() => setPicker({ open: true, kind: selectedNode.kind === 'concept' ? 'concept' : 'note' })}
            onAccept={(id) =>
              mutations.acceptSuggestion.mutate(id, {
                onSuccess: () => toast.success('Propuesta aceptada. El enlace ya está guardado.'),
                onError: (error) => toast.error(error.message),
              })
            }
            onDismiss={(id) =>
              mutations.dismissSuggestion.mutate(id, {
                onSuccess: () => toast.success('Propuesta descartada'),
                onError: (error) => toast.error(error.message),
              })
            }
          />
        ) : null}

        {data && data.nodes.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="pointer-events-auto max-w-[340px] rounded-[14px] border border-[var(--border)] bg-[var(--surface)]/85 p-6 text-center shadow-[var(--elevation-3)] backdrop-blur-xl">
              <div className="mx-auto mb-3 grid size-10 place-items-center rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]">
                <Orbit className="size-[18px] text-[var(--accent)]" />
              </div>
              <p className="text-[13.5px] font-medium text-[var(--foreground)]">Tu universo está vacío</p>
              <p className="mx-auto mt-1.5 max-w-[30ch] text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
                Crea una nota, etiquétala o añade un concepto. Cada elemento ocupa su lugar en una región.
              </p>
            </div>
          </div>
        ) : null}
      </div>

      <ConceptDialog
        open={conceptDialog.open}
        onOpenChange={(open) => setConceptDialog({ open, editing: open ? conceptDialog.editing : null })}
        initial={
          conceptDialog.editing
            ? {
                name: conceptDialog.editing.label,
                description: conceptDialog.editing.excerpt,
                region: conceptDialog.editing.region,
              }
            : null
        }
        pending={mutations.createConcept.isPending || mutations.updateConcept.isPending}
        error={conceptError}
        onSubmit={submitConcept}
      />

      <PickerDialog
        open={picker.open}
        onOpenChange={(open) => setPicker({ ...picker, open })}
        title={selectedNode?.kind === 'concept' ? 'Conectar una nota o un concepto' : 'Conectar una nota'}
        hint={
          selectedNode?.kind === 'concept'
            ? 'El vínculo del concepto se guarda al instante y no cambia el texto de la nota.'
            : 'El vínculo manual se guarda aparte de los [[enlaces wiki]] y se puede quitar después.'
        }
        options={pickerOptions}
        pending={busy}
        onPick={handlePickerPick}
      />
    </div>
  );
}

function ZoomButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="motion-press grid size-[30px] place-items-center text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--foreground)] [&_svg]:size-3.5"
    >
      {children}
    </button>
  );
}

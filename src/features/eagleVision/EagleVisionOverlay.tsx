import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Crosshair,
  Eye,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/card';
import { useEagleVision } from './EagleVisionContext';
import { useEagleVisionData } from './useEagleVisionData';
import { EAGLE_MODES, modeColor, modeLabel } from './perception';
import type { EagleItem, EagleVisionMode } from '@/types';
import { api } from '@/services/api';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/services/repos';

const MODE_DESC: Record<EagleVisionMode, string> = {
  connections: 'Relaciones reales entre notas, conceptos y proyectos.',
  discoveries: 'Áreas poco documentadas, conceptos sin desarrollar y regiones con poca actividad.',
  anomalies: 'Notas vacías, referencias rotas, relaciones inconsistentes y proyectos sin documentación.',
  memories: 'Memory Fragments y sus notas o proyectos relacionados.',
  objectives: 'Misiones, secuencias y objetivos pendientes del Animus.',
};

export function EagleVisionOverlay() {
  const ev = useEagleVision();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { items, loading } = useEagleVisionData(ev.active || ev.phase !== 'idle');
  const [saving, setSaving] = React.useState<string | null>(null);
  const [confirmSave, setConfirmSave] = React.useState<EagleItem | null>(null);

  const visible = ev.active || ev.phase === 'activating' || ev.phase === 'deactivating';

  const selected = React.useMemo<EagleItem | null>(() => {
    if (!ev.selectedItem) return null;
    for (const mode of EAGLE_MODES) {
      const found = items[mode].find((item) => item.id === ev.selectedItem);
      if (found) return found;
    }
    return null;
  }, [ev.selectedItem, items]);

  const phaseClass =
    ev.phase === 'activating'
      ? 'ev-activating'
      : ev.phase === 'deactivating'
        ? 'ev-deactivating'
        : ev.active
          ? 'ev-active'
          : '';

  async function saveAsFragment(item: EagleItem) {
    setSaving(item.id);
    try {
      await api.memoryFragments.create({
        category: 'discovery',
        title: item.title,
        description: item.description ?? '',
        reason: `Descubierto con Eagle Vision (${modeLabel(ev.mode)}).`,
        noteIds: item.noteId ? [item.noteId] : [],
        projectIds: item.projectId ? [item.projectId] : [],
        tags: [],
        status: 'new',
      });
      await qc.invalidateQueries({ queryKey: queryKeys.memoryFragments });
      toast.success('Descubrimiento guardado como Memory Fragment.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar.');
    } finally {
      setSaving(null);
      setConfirmSave(null);
    }
  }

  function openItem(item: EagleItem) {
    if (item.noteId) {
      navigate(`/notes/${item.noteId}`);
      ev.deactivate();
    } else if (item.projectId) {
      navigate(`/projects/${item.projectId}`);
      ev.deactivate();
    } else if (item.memoryId) {
      navigate('/memory');
      ev.deactivate();
    }
  }

  if (!visible) return null;

  const reduced = ev.reducedMotion;

  return (
    <div className={`ev-root ${phaseClass} ${reduced ? 'ev-reduced' : ''}`} role="dialog" aria-label="Eagle Vision">
      {/* Dim layer */}
      <div className="ev-dim" />
      <div className="ev-grid" />

      {/* Cinematic activation layers */}
      <div className="ev-pulse" />
      <div className="ev-scanwave" />
      <div className="ev-sweep" />

      {/* Ambient lighting while active */}
      <div className="ev-ambient" />

      {/* Indicator */}
      <div className="ev-indicator">
        <span className="ev-sync-dot" />
        <Eye className="size-3.5" />
        <span>EAGLE VISION ACTIVE</span>
        <span className="ev-mode-pill" style={{ color: modeColor(ev.mode), borderColor: modeColor(ev.mode) }}>
          {modeLabel(ev.mode)}
        </span>
      </div>

      {/* Top controls */}
      <div className="ev-controls">
        <div className="ev-mode-tabs">
          {EAGLE_MODES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => ev.setMode(m)}
              className={`ev-mode-tab ${ev.mode === m ? 'ev-mode-tab-active' : ''}`}
              style={ev.mode === m ? { color: modeColor(m), borderColor: modeColor(m) } : undefined}
            >
              <span className="ev-mode-dot" style={{ background: modeColor(m) }} />
              {modeLabel(m)}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="icon-sm" onClick={ev.deactivate} aria-label="Cerrar Eagle Vision">
          <X />
        </Button>
      </div>

      {/* Legend */}
      <div className="ev-legend">
        <span className="ev-legend-title">Leyenda</span>
        {EAGLE_MODES.map((m) => (
          <span key={m} className="ev-legend-item">
            <span className="ev-legend-dot" style={{ background: modeColor(m) }} />
            {modeLabel(m)}
          </span>
        ))}
        <span className="ev-legend-note">{MODE_DESC[ev.mode]}</span>
      </div>

      {/* Side panel */}
      <aside className="ev-panel">
        <div className="ev-panel-header">
          <Crosshair className="size-3.5" style={{ color: modeColor(ev.mode) }} />
          <span>{modeLabel(ev.mode)}</span>
          <Badge variant="outline" className="ml-auto">
            {items[ev.mode].length}
          </Badge>
        </div>
        {loading ? (
          <div className="ev-panel-loading">
            <Loader2 className="animate-spin" />
            <span>Percepción en curso…</span>
          </div>
        ) : items[ev.mode].length === 0 ? (
          <div className="ev-panel-empty">Sin elementos para este filtro.</div>
        ) : (
          <div className="ev-panel-list">
            {items[ev.mode].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => ev.setSelectedItem(item.id)}
                className={`ev-item ${ev.selectedItem === item.id ? 'ev-item-selected' : ''}`}
              >
                <span className="ev-item-dot" style={{ background: modeColor(ev.mode) }} />
                <span className="ev-item-title">{item.title}</span>
                {item.subtitle ? <span className="ev-item-sub">{item.subtitle}</span> : null}
                {item.severity ? (
                  <span className={`ev-sev ev-sev-${item.severity}`}>{item.severity}</span>
                ) : null}
              </button>
            ))}
          </div>
        )}

        {selected ? (
          <div className="ev-detail">
            <div className="ev-detail-title">{selected.title}</div>
            {selected.subtitle ? <div className="ev-detail-sub">{selected.subtitle}</div> : null}
            {selected.description ? <div className="ev-detail-desc">{selected.description}</div> : null}
            <div className="ev-detail-kind">Tipo: {selected.kind}</div>
            {selected.connections.length > 0 ? (
              <div className="ev-detail-conns">
                <span className="ev-detail-label">Conexiones reales:</span>
                <span>{selected.connections.length}</span>
              </div>
            ) : null}
            <div className="ev-detail-actions">
              {(selected.noteId || selected.projectId || selected.memoryId) ? (
                <Button size="sm" variant="secondary" onClick={() => openItem(selected)}>
                  Abrir
                </Button>
              ) : null}
              {ev.mode === 'discoveries' || ev.mode === 'anomalies' ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmSave(selected)}
                  disabled={saving === selected.id}
                >
                  {saving === selected.id ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  Guardar como Memory Fragment
                </Button>
              ) : null}
            </div>
            {confirmSave?.id === selected.id ? (
              <div className="ev-confirm">
                <span>¿Guardar este descubrimiento como Memory Fragment?</span>
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={() => saveAsFragment(selected)}>Confirmar</Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmSave(null)}>Cancelar</Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </aside>
    </div>
  );
}

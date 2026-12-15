import * as React from 'react';
import { Link } from 'react-router-dom';
import { Activity, Archive, ChevronRight, Info, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, Skeleton, Spinner } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAnimus } from '@/hooks/useAnimus';
import { useCompanion } from '@/features/companion/CompanionContext';
import { cn, relativeTime } from '@/lib/utils';
import type { AnimusCategory } from '@/types';

/**
 * Global synchronisation, on the Dashboard. Every number comes from the
 * `/api/animus` snapshot, which is computed from SQLite on each read.
 */
export function AnimusPanel() {
  const animus = useAnimus();
  const { setOpen } = useCompanion();
  const [details, setDetails] = React.useState(false);
  const snapshot = animus.data;

  const percent = snapshot?.percent ?? 0;
  const updated = snapshot ? relativeTime(snapshot.updatedAt) : null;

  return (
    <>
      <Card className="relative overflow-hidden">
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-20" aria-hidden="true" />
        <div className="relative px-4 pb-3.5 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="size-3.5 text-[var(--accent)]" />
            <h2 className="section-label">Animus · Sincronización</h2>
            <Badge variant={percent >= 50 ? 'accent' : 'outline'} className="ml-auto">
              {snapshot?.lastMilestone ? snapshot.lastMilestone.label : 'Sin hitos todavía'}
            </Badge>
            <button
              type="button"
              onClick={() => void animus.refetch()}
              className={cn('grid size-6 place-items-center rounded-[5px] text-[var(--foreground-subtle)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]', animus.isFetching && 'animus-sync-pulse')}
              aria-label="Recalcular la sincronización"
            >
              {animus.isFetching ? <Spinner className="size-3" /> : <RefreshCw className="size-3" />}
            </button>
          </div>

          {animus.isError ? (
            <p className="mt-3 text-[11.5px] text-[var(--danger)]">
              No se pudo calcular la sincronización. {animus.error instanceof Error ? animus.error.message : ''}
            </p>
          ) : (
            <>
              <div className="mt-2.5 flex items-end justify-between gap-3">
                <div className="flex items-end gap-2">
                  <span key={`p-${percent}`} className="animus-percent display text-[38px] leading-none tabular-nums text-[var(--foreground)]">
                    {snapshot ? percent : '—'}
                    <span className="ml-0.5 text-[17px] text-[var(--foreground-subtle)]">%</span>
                  </span>
                  <span className="pb-1.5 text-[10.5px] leading-tight text-[var(--foreground-subtle)]">
                    {snapshot ? `en vivo: ${snapshot.computed} %` : 'calculando'}
                    {updated ? <span className="block">actualizado {updated}</span> : null}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDetails(true)}
                  className="inline-flex items-center gap-1 pb-1 text-[10.5px] font-medium text-[var(--accent)] transition-colors hover:underline"
                >
                  Desglose
                  <ChevronRight className="size-3" />
                </button>
              </div>

              <div className="animus-track mt-2 h-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Sincronización global">
                <div className="animus-fill" style={{ width: `${percent}%` }}>
                  <span className="animus-scan" />
                </div>
              </div>

              <MilestoneRail snapshot={snapshot} />

              <ul className="motion-stagger mt-2.5 grid gap-1.5 sm:grid-cols-2">
                {snapshot
                  ? snapshot.categories.map((category) => <CategoryRow key={category.id} category={category} />)
                  : Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-[26px]" />)}
              </ul>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2.5">
                <p className="min-w-0 flex-1 text-[10.5px] leading-relaxed text-[var(--foreground-muted)]">
                  {snapshot?.nextMilestone
                    ? `Siguiente hito: ${snapshot.nextMilestone.label} al ${snapshot.nextMilestone.percent} %.`
                    : snapshot
                      ? 'Todos los hitos desbloqueados.'
                      : 'Leyendo tu biblioteca…'}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-[10.5px]"
                  onClick={() => {
                    setOpen(true);
                  }}
                >
                  <Sparkles className="size-3" />
                  Preguntar
                </Button>
                <Button asChild variant="ghost" size="sm" className="h-6 text-[10.5px]">
                  <Link to="/animus">
                    <Archive className="size-3" />
                    Archivo
                  </Link>
                </Button>
                <Button variant="secondary" size="sm" className="h-6 text-[10.5px]" onClick={() => setDetails(true)}>
                  Cómo subir
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>

      <Dialog open={details} onOpenChange={setDetails}>
        <DialogContent size="md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Desglose de sincronización</DialogTitle>
            <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
              Cada categoría pesa lo que indica la barra. El porcentaje global es la suma ponderada de lo que hay
              ahora: si borras contenido, baja. El historial de análisis se guarda aparte.
            </p>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {snapshot ? (
              <>
                {snapshot.categories.map((category) => (
                  <div key={category.id} className="space-y-1 rounded-[9px] border border-[var(--border)] px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12px] font-medium text-[var(--foreground)]">{category.label}</p>
                      <span className="text-[10.5px] tabular-nums text-[var(--foreground-subtle)]">
                        {category.value}/{category.target} · {Math.round(category.progress * 100)} % · peso{' '}
                        {Math.round(category.weight * 100)} %
                      </span>
                    </div>
                    <p className="text-[10.5px] leading-relaxed text-[var(--foreground-muted)]">{category.description}</p>
                    <div className="animus-track h-1.5">
                      <div className="animus-fill" style={{ width: `${Math.round(category.progress * 100)}%` }} />
                    </div>
                    <ul className="space-y-0.5 pt-1 text-[10.5px] leading-relaxed text-[var(--foreground-muted)]">
                      {category.actions.map((action) => (
                        <li key={action}>· {action}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-2 rounded-[9px] bg-[var(--surface-2)] px-3 py-2 text-[10.5px] text-[var(--foreground-muted)]">
                  <Info className="size-3.5 shrink-0 text-[var(--foreground-subtle)]" />
                  <span>
                    Los objetivos se cambian en Configuración → Compañero. El porcentaje siempre describe la
                    biblioteca actual; los hitos ya alcanzados se conservan como historial.
                  </span>
                </div>
              </>
            ) : (
              <Skeleton className="h-24" />
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CategoryRow({ category }: { category: AnimusCategory }) {
  const percent = Math.round(category.progress * 100);
  return (
    <li
      className="animus-category-row flex items-center gap-2"
      title={`${category.description}\n${category.actions.join('\n')}`}
    >
      <span className="w-[74px] shrink-0 truncate text-[10.5px] text-[var(--foreground-muted)]">{category.label}</span>
      <span className="animus-track h-1 flex-1">
        <span
          className={cn('animus-fill block', percent === 100 && 'bg-[var(--success)]')}
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className="w-[30px] shrink-0 text-right text-[9.5px] tabular-nums text-[var(--foreground-subtle)]">
        {percent} %
      </span>
    </li>
  );
}

function MilestoneRail({ snapshot }: { snapshot: ReturnType<typeof useAnimus>['data'] }) {
  if (!snapshot) return <div className="mt-3 h-4" />;
  return (
    <div className="relative mt-3 h-4" aria-hidden="true">
      <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--border)]" />
      {snapshot.milestones.map((milestone) => {
        const reached = Boolean(milestone.unlockedAt);
        return (
          <span
            key={milestone.key}
            title={`${milestone.label} · ${milestone.percent} %`}
            className={cn(
              'absolute top-1/2 size-[7px] -translate-x-1/2 -translate-y-1/2 rotate-45 border',
              reached
                ? 'border-[var(--accent)] bg-[var(--accent)]'
                : 'border-[var(--border-strong)] bg-[var(--surface)]',
            )}
            style={{ left: `${milestone.percent}%` }}
          />
        );
      })}
    </div>
  );
}

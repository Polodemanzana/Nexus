import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  FileText,
  GitMerge,
  Link2,
  Loader2,
  Network,
  Plus,
  Save,
  Search,
  Server,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge, Card, Skeleton } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { useInfraAssets, useInfraAsset, useInfraImports, useInfraImport, useInfraMerges, useInfraMutations, useInfraOverview } from '@/hooks/useInfra';
import { useNotes } from '@/hooks/useNotes';
import { useProjects } from '@/hooks/useProjects';
import { cn, formatDateTime } from '@/lib/utils';
import type { InfraCandidate } from '@/features/infra/analyze';
import type {
  InfraAsset,
  InfraAssetDetail,
  InfraAssetKind,
  InfraImportItem,
  InfraMatch,
  InfraRelationDraft,
} from '@/types';

const KIND_LABEL: Record<InfraAssetKind, string> = {
  server: 'Servidor',
  vm: 'Máquina virtual',
  workstation: 'Puesto de trabajo',
  device: 'Dispositivo',
  domain: 'Dominio',
  network: 'Red',
  operating_system: 'Sistema operativo',
  application: 'Aplicación',
  service: 'Servicio',
  database: 'Base de datos',
  agent: 'Agente',
  tool: 'Herramienta',
  user: 'Usuario',
  group: 'Grupo',
  other: 'Otro',
};

const RELATION_LABEL: Record<string, string> = {
  monitors: 'supervisa',
  installed_on: 'está instalado en',
  hosts: 'aloja',
  runs: 'ejecuta',
  depends_on: 'depende de',
  member_of: 'pertenece a',
  belongs_to_network: 'está en la red',
  manages: 'administra',
  uses: 'usa',
  protects: 'protege',
  part_of: 'forma parte de',
};

const SECTIONS: { id: 'match' | 'new' | 'relation'; title: string; hint: string }[] = [
  {
    id: 'new',
    title: 'Nuevas fichas detectadas',
    hint: 'No coinciden con nada de tu inventario. Acepta las que sean reales.',
  },
  {
    id: 'match',
    title: 'Coincidencias con fichas existentes',
    hint: 'Comparten datos con una ficha guardada. Tú decides si es la misma máquina.',
  },
  {
    id: 'relation',
    title: 'Relaciones que NEXUS propone',
    hint: 'Solo se guardan cuando las aceptas. Cada una indica su origen y su confianza.',
  },
];

function confidenceLabel(value: number): string {
  return `${Math.round(value * 100)} %`;
}

export function InfraPage() {
  const [params] = useSearchParams();
  const [tab, setTab] = React.useState('assets');
  const [search, setSearch] = React.useState('');
  const [kind, setKind] = React.useState<InfraAssetKind | 'all'>('all');
  const [detailId, setDetailId] = React.useState<string | null>(params.get('asset'));
  const [importId, setImportId] = React.useState<string | null>(null);
  const [mergeSources, setMergeSources] = React.useState<string[]>([]);
  const [mergeOpen, setMergeOpen] = React.useState(false);
  const [pendingDelete, setPendingDelete] = React.useState<InfraAsset | null>(null);
  const importInput = React.useRef<HTMLInputElement>(null);

  const overview = useInfraOverview();
  const assets = useInfraAssets({ search, kind });
  const imports = useInfraImports();
  const session = useInfraImport(importId);
  const detail = useInfraAsset(detailId);
  const merges = useInfraMerges();
  const mutations = useInfraMutations();

  React.useEffect(() => {
    const requested = params.get('asset');
    if (requested) setDetailId(requested);
  }, [params]);

  const runImport = async (files: File[]) => {
    if (!files.length) return;
    try {
      const payload = await Promise.all(
        files.map(async (file) => ({ name: file.name, content: await file.text() })),
      );
      const result = await mutations.analyze.mutateAsync(payload);
      setImportId(result.id);
      setTab('review');
      const pending = result.items.filter((item) => item.status === 'pending').length;
      toast.success(`Análisis terminado: ${pending} propuestas para revisar. Ninguna ficha se ha guardado todavía.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'El análisis falló.');
    }
  };

  const accept = async (item: InfraImportItem, createNewInstead = false) => {
    try {
      await mutations.acceptItem.mutateAsync({ id: item.id, createNewInstead });
      toast.success(createNewInstead ? 'Ficha nueva creada.' : 'Propuesta aceptada.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo aceptar la propuesta.');
    }
  };

  const reject = async (item: InfraImportItem) => {
    try {
      await mutations.rejectItem.mutateAsync(item.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo rechazar la propuesta.');
    }
  };

  return (
    <div className="page page-wide">
      <PageHeader
        eyebrow="Explorar"
        title="Infraestructura"
        description="Inventario real de servidores, servicios, redes y relaciones. La importación analiza los archivos en este equipo y nunca guarda nada sin tu confirmación."
        actions={
          <>
            <Button size="sm" onClick={() => importInput.current?.click()} disabled={mutations.analyze.isPending}>
              {mutations.analyze.isPending ? <Loader2 className="animate-spin" /> : <Upload />}
              Importar inventario
            </Button>
            <input
              ref={importInput}
              type="file"
              accept=".csv,.tsv,.json,.md,.markdown,.txt"
              multiple
              className="hidden"
              onChange={async (event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                await runImport(files);
              }}
            />
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Fichas" value={overview.data?.assets ?? 0} icon={Server} />
        <Stat label="Relaciones confirmadas" value={overview.data?.confirmed ?? 0} icon={Link2} />
        <Stat label="Propuestas pendientes" value={overview.data?.pendingImports ?? 0} icon={Network} />
        <Stat label="Fusiones registradas" value={overview.data?.merges.length ?? 0} icon={GitMerge} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="assets">Fichas</TabsTrigger>
          <TabsTrigger value="review">
            Revisión
            {overview.data?.pendingImports ? (
              <span className="rounded-full bg-[var(--accent-soft)] px-1.5 text-[9.5px] text-[var(--accent)]">
                {overview.data.pendingImports}
              </span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="merges">Fusiones</TabsTrigger>
        </TabsList>

        {/* ------------------------------------------------------------ fichas */}
        <TabsContent value="assets">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 max-w-xs flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por nombre, hostname, IP o dominio…"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value as InfraAssetKind | 'all')}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
            >
              <option value="all">Todos los tipos</option>
              {Object.entries(KIND_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <span className="ml-auto text-[10.5px] text-[var(--foreground-subtle)]">
              {assets.data?.length ?? 0} fichas
            </span>
          </div>

          {assets.isPending ? (
            <div className="grid gap-2 md:grid-cols-2">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          ) : assets.isError ? (
            <ErrorState error={assets.error} onRetry={() => void assets.refetch()} />
          ) : (assets.data ?? []).length === 0 ? (
            <EmptyState
              icon={Server}
              title="Aún no hay fichas de infraestructura"
              description="Importa un CSV, un JSON o un Markdown con equipos, IP y servicios. NEXUS propondrá fichas y relaciones; nada se guarda hasta que lo aceptes."
              action={
                <Button size="sm" onClick={() => importInput.current?.click()}>
                  <Upload /> Importar inventario
                </Button>
              }
            />
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {(assets.data ?? []).map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => setDetailId(asset.id)}
                  className="card-library flex flex-col gap-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition-colors hover:border-[var(--border-strong)]"
                >
                  <div className="flex items-center gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-[6px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent)]">
                      <Server className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--foreground)]">
                      {asset.name}
                    </span>
                    <Badge variant="outline">{KIND_LABEL[asset.kind]}</Badge>
                  </div>
                  <p className="truncate font-mono text-[10.5px] text-[var(--foreground-muted)]">
                    {[asset.hostname, asset.fqdn, asset.domain].filter(Boolean).join(' · ') || 'Sin hostname'}
                  </p>
                  <p className="line-clamp-1 text-[10.5px] text-[var(--foreground-subtle)]">
                    {[asset.os, asset.environment, asset.description].filter(Boolean).join(' · ') || 'Sin datos técnicos'}
                  </p>
                  <p className="text-[9.5px] text-[var(--foreground-subtle)]">
                    {asset.identifier_count ?? 0} identificadores · {asset.relation_count ?? 0} relaciones
                  </p>
                </button>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ------------------------------------------------------------ review */}
        <TabsContent value="review">
          <div className="space-y-4">
            <Card className="p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[12px] font-medium text-[var(--foreground)]">Revisiones de importación</p>
                  <p className="text-[10.5px] text-[var(--foreground-muted)]">
                    Cada análisis queda guardado como una sesión. Puedes cerrar NEXUS y continuar la revisión después.
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => importInput.current?.click()}>
                  <Plus /> Nuevo análisis
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(imports.data ?? []).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setImportId(item.id)}
                    className={cn(
                      'rounded-md border px-2 py-1 text-[10.5px]',
                      importId === item.id
                        ? 'border-[var(--accent)] text-[var(--foreground)]'
                        : 'border-[var(--border)] text-[var(--foreground-muted)]',
                    )}
                  >
                    {formatDateTime(item.created_at)} · {item.accepted} aceptadas · {item.pending} pendientes
                  </button>
                ))}
                {imports.isSuccess && imports.data.length === 0 ? (
                  <p className="text-[11px] text-[var(--foreground-subtle)]">Aún no hay análisis guardados.</p>
                ) : null}
              </div>
            </Card>

            {!importId ? (
              <EmptyState
                icon={FileText}
                title="Ninguna revisión abierta"
                description="Importa archivos para analizarlos, o elige una sesión guardada arriba."
              />
            ) : session.isPending ? (
              <Skeleton className="h-40" />
            ) : session.isError ? (
              <ErrorState error={session.error} onRetry={() => void session.refetch()} />
            ) : session.data ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-[var(--foreground-muted)]">
                    {session.data.files.map((file) => file.name).join(' · ')} · {session.data.items.length} propuestas ·{' '}
                    <span className="uppercase tracking-[0.08em]">{session.data.status}</span>
                  </div>
                  {session.data.status === 'review' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          await mutations.cancelSession.mutateAsync(session.data!.id);
                          toast.success('Revisión cerrada. Las propuestas pendientes se descartaron.');
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : 'No se pudo cerrar la revisión.');
                        }
                      }}
                    >
                      <X /> Cerrar revisión
                    </Button>
                  ) : null}
                </div>

                {SECTIONS.map((section) => {
                  const items = session.data.items.filter((item) => item.section === section.id);
                  if (!items.length) return null;
                  return (
                    <div key={section.id}>
                      <h2 className="text-[12.5px] font-semibold text-[var(--foreground)]">
                        {section.title} <span className="text-[var(--foreground-subtle)]">({items.length})</span>
                      </h2>
                      <p className="mb-2 text-[10.5px] text-[var(--foreground-muted)]">{section.hint}</p>
                      <div className="space-y-2">
                        {items.map((item) => (
                          <ReviewItem
                            key={item.id}
                            item={item}
                            disabled={session.data!.status !== 'review' || mutations.acceptItem.isPending}
                            onAccept={() => accept(item)}
                            onAcceptAsNew={() => accept(item, true)}
                            onReject={() => reject(item)}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}

                {session.data.items.every((item) => item.status !== 'pending') ? (
                  <p className="rounded-md border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[var(--surface-2)] px-3 py-2 text-[11px] text-[var(--success)]">
                    Revisión terminada. Las fichas y relaciones aceptadas ya están en el inventario, en el grafo y en
                    Animus.
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
        </TabsContent>

        {/* ------------------------------------------------------------ merges */}
        <TabsContent value="merges">
          {merges.isPending ? (
            <Skeleton className="h-24" />
          ) : (merges.data ?? []).length === 0 ? (
            <EmptyState
              icon={GitMerge}
              title="Aún no hay fusiones"
              description="Abre una ficha y usa «Fusionar» para unir dos o más fichas que hablan de la misma máquina."
            />
          ) : (
            <div className="space-y-2">
              {(merges.data ?? []).map((merge) => (
                <Card key={merge.id} className="flex flex-wrap items-center gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] text-[var(--foreground)]">
                      <span className="font-medium">{merge.target_name}</span> ← {merge.merged_names.join(', ')}
                    </p>
                    <p className="text-[10px] text-[var(--foreground-subtle)]">
                      {formatDateTime(merge.created_at)}
                      {merge.undone_at ? ` · deshecha ${formatDateTime(merge.undone_at)}` : ''}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={Boolean(merge.undone_at) || mutations.undoMerge.isPending}
                    onClick={async () => {
                      try {
                        await mutations.undoMerge.mutateAsync(merge.id);
                        toast.success('Fusión deshecha: cada ficha volvió a su estado anterior.');
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : 'No se pudo deshacer la fusión.');
                      }
                    }}
                  >
                    <Undo2 /> Deshacer
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <AssetDialog
        id={detailId}
        data={detail.data}
        loading={detail.isPending && Boolean(detailId)}
        onClose={() => setDetailId(null)}
        onMerge={(sources) => {
          setMergeSources(sources);
          setMergeOpen(true);
        }}
        mutations={mutations}
      />

      <MergeDialog
        open={mergeOpen}
        targetId={detailId}
        targetName={detail.data?.asset.name ?? ''}
        sources={mergeSources}
        candidates={assets.data ?? []}
        busy={mutations.merge.isPending}
        onClose={() => {
          setMergeOpen(false);
          setMergeSources([]);
        }}
        onConfirm={async (fields, sourceIds) => {
          if (!detailId) return;
          try {
            const record = await mutations.merge.mutateAsync({ targetId: detailId, sourceIds, fields });
            toast.success(`Fusión guardada (${record.merged_names.length} fichas). Puedes deshacerla en «Fusiones».`);
            setMergeOpen(false);
            setMergeSources([]);
            void detail.refetch();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : 'La fusión falló.');
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => (!open ? setPendingDelete(null) : undefined)}
        title="¿Eliminar esta ficha?"
        description={
          <>
            Se borran sus identificadores, relaciones y vínculos. Animus recalculará el porcentaje. Esta acción no se
            puede deshacer sin una copia de seguridad.
          </>
        }
        confirmLabel="Eliminar ficha"
        busy={mutations.removeAsset.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          void mutations.removeAsset
            .mutateAsync(pendingDelete.id)
            .then(() => {
              toast.success('Ficha eliminada.');
              setPendingDelete(null);
              setDetailId(null);
            })
            .catch((error: unknown) => {
              toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la ficha.');
            });
        }}
      />
      {/* The delete dialog is opened from the asset dialog through this callback. */}
      <DeleteBridge onRequest={setPendingDelete} />
    </div>
  );
}

/** Keeps the delete confirmation controlled by the page, not by the dialog. */
const deleteState: { current: ((asset: InfraAsset) => void) | null } = { current: null };

function DeleteBridge({ onRequest }: { onRequest: (asset: InfraAsset) => void }) {
  React.useEffect(() => {
    deleteState.current = onRequest;
    return () => {
      deleteState.current = null;
    };
  }, [onRequest]);
  return null;
}

function Stat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card className="flex items-center gap-3 p-3.5">
      <span className="grid size-9 place-items-center rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent)]">
        <Icon className="size-4" />
      </span>
      <div>
        <p className="text-[18px] font-medium leading-none tabular-nums text-[var(--foreground)]">{value}</p>
        <p className="mt-1 text-[9.5px] uppercase tracking-[0.09em] text-[var(--foreground-subtle)]">{label}</p>
      </div>
    </Card>
  );
}

function ReviewItem({
  item,
  disabled,
  onAccept,
  onAcceptAsNew,
  onReject,
}: {
  item: InfraImportItem;
  disabled: boolean;
  onAccept: () => void;
  onAcceptAsNew: () => void;
  onReject: () => void;
}) {
  const payload = item.payload as { candidate?: InfraCandidate; matches?: InfraMatch[]; relation?: InfraRelationDraft };
  const candidate = payload.candidate;
  const relation = payload.relation;
  const matches = payload.matches ?? [];
  const best = matches[0];
  const decided = item.status !== 'pending';

  return (
    <Card className={cn('p-3', decided && 'opacity-70')}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-[12px] font-medium text-[var(--foreground)]">{item.title}</p>
            {candidate ? <Badge variant="outline">{KIND_LABEL[candidate.kind]}</Badge> : null}
            {relation ? <Badge variant="info">{RELATION_LABEL[relation.kind] ?? relation.kind}</Badge> : null}
            {decided ? (
              <Badge variant={item.status === 'accepted' ? 'success' : 'danger'}>
                {item.status === 'accepted' ? 'Aceptada' : 'Rechazada'}
              </Badge>
            ) : null}
          </div>

          {candidate ? (
            <div className="mt-1 space-y-0.5">
              <p className="font-mono text-[10.5px] text-[var(--foreground-muted)]">
                {[candidate.hostname, candidate.fqdn, candidate.domain, candidate.os].filter(Boolean).join(' · ') ||
                  'Sin datos técnicos'}
              </p>
              {candidate.identifiers.length ? (
                <p className="text-[10px] text-[var(--foreground-subtle)]">
                  {candidate.identifiers.map((identifier) => `${identifier.kind}: ${identifier.value}`).join(' · ')}
                </p>
              ) : null}
              {candidate.mentions.length ? (
                <p className="text-[10px] text-[var(--foreground-subtle)]">
                  Detectado: {candidate.mentions.map((mention) => mention.name).join(', ')}
                </p>
              ) : null}
            </div>
          ) : null}

          {relation ? (
            <p className="mt-1 text-[10.5px] text-[var(--foreground-muted)]">
              <span className="font-medium text-[var(--foreground)]">{relation.hostName}</span>{' '}
              <span className="text-[var(--foreground-subtle)]">({KIND_LABEL[relation.hostKind]})</span>{' '}
              {relation.direction === 'to_host' ? '←' : '→'}{' '}
              <span className="font-medium text-[var(--foreground)]">{relation.targetName}</span>{' '}
              <span className="text-[var(--foreground-subtle)]">({KIND_LABEL[relation.targetKind]})</span>
              {' · '}
              {RELATION_LABEL[relation.kind] ?? relation.kind} · confianza {confidenceLabel(relation.confidence)}
              <br />
              <span className="text-[10px] text-[var(--foreground-subtle)]">{relation.evidence}</span>
            </p>
          ) : null}

          {best ? (
            <div className="mt-1.5 rounded-md border border-[color-mix(in_srgb,var(--warning)_28%,transparent)] bg-[var(--surface-2)] px-2 py-1.5">
              <p className="text-[10.5px] text-[var(--foreground)]">
                Posible coincidencia: <strong>{best.name}</strong> · confianza {confidenceLabel(best.confidence)}
              </p>
              <ul className="mt-0.5 list-inside list-disc text-[10px] text-[var(--foreground-muted)]">
                {best.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <p className="mt-0.5 text-[9.5px] text-[var(--foreground-subtle)]">
                Una IP puede cambiar o compartirse. NEXUS no fusiona nada por su cuenta.
              </p>
            </div>
          ) : null}
        </div>

        {!decided ? (
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={onAccept} disabled={disabled}>
              <Check /> {item.section === 'match' && best ? 'Incorporar a la ficha' : 'Aceptar'}
            </Button>
            {item.section === 'match' ? (
              <Button size="sm" variant="secondary" onClick={onAcceptAsNew} disabled={disabled}>
                <Plus /> Crear aparte
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={onReject} disabled={disabled}>
              <X /> Rechazar
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function AssetDialog({
  id,
  data,
  loading,
  onClose,
  onMerge,
  mutations,
}: {
  id: string | null;
  data: InfraAssetDetail | undefined;
  loading: boolean;
  onClose: () => void;
  onMerge: (sources: string[]) => void;
  mutations: ReturnType<typeof useInfraMutations>;
}) {
  const [form, setForm] = React.useState({ name: '', hostname: '', fqdn: '', domain: '', os: '', environment: '', description: '', tags: '' });
  const [noteId, setNoteId] = React.useState('');
  const [projectId, setProjectId] = React.useState('');
  const notes = useNotes({});
  const projects = useProjects({ status: 'all' });

  React.useEffect(() => {
    if (!data) return;
    setForm({
      name: data.asset.name,
      hostname: data.asset.hostname,
      fqdn: data.asset.fqdn,
      domain: data.asset.domain,
      os: data.asset.os,
      environment: data.asset.environment,
      description: data.asset.description,
      tags: data.asset.tags.join(', '),
    });
  }, [data]);

  const save = async () => {
    if (!data) return;
    try {
      await mutations.updateAsset.mutateAsync({
        id: data.asset.id,
        patch: {
          name: form.name,
          hostname: form.hostname,
          fqdn: form.fqdn,
          domain: form.domain,
          os: form.os,
          environment: form.environment,
          description: form.description,
          tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        },
      });
      toast.success('Ficha actualizada.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar la ficha.');
    }
  };

  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{data?.asset.name ?? 'Ficha'}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {loading || !data ? (
            <Skeleton className="h-40" />
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Nombre">
                  <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
                </Field>
                <Field label="Hostname">
                  <Input value={form.hostname} onChange={(event) => setForm({ ...form, hostname: event.target.value })} />
                </Field>
                <Field label="FQDN">
                  <Input value={form.fqdn} onChange={(event) => setForm({ ...form, fqdn: event.target.value })} />
                </Field>
                <Field label="Dominio">
                  <Input value={form.domain} onChange={(event) => setForm({ ...form, domain: event.target.value })} />
                </Field>
                <Field label="Sistema operativo">
                  <Input value={form.os} onChange={(event) => setForm({ ...form, os: event.target.value })} />
                </Field>
                <Field label="Entorno">
                  <Input value={form.environment} onChange={(event) => setForm({ ...form, environment: event.target.value })} />
                </Field>
                <Field label="Etiquetas (separadas por comas)" className="sm:col-span-2">
                  <Input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} />
                </Field>
                <Field label="Descripción" className="sm:col-span-2">
                  <textarea
                    value={form.description}
                    onChange={(event) => setForm({ ...form, description: event.target.value })}
                    rows={3}
                    className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11.5px] text-[var(--foreground)]"
                  />
                </Field>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" onClick={() => void save()} disabled={mutations.updateAsset.isPending}>
                  <Save /> Guardar cambios
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onMerge([data.asset.id])}>
                  <GitMerge /> Fusionar con otra ficha
                </Button>
                <Button
                  size="sm"
                  variant="danger-ghost"
                  onClick={() => deleteState.current?.(data.asset)}
                >
                  <Trash2 /> Eliminar
                </Button>
              </div>

              <section>
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
                  Identificadores
                </h3>
                <div className="flex flex-wrap gap-1">
                  {data.identifiers.map((identifier) => (
                    <span
                      key={identifier.id}
                      className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[9.5px] text-[var(--foreground-muted)]"
                    >
                      {identifier.kind}: {identifier.value}
                    </span>
                  ))}
                  {data.identifiers.length === 0 ? (
                    <p className="text-[10.5px] text-[var(--foreground-subtle)]">Sin identificadores guardados.</p>
                  ) : null}
                </div>
              </section>

              <section>
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
                  Relaciones
                </h3>
                <div className="space-y-1">
                  {data.relations.map((relation) => (
                    <div
                      key={relation.id}
                      className="flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--border)] px-2 py-1"
                    >
                      <p className="min-w-0 flex-1 text-[10.5px] text-[var(--foreground)]">
                        {relation.source_name} <ArrowRight className="inline size-2.5" /> {relation.target_name}{' '}
                        <span className="text-[var(--foreground-subtle)]">
                          ({RELATION_LABEL[relation.kind] ?? relation.kind})
                        </span>
                      </p>
                      <Badge
                        variant={
                          relation.status === 'confirmed' ? 'success' : relation.status === 'proposed' ? 'warning' : 'danger'
                        }
                      >
                        {relation.status === 'confirmed' ? 'Confirmada' : relation.status === 'proposed' ? 'Propuesta' : 'Rechazada'}
                      </Badge>
                      <span className="text-[9.5px] text-[var(--foreground-subtle)]">
                        {relation.source} · {confidenceLabel(relation.confidence)}
                      </span>
                      {relation.status !== 'confirmed' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 text-[10px]"
                          onClick={async () => {
                            try {
                              await mutations.setRelationStatus.mutateAsync({ id: relation.id, status: 'confirmed' });
                              toast.success('Relación confirmada.');
                            } catch (error) {
                              toast.error(error instanceof Error ? error.message : 'No se pudo confirmar.');
                            }
                          }}
                        >
                          <Check /> Confirmar
                        </Button>
                      ) : null}
                      {relation.status !== 'rejected' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 text-[10px]"
                          onClick={async () => {
                            try {
                              await mutations.setRelationStatus.mutateAsync({ id: relation.id, status: 'rejected' });
                              toast.success('Relación rechazada.');
                            } catch (error) {
                              toast.error(error instanceof Error ? error.message : 'No se pudo rechazar.');
                            }
                          }}
                        >
                          <X /> Rechazar
                        </Button>
                      ) : null}
                    </div>
                  ))}
                  {data.relations.length === 0 ? (
                    <p className="text-[10.5px] text-[var(--foreground-subtle)]">Sin relaciones todavía.</p>
                  ) : null}
                </div>
              </section>

              <section>
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
                  Notas y proyectos vinculados
                </h3>
                <div className="flex flex-wrap gap-1">
                  {data.links.map((link) => (
                    <span
                      key={link.id}
                      className="flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[9.5px] text-[var(--foreground-muted)]"
                    >
                      {link.entity_type === 'note' ? 'Nota' : 'Proyecto'}: {link.title ?? link.entity_id}
                      <button
                        type="button"
                        aria-label="Quitar vínculo"
                        onClick={() => void mutations.unlinkEntity.mutateAsync({ assetId: data.asset.id, entityType: link.entity_type, entityId: link.entity_id })}
                      >
                        <X className="size-2.5" />
                      </button>
                    </span>
                  ))}
                  {data.links.length === 0 ? (
                    <p className="text-[10.5px] text-[var(--foreground-subtle)]">Sin notas ni proyectos vinculados.</p>
                  ) : null}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <select
                    value={noteId}
                    onChange={(event) => setNoteId(event.target.value)}
                    className="max-w-48 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[10.5px]"
                  >
                    <option value="">Vincular una nota…</option>
                    {(notes.data ?? []).slice(0, 100).map((note) => (
                      <option key={note.id} value={note.id}>
                        {note.title}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!noteId}
                    onClick={async () => {
                      try {
                        await mutations.linkEntity.mutateAsync({ assetId: data.asset.id, entityType: 'note', entityId: noteId });
                        setNoteId('');
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : 'No se pudo vincular la nota.');
                      }
                    }}
                  >
                    <Link2 /> Vincular nota
                  </Button>
                  <select
                    value={projectId}
                    onChange={(event) => setProjectId(event.target.value)}
                    className="max-w-48 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[10.5px]"
                  >
                    <option value="">Vincular un proyecto…</option>
                    {(projects.data ?? []).map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!projectId}
                    onClick={async () => {
                      try {
                        await mutations.linkEntity.mutateAsync({ assetId: data.asset.id, entityType: 'project', entityId: projectId });
                        setProjectId('');
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : 'No se pudo vincular el proyecto.');
                      }
                    }}
                  >
                    <Link2 /> Vincular proyecto
                  </Button>
                </div>
              </section>

              {data.mergedFrom.length ? (
                <p className="text-[10.5px] text-[var(--foreground-subtle)]">
                  Fusionada desde: {data.mergedFrom.map((item) => item.name).join(', ')}
                </p>
              ) : null}
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

const MERGE_FIELDS: { key: string; label: string }[] = [
  { key: 'hostname', label: 'Hostname' },
  { key: 'fqdn', label: 'FQDN' },
  { key: 'domain', label: 'Dominio' },
  { key: 'os', label: 'Sistema operativo' },
  { key: 'environment', label: 'Entorno' },
  { key: 'description', label: 'Descripción' },
];

function MergeDialog({
  open,
  targetId,
  targetName,
  sources,
  candidates,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  targetId: string | null;
  targetName: string;
  sources: string[];
  candidates: InfraAsset[];
  busy: boolean;
  onClose: () => void;
  onConfirm: (fields: Record<string, string>, sourceIds: string[]) => void;
}) {
  const [choices, setChoices] = React.useState<Record<string, string>>({});
  const [selected, setSelected] = React.useState<string[]>([]);
  const available = candidates.filter((asset) => asset.id !== targetId);
  const included = candidates.filter((asset) => selected.includes(asset.id));

  // The dialog opens from one ficha; the user adds the others here.
  React.useEffect(() => {
    if (open) setSelected(sources.filter((id) => id !== targetId));
  }, [open, sources, targetId]);

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );
  };

  return (
    <Dialog open={open} onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Fusionar en «{targetName}»</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <p className="text-[11px] text-[var(--foreground-muted)]">
            Elige qué valor se conserva en cada campo. Las etiquetas, los identificadores y las relaciones se combinan
            siempre; no se pierde nada. La fusión queda registrada y se puede deshacer.
          </p>
          <div>
            <p className="text-[10px] uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">
              Fichas que se unen con «{targetName}»
            </p>
            <div className="mt-1 max-h-40 space-y-1 overflow-auto rounded-md border border-[var(--border)] p-1.5">
              {available.map((asset) => (
                <label key={asset.id} className="flex items-center gap-2 text-[10.5px] text-[var(--foreground)]">
                  <input
                    type="checkbox"
                    checked={selected.includes(asset.id)}
                    onChange={() => toggle(asset.id)}
                  />
                  <span className="min-w-0 flex-1 truncate">{asset.name}</span>
                  <span className="text-[9.5px] text-[var(--foreground-subtle)]">{KIND_LABEL[asset.kind]}</span>
                </label>
              ))}
              {available.length === 0 ? (
                <p className="text-[10.5px] text-[var(--foreground-subtle)]">
                  No hay otra ficha con la que fusionar. Acepta antes otra propuesta.
                </p>
              ) : null}
            </div>
            <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
              {included.map((asset) => asset.name).join(', ') || 'Ninguna seleccionada'}
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {MERGE_FIELDS.map((field) => (
              <label key={field.key} className="space-y-1 text-[10.5px] text-[var(--foreground-muted)]">
                <span>{field.label}</span>
                <select
                  value={choices[field.key] ?? 'target'}
                  onChange={(event) => setChoices({ ...choices, [field.key]: event.target.value })}
                  className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[10.5px]"
                >
                  <option value="target">Conservar el de la ficha destino</option>
                  {included.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      Tomar el de {asset.name}
                    </option>
                  ))}
                  <option value="combine">Combinar los dos textos</option>
                </select>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => onConfirm(choices, selected)} disabled={busy || !included.length}>
              {busy ? <Loader2 className="animate-spin" /> : <GitMerge />}
              Fusionar fichas
            </Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={cn('space-y-1 text-[10.5px] text-[var(--foreground-muted)]', className)}>
      <span>{label}</span>
      {children}
    </label>
  );
}

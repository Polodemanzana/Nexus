import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Archive,
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  FolderInput,
  HardDriveDownload,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, Spinner } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { ConfirmDialog } from '@/components/ui/confirm';
import { api } from '@/services/api';
import { useBackups, useMaintenanceReport, useMeta } from '@/hooks/useWorkspace';
import { useRefresh } from '@/hooks/useLibrary';
import { formatBytes, formatDateTime } from '@/lib/utils';
import type { BackupInfo } from '@/types';
import { toast } from 'sonner';

export function DataSettings() {
  const meta = useMeta();
  const report = useMaintenanceReport();
  const backups = useBackups();
  const refresh = useRefresh();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = React.useState<BackupInfo | null>(null);
  const [auto, setAuto] = React.useState({ enabled: false, intervalHours: 24, keep: 7 });
  const [folderPath, setFolderPath] = React.useState('');
  const [exportPath, setExportPath] = React.useState<string | null>(null);
  const [demoConfirm, setDemoConfirm] = React.useState(false);
  const importInput = React.useRef<HTMLInputElement>(null);
  const demo = useQuery({ queryKey: ['demo-status'], queryFn: () => api.demo.status() });

  React.useEffect(() => {
    if (backups.data?.auto) setAuto(backups.data.auto);
  }, [backups.data?.auto]);

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    try {
      await action();
    } finally {
      setBusy(null);
    }
  };

  const createBackup = () =>
    run('create', async () => {
      try {
        const info = await api.backups.create();
        toast.success(`Copia creada (${info.notes} notas, ${formatBytes(info.size)}).`);
        void backups.refetch();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'La copia de seguridad falló.');
      }
    });

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <BookOpen className="size-3.5" /> Biblioteca de ejemplo
          </CardTitle>
          <Badge variant="outline">
            {demo.data?.loaded ? `${demo.data.notes} notas de ejemplo` : 'vacía'}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
            Contenido ficticio para probar cada módulo: notas con enlaces, carpetas, etiquetas, proyectos,
            comandos de la bóveda, recursos y conceptos del Universo. No incluye credenciales ni datos reales.
          </p>
          {demo.data?.loaded ? (
            <div className="grid gap-2 text-[11.5px] sm:grid-cols-3">
              <InfoRow label="Notas" value={String(demo.data.notes)} />
              <InfoRow label="Proyectos" value={String(demo.data.projects)} />
              <InfoRow label="Comandos" value={String(demo.data.snippets)} />
              <InfoRow label="Recursos" value={String(demo.data.resources)} />
              <InfoRow label="Conceptos" value={String(demo.data.concepts)} />
              <InfoRow label="Notas en total" value={String(demo.data.totalNotes)} />
            </div>
          ) : (
            <p className="text-[11px] text-[var(--foreground-subtle)]">
              La biblioteca de ejemplo no está cargada. Puedes añadirla ahora y quitarla cuando quieras.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy === 'demo-load' || demo.data?.loaded}
              onClick={() =>
                run('demo-load', async () => {
                  try {
                    const result = await api.demo.load();
                    toast.success(`Biblioteca de ejemplo cargada: ${result.notes} notas, ${result.projects} proyectos.`);
                    void demo.refetch();
                    void report.refetch();
                    refresh();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : 'No se pudo cargar la biblioteca de ejemplo.');
                  }
                })
              }
            >
              {busy === 'demo-load' ? <Spinner className="size-3" /> : <BookOpen className="size-3.5" />}
              Cargar biblioteca de ejemplo
            </Button>
            <Button
              variant="danger-ghost"
              size="sm"
              disabled={!demo.data?.loaded || busy === 'demo-remove'}
              onClick={() => setDemoConfirm(true)}
            >
              {busy === 'demo-remove' ? <Spinner className="size-3" /> : <Trash2 className="size-3.5" />}
              Eliminar datos de demostración
            </Button>
          </div>
          <p className="text-[10.5px] leading-relaxed text-[var(--foreground-subtle)]">
            Al eliminar, NEXUS borra solo las notas, proyectos, comandos, recursos y conceptos de ejemplo. Tus
            propias notas y etiquetas se conservan. Para empezar de cero, elimina también tus notas a mano o crea
            antes una copia de seguridad.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <Database className="size-3.5" /> Almacenamiento e integridad
          </CardTitle>
          <Badge variant="outline">SQLite · local</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2 text-[11.5px] sm:grid-cols-2">
            <InfoRow label="Carpeta de datos" value={meta.data?.dataDir ?? report.data?.dataDir ?? '—'} mono />
            <InfoRow label="Versión del esquema" value={String(meta.data?.schemaVersion ?? '—')} />
            <InfoRow
              label="Comprobación de integridad"
              value={report.data?.integrity ?? 'comprobando…'}
              tone={report.data?.integrity === 'ok' ? 'success' : 'warning'}
            />
            <InfoRow
              label="Errores de clave foránea"
              value={String(report.data?.foreignKeyErrors ?? 0)}
              tone={(report.data?.foreignKeyErrors ?? 0) === 0 ? 'success' : 'danger'}
            />
            <InfoRow label="Notas" value={String(report.data?.notes ?? 0)} />
            <InfoRow label="Entradas de búsqueda" value={String(report.data?.searchEntries ?? 0)} />
            <InfoRow label="Fragmentos de IA" value={String(report.data?.indexedChunks ?? 0)} />
            <InfoRow label="Última copia" value={report.data?.lastBackup ? formatDateTime(report.data.lastBackup) : 'nunca'} />
          </div>

          {report.data?.missingAttachments.length ? (
            <div className="rounded-md border border-[var(--warning)]/40 bg-[var(--surface-2)] px-3 py-2">
              <p className="text-[11.5px] text-[var(--warning)]">Archivos adjuntos que faltan:</p>
              <p className="mt-1 font-mono text-[10.5px] text-[var(--foreground-muted)]">
                {report.data.missingAttachments.join(', ')}
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                run('rebuild', async () => {
                  try {
                    const result = await api.maintenance.rebuild();
                    toast.success(`Índice de búsqueda reconstruido. ${result.mirrorsWritten} archivos Markdown actualizados.`);
                    void report.refetch();
                    refresh();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : 'La reconstrucción falló.');
                  }
                })
              }
              disabled={busy === 'rebuild'}
            >
              {busy === 'rebuild' ? <Spinner className="size-3" /> : <RefreshCw className="size-3.5" />}
              Reconstruir índice y espejo Markdown
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void report.refetch()}>
              Comprobar integridad de nuevo
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5" /> Copias de seguridad
          </CardTitle>
          <Badge variant="outline">{backups.data?.backups.length ?? 0} guardadas</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
            <div className="flex items-center gap-2">
              <Switch
                checked={auto.enabled}
                onCheckedChange={(checked) => setAuto({ ...auto, enabled: checked })}
                aria-label="Copias de seguridad automáticas"
              />
              <span className="text-[11.5px] text-[var(--foreground)]">Copias automáticas</span>
            </div>
            <Field label="Cada (horas)" className="w-24">
              <Input
                type="number"
                min={1}
                max={168}
                value={auto.intervalHours}
                onChange={(event) => setAuto({ ...auto, intervalHours: Number(event.target.value) })}
                className="h-7 text-xs"
              />
            </Field>
            <Field label="Conservar" className="w-20">
              <Input
                type="number"
                min={1}
                max={60}
                value={auto.keep}
                onChange={(event) => setAuto({ ...auto, keep: Number(event.target.value) })}
                className="h-7 text-xs"
              />
            </Field>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                run('auto', async () => {
                  try {
                    const saved = await api.backups.setAuto(auto);
                    toast.success(saved.enabled ? 'Copias automáticas activadas.' : 'Copias automáticas desactivadas.');
                    void backups.refetch();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : 'No se pudo guardar.');
                  }
                })
              }
              disabled={busy === 'auto'}
            >
              Guardar
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={createBackup} disabled={busy === 'create'}>
              {busy === 'create' ? <Spinner className="size-3" /> : <Archive className="size-3.5" />}
              Crear una copia ahora
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void backups.refetch()}>
              Actualizar lista
            </Button>
          </div>

          <div className="space-y-1">
            {(backups.data?.backups ?? []).map((backup) => (
              <div
                key={backup.id}
                className="flex flex-wrap items-center gap-2 rounded-md border border-[var(--border)] px-2.5 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[11px] text-[var(--foreground)]">{backup.id}</p>
                  <p className="text-[10px] text-[var(--foreground-subtle)]">
                    {formatDateTime(backup.created_at)} · {backup.notes} notas · {backup.files} archivos ·{' '}
                    {formatBytes(backup.size)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-[10.5px]"
                  onClick={() =>
                    run(`validate:${backup.id}`, async () => {
                      try {
                        const result = await api.backups.validate(backup.id);
                        if (result.valid) toast.success('La copia es válida y se puede restaurar.');
                        else toast.error(`No válida: ${result.problems.join('; ')}`);
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : 'La validación falló.');
                      }
                    })
                  }
                >
                  {busy === `validate:${backup.id}` ? <Spinner className="size-2.5" /> : <CheckCircle2 className="size-3" />}
                  Validar
                </Button>
                <Button variant="ghost" size="sm" className="h-6 text-[10.5px]" onClick={() => setRestoreTarget(backup)}>
                  <RotateCcw className="size-3" />
                  Restaurar
                </Button>
                <Button
                  variant="danger-ghost"
                  size="icon-sm"
                  className="size-6"
                  aria-label="Eliminar copia de seguridad"
                  onClick={() =>
                    run(`delete:${backup.id}`, async () => {
                      try {
                        await api.backups.remove(backup.id);
                        toast.success('Copia de seguridad eliminada.');
                        void backups.refetch();
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la copia de seguridad.');
                      }
                    })
                  }
                >
                  <Trash2 className="size-3" />
                </Button>
              </div>
            ))}
            {backups.isSuccess && backups.data.backups.length === 0 ? (
              <p className="py-2 text-[11.5px] text-[var(--foreground-subtle)]">Aún no hay copias de seguridad.</p>
            ) : null}
          </div>

          <p className="text-[10.5px] leading-relaxed text-[var(--foreground-subtle)]">
            Una copia es una carpeta con una copia coherente de la base de datos, los adjuntos y un manifiesto con
            suma SHA-256. Al restaurar se verifica la suma y se comprueba la integridad primero; después se conserva
            una instantánea previa a la restauración.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <HardDriveDownload className="size-3.5" /> Exportar e importar
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                run('export', async () => {
                  try {
                    const result = await api.exportLibrary();
                    setExportPath(result.path);
                    toast.success(`Exportadas ${result.notes} notas a ${result.path}`);
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : 'La exportación falló.');
                  }
                })
              }
              disabled={busy === 'export'}
            >
              {busy === 'export' ? <Spinner className="size-3" /> : <Download className="size-3.5" />}
              Exportar la biblioteca
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <a href={api.exportDownloadUrl()} download>
                Descargar library.json
              </a>
            </Button>
          </div>
          {exportPath ? (
            <p className="break-all rounded-md bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[10.5px] text-[var(--foreground-muted)]">
              {exportPath}
            </p>
          ) : null}

          <div className="rounded-md border border-[var(--border)] px-3 py-2.5">
            <p className="text-[11.5px] font-medium text-[var(--foreground)]">Importar archivos Markdown</p>
            <p className="mb-2 mt-0.5 text-[10.5px] text-[var(--foreground-muted)]">
              Se respeta el front matter con id, título, etiquetas y carpeta. Cada archivo se convierte en una nota nueva en «Importado».
            </p>
            <input
              ref={importInput}
              type="file"
              accept=".md,.markdown,.txt"
              multiple
              className="hidden"
              onChange={async (event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                if (!files.length) return;
                setBusy('import');
                try {
                  const payload = await Promise.all(
                    files.map(async (file) => ({ name: file.name, content: await file.text() })),
                  );
                  const result = await api.import.markdown(payload, 'Imported');
                  toast.success(`Importadas ${result.imported} notas${result.skipped ? `, omitidas ${result.skipped}` : ''}.`);
                  if (result.errors.length) toast.error(result.errors.slice(0, 3).join(' · '));
                  refresh();
                  void report.refetch();
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : 'La importación falló.');
                } finally {
                  setBusy(null);
                }
              }}
            />
            <Button variant="secondary" size="sm" onClick={() => importInput.current?.click()} disabled={busy === 'import'}>
              {busy === 'import' ? <Spinner className="size-3" /> : <Upload className="size-3.5" />}
              Elegir archivos
            </Button>
          </div>

          <div className="rounded-md border border-[var(--border)] px-3 py-2.5">
            <p className="text-[11.5px] font-medium text-[var(--foreground)]">Importar una carpeta</p>
            <p className="mb-2 mt-0.5 text-[10.5px] text-[var(--foreground-muted)]">
              Lee todos los archivos .md de una carpeta local, incluidas las subcarpetas. Uso de escritorio.
            </p>
            <div className="flex flex-wrap gap-2">
              <Input
                value={folderPath}
                onChange={(event) => setFolderPath(event.target.value)}
                placeholder="/home/you/notes"
                className="h-8 max-w-sm font-mono text-[11.5px]"
              />
              <Button
                variant="secondary"
                size="sm"
                disabled={!folderPath.trim() || busy === 'importFolder'}
                onClick={() =>
                  run('importFolder', async () => {
                    try {
                      const result = await api.import.folder(folderPath.trim());
                      toast.success(`Importadas ${result.imported} notas desde la carpeta.`);
                      if (result.errors.length) toast.error(result.errors.slice(0, 3).join(' · '));
                      setFolderPath('');
                      refresh();
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : 'La importación falló.');
                    }
                  })
                }
              >
                {busy === 'importFolder' ? <Spinner className="size-3" /> : <FolderInput className="size-3.5" />}
                Importar
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={demoConfirm}
        onOpenChange={setDemoConfirm}
        title="¿Eliminar los datos de demostración?"
        description={
          <>
            Se borran las {demo.data?.notes ?? 0} notas de ejemplo, sus proyectos, comandos, recursos y conceptos.
            Tus propias notas se conservan. Esta acción no se puede deshacer sin una copia de seguridad.
          </>
        }
        confirmLabel="Eliminar datos de ejemplo"
        onConfirm={() => {
          void run('demo-remove', async () => {
            try {
              const result = await api.demo.remove();
              toast.success(`Datos de ejemplo eliminados (${result.removed} registros).`);
              setDemoConfirm(false);
              void demo.refetch();
              void report.refetch();
              refresh();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'No se pudieron eliminar los datos de ejemplo.');
            }
          });
        }}
        busy={busy === 'demo-remove'}
      />

      <ConfirmDialog
        open={restoreTarget !== null}
        onOpenChange={(open) => (open ? undefined : setRestoreTarget(null))}
        title="¿Restaurar esta copia de seguridad?"
        description={
          <>
            Tu biblioteca actual se sustituye por la copia de{' '}
            <strong>{restoreTarget ? formatDateTime(restoreTarget.created_at) : ''}</strong>. NEXUS guarda antes
            una instantánea previa, pero los cambios hechos después de esa copia no estarán en los datos restaurados.
          </>
        }
        confirmLabel="Restaurar copia"
        onConfirm={() => {
          if (!restoreTarget) return;
          void run('restore', async () => {
            try {
              const result = await api.backups.restore(restoreTarget.id);
              toast.success(`Restauradas ${result.restored.notes} notas. Copia previa: ${result.safety.id}`);
              setRestoreTarget(null);
              refresh();
              void report.refetch();
              void backups.refetch();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'La restauración falló.');
            }
          });
        }}
        busy={busy === 'restore'}
      />
    </>
  );
}

function InfoRow({
  label,
  value,
  mono,
  tone,
}: {
  label: string;
  value: string;
  mono?: boolean;
  tone?: 'success' | 'warning' | 'danger';
}) {
  const toneClass =
    tone === 'success'
      ? 'text-[var(--success)]'
      : tone === 'warning'
        ? 'text-[var(--warning)]'
        : tone === 'danger'
          ? 'text-[var(--danger)]'
          : 'text-[var(--foreground)]';
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] pb-1">
      <span className="text-[var(--foreground-subtle)]">{label}</span>
      <span className={`truncate text-right ${mono ? 'font-mono text-[10.5px]' : ''} ${toneClass}`}>{value}</span>
    </div>
  );
}

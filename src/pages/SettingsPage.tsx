import {
  Columns3,
  Eye,
  Info,
  Keyboard,
  LayoutDashboard,
  MonitorSmartphone,
  Moon,
  Palette,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, Kbd } from '@/components/ui/card';
import { PageHeader } from '@/components/common';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AiSettings } from '@/features/settings/AiSettings';
import { DataSettings } from '@/features/settings/DataSettings';
import { CompanionSettings } from '@/features/companion/CompanionSettings';
import { usePreferences } from '@/features/preferences/PreferencesContext';
import { useMeta } from '@/hooks/useWorkspace';
import { cn, modifierKey } from '@/lib/utils';

export function SettingsPage() {
  const { preferences, update } = usePreferences();
  const meta = useMeta();

  return (
    <div className="page max-w-[980px] space-y-5">
      <PageHeader
        eyebrow="Sistema"
        title="Configuración"
        description="Apariencia, proveedor de IA, datos, copias de seguridad e importación/exportación. Todo se guarda en local."
      />

      <Tabs defaultValue="workspace">
        <TabsList>
          <TabsTrigger value="workspace">
            <Palette className="size-3" /> Espacio
          </TabsTrigger>
          <TabsTrigger value="companion">
            <Sparkles className="size-3" /> Compañero
          </TabsTrigger>
          <TabsTrigger value="ai">
            <ShieldCheck className="size-3" /> IA
          </TabsTrigger>
          <TabsTrigger value="data">
            <MonitorSmartphone className="size-3" /> Datos
          </TabsTrigger>
          <TabsTrigger value="about">
            <Info className="size-3" /> Acerca de
          </TabsTrigger>
        </TabsList>

        <TabsContent value="workspace" className="space-y-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <Palette className="size-3.5" /> Apariencia
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { value: 'dark', label: 'Biblioteca nocturna', icon: Moon },
                    { value: 'light', label: 'Biblioteca natural', icon: Sun },
                    { value: 'system', label: 'Sistema', icon: MonitorSmartphone },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => update({ theme: item.value })}
                    className={cn(
                      'flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[11.5px] transition-colors',
                      preferences.theme === item.value
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border)] text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]',
                    )}
                  >
                    <item.icon className="size-3.5" />
                    {item.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
                Biblioteca nocturna: nogal oscuro, latón y verde bosque. Biblioteca natural: roble claro, pergamino y
                tonos tierra.
              </p>

              <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-2.5">
                <div>
                  <p className="text-[12px] font-medium">Densidad compacta</p>
                  <p className="text-[11px] text-[var(--foreground-muted)]">Espaciado más ajustado en listas y tarjetas.</p>
                </div>
                <Switch
                  checked={preferences.density === 'compact'}
                  onCheckedChange={(checked) => update({ density: checked ? 'compact' : 'comfortable' })}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-2.5">
                <div>
                  <p className="text-[12px] font-medium">Vista del editor por defecto</p>
                  <p className="text-[11px] text-[var(--foreground-muted)]">Edición, dividida o vista previa.</p>
                </div>
                <div className="flex items-center gap-0.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
                  {(
                    [
                      { value: 'edit', label: 'Editar', icon: Columns3 },
                      { value: 'split', label: 'Dividida', icon: LayoutDashboard },
                      { value: 'preview', label: 'Vista previa', icon: Eye },
                    ] as const
                  ).map((item) => (
                    <Button
                      key={item.value}
                      variant={preferences.editorMode === item.value ? 'secondary' : 'ghost'}
                      size="sm"
                      className="h-6 gap-1 px-2 text-[10.5px]"
                      onClick={() => update({ editorMode: item.value })}
                    >
                      <item.icon className="size-3" />
                      {item.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-2.5">
                <div>
                  <p className="text-[12px] font-medium">Atajo de Eagle Vision</p>
                  <p className="text-[11px] text-[var(--foreground-muted)]">Combinación de teclas para activar la visión de águila (ej. mod+shift+e).</p>
                </div>
                <input
                  type="text"
                  value={preferences.eagleVisionShortcut}
                  onChange={(event) => update({ eagleVisionShortcut: event.target.value })}
                  className="h-8 w-40 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 text-[11.5px] text-[var(--foreground)]"
                  aria-label="Atajo de Eagle Vision"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Secciones de Inicio</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {(
                [
                  ['showRecentNotes', 'Notas recientes'],
                  ['showActivity', 'Actividad reciente'],
                  ['showFavorites', 'Favoritos'],
                  ['showProjects', 'Proyectos recientes'],
                  ['showUnorganized', 'Notas por organizar'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-3">
                  <span className="text-[11.5px] text-[var(--foreground-muted)]">{label}</span>
                  <Switch
                    checked={preferences.dashboard[key]}
                    onCheckedChange={(checked) =>
                      update({ dashboard: { ...preferences.dashboard, [key]: checked } })
                    }
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="companion" className="space-y-3">
          <CompanionSettings />
        </TabsContent>

        <TabsContent value="ai" className="space-y-3">
          <AiSettings />
        </TabsContent>

        <TabsContent value="data" className="space-y-3">
          <DataSettings />
        </TabsContent>

        <TabsContent value="about" className="space-y-3">
          <Card>
            <CardHeader>
              <CardTitle>NEXUS</CardTitle>
              <Badge variant="outline">v{meta.data?.version ?? '1.0.0'}</Badge>
            </CardHeader>
            <CardContent className="space-y-2 text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
              <p>
                Sistema operativo de conocimiento personal. Local: notas, proyectos, recursos, adjuntos y
                embeddings viven en una base de datos SQLite y una carpeta de datos en este equipo.
              </p>
              <p>
                Sin cuenta, sin servidor y sin telemetría. Las únicas peticiones salientes ocurren cuando configuras
                un proveedor de IA, y el texto de las notas solo se envía si autorizas un proveedor remoto.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Badge variant="outline">SQLite + FTS5</Badge>
                <Badge variant="outline">React + TypeScript</Badge>
                <Badge variant="outline">Compatible con Tauri</Badge>
                <Badge variant="outline">Grafo con Cytoscape</Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <Keyboard className="size-3.5" /> Atajos de teclado
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-[11.5px]">
              {[
                ['Búsqueda global', [modifierKey(), 'K']],
                ['Captura rápida', [modifierKey(), 'Mayús', 'K']],
                ['Guardar la nota ahora', [modifierKey(), 'S']],
                ['Negrita en el editor', [modifierKey(), 'B']],
                ['Cursiva en el editor', [modifierKey(), 'I']],
                ['Enlace en el editor', [modifierKey(), 'K']],
              ].map(([label, keys]) => (
                <div key={label as string} className="flex items-center justify-between">
                  <span className="text-[var(--foreground-muted)]">{label as string}</span>
                  <span className="flex items-center gap-0.5">
                    {(keys as string[]).map((key) => (
                      <Kbd key={key}>{key}</Kbd>
                    ))}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <ShieldCheck className="size-3.5" /> Modelo de seguridad
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-[11px] leading-relaxed text-[var(--foreground-muted)]">
              <p>· La API local solo escucha en loopback y rechaza escrituras de otro origen.</p>
              <p>· Cada consulta usa parámetros vinculados; la API acepta una sentencia segura por llamada.</p>
              <p>· Las rutas de los adjuntos se resuelven dentro de la carpeta de datos; los escapes se rechazan.</p>
              <p>· Las claves de API se cifran con AES-256-GCM y un archivo local (0600), y nunca llegan a la interfaz.</p>
              <p>· El Markdown se representa con HTML crudo desactivado y salida saneada.</p>
              <p>· Las copias se validan con suma de comprobación antes de restaurar; siempre se conserva una instantánea previa.</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

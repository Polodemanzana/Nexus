import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Save, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/services/api';
import { queryKeys } from '@/services/repos';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, Spinner } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { AnimusSettings } from '@/features/settings/AnimusSettings';
import {
  COMPANION_AVATARS,
  COMPANION_FREQUENCY_LABELS,
  COMPANION_INTERVENTION_LABELS,
  COMPANION_NAME_MAX,
  COMPANION_PERSONALITY_HINTS,
  COMPANION_PERSONALITY_LABELS,
  DEFAULT_COMPANION_CONFIG,
} from '@/data/repos/companion';
import { CompanionAvatar } from './CompanionAvatar';
import { useCompanion } from './CompanionContext';
import type { CompanionConfig } from '@/types';

const AVATAR_LABELS: Record<CompanionConfig['avatar'], string> = {
  orbe: 'Orbe',
  fragmento: 'Fragmento',
  brujula: 'Brújula',
  pluma: 'Pluma',
};

/**
 * Companion personalisation. The name is free text; everything else is a
 * choice. The server validates and stores it in SQLite, so the settings survive
 * a restart and the prompt uses the same values.
 */
export function CompanionSettings() {
  const { config, configLoading } = useCompanion();
  const client = useQueryClient();
  const [form, setForm] = React.useState<CompanionConfig | null>(null);

  React.useEffect(() => {
    if (config) setForm(config);
  }, [config]);

  const save = useMutation({
    mutationFn: (patch: Partial<CompanionConfig>) => api.companion.saveConfig(patch),
    onSuccess: (next) => {
      client.setQueryData(queryKeys.companionConfig, next);
      toast.success(`Ajustes de ${next.name} guardados.`);
    },
  });

  const current = form ?? config ?? DEFAULT_COMPANION_CONFIG;

  const submit = () => {
    if (!form) return;
    const name = form.name.trim();
    if (!name) {
      toast.error('El compañero necesita un nombre.');
      return;
    }
    save.mutate({ ...form, name });
  };

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <Sparkles className="size-3.5" /> Compañero
          </CardTitle>
          <span className="text-[10.5px] text-[var(--foreground-subtle)]">
            {configLoading ? 'cargando…' : 'Guardado en este equipo'}
          </span>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Nombre"
              hint={`Hasta ${COMPANION_NAME_MAX} caracteres. Por defecto, Ordis.`}
            >
              <Input
                value={current.name}
                maxLength={COMPANION_NAME_MAX}
                onChange={(event) => setForm({ ...current, name: event.target.value })}
                disabled={!form}
              />
            </Field>
            <Field label="Personalidad" hint={COMPANION_PERSONALITY_HINTS[current.personality]}>
              <Select
                value={current.personality}
                onValueChange={(value) =>
                  setForm({ ...current, personality: value as CompanionConfig['personality'] })
                }
                disabled={!form}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(COMPANION_PERSONALITY_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {current.personality === 'personalizado' ? (
            <Field label="Instrucciones de carácter" hint="Se añaden al mensaje que recibe el modelo.">
              <Textarea
                value={current.customInstructions}
                maxLength={600}
                onChange={(event) => setForm({ ...current, customInstructions: event.target.value })}
                placeholder="Ejemplo: responde como un bibliotecario paciente, sin bromas."
                disabled={!form}
              />
            </Field>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nivel de intervenciones" hint="Cuánto contexto añade cuando responde.">
              <Select
                value={current.interventions}
                onValueChange={(value) =>
                  setForm({ ...current, interventions: value as CompanionConfig['interventions'] })
                }
                disabled={!form}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(COMPANION_INTERVENTION_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field
              label="Frecuencia de avisos"
              hint="Silenciosa no muestra avisos; los hitos se quedan en el panel y el Inicio."
            >
              <Select
                value={current.frequency}
                onValueChange={(value) => setForm({ ...current, frequency: value as CompanionConfig['frequency'] })}
                disabled={!form}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(COMPANION_FREQUENCY_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[var(--foreground-muted)]">Representación</p>
            <div className="flex flex-wrap gap-2">
              {COMPANION_AVATARS.map((avatar) => (
                <button
                  key={avatar}
                  type="button"
                  onClick={() => setForm({ ...current, avatar })}
                  disabled={!form}
                  className={
                    current.avatar === avatar
                      ? 'flex items-center gap-2 rounded-[9px] border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] text-[var(--accent)]'
                      : 'flex items-center gap-2 rounded-[9px] border border-[var(--border)] px-2.5 py-1.5 text-[11px] text-[var(--foreground-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--foreground)]'
                  }
                >
                  <CompanionAvatar avatar={avatar} size={24} animated={false} />
                  {AVATAR_LABELS[avatar]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-[var(--border)] pt-2.5">
            {(
              [
                ['greeting', 'Saludar al iniciar la sesión', 'Un saludo breve, una vez por sesión.'],
                ['spontaneous', 'Mensajes espontáneos', 'Solo cuando hay algo real que contar: hitos o documentación incompleta.'],
                ['animations', 'Animaciones del avatar', 'Microanimaciones discretas. Se desactivan con el sistema.'],
              ] as const
            ).map(([key, label, hint]) => (
              <div key={key} className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11.5px] text-[var(--foreground)]">{label}</p>
                  <p className="text-[10.5px] leading-snug text-[var(--foreground-subtle)]">{hint}</p>
                </div>
                <Switch
                  checked={current[key]}
                  onCheckedChange={(checked) => setForm({ ...current, [key]: checked })}
                  disabled={!form}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Button size="sm" onClick={submit} disabled={!form || save.isPending}>
              {save.isPending ? <Spinner className="size-3" /> : <Save className="size-3.5" />}
              Guardar ajustes del compañero
            </Button>
            <p className="text-[10.5px] text-[var(--foreground-subtle)]">
              El nombre se usa en el panel, en el Inicio y en el mensaje que recibe el modelo.
            </p>
          </div>
        </CardContent>
      </Card>

      <AnimusSettings />
    </div>
  );
}

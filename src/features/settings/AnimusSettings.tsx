import * as React from 'react';
import { Compass, Save, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, Spinner } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { useAnimus, useAnimusGoals } from '@/hooks/useAnimus';
import { ANIMUS_CATEGORY_META, DEFAULT_ANIMUS_GOALS } from '@/data/repos/animus';
import type { AnimusCategoryId, AnimusGoals } from '@/types';
import { toast } from 'sonner';

const ORDER: AnimusCategoryId[] = ['knowledge', 'exploration', 'connections', 'projects', 'mastery', 'sequences'];

/**
 * Animus objectives. Raising a target changes the share each category can
 * contribute; the percentage always describes the library as it is now.
 */
export function AnimusSettings() {
  const animus = useAnimus();
  const save = useAnimusGoals();
  const [form, setForm] = React.useState<AnimusGoals>(DEFAULT_ANIMUS_GOALS);
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (!animus.data || loaded.current) return;
    loaded.current = true;
    setForm(animus.data.goals);
  }, [animus.data]);

  const suggested = () => {
    if (!animus.data) return;
    const next = { ...form };
    for (const category of animus.data.categories) next[category.id] = category.suggestedTarget;
    setForm(next);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5">
          <Target className="size-3.5" /> Objetivos de Animus
        </CardTitle>
        <span className="text-[10.5px] text-[var(--foreground-subtle)]">
          {animus.data ? `${animus.data.percent} % sincronizado` : 'calculando…'}
        </span>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
          Cada objetivo es la cantidad de unidades que hace falta para que esa categoría llegue al 100 %. Las notas
          vacías no cuentan. Si borras contenido, el porcentaje baja: refleja lo que hay ahora, no un máximo antiguo.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          {ORDER.map((id) => {
            const category = animus.data?.categories.find((item) => item.id === id);
            return (
              <Field
                key={id}
                label={`${ANIMUS_CATEGORY_META[id].label} · objetivo`}
                hint={
                  category
                    ? `Ahora: ${category.value} de ${category.target}. Sugerido: ${category.suggestedTarget}.`
                    : undefined
                }
              >
                <Input
                  type="number"
                  min={1}
                  max={500}
                  value={form[id]}
                  onChange={(event) =>
                    setForm({ ...form, [id]: Math.min(500, Math.max(1, Number(event.target.value) || 1)) })
                  }
                />
              </Field>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={save.isPending}
            onClick={() =>
              save.mutate(form, {
                onSuccess: () => toast.success('Objetivos de Animus guardados.'),
                onError: (error) => toast.error(error.message),
              })
            }
          >
            {save.isPending ? <Spinner className="size-3" /> : <Save className="size-3.5" />}
            Guardar objetivos
          </Button>
          <Button variant="secondary" size="sm" onClick={suggested} disabled={!animus.data}>
            <Compass className="size-3.5" />
            Usar los sugeridos
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

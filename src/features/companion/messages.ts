import type { AnimusMilestone, AnimusSnapshot, CompanionConfig } from '@/types';

type MilestoneLike = Pick<AnimusMilestone, 'label' | 'percent' | 'description'>;

/**
 * Copy for the companion's presence. Everything is derived from real state
 * (Animus snapshot, traps in the library) so a message is never filler: when
 * there is nothing to say, the function returns a neutral question instead of
 * a random sentence.
 */

type Tone = CompanionConfig['personality'];

function opener(config: CompanionConfig): string {
  const tone: Tone = config.personality;
  if (tone === 'profesional') return `**${config.name}** · sistema listo.`;
  if (tone === 'sarcastico') return `Soy ${config.name}. Sí, sigo aquí, entre tus notas.`;
  if (tone === 'minimalista') return `${config.name}.`;
  if (tone === 'personalizado') return `Soy ${config.name}.`;
  return `Hola, soy ${config.name}.`;
}

export function greetingMessage(config: CompanionConfig, snapshot: AnimusSnapshot | null): string {
  if (config.personality === 'minimalista') {
    return snapshot ? `${config.name}. Sincronización al ${snapshot.percent} %.` : `${config.name}.`;
  }
  if (!snapshot) return `${opener(config)} ¿Buscamos algo en la biblioteca?`;
  if (snapshot.totals.notes === 0) {
    return `${opener(config)} La biblioteca está vacía. Crea una nota y empezamos a sincronizar.`;
  }
  return `${opener(config)} Sincronización global al **${snapshot.percent} %**. ¿Qué revisamos?`;
}

export function milestoneMessage(config: CompanionConfig, milestone: MilestoneLike): string {
  const head =
    config.personality === 'sarcastico'
      ? `Hito desbloqueado: **${milestone.label}** (${milestone.percent} %). No está mal.`
      : `Hito desbloqueado: **${milestone.label}** (${milestone.percent} %).`;
  return `${head}\n\n${milestone.description}`;
}

/**
 * A single contextual remark, chosen by priority. Returns a neutral line when
 * there is nothing worth interrupting for.
 */
export function contextualMessage(
  config: CompanionConfig,
  snapshot: AnimusSnapshot | null,
): string {
  if (!snapshot) return 'Estoy leyendo tu biblioteca…';
  if (snapshot.totals.substantiveNotes === 0) {
    return 'Todavía no hay notas con contenido suficiente. Una nota de 20 palabras ya cuenta para Conocimiento.';
  }
  if (snapshot.nextMilestone && snapshot.percent < snapshot.nextMilestone.percent) {
    const missing = snapshot.nextMilestone.percent - snapshot.percent;
    return `Estás al ${snapshot.percent} %. A ${missing} ${missing === 1 ? 'punto' : 'puntos'} del hito «${snapshot.nextMilestone.label}».`;
  }
  const weakest = [...snapshot.categories].sort((a, b) => a.progress - b.progress)[0];
  if (weakest && weakest.progress < 1) {
    return `${weakest.label} es lo que más frena la sincronización. ${weakest.actions[0] ?? ''}`.trim();
  }
  return config.personality === 'minimalista' ? 'Todo sincronizado.' : 'Todo sincronizado. Puedo resumirte o buscarte cualquier nota.';
}

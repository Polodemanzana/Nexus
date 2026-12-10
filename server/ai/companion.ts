import type { DbClient } from '@/data/db/driver';
import type {
  AnimusSnapshot,
  CompanionConfig,
  CompanionIntent,
  CompanionReply,
  CompanionSource,
} from '@/types';
import { animusRepo } from '@/data/repos/animus';
import { universeRepo } from '@/data/repos/universe';
import { assertConsent, type StoredAiConfig } from './config';
import { chat, ProviderError, type ChatMessage } from './providers';
import { retrieve, type RetrievedPassage } from './rag';

/**
 * The companion's brain.
 *
 * Two modes, both honest:
 * - full:    retrieval + the configured model (Ollama, a compatible API, or the
 *            official Freebuff API). The model only sees numbered passages.
 * - limited: no model. The companion answers with real database rows and the
 *            retrieved passages, and says so.
 *
 * The companion never writes knowledge. The only write it can trigger is the
 * `relations` proposal pass, and only with an explicit `confirm: true`; even
 * then it creates pending proposals, never note links.
 */

export interface CompanionRequest {
  question?: string;
  intent?: CompanionIntent;
  /** Route of the screen the user is looking at, e.g. `/notes`. */
  section?: string;
  noteId?: string | null;
  /** Required for writes (proposal pass). */
  confirm?: boolean;
}

const PERSONALITY_PROMPTS: Record<CompanionConfig['personality'], string> = {
  profesional: 'Habla como un ingeniero sénior: directo, técnico y sin adornos. Nada de cumplidos vacíos.',
  cercano: 'Habla de forma amable y conversacional. Tutea, usa frases cortas y explica sin condescendencia.',
  sarcastico:
    'Usa un humor seco e inteligente de vez en cuando. Nunca te rías del usuario, y deja el humor cuando haya un problema serio.',
  minimalista: 'Responde con las mínimas palabras posibles. Sin repetir la pregunta y sin relleno.',
  personalizado: 'Sigue al pie de la letra las instrucciones de carácter del usuario.',
};

const SECTION_HELP: Record<string, { title: string; lines: string[] }> = {
  '/': {
    title: 'Inicio',
    lines: [
      'Animus mide la sincronización con tus datos reales: notas con contenido, etiquetas, conexiones, proyectos y notas revisadas.',
      'Puedes pedirme el estado de sincronización o la documentación que falta.',
    ],
  },
  '/notes': {
    title: 'Notas',
    lines: [
      'Escribe con [[enlaces wiki]] para crear conexiones sin salir del editor.',
      'Una nota corta no suma a Animus: completa el contenido y ponle un título propio.',
    ],
  },
  '/projects': {
    title: 'Proyectos',
    lines: [
      'Un proyecto cuenta para Animus cuando está completado y documentado, o cuando tiene notas vinculadas con contenido.',
      'Añade decisiones y resultados, no solo el nombre.',
    ],
  },
  '/universe': {
    title: 'Universo',
    lines: [
      'Las propuestas del asistente se guardan como pendientes: nada se enlaza sin que lo aceptes.',
      'Los conceptos sirven para ideas que cruzan varias notas.',
    ],
  },
  '/graph': {
    title: 'Grafo',
    lines: ['El grafo solo dibuja relaciones guardadas en SQLite. Una propuesta no es una relación.'],
  },
  '/ai': {
    title: 'NEXUS IA',
    lines: [
      'Sin proveedor configurado, la recuperación sigue funcionando y cita fragmentos reales.',
      'Con proveedor, las respuestas usan solo los fragmentos recuperados.',
    ],
  },
  '/vault': {
    title: 'Bóveda',
    lines: ['Cada entrada con lenguaje y categoría suma a Exploración.', 'Etiqueta los fragmentos para encontrarlos después.'],
  },
  '/resources': {
    title: 'Recursos',
    lines: ['Un recurso con descripción y etiquetas es más útil que un enlace suelto.'],
  },
  '/settings': {
    title: 'Configuración',
    lines: [
      'Aquí cambias mi nombre, mi carácter y la frecuencia con la que intervengo.',
      'En «Objetivos de Animus» puedes subir los objetivos cuando la biblioteca crezca.',
    ],
  },
};

function sectionKey(section: string | undefined): string {
  if (!section) return '/';
  if (section.startsWith('/notes/')) return '/notes';
  if (section.startsWith('/projects/')) return '/projects';
  const exact = Object.keys(SECTION_HELP).find((key) => key === section);
  return exact ?? '/';
}

export function personalityPrompt(config: CompanionConfig): string {
  const base = PERSONALITY_PROMPTS[config.personality] ?? PERSONALITY_PROMPTS.cercano;
  if (config.personality !== 'personalizado') return base;
  const custom = config.customInstructions.trim();
  return custom ? `Carácter definido por el usuario: ${custom}` : 'Habla de forma clara y útil.';
}

function lengthRule(config: CompanionConfig): string {
  if (config.personality === 'minimalista' || config.interventions === 'minima') {
    return 'Responde en una o dos frases. Usa una lista solo si es imprescindible.';
  }
  if (config.interventions === 'activa') {
    return 'Puedes añadir un par de frases de contexto y una sugerencia concreta al final.';
  }
  return 'Mantén la respuesta breve: un párrafo corto o una lista de tres puntos como máximo.';
}

export function buildCompanionPrompt(
  config: CompanionConfig,
  passages: RetrievedPassage[],
  options: { question: string; section?: string; intent?: CompanionIntent },
): ChatMessage[] {
  const context = passages
    .map((passage, index) => {
      const date = passage.updatedAt.slice(0, 10);
      return `[${index + 1}] "${passage.title}" (actualizada ${date})\n${passage.excerpt}`;
    })
    .join('\n\n');

  const screen = SECTION_HELP[sectionKey(options.section)];

  const system = [
    `Eres ${config.name}, el compañero digital de NEXUS, una biblioteca personal de conocimiento que se ejecuta en local.`,
    personalityPrompt(config),
    lengthRule(config),
    '',
    'Reglas que no puedes romper:',
    '1. Usa SOLO los bloques de contexto numerados. No uses conocimiento general para hablar de la biblioteca del usuario.',
    '2. Cita cada bloque que uses entre corchetes: [1], [2].',
    '3. Si el contexto no contiene la respuesta, dilo con claridad. No inventes notas, rutas, comandos ni datos.',
    '4. Distingue lo que está en las notas de lo que deduces. Cuando deduzcas algo, empieza la frase con «Inferencia:».',
    '5. No digas que has creado, modificado, enlazado o eliminado nada. No puedes escribir en la biblioteca.',
    '6. Para cualquier cambio, pide confirmación y explica qué pantalla lo hace.',
    '7. Responde en español de España, con Markdown, y cita los comandos en bloques de código.',
    screen ? `\nPantalla abierta: ${screen.title}. ${screen.lines.join(' ')}` : '',
    '',
    'Bloques de contexto:',
    context || '(ningún bloque)',
  ]
    .filter(Boolean)
    .join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: options.question },
  ];
}

const ACTION_CLAIMS =
  /\b(he|acabo de|hemos)\s+(creado|añadido|guardado|modificado|actualizado|eliminado|borrado|enlazado|archivado|indexado)\b/i;

/**
 * A model can claim an action it never took. This adds an explicit correction
 * instead of hiding the sentence, so the user is never misled.
 */
export function guardUnperformedActions(answer: string): string {
  if (!ACTION_CLAIMS.test(answer)) return answer;
  return [
    answer.trim(),
    '',
    '> Aviso: no he modificado nada en tu biblioteca. Solo leo datos y puedo proponer cambios; cada acción se confirma en su pantalla.',
  ].join('\n');
}

function preamble(config: CompanionConfig): string {
  if (config.personality === 'minimalista') return '';
  if (config.personality === 'sarcastico') return `_${config.name} al habla. Sin modelo conectado, así que solo puedo leer._\n\n`;
  if (config.personality === 'profesional') return `**${config.name}** · modo lectura (sin proveedor de IA).\n\n`;
  return `Soy ${config.name}. No hay ningún modelo conectado, así que te respondo con lo que hay en tus notas.\n\n`;
}

function cite(passages: RetrievedPassage[], limit = 4): string {
  return passages
    .slice(0, limit)
    .map((passage, index) => {
      const text = passage.excerpt.replace(/\s+/g, ' ').trim();
      return `**[${index + 1}] ${passage.title}**\n${text.slice(0, 260)}${text.length > 260 ? '…' : ''}`;
    })
    .join('\n\n');
}

export function limitedAnswer(
  config: CompanionConfig,
  question: string,
  passages: RetrievedPassage[],
): string {
  if (!passages.length) {
    return [
      `${preamble(config)}No encuentro nada sobre «${question.trim().slice(0, 120)}» en tus notas.`,
      '',
      'No voy a suponer lo que no está guardado. Prueba con otras palabras, o crea una nota sobre el tema y vuelve a preguntarme.',
    ].join('\n');
  }
  return [
    `${preamble(config)}He encontrado ${passages.length} ${passages.length === 1 ? 'nota' : 'notas'} relacionadas. Esto es lo que dicen:`,
    '',
    cite(passages),
    '',
    'No he redactado nada nuevo: son fragmentos literales de tu biblioteca. Configura un proveedor en Configuración → IA si quieres una respuesta redactada.',
  ].join('\n');
}

function toSources(passages: RetrievedPassage[]): CompanionSource[] {
  return passages.map((passage, index) => ({
    entity_type: 'note',
    entity_id: passage.noteId,
    title: passage.title,
    excerpt: passage.excerpt.slice(0, 400),
    score: passage.score,
    index: index + 1,
  }));
}

export function syncAnswer(snapshot: AnimusSnapshot, config: CompanionConfig): string {
  const lines = snapshot.categories.map(
    (category) =>
      `- ${category.label}: ${category.value}/${category.target} (${Math.round(category.progress * 100)} %)`,
  );
  const milestone = snapshot.lastMilestone
    ? `**Último hito:** ${snapshot.lastMilestone.label} (${snapshot.lastMilestone.percent} %).`
    : '**Último hito:** todavía ninguno. El primero llega al 10 %.';
  const next = snapshot.nextMilestone
    ? `Siguiente: ${snapshot.nextMilestone.label} al ${snapshot.nextMilestone.percent} %.`
    : 'No queda ningún hito por desbloquear.';
  const weakest = [...snapshot.categories].sort((a, b) => a.progress - b.progress)[0];
  const advice = weakest ? `Lo que más te frenaría ahora: ${weakest.label}. ${weakest.actions[0]}` : '';

  // Blank lines are kept: Markdown needs them to start a new paragraph, and
  // dropping them would glue the milestone onto the last bullet.
  return [
    `${preamble(config)}**Sincronización global: ${snapshot.percent} %**`,
    '',
    ...lines,
    '',
    milestone,
    '',
    next,
    advice ? `\n${advice}` : '',
  ]
    .join('\n')
    .trim();
}

export function pendingAnswer(
  instances: { shortNotes: { id: string; title: string }[]; untagged: { id: string; title: string }[]; projects: { name: string }[] },
  config: CompanionConfig,
): string {
  const { shortNotes, untagged, projects } = instances;
  if (!shortNotes.length && !untagged.length && !projects.length) {
    return `${preamble(config)}No veo documentación incompleta: no hay notas vacías, notas sin etiqueta ni proyectos activos sin documentar.`;
  }
  const blocks: string[] = [];
  if (shortNotes.length) {
    blocks.push(
      `**Notas sin contenido suficiente** (${shortNotes.length})\n${shortNotes
        .slice(0, 4)
        .map((note) => `- ${note.title}`)
        .join('\n')}`,
    );
  }
  if (untagged.length) {
    blocks.push(
      `**Notas sin etiqueta** (${untagged.length})\n${untagged
        .slice(0, 4)
        .map((note) => `- ${note.title}`)
        .join('\n')}`,
    );
  }
  if (projects.length) {
    blocks.push(
      `**Proyectos sin documentar** (${projects.length})\n${projects
        .slice(0, 4)
        .map((project) => `- ${project.name}`)
        .join('\n')}`,
    );
  }
  return [`${preamble(config)}Esto es lo que veo incompleto:`, '', blocks.join('\n\n')].join('\n');
}

async function pendingData(db: DbClient) {
  const [shortNotes, untagged, projects] = await Promise.all([
    db.all<{ id: string; title: string }>(
      `SELECT id, title FROM notes
        WHERE status = 'active' AND (word_count < 20 OR length(trim(content)) < 120)
        ORDER BY updated_at DESC LIMIT 6`,
    ),
    db.all<{ id: string; title: string }>(
      `SELECT n.id, n.title FROM notes n
        WHERE n.status = 'active'
          AND NOT EXISTS (SELECT 1 FROM note_tags nt WHERE nt.note_id = n.id)
          AND NOT EXISTS (SELECT 1 FROM note_snippets ns WHERE ns.note_id = n.id)
        ORDER BY n.updated_at DESC LIMIT 6`,
    ),
    db.all<{ id: string; name: string }>(
      `SELECT id, name FROM projects
        WHERE status IN ('planning', 'in_progress', 'on_hold')
          AND length(trim(documentation)) < 200
        ORDER BY updated_at DESC LIMIT 6`,
    ),
  ]);
  return { shortNotes, untagged, projects };
}

async function projectData(db: DbClient) {
  const rows = await db.all<{ status: string; total: number }>(
    'SELECT status, COUNT(*) AS total FROM projects GROUP BY status',
  );
  const active = await db.all<{ id: string; name: string; status: string }>(
    `SELECT id, name, status FROM projects WHERE status NOT IN ('archived') ORDER BY updated_at DESC LIMIT 6`,
  );
  return { rows, active };
}

const STATUS_LABELS: Record<string, string> = {
  planning: 'Planificación',
  in_progress: 'En curso',
  on_hold: 'En pausa',
  completed: 'Completado',
  archived: 'Archivado',
};

const EXTRA_SUGGESTIONS = ['¿Cómo está mi sincronización?', '¿Qué documentación me falta?', '¿Qué proyectos tengo abiertos?'];

function limitedReply(answer: string, passages: RetrievedPassage[], config: CompanionConfig, intent: CompanionIntent): CompanionReply {
  return {
    answer: guardUnperformedActions(answer),
    sources: toSources(passages),
    provider: 'none',
    model: 'none',
    usedModel: false,
    mode: 'limited',
    intent,
    requiresConfirmation: false,
    suggestions: config.personality === 'minimalista' ? [] : EXTRA_SUGGESTIONS,
  };
}

export async function answerAsCompanion(
  db: DbClient,
  aiConfig: StoredAiConfig,
  config: CompanionConfig,
  input: CompanionRequest,
): Promise<CompanionReply> {
  const intent: CompanionIntent = input.intent ?? 'chat';
  const question = (input.question ?? '').trim();
  const animus = animusRepo(db);

  if (intent === 'sync') {
    const snapshot = await animus.snapshot();
    return limitedReply(syncAnswer(snapshot, config), [], config, intent);
  }

  if (intent === 'pending') {
    return limitedReply(pendingAnswer(await pendingData(db), config), [], config, intent);
  }

  if (intent === 'projects') {
    const { rows, active } = await projectData(db);
    if (!rows.length) {
      return limitedReply(`${preamble(config)}Todavía no hay proyectos guardados.`, [], config, intent);
    }
    const counts = rows
      .map((row) => `- ${STATUS_LABELS[row.status] ?? row.status}: ${row.total}`)
      .join('\n');
    const list = active.length
      ? `\n\nMás recientes:\n${active.map((project) => `- ${project.name} · ${STATUS_LABELS[project.status] ?? project.status}`).join('\n')}`
      : '';
    return limitedReply(`${preamble(config)}**Proyectos**\n\n${counts}${list}`, [], config, intent);
  }

  if (intent === 'section') {
    const screen = SECTION_HELP[sectionKey(input.section)];
    if (!screen) {
      return limitedReply(
        `${preamble(config)}No tengo notas de ayuda para esta pantalla. Pregúntame por tus notas y busco en la biblioteca.`,
        [],
        config,
        intent,
      );
    }
    return limitedReply(
      `${preamble(config)}**${screen.title}**\n\n${screen.lines.map((line) => `- ${line}`).join('\n')}`,
      [],
      config,
      intent,
    );
  }

  if (intent === 'relations') {
    const repo = universeRepo(db);
    const pending = await repo.suggestions();
    if (!input.confirm) {
      return {
        answer: `${preamble(config)}${
          pending.length
            ? `Hay ${pending.length} propuestas pendientes de revisar en el Universo.`
            : 'Puedo buscar relaciones nuevas entre tus notas indexadas.'
        }\n\nAnalizar la biblioteca crea **propuestas pendientes**, nunca enlaces. ¿Quieres que las calcule?`,
        sources: [],
        provider: 'none',
        model: 'none',
        usedModel: false,
        mode: 'limited',
        intent,
        requiresConfirmation: true,
        suggestions: ['Sí, propón relaciones'],
      };
    }
    const result = await repo.suggest();
    const answer = result.created
      ? `He creado **${result.created} propuestas** a partir de ${result.scanned} notas indexadas. Están pendientes: no he enlazado nada. Revísalas en el Universo del conocimiento.`
      : result.message ??
        'No hay relaciones nuevas por encima del umbral. Indexa la biblioteca en Configuración → IA o añade más notas.';
    return {
      answer: `${preamble(config)}${answer}`,
      sources: [],
      provider: 'none',
      model: 'none',
      usedModel: false,
      mode: 'limited',
      intent,
      requiresConfirmation: false,
      suggestions: ['Abrir el Universo'],
    };
  }

  // Free-text question: retrieval first, model second.
  if (!question) {
    return limitedReply(
      `${preamble(config)}Pregúntame algo sobre tus notas, o pídeme el estado de sincronización.`,
      [],
      config,
      intent,
    );
  }

  const passages = await retrieve(db, aiConfig, question, aiConfig.topK);
  if (!passages.length) {
    return limitedReply(limitedAnswer(config, question, []), [], config, intent);
  }

  if (!aiConfig.enabled || aiConfig.provider === 'none') {
    return limitedReply(limitedAnswer(config, question, passages), passages, config, intent);
  }

  assertConsent(aiConfig);

  try {
    const result = await chat(aiConfig, buildCompanionPrompt(config, passages, { question, section: input.section, intent }));
    return {
      answer: guardUnperformedActions(result.content),
      sources: toSources(passages),
      provider: result.provider,
      model: result.model,
      usedModel: true,
      mode: 'full',
      intent,
      requiresConfirmation: false,
      suggestions: config.personality === 'minimalista' ? [] : EXTRA_SUGGESTIONS,
    };
  } catch (error) {
    if (error instanceof ProviderError) {
      const answer = [
        limitedAnswer(config, question, passages),
        '',
        `_El proveedor no respondió (${error.message}). Te muestro el material sin redactar._`,
      ].join('\n');
      return limitedReply(answer, passages, config, intent);
    }
    throw error;
  }
}

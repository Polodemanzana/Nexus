import type { DbClient } from '@/data/db/driver';
import { nowIso, uuid } from '@/lib/utils';
import { markdownToPlainText } from '@/lib/markdown';
import { assertConsent, type StoredAiConfig } from './config';
import { cosine, embed, localEmbedding, chat, type ChatMessage } from './providers';

/**
 * Retrieval-augmented generation over the user's own notes.
 *
 * Retrieval is hybrid:
 *   1. SQLite FTS5 (BM25) gives exact-term matches over titles and bodies.
 *   2. Vector similarity over note chunks gives semantic matches.
 * Scores are merged, then the best passages are sent to the model as numbered
 * context blocks. The answer can only cite those blocks, and when nothing is
 * retrieved the model is not called at all — so it cannot answer from memory
 * and pretend the text came from the library.
 */

export interface Chunk {
  note_id: string;
  chunk_index: number;
  text: string;
  /** JSON-encoded vector, stored as TEXT in SQLite. */
  embedding: string | null;
  model: string | null;
}

export interface RetrievedPassage {
  noteId: string;
  title: string;
  excerpt: string;
  score: number;
  updatedAt: string;
}

const CHUNK_SIZE = 900;
const CHUNK_OVERLAP = 120;

export function chunkContent(content: string): string[] {
  const text = markdownToPlainText(content);
  if (!text) return [];
  if (text.length <= CHUNK_SIZE) return [text];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + CHUNK_SIZE, text.length);
    if (end < text.length) {
      const boundary = text.lastIndexOf('. ', end);
      if (boundary > start + CHUNK_SIZE * 0.5) end = boundary + 1;
    }
    chunks.push(text.slice(start, end).trim());
    if (end >= text.length) break;
    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }
  return chunks.filter((chunk) => chunk.length > 20);
}

export async function indexLibrary(
  db: DbClient,
  config: StoredAiConfig,
): Promise<{ notes: number; chunks: number; model: string }> {
  assertConsent(config);
  const notes = await db.all<{ id: string; title: string; content: string }>(
    "SELECT id, title, content FROM notes WHERE status = 'active'",
  );

  let totalChunks = 0;
  let model = 'lexical-local';

  for (const note of notes) {
    // Only the body is chunked: the title is already indexed for search, and
    // repeating it in every passage adds noise to answers and citations.
    const chunks = chunkContent(note.content);
    await db.run('DELETE FROM note_chunks WHERE note_id = ?', [note.id]);
    if (!chunks.length) continue;

    const { vectors, model: usedModel } = await embed(config, chunks);
    model = usedModel;
    for (let index = 0; index < chunks.length; index += 1) {
      const text = chunks[index] ?? '';
      const vector = vectors[index] ?? localEmbedding(text);
      await db.run(
        `INSERT INTO note_chunks(id, note_id, chunk_index, text, embedding, model, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [uuid(), note.id, index, text, JSON.stringify(vector), usedModel, nowIso()],
      );
      totalChunks += 1;
    }
  }

  // Remove chunks of notes that no longer exist (defensive: FK also cascades).
  await db.run('DELETE FROM note_chunks WHERE note_id NOT IN (SELECT id FROM notes)');
  return { notes: notes.length, chunks: totalChunks, model };
}

export async function retrieve(
  db: DbClient,
  config: StoredAiConfig,
  question: string,
  topK: number,
): Promise<RetrievedPassage[]> {
  const noteMeta = new Map(
    (
      await db.all<{ id: string; title: string; updated_at: string }>(
        "SELECT id, title, updated_at FROM notes WHERE status = 'active'",
      )
    ).map((row) => [row.id, row]),
  );

  const lexical = new Map<string, number>();
  const terms = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
  if (terms.length) {
    const ftsQuery = terms.map((term) => `"${term.replace(/"/g, '')}"`).join(' OR ');
    const rows = await db.all<{ entity_id: string; rank: number }>(
      `SELECT entity_id, bm25(search_index) AS rank FROM search_index
        WHERE search_index MATCH ? AND kind = 'note' ORDER BY rank LIMIT 40`,
      [ftsQuery],
    );
    for (const row of rows) {
      lexical.set(row.entity_id, 1 / (1 + Math.abs(row.rank)));
    }
  }

  // Embed the meaningful terms only: stop words add noise to lexical vectors.
  const cleanedQuery = terms.length >= 1 ? terms.join(' ') : question;
  const vectorScores = new Map<string, { score: number; excerpt: string }>();
  let queryVectorInput = localEmbedding(cleanedQuery);
  try {
    const embedded = await embed(config, [cleanedQuery]);
    queryVectorInput = embedded.vectors[0] ?? queryVectorInput;
  } catch {
    queryVectorInput = localEmbedding(cleanedQuery);
  }

  {
    const queryVector: number[] = queryVectorInput;
    const chunks = await db.all<Chunk>(
      'SELECT note_id, chunk_index, text, embedding, model FROM note_chunks',
    );
    const scored = chunks
      .map((chunk) => {
        if (!chunk.embedding) return null;
        let vector: number[];
        try {
          vector = JSON.parse(chunk.embedding) as number[];
        } catch {
          return null;
        }
        if (!Array.isArray(vector) || vector.length !== queryVector.length) return null;
        return { chunk, score: cosine(queryVector, vector) };
      })
      .filter((item): item is { chunk: Chunk; score: number } => item !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 60);

    for (const item of scored) {
      const current = vectorScores.get(item.chunk.note_id);
      if (!current || item.score > current.score) {
        vectorScores.set(item.chunk.note_id, { score: item.score, excerpt: item.chunk.text.slice(0, 700) });
      }
    }
  }

  const merged: RetrievedPassage[] = [];
  const ids = new Set([...lexical.keys(), ...vectorScores.keys()]);
  for (const id of ids) {
    const meta = noteMeta.get(id);
    if (!meta) continue;
    const vector = vectorScores.get(id);
    const lexicalScore = lexical.get(id) ?? 0;
    const vectorScore = vector?.score ?? 0;
    // Weak semantic neighbours are noise, not evidence. A note is only a
    // passage when a search term really matched, or the similarity is strong.
    if (lexicalScore === 0 && vectorScore < 0.2) continue;
    const score = vectorScore * 0.65 + lexicalScore * 0.35;
    if (score <= 0.02) continue;
    merged.push({
      noteId: id,
      title: meta.title,
      excerpt: (vector?.excerpt ?? '').slice(0, 700),
      score: Number(score.toFixed(4)),
      updatedAt: meta.updated_at,
    });
  }

  merged.sort((a, b) => b.score - a.score);
  return merged.slice(0, Math.max(1, Math.min(topK, 20)));
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'what', 'how', 'why', 'when', 'where', 'who', 'are',
  'was', 'were', 'have', 'has', 'had', 'does', 'did', 'can', 'could', 'should', 'would', 'about',
  'from', 'into', 'your', 'you', 'our', 'their', 'not', 'but', 'all', 'any', 'which', 'tell', 'give',
  'explain', 'show', 'notes', 'note', 'nexus', 'que', 'los', 'las', 'del', 'una', 'por', 'para', 'con',
]);

export function buildPrompt(question: string, passages: RetrievedPassage[]): ChatMessage[] {
  const context = passages
    .map((passage, index) => {
      const date = passage.updatedAt.slice(0, 10);
      return `[${index + 1}] "${passage.title}" (actualizada ${date})\n${passage.excerpt}`;
    })
    .join('\n\n');

  const system = [
    'Eres NEXUS IA, un asistente dentro de una base de conocimiento personal local.',
    'Responde SOLO con información de los bloques de contexto numerados de abajo.',
    'Cita los bloques que uses con números entre corchetes, por ejemplo [1] o [2].',
    'Si el contexto no contiene la respuesta, di claramente que las notas no contienen esa información.',
    'Nunca inventes datos, fuentes, comandos ni rutas de archivo. No afirmes que una nota dice algo que no dice.',
    'Mantén las respuestas breves y técnicas. Usa Markdown. Cita los comandos en bloques de código.',
    'Responde en español de España.',
    '',
    'Bloques de contexto:',
    context,
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: question },
  ];
}

/** Fallback when no chat provider is configured: return the passages only. */
export function passagesOnlyAnswer(passages: RetrievedPassage[]): string {
  const lines = [
    'No hay ningún modelo de IA configurado, así que NEXUS no puede redactar una respuesta. Estos son los fragmentos más relevantes de tus notas:',
    '',
  ];
  passages.forEach((passage, index) => {
    lines.push(`**[${index + 1}] ${passage.title}**`);
    lines.push(passage.excerpt.slice(0, 320) + (passage.excerpt.length > 320 ? '…' : ''));
    lines.push('');
  });
  lines.push('Abre **Configuración → IA** para conectar Ollama o una API compatible con OpenAI.');
  return lines.join('\n');
}

export const NOT_FOUND_ANSWER =
  'No he encontrado nada sobre eso en tus notas. Prueba con otras palabras o añade antes una nota sobre el tema. No voy a adivinar.';

export interface RagResult {
  answer: string;
  passages: RetrievedPassage[];
  provider: string;
  model: string;
  usedModel: boolean;
}

export async function answerWithRag(
  db: DbClient,
  config: StoredAiConfig,
  question: string,
  topK: number,
): Promise<RagResult> {
  assertConsent(config);
  const passages = await retrieve(db, config, question, topK);

  if (!passages.length) {
    return { answer: NOT_FOUND_ANSWER, passages: [], provider: 'none', model: 'none', usedModel: false };
  }

  if (!config.enabled || config.provider === 'none') {
    return {
      answer: passagesOnlyAnswer(passages),
      passages,
      provider: 'none',
      model: 'none',
      usedModel: false,
    };
  }

  const result = await chat(config, buildPrompt(question, passages));
  return {
    answer: result.content,
    passages,
    provider: result.provider,
    model: result.model,
    usedModel: true,
  };
}

import { isLoopback, readApiKey, readEmbedApiKey, type StoredAiConfig } from './config';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatResult {
  content: string;
  provider: string;
  model: string;
}

export class ProviderError extends Error {}

const TIMEOUT_MS = 120_000;

async function fetchJson(url: string, init: RequestInit, label: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    if (!response.ok) {
      const detail = text.slice(0, 300).replace(/\s+/g, ' ');
      throw new ProviderError(`${label} respondió con el código ${response.status}: ${detail || response.statusText}`);
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new ProviderError(`${label} devolvió datos que no son JSON.`);
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ProviderError(`${label} no respondió en ${TIMEOUT_MS / 1000} s.`);
    }
    throw new ProviderError(`${label} no está disponible. Comprueba la URL y que el servicio esté en marcha.`);
  } finally {
    clearTimeout(timer);
  }
}

function authHeaders(key: string | null): Record<string, string> {
  return key ? { Authorization: `Bearer ${key}` } : {};
}

export async function chat(config: StoredAiConfig, messages: ChatMessage[]): Promise<ChatResult> {
  if (config.provider === 'none') throw new ProviderError('No hay ningún proveedor de IA configurado.');

  if (config.provider === 'freebuff' && !config.baseUrl.trim()) {
    throw new ProviderError(
      'Indica la URL base de la API de Freebuff. La encontrarás en tu cuenta, en freebuff.com/?settings=api.',
    );
  }

  if (config.provider === 'ollama') {
    const body = {
      model: config.chatModel,
      messages,
      stream: false,
      options: { temperature: config.temperature, num_predict: config.maxTokens },
    };
    const data = (await fetchJson(
      `${config.baseUrl}/api/chat`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(readApiKey(config)) },
        body: JSON.stringify(body),
      },
      'Ollama',
    )) as { message?: { content?: string }; model?: string };
    const content = data.message?.content?.trim();
    if (!content) throw new ProviderError('Ollama devolvió una respuesta vacía.');
    return { content, provider: 'ollama', model: data.model ?? config.chatModel };
  }

  const body = {
    model: config.chatModel,
    messages,
    temperature: config.temperature,
    max_tokens: config.maxTokens,
  };
  const data = (await fetchJson(
    `${config.baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...authHeaders(readApiKey(config)),
      },
      body: JSON.stringify(body),
    },
    config.provider === 'freebuff' ? 'La API de Freebuff' : 'El proveedor de la API',
  )) as { choices?: { message?: { content?: string } }[]; model?: string };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new ProviderError('El proveedor devolvió una respuesta vacía.');
  return {
    content,
    provider: config.provider === 'freebuff' ? 'freebuff' : 'openai-compatible',
    model: data.model ?? config.chatModel,
  };
}

/**
 * Offline lexical embedding (hashed bag of words, L2 normalised).
 * It is not a neural model: it lets retrieval work with no provider at all,
 * and it is replaced by real embeddings as soon as one is configured.
 */
export function localEmbedding(text: string, dimensions = 384): number[] {
  const vector = new Array<number>(dimensions).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1);
  if (!tokens.length) return vector;

  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  for (const [token, count] of counts) {
    const hash = hashToken(token);
    const index = hash % dimensions;
    const sign = (hash >>> 16) % 2 === 0 ? 1 : -1;
    vector[index] = (vector[index] ?? 0) + sign * (1 + Math.log(count));
  }
  return l2Normalize(vector);
}

function hashToken(token: string): number {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function l2Normalize(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm);
  if (!norm) return vector;
  return vector.map((value) => value / norm);
}

export async function embed(
  config: StoredAiConfig,
  texts: string[],
): Promise<{ vectors: number[][]; model: string; provider: string }> {
  const provider = config.embedProvider;
  const baseUrl = config.embedBaseUrl || config.baseUrl;
  const model = config.embeddingModel || config.chatModel;

  if (provider === 'none') {
    return { vectors: texts.map((text) => localEmbedding(text)), model: 'lexical-local', provider: 'local' };
  }

  if (provider === 'freebuff') {
    throw new ProviderError(
      'Freebuff no ofrece embeddings en su API oficial. Usa Ollama, una API compatible o el índice léxico local.',
    );
  }

  if (!isLoopback(baseUrl)) {
    // consent is checked by the caller before embedding leaves the machine
  }

  const key = readEmbedApiKey(config) ?? readApiKey(config);

  if (provider === 'ollama') {
    const vectors: number[][] = [];
    for (const text of texts) {
      const data = (await fetchJson(
        `${baseUrl}/api/embeddings`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...authHeaders(key) },
          body: JSON.stringify({ model, prompt: text }),
        },
        'Ollama embeddings',
      )) as { embedding?: number[] };
      if (!Array.isArray(data.embedding) || !data.embedding.length) {
        throw new ProviderError('Ollama no devolvió un embedding para el modelo configurado.');
      }
      vectors.push(l2Normalize(data.embedding));
    }
    return { vectors, model, provider: 'ollama' };
  }

  const data = (await fetchJson(
    `${baseUrl}/embeddings`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders(key) },
      body: JSON.stringify({ model, input: texts }),
    },
    'The embeddings provider',
  )) as { data?: { embedding?: number[] }[] };
  const vectors = (data.data ?? []).map((item) => l2Normalize(item.embedding ?? []));
  if (vectors.length !== texts.length || vectors.some((v) => !v.length)) {
    throw new ProviderError('El proveedor de embeddings devolvió una respuesta inesperada.');
  }
  return { vectors, model, provider: 'openai-compatible' };
}

export async function isReachable(config: StoredAiConfig): Promise<boolean> {
  if (config.provider === 'none') return false;
  if (!config.baseUrl.trim()) return false;
  const url = config.provider === 'ollama' ? `${config.baseUrl}/api/tags` : `${config.baseUrl}/models`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const response = await fetch(url, {
      headers: authHeaders(readApiKey(config)),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return response.ok;
  } catch {
    return false;
  }
}

export function cosine(a: number[], b: number[]): number {
  const size = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < size; i += 1) dot += (a[i] ?? 0) * (b[i] ?? 0);
  return dot;
}

export type { StoredAiConfig };

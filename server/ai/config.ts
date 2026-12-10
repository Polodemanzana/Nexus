import type { AiProviderConfig, AiProviderKind } from '@/types';
import { settingsRepo, type SettingsRepo } from '@/data/repos/settings';
import type { DbClient } from '@/data/db/driver';
import { openSecret, sealSecret } from './secrets';
import { HttpError } from '../http';

export const AI_CONFIG_KEY = 'ai.config';

export const DEFAULT_AI_CONFIG: AiProviderConfig = {
  provider: 'none',
  baseUrl: 'http://127.0.0.1:11434',
  chatModel: 'llama3.1',
  embeddingModel: 'nomic-embed-text',
  embedProvider: 'none',
  embedBaseUrl: 'http://127.0.0.1:11434',
  enabled: false,
  allowRemote: false,
  temperature: 0.2,
  maxTokens: 900,
  topK: 6,
};

export interface StoredAiConfig extends AiProviderConfig {
  /** Sealed with AES-256-GCM; never leaves the server. */
  apiKeySealed?: string | null;
  embedApiKeySealed?: string | null;
}

const PROVIDERS: AiProviderKind[] = ['none', 'ollama', 'openai-compatible', 'freebuff'];

export function isLoopback(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '0.0.0.0';
  } catch {
    return false;
  }
}

/** A remote provider may only receive note text with explicit consent. */
export function remoteConsentRequired(config: StoredAiConfig): boolean {
  const chatRemote = config.provider !== 'none' && !isLoopback(config.baseUrl);
  const embedRemote = config.embedProvider !== 'none' && !isLoopback(config.embedBaseUrl);
  return chatRemote || embedRemote;
}

export function sanitizeConfig(config: StoredAiConfig, indexed?: { chunks: number; notes: number }) {
  const { apiKeySealed, embedApiKeySealed, ...rest } = config;
  return {
    ...rest,
    hasApiKey: Boolean(apiKeySealed) || Boolean(embedApiKeySealed),
    indexedChunks: indexed?.chunks ?? 0,
    indexedNotes: indexed?.notes ?? 0,
  };
}

export async function loadAiConfig(db: DbClient): Promise<StoredAiConfig> {
  const settings: SettingsRepo = settingsRepo(db);
  const stored = await settings.get<Partial<StoredAiConfig>>(AI_CONFIG_KEY, {});
  return { ...DEFAULT_AI_CONFIG, ...stored };
}

export async function saveAiConfig(db: DbClient, patch: Partial<StoredAiConfig> & { apiKey?: string | null }): Promise<StoredAiConfig> {
  const settings = settingsRepo(db);
  const current = await loadAiConfig(db);
  const next: StoredAiConfig = { ...current };

  if (patch.provider !== undefined && PROVIDERS.includes(patch.provider)) next.provider = patch.provider;
  if (patch.embedProvider !== undefined && PROVIDERS.includes(patch.embedProvider)) {
    next.embedProvider = patch.embedProvider;
  }
  if (patch.baseUrl !== undefined) next.baseUrl = patch.baseUrl.trim().replace(/\/+$/, '');
  if (patch.embedBaseUrl !== undefined) next.embedBaseUrl = patch.embedBaseUrl.trim().replace(/\/+$/, '');
  if (patch.chatModel !== undefined) next.chatModel = patch.chatModel.trim();
  if (patch.embeddingModel !== undefined) next.embeddingModel = patch.embeddingModel.trim();
  if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
  if (patch.allowRemote !== undefined) next.allowRemote = Boolean(patch.allowRemote);
  if (patch.temperature !== undefined) next.temperature = clamp(Number(patch.temperature), 0, 1.5, 0.2);
  if (patch.maxTokens !== undefined) next.maxTokens = clamp(Number(patch.maxTokens), 64, 8192, 900);
  if (patch.topK !== undefined) next.topK = clamp(Number(patch.topK), 1, 20, 6);

  if (patch.apiKey !== undefined) {
    next.apiKeySealed = patch.apiKey ? sealSecret(patch.apiKey) : null;
  }
  if ((patch as { embedApiKey?: string | null }).embedApiKey !== undefined) {
    const value = (patch as { embedApiKey?: string | null }).embedApiKey;
    next.embedApiKeySealed = value ? sealSecret(value) : null;
  }

  await settings.set(AI_CONFIG_KEY, next);
  return next;
}

export function readApiKey(config: StoredAiConfig): string | null {
  return config.apiKeySealed ? openSecret(config.apiKeySealed) : null;
}

export function readEmbedApiKey(config: StoredAiConfig): string | null {
  return config.embedApiKeySealed ? openSecret(config.embedApiKeySealed) : null;
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function assertConsent(config: StoredAiConfig): void {
  if (remoteConsentRequired(config) && !config.allowRemote) {
    throw new HttpError(
      403,
      'Este proveedor no está en tu equipo. Activa «Permitir proveedor remoto» en los ajustes de IA para enviarle el texto de las notas.',
    );
  }
}

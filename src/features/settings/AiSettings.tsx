import * as React from 'react';
import { Bot, CheckCircle2, KeyRound, RefreshCw, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, Spinner } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useAiConfigMutation, useAiIndexMutation, useAiStatus } from '@/hooks/useAi';
import type { AiProviderKind } from '@/types';
import { toast } from 'sonner';

const PROVIDER_LABELS: Record<AiProviderKind, string> = {
  none: 'Sin proveedor',
  ollama: 'Ollama',
  'openai-compatible': 'API compatible',
  freebuff: 'Freebuff',
};

const FREEBUFF_DEFAULT_MODEL = 'deepseek/deepseek-v4-flash';
const FREEBUFF_ACCOUNT_URL = 'https://freebuff.com/?settings=api';

/**
 * AI settings. The API key input is write-only: the server returns only
 * `hasApiKey`, never the key itself. Text is never sent to a remote provider
 * unless "Allow remote provider" is on.
 *
 * Freebuff is offered only through its official developer API: the user brings
 * their own key and prepaid API credits. NEXUS never reuses free sessions,
 * private endpoints or third-party proxies.
 */
export function AiSettings() {
  const status = useAiStatus();
  const saveConfig = useAiConfigMutation();
  const index = useAiIndexMutation();
  const [apiKey, setApiKey] = React.useState('');
  const [form, setForm] = React.useState({
    provider: 'none' as AiProviderKind,
    baseUrl: 'http://127.0.0.1:11434',
    chatModel: 'llama3.1',
    embedProvider: 'none' as AiProviderKind,
    embedBaseUrl: 'http://127.0.0.1:11434',
    embeddingModel: 'nomic-embed-text',
    enabled: false,
    allowRemote: false,
    temperature: 0.2,
    maxTokens: 900,
    topK: 6,
  });

  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (!status.data || loaded.current) return;
    loaded.current = true;
    setForm({
      provider: status.data.provider,
      baseUrl: status.data.baseUrl,
      chatModel: status.data.chatModel,
      embedProvider: status.data.embedProvider,
      embedBaseUrl: status.data.baseUrl,
      embeddingModel: status.data.embeddingModel,
      enabled: status.data.enabled,
      allowRemote: status.data.allowRemote,
      temperature: 0.2,
      maxTokens: 900,
      topK: 6,
    });
  }, [status.data]);

  const chooseProvider = (value: AiProviderKind) => {
    if (value === 'freebuff') {
      setForm((current) => ({
        ...current,
        provider: value,
        baseUrl: current.provider === 'freebuff' ? current.baseUrl : '',
        chatModel: current.provider === 'freebuff' ? current.chatModel : FREEBUFF_DEFAULT_MODEL,
      }));
      return;
    }
    setForm((current) => ({
      ...current,
      provider: value,
      baseUrl:
        !current.baseUrl.trim() || current.provider === 'freebuff'
          ? 'http://127.0.0.1:11434'
          : current.baseUrl,
    }));
  };

  const save = () => {
    saveConfig.mutate(
      { ...form, ...(apiKey ? { apiKey } : {}) },
      {
        onSuccess: () => {
          setApiKey('');
          toast.success('Ajustes de IA guardados.');
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const data = status.data;
  const remote =
    form.provider === 'freebuff' ||
    form.embedProvider === 'freebuff' ||
    [form.baseUrl, form.embedBaseUrl].some((url) => {
      try {
        const host = new URL(url).hostname;
        return !['127.0.0.1', 'localhost', '::1'].includes(host);
      } catch {
        return false;
      }
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5">
          <Bot className="size-3.5" /> NEXUS AI
        </CardTitle>
        <div className="flex items-center gap-1.5">
          {data ? (
            <Badge variant={data.enabled && data.provider !== 'none' ? 'accent' : 'outline'}>
              {data.enabled ? PROVIDER_LABELS[data.provider] : 'Desactivada'}
            </Badge>
          ) : null}
          {data ? (
            data.providerReachable === null ? null : data.providerReachable ? (
              <CheckCircle2 className="size-3.5 text-[var(--success)]" />
            ) : (
              <XCircle className="size-3.5 text-[var(--warning)]" />
            )
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-start justify-between gap-3 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
          <div className="space-y-0.5">
            <p className="text-[12px] font-medium text-[var(--foreground)]">Activar NEXUS IA</p>
            <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
              Si está desactivada, las preguntas se responden solo con los fragmentos recuperados y no se llama a ningún modelo.
            </p>
          </div>
          <Switch checked={form.enabled} onCheckedChange={(checked) => setForm({ ...form, enabled: checked })} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Proveedor de chat">
            <Select value={form.provider} onValueChange={(value) => chooseProvider(value as AiProviderKind)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Ninguno (solo recuperación)</SelectItem>
                <SelectItem value="ollama">Ollama (local)</SelectItem>
                <SelectItem value="openai-compatible">API compatible con OpenAI</SelectItem>
                <SelectItem value="freebuff">Freebuff (API oficial)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field
            label="URL base"
            hint={
              form.provider === 'freebuff'
                ? 'Copia la URL base que muestra tu cuenta en freebuff.com/?settings=api'
                : 'Ollama: http://127.0.0.1:11434 · API: https://host/v1'
            }
          >
            <Input
              value={form.baseUrl}
              onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
              placeholder={form.provider === 'freebuff' ? 'Pega aquí la URL base de tu cuenta' : undefined}
            />
          </Field>
          <Field
            label="Modelo de chat"
            hint={
              form.provider === 'freebuff'
                ? 'Usa el identificador de modelo que acepta tu cuenta de Freebuff.'
                : undefined
            }
          >
            <Input value={form.chatModel} onChange={(event) => setForm({ ...form, chatModel: event.target.value })} />
          </Field>
          <Field label="Proveedor de embeddings">
            <Select
              value={form.embedProvider}
              onValueChange={(value) => setForm({ ...form, embedProvider: value as AiProviderKind })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Léxico local (sin conexión, sin modelo)</SelectItem>
                <SelectItem value="ollama">Ollama</SelectItem>
                <SelectItem value="openai-compatible">API compatible con OpenAI</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Modelo de embeddings" hint="Déjalo así para el índice léxico local.">
            <Input
              value={form.embeddingModel}
              onChange={(event) => setForm({ ...form, embeddingModel: event.target.value })}
            />
          </Field>
          <Field label="URL base de embeddings">
            <Input
              value={form.embedBaseUrl}
              onChange={(event) => setForm({ ...form, embedBaseUrl: event.target.value })}
            />
          </Field>
          <Field
            label="Clave de API"
            hint={
              data?.hasApiKey
                ? 'Hay una clave guardada. Escribe otra para sustituirla.'
                : form.provider === 'freebuff'
                  ? 'Obligatoria para Freebuff. Se guarda cifrada en este equipo.'
                  : 'Se guarda cifrada en este equipo.'
            }
          >
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
              <Input
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={
                  data?.hasApiKey
                    ? '•••••••• guardada'
                    : form.provider === 'freebuff'
                      ? 'Clave de la API de Freebuff'
                      : 'Opcional para proveedores locales'
                }
                className="pl-8"
              />
            </div>
          </Field>
          <Field label="Fragmentos recuperados por respuesta" hint="De 1 a 20. Más contexto, más tokens.">
            <Input
              type="number"
              min={1}
              max={20}
              value={form.topK}
              onChange={(event) => setForm({ ...form, topK: Number(event.target.value) })}
            />
          </Field>
          <Field label="Temperatura" hint="0 es determinista. De 0,2 a 0,4 va bien para respuestas técnicas.">
            <Input
              type="number"
              min={0}
              max={1.5}
              step={0.1}
              value={form.temperature}
              onChange={(event) => setForm({ ...form, temperature: Number(event.target.value) })}
            />
          </Field>
          <Field label="Máximo de tokens">
            <Input
              type="number"
              min={64}
              max={8192}
              step={64}
              value={form.maxTokens}
              onChange={(event) => setForm({ ...form, maxTokens: Number(event.target.value) })}
            />
          </Field>
        </div>

        {form.provider === 'freebuff' ? (
          <div className="space-y-1.5 rounded-md border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--surface-2)] px-3 py-2">
            <p className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--foreground)]">
              <Badge variant="accent">API oficial</Badge>
              Freebuff con tu propia clave
            </p>
            <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
              NEXUS usa la API de desarrollador de Freebuff y tus créditos de API. No reutiliza sesiones gratuitas,
              endpoints privados ni proxies de terceros.
            </p>
            <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
              Crea la clave y copia la URL base en{' '}
              <a
                href={FREEBUFF_ACCOUNT_URL}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[var(--accent)] underline underline-offset-2"
              >
                freebuff.com → Developer API
              </a>
              . La clave se guarda cifrada en este equipo y nunca llega al navegador.
            </p>
            <p className="text-[10.5px] leading-relaxed text-[var(--foreground-subtle)]">
              La API oficial no ofrece embeddings: para el índice vectorial elige Ollama, una API compatible o el
              índice léxico local.
            </p>
          </div>
        ) : null}

        <div className="flex items-start justify-between gap-3 rounded-md border border-[var(--border)] px-3 py-2">
          <div className="space-y-0.5">
            <p className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--foreground)]">
              {remote ? <ShieldAlert className="size-3.5 text-[var(--warning)]" /> : <ShieldCheck className="size-3.5 text-[var(--success)]" />}
              Permitir proveedor remoto
            </p>
            <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
              {remote
                ? 'El proveedor no está en este equipo. Sin este interruptor, NEXUS no le enviará el texto de las notas.'
                : 'El proveedor se ejecuta en este equipo. El texto de las notas permanece en local.'}
            </p>
          </div>
          <Switch
            checked={form.allowRemote}
            onCheckedChange={(checked) => setForm({ ...form, allowRemote: checked })}
          />
        </div>

        {data ? (
          <div className="flex flex-wrap items-center gap-3 rounded-md bg-[var(--surface-2)] px-3 py-2 text-[11px] text-[var(--foreground-muted)]">
            <span>{data.indexedNotes} notas indexadas</span>
            <span>{data.indexedChunks} fragmentos</span>
            <span>embeddings: {data.embeddingModel || 'ninguno'}</span>
            <Badge variant="outline">{data.hasApiKey ? 'clave guardada' : 'sin clave'}</Badge>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={save} disabled={saveConfig.isPending}>
            Guardar ajustes de IA
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void saveConfig
                .mutateAsync({ ...form, ...(apiKey ? { apiKey } : {}) })
                .then(() => {
                  setApiKey('');
                  return fetch('/api/ai/test', {
                    method: 'POST',
                    headers: { 'x-nexus-client': 'web', 'content-type': 'application/json' },
                    body: '{}',
                  });
                })
                .then((response) => response.json())
                .then((payload: { ok?: boolean; data?: { message?: string }; error?: { message?: string } }) => {
                  if (payload.ok) toast.success(payload.data?.message ?? 'Conexión correcta.');
                  else toast.error(payload.error?.message ?? 'El proveedor no respondió.');
                })
                .catch((error: Error) => toast.error(error.message))
            }
            disabled={saveConfig.isPending || form.provider === 'none'}
          >
            Probar conexión
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              index.mutate(undefined, {
                onSuccess: (result) =>
                  toast.success(`Indexadas ${result.notes} notas en ${result.chunks} fragmentos (${result.model}).`),
                onError: (error) => toast.error(error.message),
              })
            }
            disabled={index.isPending}
          >
            {index.isPending ? <Spinner className="size-3" /> : <RefreshCw className="size-3.5" />}
            Reindexar biblioteca
          </Button>
        </div>

        <p className="text-[10.5px] leading-relaxed text-[var(--foreground-subtle)]">
          Los embeddings se guardan en SQLite. Sin proveedor de embeddings, NEXUS usa un índice vectorial léxico
          local (vectores de palabras con hash): la recuperación funciona sin conexión, pero no es un modelo neuronal.
          Configura Ollama o una API para usar embeddings reales y vuelve a indexar.
        </p>
      </CardContent>
    </Card>
  );
}

import * as React from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/services/api';
import { queryKeys } from '@/services/repos';
import { useAiStatus } from '@/hooks/useAi';
import { useAnimus } from '@/hooks/useAnimus';
import type { CompanionConfig, CompanionIntent, CompanionMessage, CompanionReply } from '@/types';
import { contextualMessage, greetingMessage, milestoneMessage } from './messages';

/**
 * One companion for the whole window. The provider owns the transcript, the
 * configuration and the presence rules (greeting once per session, milestone
 * notices acknowledged in SQLite so they are never repeated).
 *
 * Nothing here writes knowledge: the only writes are transcript rows and, when
 * the user confirms, pending link proposals.
 */

const GREETED_KEY = 'nexus.companion.greeted';

export interface CompanionContextValue {
  config: CompanionConfig | null;
  configLoading: boolean;
  contextMessage: string;
  messages: CompanionMessage[];
  mode: 'full' | 'limited' | 'unknown';
  open: boolean;
  setOpen: (value: boolean) => void;
  isSending: boolean;
  error: string | null;
  send: (input: { question?: string; intent?: CompanionIntent; confirm?: boolean }) => Promise<CompanionReply | null>;
  requiresConfirmation: boolean;
}

const CompanionContext = React.createContext<CompanionContextValue | null>(null);

export function CompanionProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const client = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [greeting, setGreeting] = React.useState<string | null>(null);
  const [requiresConfirmation, setRequiresConfirmation] = React.useState(false);

  const configQuery = useQuery({
    queryKey: queryKeys.companionConfig,
    queryFn: () => api.companion.config(),
    staleTime: 60_000,
  });
  const messagesQuery = useQuery({
    queryKey: queryKeys.companionMessages,
    queryFn: () => api.companion.messages(60),
    staleTime: 5_000,
  });
  const animus = useAnimus();
  const aiStatus = useAiStatus();

  const chat = useMutation({
    mutationFn: (input: { question?: string; intent?: CompanionIntent; confirm?: boolean; section?: string }) =>
      api.companion.chat(input),
  });

  const send = React.useCallback(
    async (input: { question?: string; intent?: CompanionIntent; confirm?: boolean }) => {
      setError(null);
      try {
        const reply = await chat.mutateAsync({ ...input, section: location.pathname });
        setRequiresConfirmation(reply.requiresConfirmation);
        await client.invalidateQueries({ queryKey: queryKeys.companionMessages });
        await client.invalidateQueries({ queryKey: queryKeys.animus });
        return reply;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'El asistente no ha podido responder.');
        await client.invalidateQueries({ queryKey: queryKeys.companionMessages });
        return null;
      }
    },
    [chat, client, location.pathname],
  );

  // Greeting: once per session, only if the user allows it, never in silence.
  const greeted = React.useRef(false);
  React.useEffect(() => {
    const config = configQuery.data;
    if (greeted.current || !config) return;
    // Wait for the first snapshot so the greeting can quote the real percentage.
    if (!animus.isFetched) return;
    greeted.current = true;
    if (!config.greeting) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(GREETED_KEY) === '1';
    } catch {
      /* storage may be disabled; a greeting is harmless */
    }
    if (seen) return;
    try {
      sessionStorage.setItem(GREETED_KEY, '1');
    } catch {
      /* ignore */
    }
    const text = greetingMessage(config, animus.data ?? null);
    // Persist the greeting so it stays in its place in the transcript. If the
    // service is not ready, it is still shown for this session.
    void api.companion
      .notice({ content: text, kind: 'greeting' })
      .then(() => client.invalidateQueries({ queryKey: queryKeys.companionMessages }))
      .catch(() => setGreeting(text));
    if (config.frequency === 'normal') {
      toast(text.replace(/\*\*/g, ''), { duration: 5000 });
    }
  }, [configQuery.data, animus.data, animus.isFetched, client]);

  // Milestone notices: written once, then acknowledged in SQLite.
  const announced = React.useRef<string>('');
  React.useEffect(() => {
    const config = configQuery.data;
    const snapshot = animus.data;
    if (!config || !snapshot) return;
    const pending = snapshot.milestones.filter((milestone) => milestone.unlockedAt && !milestone.notified);
    if (!pending.length) return;
    const signature = pending.map((milestone) => milestone.key).join(',');
    if (announced.current === signature) return;
    announced.current = signature;

    const milestone = pending[pending.length - 1];
    if (milestone && config.frequency !== 'silenciosa') {
      const text = milestoneMessage(config, milestone);
      void api.companion
        .notice({ content: text, kind: 'milestone' })
        .then(() => client.invalidateQueries({ queryKey: queryKeys.companionMessages }))
        .catch(() => undefined);
      if (config.frequency === 'normal') toast(text.replace(/\*\*/g, ''), { duration: 7000 });
    }
    void api.animus
      .acknowledge(pending.map((milestone) => milestone.key))
      .then(() => client.invalidateQueries({ queryKey: queryKeys.animus }))
      .catch(() => undefined);
  }, [animus.data, configQuery.data, client]);

  const config = configQuery.data ?? null;

  const messages = React.useMemo(() => {
    const base = messagesQuery.data?.messages ?? [];
    if (!greeting) return base;
    const alreadyShown = base.some((message) => message.kind === 'greeting' && message.content === greeting);
    if (alreadyShown) return base;
    const local: CompanionMessage = {
      id: 'local-greeting',
      role: 'assistant',
      content: greeting,
      kind: 'greeting',
      provider: null,
      model: null,
      sources: [],
      created_at: new Date().toISOString(),
    };
    return [...base, local];
  }, [messagesQuery.data, greeting]);

  const contextMessage = React.useMemo(() => {
    if (!config) return 'Estoy leyendo tu biblioteca…';
    if (!config.spontaneous) return '¿En qué te ayudo?';
    return contextualMessage(config, animus.data ?? null);
  }, [config, animus.data]);

  const mode: CompanionContextValue['mode'] = !aiStatus.data
    ? 'unknown'
    : aiStatus.data.enabled && aiStatus.data.provider !== 'none'
      ? 'full'
      : 'limited';

  const value = React.useMemo<CompanionContextValue>(
    () => ({
      config,
      configLoading: configQuery.isPending,
      contextMessage,
      messages,
      mode,
      open,
      setOpen,
      isSending: chat.isPending,
      error,
      send,
      requiresConfirmation,
    }),
    [
      config,
      configQuery.isPending,
      contextMessage,
      messages,
      mode,
      open,
      chat.isPending,
      error,
      send,
      requiresConfirmation,
    ],
  );

  return <CompanionContext.Provider value={value}>{children}</CompanionContext.Provider>;
}

export function useCompanion(): CompanionContextValue {
  const context = React.useContext(CompanionContext);
  if (!context) throw new Error('useCompanion must be used inside CompanionProvider.');
  return context;
}

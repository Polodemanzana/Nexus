import { MessageSquare, Orbit, Radar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/card';
import { CompanionAvatar } from './CompanionAvatar';
import { useCompanion } from './CompanionContext';
import { COMPANION_PERSONALITY_LABELS } from '@/data/repos/companion';

/**
 * The companion's block on the Dashboard: identity, one contextual line built
 * from real state, and direct access to the conversation.
 */
export function CompanionCard() {
  const { config, contextMessage, mode, setOpen, send } = useCompanion();
  const name = config?.name ?? 'Ordis';

  return (
    <Card className="relative flex min-h-0 flex-col overflow-hidden px-3.5 pb-3 pt-3">
      <div className="flex items-center gap-2">
        <CompanionAvatar avatar={config?.avatar ?? 'orbe'} size={24} animated={config?.animations ?? true} state="idle" />
        <h2 className="text-[11.5px] font-medium tracking-[-0.005em] text-[var(--foreground)]">{name}</h2>
        <Badge variant={mode === 'full' ? 'accent' : 'outline'} className="ml-auto">
          {mode === 'full' ? 'IA conectada' : 'Modo lectura'}
        </Badge>
      </div>

      <p className="mt-1 text-[10px] text-[var(--foreground-subtle)]">
        {config ? COMPANION_PERSONALITY_LABELS[config.personality] : 'Compañero'} · compañero de NEXUS
      </p>

      <p className="mt-2.5 flex-1 text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
        {contextMessage}
      </p>

      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-2.5">
        <Button size="sm" className="h-6 text-[10.5px]" onClick={() => setOpen(true)}>
          <MessageSquare className="size-3" />
          Conversación
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="h-6 text-[10.5px]"
          onClick={() => {
            setOpen(true);
            void send({ intent: 'sync' });
          }}
        >
          <Radar className="size-3" />
          Sincronización
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 text-[10.5px]"
          onClick={() => {
            setOpen(true);
            void send({ intent: 'pending' });
          }}
        >
          <Orbit className="size-3" />
          Qué falta
        </Button>
      </div>
    </Card>
  );
}

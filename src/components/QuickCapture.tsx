import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Command,
  Eye,
  Lightbulb,
  Link2,
  ListTodo,
  NotebookPen,
  StickyNote,
} from 'lucide-react';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Textarea, Field } from '@/components/ui/input';
import { useUi } from '@/features/ui/UiContext';
import { repos } from '@/services/repos';
import { useNoteMutations } from '@/hooks/useNotes';
import { cn, modifierKey, parseTags } from '@/lib/utils';
import { toast } from 'sonner';
import type { CaptureType } from '@/types';

const TYPES: { value: CaptureType; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'idea', label: 'Idea', icon: Lightbulb },
  { value: 'note', label: 'Nota', icon: StickyNote },
  { value: 'command', label: 'Comando', icon: Command },
  { value: 'link', label: 'Enlace', icon: Link2 },
  { value: 'task', label: 'Tarea', icon: ListTodo },
  { value: 'observation', label: 'Observación', icon: Eye },
];

const PLACEHOLDERS: Record<CaptureType, string> = {
  idea: 'La idea, con palabras sencillas…',
  note: 'Escribe con libertad. Aquí funciona Markdown.',
  command: 'sudo systemctl restart nginx',
  link: 'https://ejemplo.com/articulo\nPor qué es importante.',
  task: '- [ ] Lo que hay que hacer después',
  observation: '¿Qué has observado? ¿Dónde? ¿Qué podría explicarlo?',
};

export function QuickCapture() {
  const { panel, closePanel } = useUi();
  const open = panel === 'capture';
  const navigate = useNavigate();
  const createNote = useNoteMutations().create;

  const [type, setType] = React.useState<CaptureType>('note');
  const [title, setTitle] = React.useState('');
  const [content, setContent] = React.useState('');
  const [tags, setTags] = React.useState('');
  const contentRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (open) {
      setType('note');
      setTitle('');
      setContent('');
      setTags('');
      requestAnimationFrame(() => contentRef.current?.focus());
    }
  }, [open]);

  const submit = async (openAfter: boolean) => {
    const body = content.trim();
    if (!title.trim() && !body) {
      toast.error('Añade un título o algo de contenido primero.');
      return;
    }
    const fallbackTitle =
      body.split('\n').find((line) => line.trim())?.replace(/^#+\s*/, '').slice(0, 80) ?? 'Captura sin título';
    try {
      const inbox = await repos().folders.ensureFolder('Bandeja de entrada');
      const id = await createNote.mutateAsync({
        title: title.trim() || fallbackTitle,
        content: body,
        folderId: inbox,
        tags: [type, ...parseTags(tags)],
        status: 'active',
      });
      toast.success(`Guardado en la bandeja como ${type}.`);
      closePanel();
      if (openAfter) navigate(`/notes/${id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar la captura.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(value) => (value ? undefined : closePanel())}>
      <DialogContent size="md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Captura rápida</DialogTitle>
          <p className="text-[11px] text-[var(--foreground-muted)]">
            Se guarda en la bandeja. Pulsa <span className="font-mono">{modifierKey()}+Intro</span> para guardar y abrir.
          </p>
        </DialogHeader>
        <DialogBody className="space-y-3.5">
          <div className="flex flex-wrap gap-1">
            {TYPES.map((entry) => (
              <button
                key={entry.value}
                type="button"
                onClick={() => setType(entry.value)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] font-medium transition-colors',
                  type === entry.value
                    ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]',
                )}
              >
                <entry.icon className="size-3" />
                {entry.label}
              </button>
            ))}
          </div>

          <Field label="Título" htmlFor="capture-title">
            <Input
              id="capture-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Opcional: NEXUS usa la primera línea si está vacío"
              autoComplete="off"
            />
          </Field>

          <Field label="Contenido" htmlFor="capture-content">
            <Textarea
              id="capture-content"
              ref={contentRef}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                  event.preventDefault();
                  void submit(true);
                }
              }}
              placeholder={PLACEHOLDERS[type]}
              className={cn('min-h-32 font-mono text-[12.5px]', type !== 'command' && 'font-sans')}
            />
          </Field>

          <Field label="Etiquetas" hint="Separadas por comas. El tipo de captura también se añade como etiqueta.">
            <Input
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="linux, incident, todo"
              autoComplete="off"
            />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={closePanel}>
            Cancelar
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void submit(false)}>
            Guardar en la bandeja
          </Button>
          <Button size="sm" onClick={() => void submit(true)}>
            <NotebookPen className="size-3.5" />
            Guardar y abrir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import * as React from 'react';
import { renderMarkdown } from '@/lib/markdown';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

/**
 * Renders sanitised markdown. Code blocks get a working copy button and
 * [[wiki links]] are handed to the caller so they open the right note.
 */
export function MarkdownView({
  content,
  className,
  onOpenNote,
}: {
  content: string;
  className?: string;
  onOpenNote?: (title: string) => void;
}) {
  const html = React.useMemo(() => renderMarkdown(content), [content]);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const copyButton = target.closest<HTMLElement>('[data-copy]');
      if (copyButton) {
        const block = copyButton.closest('.code-block');
        const code = block?.querySelector('pre code')?.textContent ?? '';
        void navigator.clipboard
          .writeText(code)
          .then(() => {
            copyButton.textContent = 'Copiado';
            setTimeout(() => {
              copyButton.textContent = 'Copiar';
            }, 1400);
          })
          .catch(() => toast.error('El portapapeles no está disponible.'));
        return;
      }

      const wiki = target.closest<HTMLAnchorElement>('a.wiki-link');
      if (wiki) {
        event.preventDefault();
        const title = wiki.dataset.wiki ?? '';
        if (onOpenNote && title) onOpenNote(title);
      }
    };
    node.addEventListener('click', onClick);
    return () => node.removeEventListener('click', onClick);
  }, [onOpenNote]);

  return (
    <div
      ref={ref}
      className={cn('prose-nexus', className)}
      // Output is sanitised by DOMPurify in renderMarkdown().
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

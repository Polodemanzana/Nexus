import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { repos } from '@/services/repos';

/**
 * Resolves [[Note title]] to an existing note id. If the note does not exist,
 * NEXUS says so and offers to create it — it never links to nothing.
 */
export function useWikiNavigation() {
  const navigate = useNavigate();

  return async (title: string) => {
    try {
      const found = await repos().notes.byTitles([title.trim()]);
      const note = found[0];
      if (note) {
        navigate(`/notes/${note.id}`);
        return;
      }
      toast.error(`Aún no existe ninguna nota llamada «${title}».`, {
        action: {
          label: 'Crearla',
          onClick: () => {
            void repos()
              .notes.create({ title: title.trim(), content: `# ${title.trim()}\n\n` })
              .then((id) => navigate(`/notes/${id}`));
          },
        },
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo abrir ese enlace.');
    }
  };
}

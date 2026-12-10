import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <Compass className="size-6 text-[var(--foreground-subtle)]" />
      <h1 className="text-sm font-semibold">Esta página no existe</h1>
      <p className="max-w-sm text-xs text-[var(--foreground-muted)]">
        La dirección no forma parte de NEXUS. Comprueba el enlace o vuelve a Inicio.
      </p>
      <Link
        to="/"
        className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)]"
      >
        Volver a Inicio
      </Link>
    </div>
  );
}

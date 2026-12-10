# Memory Fragments

Sistema de descubrimiento y recuperación de conocimiento de NEXUS. No copia interfaces ni recursos de Assassin's Creed; es una identidad original coherente con NEXUS Wooden Library.

## Arquitectura

- Migración aditiva `id = 8` (`memory_fragments`) en `src/data/db/migrations.ts`.
- Repositorio `src/data/repos/memoryFragments.ts` (cliente y servidor comparten el mismo módulo).
- Rutas en `server/index.ts`: `/api/memory-fragments`, `/api/memory-fragments/stats`, `/api/memory-fragments/explore`, `/api/memory-fragments/:id/status`.
- Cliente: `src/services/api.ts` (`api.memoryFragments`), `src/hooks/useMemoryFragments.ts`.
- Interfaz: `src/pages/MemoryFragmentsPage.tsx`, entrada en la barra lateral (Explorar → Memory Fragments).

## Motor de descubrimiento

`explore()` analiza SQLite y genera fragmentos de seis categorías:

1. Echo (eco de memoria): notas activas sin actualizar en 30 días.
2. Discovery (descubrimiento): etiquetas que aparecen en varias notas pero sin nota dedicada.
3. Connection (conexión): pares de notas que comparten al menos 2 etiquetas y no están enlazadas.
4. Incomplete (memoria incompleta): notas con menos de 40 palabras, excluyendo referencias rápidas.
5. Project (memoria de proyecto): un fragmento por proyecto.
6. Milestone (hito): primera nota, primera conexión, proyectos completados.

El motor es determinista, no modifica las notas originales y evita duplicados mediante identificadores estables. Los fragmentos descartados no se resucitan en exploraciones posteriores.

## Persistencia

Tabla `memory_fragments`:

- id (TEXT, PK)
- category (echo|discovery|connection|incomplete|project|milestone)
- title, description, reason
- note_ids, project_ids, tags (JSON)
- status (new|reviewed|saved|dismissed)
- discovered_at, updated_at

No se duplica el contenido de las notas; solo referencias.

## Integración con Ordis

Ordis puede citar las notas originales al consultar un fragmento. El módulo funciona sin API de IA: la exploración es local.

## Integración con Animus

Memory Fragments no incrementa Animus al generar fragmentos. Solo las acciones significativas (revisar, completar documentación, aceptar relaciones) afectan a Animus, y eso ocurre a través de las métricas existentes.

## Limitaciones

- La exploración es síncrona y rápida para bibliotecas medianas; bibliotecas de miles de notas pueden tardar unos segundos.
- No se envía nada a servicios remotos.
- Las relaciones sugeridas nunca se crean automáticamente.


# Animus: sincronización del conocimiento

Animus es un único porcentaje (0–100 %) que dice cuánto está organizado, conectado y
consolidado lo que hay en NEXUS. Se calcula con filas reales de SQLite en cada lectura.
No hay cifras de ejemplo, ni progreso simulado, ni puntos por abrir la aplicación.

## Dónde aparece

- **Inicio**: bloque «Animus · Sincronización» con el porcentaje, la barra, el desglose y el
  último hito.
- **Inicio → Desglose / Cómo subir**: qué mide cada categoría y qué acciones la mejoran.
- **Animus → Memory Sequences**: archivo de secuencias, Synchronize e historial de análisis.
- **Configuración → Compañero → Objetivos de Animus**: los objetivos de cada categoría.
- **Compañero**: acción «Sincronización» y avisos de hitos.

## Fórmula

Seis categorías, cada una con un peso fijo. Los pesos suman 1.

| Categoría | Peso | Qué cuenta (`value`) |
| --- | --- | --- |
| Conocimiento | 0,30 | Notas activas con título propio, ≥ 20 palabras y ≥ 120 caracteres de cuerpo |
| Exploración | 0,15 | Etiquetas usadas (notas, bóveda o recursos) + conceptos del Universo + fichas de infraestructura sin fusionar |
| Conexiones | 0,15 | Pares no dirigidos de `note_links` + enlaces concepto↔nota + pares concepto↔concepto + relaciones de infraestructura confirmadas |
| Proyectos | 0,15 | Proyectos completados con documentación (≥ 200 caracteres) o una nota vinculada de ≥ 50 palabras |
| Maestría | 0,10 | Notas de ≥ 60 palabras y ≥ 400 caracteres, revisadas y con al menos una relación |
| Secuencias | 0,15 | Secuencias no archivadas + hitos registrados en ellas |

```
progresoᵢ = min(1, valueᵢ / objetivoᵢ)
porcentaje = round(Σ progresoᵢ × pesoᵢ × 100)
```

- El porcentaje es **el valor actual**, no un máximo histórico. Si archivas o borras
  contenido, baja. Los hitos desbloqueados permanecen como historial, pero no sostienen
  el porcentaje.
- Una nota vacía no suma: «Conocimiento» exige contenido, y «Maestría» exige además
  una revisión y una relación guardada.
- El mismo contenido no se cuenta dos veces por aparecer en varios módulos: cada
  categoría cuenta filas o pares únicos.
- «Secuencias» cuenta trabajo de secuencia: cada secuencia existente y cada hito que
  registraste. Los `memory_events` que genera `backfill()` no suman aquí, porque los
escribe el propio análisis a partir de fechas que ya estaban guardadas.
- Las fichas de infraestructura cuentan en Exploración y sus relaciones **confirmadas**
  en Conexiones. Las propuestas sin aceptar no suman. Una ficha eliminada o fusionada
  deja de contar, así que borrar baja el porcentaje. Ver `docs/INFRASTRUCTURE.md`.

## Objetivos

Los objetivos por defecto son 25 notas, 15 etiquetas/conceptos, 25 conexiones, 5 proyectos,
12 notas maestras y 20 unidades de secuencia (secuencias más hitos). Se cambian en **Configuración → Compañero** y
se guardan como JSON en `settings`, clave `animus.goals`. Los valores se limitan a 1–500.

La interfaz sugiere un objetivo mayor cuando una categoría ya está llena
(`max(objetivo, ceil(valor × 1,25))`). Subir un objetivo no inventa progreso: solo cambia
el denominador.

## Hitos

| % | Hito |
| --- | --- |
| 10 | Primer contacto |
| 25 | Explorador |
| 50 | Sincronización estable |
| 75 | Memoria consolidada |
| 90 | Sincronización avanzada |
| 100 | Sincronización completa |

- Al leer el estado, Animus inserta en `animus_milestones` los hitos cuyo umbral ya se
  alcanzó. `INSERT OR IGNORE` y la clave primaria garantizan que cada hito se registra
  una sola vez, aunque el porcentaje suba y baje.
- Cada hito guarda `unlocked_at`. El compañero escribe un aviso y después marca
  `notified_at`; un hito avisado no se vuelve a anunciar.

## Synchronize

`runSync()` ejecuta un análisis real y guarda una fila en `animus_sync_runs`:

1. Importa los timestamps que ya existían (`memorySequences.backfill()`), marcados
   `source = 'backfill'`.
2. Escanea notas, proyectos, conceptos, relaciones, fragmentos y secuencias.
3. Detecta contenido sin clasificar.
4. Recalcula el porcentaje actual.
5. Guarda fases, contadores, incidencias y métricas.

El historial es independiente del porcentaje: una sincronización repetida sin cambios
guarda el mismo porcentaje y `newElements = 0`, `modifiedElements = 0`.

`previousPercent` es el porcentaje real medido al empezar ese análisis (la biblioteca en
vivo), no el valor guardado por el análisis anterior. Si borras notas y sincronizas, el
historial muestra la bajada real.

Cada análisis guarda la versión de la fórmula en `metrics.__version`. Si la definición de
una categoría cambia, ese análisis no compara `newElements`/`removedElements` con el
anterior: lo indica como incidencia. La versión actual es 3: Exploración y Conexiones
incorporan fichas y relaciones de infraestructura.

Las fases del informe incluyen «Fichas de infraestructura» y «Relaciones de
infraestructura». Si hay propuestas de importación sin revisar, aparecen en
incidencias.

## Persistencia

| Dato | Dónde |
| --- | --- |
| Porcentaje actual | Se calcula desde las tablas; no se guarda como valor mostrado |
| Hitos desbloqueados y avisados | `animus_milestones` |
| Objetivos | `settings` → `animus.goals` |
| Historial de análisis | `animus_sync_runs` |
| Secuencias, vínculos, elementos, eventos e hitos | `memory_sequences`, `memory_sequence_projects`, `memory_sequence_elements`, `memory_events`, `memory_milestones` |

Migración: `id = 10`, `memory_sequences` (`src/data/db/migrations.ts`). Es aditiva: no toca
ninguna tabla existente, y una copia de seguridad anterior se restaura sin problemas.

## API

| Método | Ruta | Efecto |
| --- | --- | --- |
| `GET` | `/api/animus` | Calcula el estado actual y registra los hitos nuevos |
| `PUT` | `/api/animus/goals` | Guarda objetivos y devuelve el estado nuevo |
| `POST` | `/api/animus/milestones/ack` | `{ keys: string[] }` marca hitos como avisados |

La web usa el mismo repositorio contra su SQLite local (`src/data/repos/animus.ts`), así
que la API, las pruebas y la interfaz comparten la misma fórmula.

## Pruebas

- `tests/animus.test.ts`: arranque en cero, notas vacías que no suman, porcentaje
  ponderado, pares no dirigidos, objetivos configurables, bajada al borrar contenido,
  hitos únicos y definición de Maestría.
- `tests/animusSync.test.ts`: biblioteca vacía, 10 notas, 50 notas, borrado, sincronización
  repetida, modificación de proyectos, Secuencias sin trabajo de secuencia, porcentaje
  anterior real y persistencia tras reabrir la base de datos.
- `tests/memorySequences.test.ts`: creación, proyectos, eventos, hitos, orden cronológico,
  archivado, eliminación, backfill sin duplicados, Eagle Vision con ambos extremos de una
  relación de conceptos y biblioteca vacía.

## Límites conocidos

- Los pesos son fijos; lo configurable son los objetivos. Cambiar los pesos exige
  tocar código y volver a ejecutar las pruebas.
- «Maestría» pide una revisión real: una nota creada y nunca editada no cuenta, aunque
  tenga relaciones. La marca es `updated_at − created_at ≥ 1 s`.
- El historial anterior a la migración 10 no existe. Memory Sequences lo indica y solo
  reconstruye fechas ya almacenadas en las filas de SQLite.
- Los recursos y las entradas de la bóveda suman a Exploración por sus etiquetas, pero
  no a Conocimiento.

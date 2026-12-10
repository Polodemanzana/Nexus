# Animus: sincronización del conocimiento

Animus es un único porcentaje (0–100 %) que dice cuánto está organizado, conectado y
consolidado lo que hay en NEXUS. Se calcula con filas reales de SQLite. No hay cifras
de ejemplo, ni progreso simulado, ni puntos por abrir la aplicación.

## Dónde aparece

- **Inicio**: bloque «Animus · Sincronización» con el porcentaje, la barra, el desglose y el
  último hito.
- **Inicio → Desglose / Cómo subir**: qué mide cada categoría y qué acciones la mejoran.
- **Configuración → Compañero → Objetivos de Animus**: los objetivos de cada categoría.
- **Compañero**: acción «Sincronización» y avisos de hitos.

## Fórmula

Cinco categorías, cada una con un peso fijo. Los pesos suman 1.

| Categoría | Peso | Qué cuenta (`value`) |
| --- | --- | --- |
| Conocimiento | 0,25 | Notas activas con título propio, ≥ 20 palabras y ≥ 120 caracteres de cuerpo |
| Exploración | 0,20 | Etiquetas usadas (en notas, bóveda o recursos) + conceptos del Universo |
| Conexiones | 0,20 | Pares no dirigidos de `note_links` + enlaces concepto↔nota + pares concepto↔concepto |
| Proyectos | 0,20 | Proyectos completados con documentación (≥ 200 caracteres) o una nota vinculada de ≥ 50 palabras |
| Maestría | 0,15 | Notas de ≥ 60 palabras y ≥ 400 caracteres, revisadas (edición posterior a la creación) y con al menos una relación |

```
progresoᵢ = min(1, valueᵢ / objetivoᵢ)
calculado  = round(Σ progresoᵢ × pesoᵢ × 100)
porcentaje = max(calculado, máximo histórico guardado)
```

- `porcentaje` es un **máximo histórico**. Si archivas o borras notas, el dato baja
  (`calculado`), pero el indicador global no. La inactividad tampoco lo baja.
- El desglose por categoría sí muestra el valor actual, así que siempre se ve la
  realidad aunque el global conserve su máximo.
- Una nota vacía no suma: «Conocimiento» exige contenido, y «Maestría» exige además
  una revisión y una relación guardada.

## Objetivos

Los objetivos por defecto están pensados para una biblioteca personal pequeña
(25, 15, 25, 5 y 12 unidades). Se cambian en **Configuración → Compañero** y se
guardan como JSON en la tabla `settings`, clave `animus.goals`.

La interfaz sugiere un objetivo mayor cuando una categoría ya está llena
(`max(objetivo, ceil(valor × 1,25))`). Subir un objetivo no resta progreso: el máximo
histórico se conserva. Los valores se limitan a 1–500.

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
- Con frecuencia «Silenciosa» no se escribe aviso, pero el hito se marca como avisado
  para no repetirlo después. Sigue visible en Inicio.

## Persistencia

| Dato | Dónde |
| --- | --- |
| Máximo histórico y fecha del último ascenso | `animus_state` (una fila, `id = 1`) |
| Hitos desbloqueados y avisados | `animus_milestones` |
| Objetivos | `settings` → `animus.goals` |

Migración: `id = 7`, `animus_companion` (`src/data/db/migrations.ts`). Es aditiva: no
toca ninguna tabla existente, y una copia de seguridad anterior se restaura sin
problemas (las tablas se crean al arrancar).

## API

| Método | Ruta | Efecto |
| --- | --- | --- |
| `GET` | `/api/animus` | Calcula el estado y registra el máximo y los hitos nuevos |
| `PUT` | `/api/animus/goals` | Guarda objetivos y devuelve el estado nuevo |
| `POST` | `/api/animus/milestones/ack` | `{ keys: string[] }` marca hitos como avisados |

El cálculo vive en `src/data/repos/animus.ts` (`animusRepo`), así que la API, las
pruebas y cualquier cliente usan la misma fórmula.

## Pruebas

`tests/animus.test.ts` (6 pruebas): arranque en cero, notas vacías que no suman,
porcentaje ponderado con datos reales, pares no dirigidos, objetivos configurables y
limitados, máximo histórico al borrar contenido, hitos únicos y acuse de recibo, y la
definición de Maestría.

## Límites conocidos

- Los pesos son fijos; lo configurable son los objetivos. Cambiar los pesos exige
  tocar código y volver a ejecutar las pruebas.
- «Maestría» pide una revisión real: una nota creada y nunca editada no cuenta, aunque
  tenga relaciones. La marca es `updated_at − created_at ≥ 1 s`.
- El porcentaje global es un máximo histórico. Si quieres ver solo el dato actual,
  usa «datos: N %» en Inicio o el desglose.
- Los recursos y las entradas de la bóveda suman a Exploración por sus etiquetas, pero
  no a Conocimiento. Se decidió así para que el indicador premie notas documentadas y
  no capturas sueltas.

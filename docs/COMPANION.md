# NEXUS Companion

Un compañero digital persistente, con nombre y carácter propios, disponible en todas
las secciones. Por defecto se llama **Ordis**. No es un chatbot pegado a un lateral: es
una identidad que conoce el estado real de la biblioteca, cita las notas que usa y no
puede modificar nada sin confirmación.

## Personalización

Todo se guarda en SQLite (`settings` → `companion.config`) y se aplica al mensaje que
recibe el modelo, así que el comportamiento cambia de verdad, no solo la etiqueta.

| Ajuste | Valores |
| --- | --- |
| Nombre | Texto libre, 1–24 caracteres (por defecto `Ordis`) |
| Personalidad | `profesional`, `cercano`, `sarcastico`, `minimalista`, `personalizado` |
| Instrucciones de carácter | Texto libre (máx. 600), solo con `personalizado` |
| Nivel de intervenciones | `minima`, `equilibrada`, `activa` (longitud y contexto de la respuesta) |
| Frecuencia de avisos | `silenciosa`, `baja` (12 h), `normal` (2 h) |
| Representación | `orbe`, `fragmento`, `brujula`, `pluma` (SVG, sin imágenes externas) |
| Animaciones | Sí / no (además se respetan las preferencias del sistema) |
| Mensajes espontáneos | Sí / no |
| Saludo al iniciar sesión | Sí / no, una vez por sesión |

Se edita en **Configuración → Compañero**. El nombre se valida en el servidor: vacío o
demasiado largo devuelve un error y no se guarda.

## Dónde vive

- **Botón flotante** discreto, abajo a la derecha, en todas las secciones. Abre un panel
  no modal: la página sigue siendo usable.
- **Inicio**: bloque con el avatar, el carácter, un mensaje contextual y accesos
  directos a la conversación, a la sincronización y a la documentación pendiente.
- **Panel**: conversación con Markdown, citas por nota y acciones rápidas
  (Sincronización, Documentación pendiente, Proyectos, Proponer relaciones, Ayuda aquí).

## Presencia

Nunca genera frases aleatorias. Cada mensaje sale de un dato:

- **Saludo**: una vez por sesión, con el porcentaje real de Animus, si está permitido.
- **Hitos**: cuando Animus desbloquea uno, escribe el aviso y lo marca como avisado.
- **Contexto**: un comentario por prioridad (biblioteca sin contenido, siguiente hito,
  categoría más floja) y una ayuda por pantalla abierta.
- **Sin ruido**: el saludo y los hitos respetan la frecuencia; «Silenciosa» no muestra
  avisos. No hay mensajes aleatorios ni interrupciones periódicas.

## Inteligencia

Reutiliza el sistema RAG existente (`server/ai/rag.ts`): búsqueda híbrida FTS5 +
similitud de embeddings sobre `note_chunks`. Los fragmentos recuperados se numeran y el
modelo solo ve esos bloques.

### Modo completo

Con proveedor configurado y accesible (Ollama, API compatible con OpenAI o la API
oficial de Freebuff). El mensaje de sistema incluye el nombre, el carácter, la pantalla
abierta y estas reglas:

1. Usar solo los bloques de contexto.
2. Citar cada bloque con `[1]`, `[2]`.
3. Decir que no está si el contexto no lo contiene.
4. Marcar las deducciones con «Inferencia:».
5. No afirmar que ha hecho cambios.
6. Pedir confirmación para cualquier cambio.
7. Responder en español de España.

Si el proveedor falla, la respuesta no se pierde: se devuelve el material recuperado y
se explica que el proveedor no respondió.

### Modo limitado (sin API)

Sin proveedor no se llama a ningún modelo. El compañero responde con filas reales y
fragmentos literales, y lo dice: «No hay ningún modelo conectado, así que te respondo
con lo que hay en tus notas». Sigue citando notas y nunca inventa. Si no hay nada, dice
que no lo encuentra.

### Guarda contra acciones falsas

Un modelo puede escribir «he creado una nota». `guardUnperformedActions()` detecta esas
afirmaciones y añade un aviso explícito: no se ha modificado nada en la biblioteca.
No borra la frase: añade la corrección, para que el usuario no se quede con la duda.

## Acciones y permisos

El compañero **no escribe conocimiento**. Solo puede:

- Leer notas, proyectos y el estado de Animus.
- Añadir filas a su propio historial (`companion_messages`).
- Proponer relaciones, y solo con `confirm: true`.

«Proponer relaciones» analiza los embeddings ya guardados y crea filas en
`link_suggestions` (estado `pending`), nunca enlaces. El panel muestra primero una
pregunta de confirmación; hasta que el usuario acepta, no se escribe nada. Aceptar una
propuesta sigue siendo una acción manual en el Universo.

## API

| Método | Ruta | Efecto |
| --- | --- | --- |
| `GET` | `/api/companion/config` | Configuración actual |
| `PUT` | `/api/companion/config` | Valida y guarda (nombre, carácter, avatar, avisos) |
| `GET` | `/api/companion/messages` | Historial con citas (máx. 200 filas) |
| `DELETE` | `/api/companion/messages` | Borra el historial; exige `{ confirm: true }` |
| `POST` | `/api/companion/chat` | Responde a una pregunta o a una intención |
| `POST` | `/api/companion/notice` | Guarda un aviso de saludo o de hito (deduplicado) |

Intenciones de `/api/companion/chat`: `chat` (defecto, RAG), `sync`, `pending`,
`projects`, `relations`, `section`.

## Persistencia

| Dato | Dónde |
| --- | --- |
| Nombre, carácter, avatar y preferencias | `settings` → `companion.config` |
| Conversación y citas | `companion_messages` (`sources` en JSON) |
| Hitos pendientes de avisar | `animus_milestones` |

Migración `id = 7` (`animus_companion`). Aditiva y compatible con copias anteriores.

## Pruebas

`tests/companion.test.ts` (10 pruebas): nombre por defecto, cambio de nombre y
personalidad persistidos, validación del nombre, opciones desconocidas ignoradas,
historial con citas, respuesta en modo limitado con notas reales, citas tras indexar,
«no lo encuentro» sin inventar y sin escribir, estado de Animus con cifras reales,
documentación pendiente, confirmación antes de proponer relaciones y la guarda contra
acciones falsas.

## Límites conocidos

- Sin proveedor no hay resumen redactado: se muestran fragmentos literales. Es
  deliberado; resumir sin modelo sería inventar.
- «Proponer relaciones» necesita el índice de IA (`Configuración → IA → Reindexar
  biblioteca`). Sin índice, el compañero lo dice y no crea nada.
- El historial se recorta a 200 mensajes para que la base no crezca sin control.
- El compañero no crea, edita ni borra notas. Esas acciones se hacen en el editor, con
  su confirmación, y así el registro de cambios sigue siendo fiable.

# Eagle Vision — Visión de águila

Eagle Vision es un modo de percepción temporal del Animus. No es una página de estadísticas ni un grafo nuevo: transforma visualmente la interfaz actual y permite explorar el conocimiento de NEXUS de forma inmersiva. Se activa y desactiva sin modificar el tema Wooden Library.

## Activación

- Botón con icono de ojo en la barra superior y en la página Universo del conocimiento.
- Atajo de teclado configurable (por defecto `Ctrl/Cmd + Shift + E`), editable en Configuración → Espacio (`eagleVisionShortcut`).
- Al activar se ejecuta una secuencia cinematográfica (~1.8 s): atenuación, pulso central cian, onda de escaneo, barrido de luz, revelado y entrada del indicador `EAGLE VISION ACTIVE`.
- Al desactivar se disipan conexiones y contornos y se recupera la interfaz (~0.9 s).
- Respeta `prefers-reduced-motion` (secuencias acortadas).
- Se puede interrumpir pulsando de nuevo el botón.

## Percepción (datos reales)

Eagle Vision reutiliza los repositorios existentes (`universe`, `notes`, `projects`, `memoryFragments`) y el snapshot de Animus. No duplica datos ni inventa conexiones: cada relación mostrada proviene de aristas reales de `UniverseData` (filtradas a nodos existentes) o de tablas SQLite.

Representa:

- Notas, conceptos, proyectos, tecnologías (tags), Memory Fragments.
- Relaciones entre elementos (edges reales).
- Elementos aislados (grado 0).
- Documentación incompleta (notas vacías/casi vacías, proyectos sin documentación ni notas).
- Referencias rotas (note_links cuyos extremos no existen).
- Relaciones inconsistentes (aristas duplicadas entre el mismo par).

## Modos de visión

Cinco filtros, cada uno con identidad cromática y leyenda:

- CONNECTIONS (azul): relaciones existentes entre notas, conceptos y proyectos.
- DISCOVERIES (verde): conceptos sin desarrollar, elementos aislados, regiones con poca actividad.
- ANOMALIES (rojo/naranja): notas vacías, referencias rotas, relaciones inconsistentes, proyectos sin documentación suficiente.
- MEMORIES (dorado): Memory Fragments y sus notas/proyectos relacionados.
- OBJECTIVES (violeta): hitos pendientes del Animus y objetivos de proyectos activos.

## Interacción

Al seleccionar un elemento en el panel lateral se muestra su información, tipo, conexiones reales y acciones:

- Abrir la nota o el proyecto (navega y desactiva Eagle Vision).
- Guardar un descubrimiento como Memory Fragment (solo en modos DISCOVERIES/ANOMALIES), siempre con confirmación explícita.

## Rendimiento

- Reutiliza consultas cacheadas de React Query; no lanza consultas adicionales por elemento.
- Listas acotadas a 200 elementos por modo.
- Animaciones solo con `transform` y `opacity`; sin timers permanentes.
- Compatible con bibliotecas grandes (el Universo ya aplica presupuesto de nodos).

## Limitaciones

- No modifica Animus, Ordis ni Memory Fragments; solo integra con ellos.
- La percepción se calcula en el cliente a partir de datos ya cargados.
- Validado con TypeScript, tests (108 en verde) y build de producción. La validación visual completa y en Tauri/Windows queda pendiente de entorno.
CSS_EOF
echo done
# Pruebas de NEXUS v1.0.0

Lista para comprobar cada módulo en tu equipo. Marca una casilla solo cuando veas
el resultado en pantalla.

Hay dos formas de ejecutar NEXUS: la **aplicación instalada** (ventana nativa) y el
**paquete portable** (navegador). La biblioteca de ejemplo debe aparecer ya
cargada en las dos.

- Aplicación instalada: menú Inicio → **NEXUS**. Datos en `%APPDATA%\NEXUS`.
- Paquete portable: descomprime el ZIP, ejecuta `Iniciar NEXUS.cmd` y abre
  `http://127.0.0.1:3000`. Datos en `data` junto al lanzador.

Rutas útiles en el modo portable:

- Estado del servicio: `http://127.0.0.1:3000/api/health`
- Versión, carpeta de datos y esquema: `http://127.0.0.1:3000/api/meta`

## 0. Aplicación de escritorio (instalador)

Con `NEXUS-Wooden-Library-Setup-1.0.0.exe` instalado:

- [ ] El instalador crea el acceso directo del escritorio y la entrada del menú Inicio.
- [ ] NEXUS se abre en una ventana propia, sin navegador y sin ventana de consola.
- [ ] La ventana se redimensiona, se maximiza y recuerda el tamaño.
- [ ] La primera apertura crea `%APPDATA%\NEXUS` con `nexus.db`, `files`, `notes`,
      `backups`, `exports`, `keys` y `logs`.
- [ ] Cerrar la ventana termina también `nexus-server.exe` (Administrador de tareas).
- [ ] Volver a abrir conserva las notas y el tema elegido.
- [ ] SmartScreen avisa una vez: el instalador no está firmado con un certificado comercial.
- [ ] Desinstalar deja `%APPDATA%\NEXUS` intacto; reinstalar recupera la biblioteca.
- [ ] Si se renombra `nexus-server.exe`, NEXUS muestra la página de error con el registro.

## 1. Arranque e instalación (paquete portable)

- [ ] El primer arranque crea la carpeta `data` con `nexus.db`, `files`, `notes`,
      `backups`, `exports` y `keys`.
- [ ] La ventana de consola muestra la dirección local y la carpeta de datos.
- [ ] El navegador se abre solo en la dirección local.
- [ ] `api/health` responde `{"status":"ok"}`.
- [ ] `api/meta` muestra `schemaVersion` 6 o mayor.
- [ ] Al cerrar la ventana de consola, la página deja de responder.
- [ ] Con el puerto 3000 ocupado, NEXUS arranca en otro puerto y lo indica.

## 2. Biblioteca de ejemplo

- [ ] Inicio muestra totales reales (notas, proyectos, comandos).
- [ ] Hay al menos 12 notas, 3 proyectos, 8 comandos, 6 recursos y 5 conceptos.
- [ ] Las notas de ejemplo están en español y no contienen datos personales.
- [ ] **Configuración → Datos → Biblioteca de ejemplo** muestra los recuentos.
- [ ] «Eliminar datos de demostración» pide confirmación y deja la biblioteca vacía.
- [ ] Después de eliminar, se puede volver a cargar con «Cargar biblioteca de ejemplo».

## 3. Notas

- [ ] Crear una nota desde el botón «Nueva nota».
- [ ] Editar el título y el cuerpo: se guarda solo (indicador de guardado).
- [ ] Guardar con `Ctrl+S` no duplica la nota.
- [ ] Cambiar entre Editar, Dividida y Vista previa.
- [ ] Insertar `[[Guía del laboratorio doméstico]]` y ver el enlace resuelto.
- [ ] El panel derecho muestra enlaces salientes y enlaces entrantes.
- [ ] Marcar como favorita y verla en Inicio → Favoritos.
- [ ] Duplicar, archivar y restaurar una nota.
- [ ] Mover una nota a otra carpeta.
- [ ] Selección múltiple y movimiento en bloque.
- [ ] Eliminar una nota: pide confirmación y desaparece de la lista.
- [ ] Los cambios aparecen también en `data/notes/*.md` tras «Reconstruir índice».

## 4. Carpetas y etiquetas

- [ ] Crear una carpeta y una subcarpeta.
- [ ] Renombrar una carpeta.
- [ ] Intentar mover una carpeta dentro de sí misma: se rechaza.
- [ ] Eliminar una carpeta: las notas se conservan.
- [ ] Añadir y quitar etiquetas en una nota.
- [ ] Filtrar por etiqueta y ver solo las notas correctas.

## 5. Búsqueda

- [ ] `Ctrl+K` abre la paleta de comandos.
- [ ] Buscar «nginx» devuelve la nota del proxy inverso.
- [ ] Buscar «restic» devuelve la nota de copias y el comando.
- [ ] Los resultados se agrupan por tipo (nota, comando, recurso, proyecto).
- [ ] Las flechas y `Enter` abren el resultado seleccionado.
- [ ] Una búsqueda sin resultados muestra un mensaje claro, no una lista vacía.

## 6. Bóveda técnica

- [ ] Filtrar por categoría (Linux, Redes, DevOps…).
- [ ] Abrir un comando y copiarlo con el botón.
- [ ] Crear un comando nuevo con código y etiquetas.
- [ ] Editar y eliminar un comando.

## 7. Proyectos

- [ ] La lista muestra los proyectos de ejemplo con su estado.
- [ ] Cambiar el estado de un proyecto y verlo en la lista.
- [ ] Editar objetivos y documentación.
- [ ] Ver las notas vinculadas y abrirlas.
- [ ] Crear un proyecto y vincularle una nota.
- [ ] Eliminar el proyecto: la nota vinculada se conserva.

## 8. Recursos

- [ ] La lista muestra los recursos de ejemplo con categoría y etiquetas.
- [ ] Guardar la misma URL dos veces: se avisa del duplicado.
- [ ] Abrir un recurso en una pestaña nueva.
- [ ] Crear, editar y eliminar un recurso.

## 9. Grafo y Universo del conocimiento

- [ ] El Grafo muestra nodos y aristas solo de relaciones guardadas.
- [ ] Los filtros por tipo de nodo cambian la vista.
- [ ] La búsqueda resalta un nodo.
- [ ] El Universo muestra regiones con contenido: al menos Redes, Sistemas,
      DevOps, Ciberseguridad y General.
- [ ] Los tres niveles de zoom funcionan (universo, región, concepto).
- [ ] Pulsar un nodo abre el panel con su descripción y sus relaciones.
- [ ] Crear un concepto y vincularlo a una nota.
- [ ] Enlazar dos notas a mano y ver la arista nueva.
- [ ] Intentar quitar un enlace wiki desde el panel: se explica que se edita la nota.
- [ ] Los controles de zoom, «mostrar todo» y centrar responden.

## 10. Editor y Markdown

- [ ] Bloques de código con color y botón «Copiar».
- [ ] Tablas, listas y citas se ven bien.
- [ ] El HTML crudo escrito en una nota no se ejecuta.
- [ ] El recuento de palabras cambia al escribir.

## 11. Captura rápida

- [ ] `Ctrl+Mayús+K` abre la captura rápida.
- [ ] Guardar una idea crea una nota en la bandeja.
- [ ] Cada tipo (idea, comando, enlace, tarea, observación) crea la nota.

## 12. Adjuntos, importar y exportar

- [ ] Adjuntar una imagen y verla en la nota.
- [ ] Adjuntar un `.txt` y descargarlo.
- [ ] Eliminar un adjunto.
- [ ] Exportar la biblioteca y ver la carpeta nueva en `data/exports`.
- [ ] Importar un archivo `.md` y encontrar la nota en «Importado».
- [ ] Importar una carpeta con la ruta absoluta escrita a mano.

## 13. Copias de seguridad

- [ ] Crear una copia y ver su identificador, número de notas y tamaño.
- [ ] Validar la copia: «La copia es válida».
- [ ] Restaurar la copia: pide confirmación y conserva una instantánea previa.
- [ ] Activar copias automáticas cada 24 horas y guardar.
- [ ] Eliminar una copia de seguridad.

## 14. Inteligencia artificial sin configurar

- [ ] **Configuración → IA** se abre sin errores.
- [ ] El proveedor activo es «Ninguno» y el estado lo indica.
- [ ] El asistente avisa de que la IA está desactivada; el resto de la app sigue igual.
- [ ] Reindexar sin proveedor usa el índice léxico local y termina.
- [ ] Hacer una pregunta con solo recuperación devuelve citas y un aviso honesto,
      sin inventar una respuesta.
- [ ] «Sugerir enlaces» con el índice local crea propuestas, no enlaces.

## 15. Freebuff (opcional, necesita tu clave)

- [ ] Elegir «Freebuff (API oficial)» y ver el panel con el enlace a la cuenta.
- [ ] Guardar sin URL: aparece el aviso de que falta la URL base.
- [ ] Guardar sin clave: aparece el aviso de que falta la clave.
- [ ] Con URL y clave, «Probar conexión» responde o da un error comprensible.
- [ ] Activar «Permitir proveedor remoto» antes de enviar texto.
- [ ] Reindexar y preguntar: la respuesta cita notas concretas.
- [ ] Preguntar algo que no está en la biblioteca: NEXUS lo dice.

## 16. Temas y apariencia

- [ ] **Biblioteca nocturna**: fondo nogal, texto pergamino, acentos de latón.
- [ ] **Biblioteca natural**: fondo pergamino, texto nogal, acentos de roble.
- [ ] El cambio de tema se mantiene al recargar la página.
- [ ] El texto se lee con contraste suficiente en ambos temas.
- [ ] Las tarjetas, la barra lateral y la barra superior mantienen la identidad.
- [ ] La densidad compacta cambia el espaciado.

## 17. Datos y seguridad

- [ ] **Configuración → Datos** muestra integridad `ok` y 0 errores de clave foránea.
- [ ] «Reconstruir índice y espejo Markdown» termina y actualiza `data/notes`.
- [ ] Una copia de la carpeta `data` con NEXUS cerrado se puede restaurar a mano.
- [ ] La clave de API nunca aparece en la interfaz ni en `data/nexus.db` en claro.
- [ ] Abrir `http://127.0.0.1:3000/api/db` sin cabecera de cliente no permite escribir.

## Pruebas automáticas (opcional, para desarrollo)

Con Node 22.5 o superior instalado, dentro de `app`:

```bash
npm install
npm run typecheck
npm test
npm run build
```

Y con el servidor en marcha, en otra terminal:

```bash
npx tsx scripts/smoke.ts
```

La prueba de humo comprueba salud, notas, enlaces, búsqueda FTS, proyecto,
bóveda, adjuntos, recuperación, copias, exportación, integridad y los controles
de seguridad.

## Cómo informar de un problema

Incluye: versión de Windows, qué botón pulsaste, el mensaje exacto, y el texto de
la ventana negra. No incluyas claves de API ni notas privadas.

# NEXUS — Sistema operativo de conocimiento personal

Segundo cerebro local: notas, bóveda técnica, proyectos, recursos, un grafo de conocimiento y un
asistente de IA con recuperación que responde **solo** con tus propios documentos.

Sin cuenta. Sin servidor. Sin telemetría. Una base de datos SQLite y una carpeta de datos en tu equipo.

La interfaz está en español de España (`es-ES`). Consulta [`docs/I18N.md`](docs/I18N.md) para añadir
otros idiomas.

## Identidad: biblioteca de madera

NEXUS se viste como una biblioteca personal moderna: nogal profundo, pergamino, latón cepillado y
verde bosque. Las superficies usan gradientes y una veta muy fina hecha con CSS, sin imágenes de
madera repetidas. Dos temas comparten los mismos componentes:

| Tema | Fondo | Superficie | Acento | Texto |
| --- | --- | --- | --- | --- |
| Biblioteca nocturna (predeterminado) | `#1A110C` | `#241811` | latón `#C6A76A` | pergamino `#EFE3CE` |
| Biblioteca natural | `#F1E7D6` | `#FBF5E9` | roble `#7A5730` | nogal `#2C2017` |

Los contrastes se ajustaron para texto normal y para controles. El tema se cambia en
**Configuración → Apariencia** o con el botón de la barra superior.

---

## Qué funciona hoy

| Área | Estado |
| --- | --- |
| Interfaz premium: barra lateral agrupada, barra superior, paleta de comandos, tokens de diseño, temas claro y oscuro | funcionando |
| Inicio con totales reales, actividad, favoritos y notas por organizar | funcionando |
| Notas: crear, editar, duplicar, archivar, marcar como favorita, eliminar, selección múltiple, mover | funcionando |
| Carpetas y subcarpetas con protección contra ciclos | funcionando |
| Etiquetas, filtros y gestión de etiquetas | funcionando |
| Editor Markdown: editar / dividida / vista previa, barra de herramientas, atajos, guardado automático, recuento de palabras | funcionando |
| `[[enlaces wiki]]` con autocompletado, enlaces entrantes y salientes | funcionando |
| Captura rápida (idea, nota, comando, enlace, tarea, observación) en la bandeja | funcionando |
| Bóveda técnica: comandos, scripts, configuraciones, procedimientos, diagnóstico | funcionando |
| Proyectos: estados, tecnologías, objetivos, documentación, notas vinculadas, actividad | funcionando |
| Recursos: detección de URL duplicadas, categorías, etiquetas | funcionando |
| Grafo de conocimiento (Cytoscape) solo con relaciones guardadas, filtros, búsqueda, navegación | funcionando |
| Universo del conocimiento: regiones, tres niveles de zoom, conceptos, enlaces manuales, propuestas de IA | funcionando |
| Búsqueda global con SQLite FTS5, resultados agrupados, navegación por teclado (Ctrl/Cmd + K) | funcionando |
| Plantillas: 10 integradas y las tuyas propias | funcionando |
| Adjuntos en disco con metadatos en SQLite y detección de referencias rotas | funcionando |
| Asistente de IA global con recuperación híbrida, citas y una respuesta honesta de «no está en tus notas» | funcionando |
| Proveedores de IA: Freebuff (API oficial), Ollama, API compatibles con OpenAI o solo recuperación léxica sin conexión | funcionando |
| Copias de seguridad con suma de comprobación, restauración con instantánea previa y copia automática | funcionando |
| Exportar (Markdown + JSON + archivos) e importar Markdown (archivos o una carpeta) | funcionando |
| Espejo Markdown de cada nota, reconstrucción del índice y comprobación de integridad | funcionando |
| Aplicación de escritorio Tauri 2 con instalador NSIS | código y workflow listos; el `.exe` se compila en GitHub Actions (ver `docs/DESKTOP.md`) |
| Animus: sincronización global 0–100 % con datos reales, desglose por categoría, objetivos configurables e hitos | funcionando (ver [`docs/ANIMUS.md`](docs/ANIMUS.md)) |
| Memory Fragments: descubrimiento y recuperación de conocimiento (ecos, descubrimientos, conexiones, memorias incompletas, proyectos, hitos) | funcionando (ver [`docs/MEMORY_FRAGMENTS.md`](docs/MEMORY_FRAGMENTS.md)) |
| Compañero NEXUS (Ordis): nombre, carácter, avatar, conversación con citas, modo lectura sin proveedor y confirmación antes de proponer cambios | funcionando (ver [`docs/COMPANION.md`](docs/COMPANION.md)) |

## Instalar en Windows (aplicación de escritorio)

El producto final es una aplicación nativa: ventana propia, icono en el menú
Inicio, instalador NSIS y datos en tu perfil de usuario. No abre el navegador, no
necesita Node.js y no deja ninguna consola abierta.

### Instalador

`NEXUS-Wooden-Library-Setup-1.0.0.exe` se compila en un equipo Windows con Tauri 2.
Hay dos caminos:

1. **GitHub Actions (sin instalar nada).** Abre la pestaña **Actions** del
   repositorio, elige **Instalador Windows**, pulsa **Run workflow** y, cuando
   termine, descarga el `.exe` desde **Artifacts**. El runner `windows-latest` ya
   trae WebView2 y Rust.
2. **En tu equipo.** Requisitos: Windows 10/11 x64, Node.js 24, Rust estable con
   el destino `x86_64-pc-windows-msvc`, Visual Studio Build Tools (C++) y el
   runtime de WebView2 (viene con Windows 11). Después:

   ```powershell
   npm ci
   npm run desktop:prepare   # interfaz + servicio local en un solo .exe
   npm run desktop:build     # compila y empaqueta el instalador
   ```

   El instalador queda en
   `src-tauri\target\x86_64-pc-windows-msvc\release\bundle\nsis\`.

### Qué hace el instalador

- Instala NEXUS en tu carpeta de usuario (no pide administrador).
- Crea el acceso directo del escritorio y la entrada en el menú Inicio.
- Registra la desinstalación en **Aplicaciones instaladas**.
- **No toca tus datos**: viven en `%APPDATA%\NEXUS` y sobreviven a una
  actualización o a una desinstalación.

### Primer arranque

Al abrir NEXUS desde el menú Inicio, la ventana nativa arranca el servicio local,
crea la base de datos, aplica las migraciones y carga la biblioteca de ejemplo.
Todo en tu equipo: no se descarga nada.

## Alternativa portable (navegador)

No es el producto final. Sirve para probar NEXUS sin instalar nada.

El ZIP `NEXUS-Wooden-Library-v1.0.0.zip` incluye un runtime de Node para Windows,
la interfaz compilada y un lanzador `.cmd`. No hace falta instalar Node, Rust ni
nada más.

### Requisitos

- Windows 10 u 11 de 64 bits.
- Un navegador actual (Edge, Chrome o Firefox).
- Unos 300 MB de espacio libre.
- Una carpeta con permiso de escritura (por ejemplo `C:\NEXUS`). No uses
  `Archivos de programa`.

### Instalación

1. Descarga el ZIP.
2. Descomprímelo **completo** en una carpeta normal, por ejemplo `C:\NEXUS`.
   No ejecutes nada desde dentro del ZIP.
3. Abre la carpeta y haz doble clic en **`Iniciar NEXUS.cmd`**.
4. Si Windows muestra un aviso de SmartScreen, elige «Más información» y
   «Ejecutar de todas formas». Es un archivo de texto por lotes, puedes abrirlo
   con el Bloc de notas para leerlo antes de ejecutarlo.
5. El navegador se abre en `http://127.0.0.1:3000` con la biblioteca de ejemplo.

La primera ejecución crea la carpeta `data`, la base de datos SQLite, aplica las
migraciones y carga el contenido de ejemplo. No se descarga nada en ese momento.

Para tener un acceso directo en el escritorio, ejecuta una vez
`Crear acceso directo en el escritorio.cmd`.

### Cómo se inicia

`Iniciar NEXUS.cmd` hace tres cosas:

1. Arranca el servicio local con el Node incluido en `runtime\node`.
2. Sirve la interfaz ya compilada de `app\dist`.
3. Abre el navegador en la dirección local.

Deja la ventana negra abierta mientras uses NEXUS. Para cerrar la aplicación,
cierra esa ventana o pulsa `Ctrl+C`. Si el puerto 3000 está ocupado, NEXUS prueba
los siguientes puertos y escribe la dirección en la ventana.

### Variables opcionales

Puedes definirlas antes de arrancar, por ejemplo en una copia del `.cmd`:

| Variable | Para qué sirve |
| --- | --- |
| `PORT` | Primer puerto que prueba (por defecto `3000`) |
| `NEXUS_DATA_DIR` | Carpeta de datos (por defecto `data` junto al programa) |
| `NEXUS_SEED_DEMO=0` | No carga la biblioteca de ejemplo en una instalación nueva |

### ¿Por qué el ZIP no trae el instalador?

El paquete portable se genera en un entorno Linux sin Rust ni WebView2, así que no
puede compilar binarios de Windows. **Aquí no hay ningún `.exe` compilado y no se
simula uno.** El código del shell de escritorio está completo en `src-tauri/`, y el
workflow `.github/workflows/windows-installer.yml` lo compila y lo comprueba en un
runner Windows real.

Diferencias con la aplicación de escritorio:

- La ventana es el navegador, no una ventana nativa.
- Hay una ventana de consola abierta mientras NEXUS funciona.
- Algunas acciones piden una ruta absoluta escrita a mano (importar una carpeta).
- Cerrar el navegador no cierra el servicio: hay que cerrar la ventana negra.

## Iniciar NEXUS

- **Windows, aplicación instalada:** menú Inicio → **NEXUS**, o el acceso directo del escritorio.
- **Windows portable:** doble clic en `Iniciar NEXUS.cmd`.
- **Desde el código fuente:** ver «Ejecutarlo desde el código fuente».

Comprueba que está en marcha abriendo `http://127.0.0.1:3000`. La ruta de estado
del servicio es `http://127.0.0.1:3000/api/health`.

## Configurar la inteligencia artificial

La IA es **opcional**. Sin configurarla, NEXUS crea, edita, busca y relaciona
notas con normalidad: solo faltan las respuestas del asistente.

1. Abre **Configuración → IA**.
2. Elige un proveedor:
   - **Freebuff (API oficial):** pega la URL base y tu clave desde
     `https://freebuff.com/?settings=api`. Necesita créditos de la API.
   - **Ollama:** todo local, sin clave y sin enviar texto fuera del equipo.
   - **API compatible con OpenAI:** URL base, modelo y clave propios.
   - **Ninguno:** solo recuperación léxica, sin ningún modelo.
3. Activa «Permitir proveedor remoto» si el proveedor no está en tu equipo.
4. Pulsa «Probar conexión» y guarda.
5. Reindexa la biblioteca para que el asistente pueda citar tus notas.

La clave de API se guarda cifrada con AES-256-GCM en `data\keys\secret.key` y
nunca se muestra en la interfaz. No hay ninguna clave dentro de este ZIP.

Más detalle sobre Freebuff, con sus límites y condiciones: [`docs/FREEBUFF.md`](docs/FREEBUFF.md).

## Dónde se guardan tus datos

En la aplicación instalada, todo vive en `%APPDATA%\NEXUS` (por ejemplo
`C:\Users\Ana\AppData\Roaming\NEXUS`). Nunca se escribe dentro de la carpeta de
instalación ni del ejecutable, así que una actualización o una desinstalación no
toca la biblioteca.

En la versión portable, todo vive en la carpeta `data` que hay junto a
`Iniciar NEXUS.cmd`.

```
%APPDATA%\NEXUS\        (o data/ en la versión portable)
  nexus.db        Base de datos SQLite (WAL, claves foráneas, FTS5)
  files/          Bytes de los adjuntos
  notes/          Un archivo Markdown por nota (espejo portable)
  backups/        Carpetas de copia (base, archivos y manifest.json)
  exports/        Exportaciones portables (Markdown + library.json + archivos)
  keys/secret.key Clave local AES-256-GCM para las claves de API guardadas
```

La ruta exacta aparece en **Configuración → Datos** y en `/api/meta`.

## Copias de seguridad

Tres formas, de la más simple a la más completa:

1. **Copia de la carpeta.** Cierra NEXUS y copia la carpeta `data` completa.
   Guárdala en otro disco. Es la copia más fiable.
2. **Copia desde la app.** En **Configuración → Datos**, pulsa «Crear una copia
   ahora». Se guarda en `data/backups` con un manifiesto y suma SHA-256.
3. **Copias automáticas.** En la misma pantalla, activa «Copias automáticas» e
   indica cada cuántas horas y cuántas conservar.

Para restaurar: elige la copia en la lista y pulsa «Restaurar». NEXUS valida la
suma y la integridad antes de sustituir nada, y guarda una instantánea previa.

Para mover la biblioteca a otro equipo: **Configuración → Datos → Exportar la
biblioteca** y luego importa los Markdown en el equipo nuevo.

## Actualizar NEXUS

Con la aplicación instalada, ejecuta el instalador de la versión nueva encima de
la anterior. Windows sustituye los programas y **no toca** `%APPDATA%\NEXUS`. Al
volver a abrir NEXUS, las migraciones pendientes se aplican solas, y son solo
hacia delante.

Para la versión portable:

1. Crea una copia de la carpeta `data` (o una copia desde la app).
2. Descomprime la versión nueva en una carpeta distinta.
3. Copia tu carpeta `data` dentro de la carpeta nueva.
4. Arranca la versión nueva: las migraciones pendientes se aplican solas y son
   solo hacia delante.
5. Si algo falla, vuelve a la carpeta anterior con su `data` original.

Las migraciones están en `app/src/data/db/migrations.ts` y se aplican una sola
vez; el número aplicado aparece en **Configuración → Datos**.

## Problemas habituales

| Problema | Causa probable | Solución |
| --- | --- | --- |
| Al abrir el `.cmd` se cierra la ventana al instante | El ZIP se abrió sin descomprimir | Descomprime el ZIP completo y vuelve a intentarlo |
| «No se encuentran los archivos de la aplicación» | Falta la carpeta `app` | Descomprime el ZIP completo en una carpeta nueva |
| La página no carga | El servicio no arrancó | Mira la ventana negra: si hay un error, aparece ahí |
| «El puerto 3000 está ocupado» | Otra copia de NEXUS está abierta | Cierra la otra ventana, o define `PORT=3100` |
| Windows SmartScreen bloquea el `.cmd` | Archivo descargado de internet | «Más información» → «Ejecutar de todas formas»; puedes leer el `.cmd` antes |
| El navegador abre una página en blanco | Falta `app\dist\index.html` | Descomprime de nuevo el ZIP completo |
| «No se puede conectar con el servicio local» | Se cerró la ventana negra | Vuelve a ejecutar `Iniciar NEXUS.cmd` |
| Los datos no aparecen | Se arranca desde otra carpeta | Usa siempre el mismo `Iniciar NEXUS.cmd`, o define `NEXUS_DATA_DIR` |
| El antivirus marca `node.exe` | Es el runtime oficial de Node.js | Compara el SHA-256 con el de `nodejs.org`; o instala Node 22.5+ y borra `runtime` |
| La IA no responde | Falta clave, URL, modelo o créditos | «Probar conexión» en Configuración → IA y lee el mensaje |
| Quiero empezar de cero | Biblioteca de ejemplo cargada | Configuración → Datos → «Eliminar datos de demostración» |
| «No se pudo iniciar el servicio local» | El antivirus bloqueó `nexus-server.exe`, o falta espacio en disco | Lee `%APPDATA%\NEXUS\logs\nexus-service.log`; añade una exclusión y vuelve a abrir NEXUS |
| La ventana tarda unos segundos en abrir | El servicio aplica migraciones en el primer arranque | Espera: las siguientes aperturas son inmediatas |
| SmartScreen avisa al instalar | El instalador no está firmado con un certificado comercial | «Más información» → «Ejecutar de todas formas»; el código y el workflow son públicos |

Si nada de esto funciona, abre una terminal en la carpeta del programa y ejecuta
`runtime\node\node.exe app\server.mjs` para ver el error completo.

## Ejecutarlo desde el código fuente

Requisitos: **Node 22.5 o superior** (la app usa `node:sqlite`, SQLite 3.4x con FTS5).

```bash
npm install
npm run dev          # API en :3001 + Vite en :3000
```

Abre http://localhost:3000.

Ejecución tipo producción (un proceso sirve la interfaz compilada y la API):

```bash
npm run build
npm start            # http://127.0.0.1:3000
```

Comprobaciones:

```bash
npm run typecheck    # TypeScript estricto, sin emitir
npm test             # pruebas contra SQLite real
npm run build        # compilación de producción
npx tsx scripts/smoke.ts   # prueba de extremo a extremo contra un servidor en marcha
```

Biblioteca de ejemplo desde la terminal:

```bash
npm run demo:load    # carga el contenido de ejemplo
npm run demo:remove  # lo elimina sin tocar tus notas
npm run demo         # estado actual
```

Volver a crear el ZIP portable para Windows:

```bash
npm run package:windows   # compila y escribe release/NEXUS-Wooden-Library-v1.0.0.zip
```

Compilar la aplicación de escritorio (en Windows con Rust y WebView2):

```powershell
npm run desktop:prepare   # interfaz + servicio local en un solo .exe (externalBin)
npm run desktop:build     # Tauri 2 + instalador NSIS
```

## Carpeta de datos al ejecutar el código fuente

Por defecto: `./data` en la raíz del proyecto (se puede cambiar con `NEXUS_DATA_DIR`).
La estructura es la misma que la de la versión portable, descrita más arriba.
La compilación de escritorio usa la carpeta de datos de la aplicación del sistema operativo.

## Compilación de escritorio (Tauri 2)

```powershell
npm run desktop:dev       # ventana nativa contra Vite, en desarrollo
npm run sidecar:build     # solo el servicio local (prueba SQLite dentro del .exe)
npm run desktop:build     # instalador NSIS completo
```

El shell arranca el servicio local (`nexus-server.exe`, un único ejecutable con
Node y SQLite dentro), espera a `/api/health` y abre la interfaz **incluida en el
paquete** en una ventana nativa. No carga ninguna URL externa y no necesita Node
instalado. La interfaz y el servicio hablan la misma API HTTP que en el navegador:
hay un solo camino de datos y un solo lugar donde vive el SQL.

Este entorno no tiene Rust ni WebView2, así que aquí **no se compiló ningún
binario de Windows**. Lo que sí se ejecutó aquí: el servicio en un solo
ejecutable (SEA) arranca, crea SQLite, aplica las migraciones, responde
`/api/health` y atiende CORS del origen de Tauri. Los detalles, el flujo de
GitHub Actions y lo que queda por comprobar están en
[`docs/DESKTOP.md`](docs/DESKTOP.md).

## Seguridad

- La API escucha en loopback (`127.0.0.1`) por defecto.
- La cabecera `Host` debe ser un nombre de loopback, así que el DNS rebinding no puede alcanzar la
  API. Un proxy inverso debe indicarse en `NEXUS_ALLOWED_HOSTS` (lista separada por comas); la
  compilación de escritorio no necesita ninguna entrada.
- Las peticiones de otro origen se rechazan (`Sec-Fetch-Site`), y las escrituras exigen la propia app
  o la cabecera de cliente de NEXUS (que fuerza una petición preliminar CORS).
- Una sentencia de datos permitida por llamada; `PRAGMA`, `VACUUM`, `CREATE`, `ALTER`, `DROP`,
  `ATTACH` y `load_extension` se rechazan; los cambios de esquema solo se ejecutan en migraciones.
  Cada valor es un parámetro vinculado.
- Las rutas de los adjuntos se resuelven dentro de la carpeta de datos; los escapes se rechazan.
- Los archivos subidos se muestran en línea solo si son imágenes, PDF, texto plano o medios; el resto
  se descarga, y toda respuesta de adjunto va con sandbox.
- Las claves de API se cifran con AES-256-GCM y nunca se devuelven al frontend.
- El Markdown se representa con HTML crudo desactivado y salida saneada en el navegador.
- Las copias se validan con suma de comprobación (`PRAGMA integrity_check`) antes de restaurar.

## Estructura

```
src/                Aplicación React (componentes, páginas, hooks, capa de datos, lib, tipos, i18n)
server/             Servicio local: SQLite, archivos, copias, importación/exportación, IA/RAG
src-tauri/          Aplicación de escritorio Tauri 2 (Rust, configuración NSIS, iconos, capacidades)
.github/workflows/  CI: instalador NSIS compilado y comprobado en un runner Windows
tests/              Suites de Vitest contra SQLite real
scripts/            Prueba de humo, demo, iconos, sidecar y empaquetado para Windows
docs/               Arquitectura, modelo de datos, estado, diseño, Universo y guías
```

En el paquete Windows la estructura es:

```
Iniciar NEXUS.cmd                 arranca el servicio y abre el navegador
LEEME-PRIMERO.txt                 los tres pasos para empezar
README.md, TESTING.md             documentación
app/server.mjs                    servicio local compilado (un archivo)
app/dist/                         interfaz compilada
app/src, app/server, app/tests    código fuente completo
app/src-tauri/                    shell de escritorio (sin compilar)
runtime/node/node.exe             runtime para Windows (Node 24 LTS)
data/                             se crea al arrancar: base de datos y archivos
```

Más detalle: [arquitectura](docs/ARCHITECTURE.md) · [lenguaje de diseño](docs/DESIGN.md) ·
[modelo de datos](docs/DATABASE.md) · [estado y trabajo pendiente](docs/STATUS.md) ·
[seguridad y rendimiento](docs/AUDIT.md) · [Universo del conocimiento](docs/UNIVERSE.md) ·
[idiomas](docs/I18N.md) · [Freebuff](docs/FREEBUFF.md).

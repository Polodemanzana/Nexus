# NEXUS como aplicación de escritorio (Tauri 2)

Este documento describe la aplicación nativa de Windows: qué es, cómo arranca,
dónde guarda los datos, cómo se compila el instalador y qué está comprobado.

## Qué es

- Ventana nativa de Tauri 2 (WebView2 en Windows). Sin navegador, sin `.cmd`,
  sin ventana de consola.
- Instalador NSIS `NEXUS-Wooden-Library-Setup-1.0.0.exe` con acceso directo en el
  escritorio, entrada en el menú Inicio y desinstalación limpia.
- La interfaz React compilada **viaja dentro del paquete** (`frontendDist`), no se
  carga ninguna URL de red.
- El servicio local de Node sigue siendo el único que toca SQLite. Se empaqueta
  como **un solo ejecutable** (`externalBin`) con Node y SQLite dentro: el usuario
  no instala Node.

## Arquitectura

```
NEXUS.exe  (Tauri 2, Rust)
├── ventana nativa ── carga dist/index.html desde el propio ejecutable
│     origen: http://tauri.localhost (Windows)
│     peticiones: http://127.0.0.1:<puerto libre>/api/...
└── nexus-server.exe  (Node SEA, hijo del shell)
      ├── HTTP en 127.0.0.1:<puerto>
      ├── SQLite (node:sqlite, WAL, FTS5)
      └── %APPDATA%\NEXUS  (base de datos, Markdown, adjuntos, copias)
```

Una sola ruta de datos: las pantallas nunca hablan con SQLite. Llaman a la API
HTTP local, igual que en el navegador. El navegador y la aplicación de escritorio
usan el mismo código de interfaz y el mismo servidor.

### Ciclo de vida

1. El shell elige un puerto libre de loopback.
2. Arranca `nexus-server.exe` con `NEXUS_DESKTOP=1`, la carpeta de datos y el
   puerto. Su salida se escribe en `%APPDATA%\NEXUS\logs\nexus-service.log`.
3. Espera hasta 30 s a que `/api/health` responda `{"ok":true}`.
4. Abre la ventana con la interfaz incluida y le inyecta la dirección de la API
   (`window.__NEXUS_API_BASE__`).
5. Al cerrar la ventana, el shell mata el proceso hijo y espera su salida.

Sin procesos huérfanos, por tres vías:

- El shell mata el hijo en `RunEvent::Exit` y cuando la ventana se destruye.
- El hijo tiene una tubería de entrada abierta por el shell. Si el shell muere o
  se bloquea, la tubería se cierra y el servicio termina solo.
- El hijo vigila además el PID del padre cada 5 segundos.

### Si el servicio no arranca

La ventana muestra `desktop-error.html` (incluida en el paquete), con el motivo,
la carpeta de datos y la ruta del registro. No hay pantalla en blanco ni diálogo
del sistema.

## Almacenamiento

Windows: `%APPDATA%\NEXUS` — por ejemplo `C:\Users\Ana\AppData\Roaming\NEXUS`.

| Ruta | Contenido |
| --- | --- |
| `nexus.db` | Base de datos SQLite (WAL, claves foráneas, FTS5) |
| `nexus.db-wal`, `nexus.db-shm` | Registros de SQLite en modo WAL |
| `notes/` | Un archivo Markdown por nota (espejo legible) |
| `files/` | Bytes de los adjuntos |
| `backups/` | Copias con `manifest.json` y sumas SHA-256 |
| `exports/` | Exportaciones portables (Markdown + `library.json` + archivos) |
| `keys/secret.key` | Clave local AES-256-GCM de las claves de API |
| `logs/nexus-service.log` | Registro del servicio (solo diagnóstico) |

Nada se escribe en `C:\Program Files`, en la carpeta de instalación ni dentro del
ejecutable. Consecuencias:

- **Actualizar:** el instalador nuevo sustituye los programas; los datos siguen.
- **Desinstalar:** NSIS borra los programas y deja `%APPDATA%\NEXUS`. Para
  eliminarlos, borra esa carpeta a mano (o desde **Configuración → Datos**).
- **Copia de seguridad:** cierra NEXUS y copia `%APPDATA%\NEXUS` completa.

La ruta real aparece en **Configuración → Datos** y en `/api/meta`.

## Integración con el frontend

- La interfaz se sirve desde el paquete (`frontendDist: ../dist`), no desde la red.
- El shell inyecta `window.__NEXUS_API_BASE__ = "http://127.0.0.1:<puerto>"` antes
  de cargar la página; `src/services/api.ts` usa esa base y, en el navegador,
  sigue usando rutas relativas.
- Origen de la ventana: `http://tauri.localhost` en Windows, `tauri://localhost`
  en Linux y macOS. El servidor concede CORS **solo** a esos orígenes y solo con
  `NEXUS_DESKTOP=1`; una página web ajena sigue recibiendo 403.
- CSP del paquete: `connect-src 'self' http://127.0.0.1:*`, sin scripts remotos.
- El tema y las preferencias se guardan en el `localStorage` del WebView2, que
  persiste entre arranques.
- Atajo global `Ctrl + Mayús + K` para captura rápida. Si Windows no lo permite,
  el atajo interno sigue funcionando.

## Identidad

| Ajuste | Valor |
| --- | --- |
| Nombre | NEXUS |
| Identificador | `com.nexus.woodenlibrary` |
| Versión | 1.0.0 |
| Icono | `src-tauri/icons/` (PNG, ICO e ICNS generados desde el icono de la app) |
| Instalador | NSIS, en español, instalación por usuario |
| Ventana | 1280 × 820, mínimo 980 × 620, redimensionable y maximizable |

## Compilar el instalador

### En Windows

Requisitos:

- Windows 10/11 x64.
- Node.js 24 LTS.
- Rust estable con `x86_64-pc-windows-msvc` (`rustup target add x86_64-pc-windows-msvc`).
- Visual Studio Build Tools con «Desarrollo para el escritorio con C++».
- WebView2 Runtime (incluido en Windows 11; en Windows 10 se instala aparte).
- NSIS: Tauri lo descarga en la primera compilación.

```powershell
npm ci
npm run desktop:prepare    # interfaz + nexus-server.exe (Node SEA)
npm run desktop:build      # Tauri 2 + NSIS
```

Salidas:

- `src-tauri\target\x86_64-pc-windows-msvc\release\` — ejecutable de la ventana
  (el binario de Cargo) y `nexus-server.exe` (el sidecar copiado por Tauri).
- `src-tauri\target\x86_64-pc-windows-msvc\release\bundle\nsis\NEXUS_1.0.0_x64-setup.exe`
  — instalador NSIS con el nombre que le da Tauri. El workflow lo publica como
  `NEXUS-Wooden-Library-Setup-1.0.0.exe`, con su archivo `.sha256`.
- `src-tauri\binaries\nexus-server-x86_64-pc-windows-msvc.exe` (sidecar)

### Con GitHub Actions

`.github/workflows/windows-installer.yml` hace todo en `windows-latest`:

1. Instala Node 24 y Rust (MSVC).
2. `npm ci`, `tsc --noEmit` y la suite completa de Vitest.
3. Comprueba que `package.json`, `tauri.conf.json` y `Cargo.toml` tienen la misma versión.
4. Compila la interfaz y el servicio local (una copia fuera del repositorio).
5. Arranca el servicio en Windows desde esa copia: `/api/health`, `PRAGMA integrity_check`,
   claves foráneas, escritura de un aviso y persistencia tras reiniciar (`nexus.db`).
6. `tauri build`, comprueba que el sidecar viaja dentro del instalador (`7z l`) y
   publica el `.exe` con su SHA-256 como artifact.

Se lanza a mano (**Actions → Instalador Windows → Run workflow**), con etiquetas
`v*` o con un pull request que toque el código. No usa credenciales.

### Desarrollo

```powershell
npm run dev            # API :3001 + Vite :3000 (navegador)
npm run desktop:dev    # ventana nativa contra Vite (sin compilar el sidecar)
```

En `tauri dev` el shell no arranca su propio servicio: la ventana apunta a Vite,
que reenvía `/api` al servicio de desarrollo. Así el modo desarrollo y la app
instalada usan la misma interfaz.

## Seguridad

- El servicio escucha solo en `127.0.0.1` y solo acepta un `Host` de loopback.
- El shell mata el proceso hijo al salir; el hijo se cierra si el shell desaparece.
- CORS limitado al origen de Tauri y solo en modo escritorio.
- Las claves de IA siguen cifradas con AES-256-GCM y nunca llegan a la interfaz.
- El WebView no tiene permisos de sistema de archivos, shell ni HTTP remoto: las
  capacidades de Tauri son `core:default` y el atajo global.

## Problemas conocidos al compilar

- **`npm ci` no ejecuta los scripts de instalación** (npm 11 avisa con
  `allow-scripts`). Si esbuild falla con `Cannot find module @esbuild/win32-x64`
  o `The package "esbuild" could not be found`, ejecuta:

  ```powershell
  npm approve-scripts esbuild
  npm rebuild esbuild
  ```

  Después repite `npm run desktop:prepare`.
- **Faltaban archivos de `src/data`** en el código fuente: `.gitignore` tenía
  `data/` y excluía esa carpeta. Corregido con `/data/` (solo la carpeta de datos
  de ejecución de la raíz). Si ves `Cannot find module '@/data/...'`, el árbol
  está incompleto: usa el ZIP actual o clona la rama `main` al día.

## Si la ventana se queda vacía

La interfaz incluye dos redes de seguridad para no dejar una ventana de un solo
color sin explicación:

- `public/boot-guard.js` se ejecuta antes que React. Si el código de la interfaz
  no monta en 4 segundos, o si falla la carga de un archivo del paquete, escribe
  un panel con el motivo, el motor del WebView y la dirección de la API local.
- Un límite de errores de React (`AppBoundary`) hace lo mismo cuando una pantalla
  lanza una excepción después de arrancar.

Además, la compilación incluye la función `devtools` de Tauri, así que **F12**
abre las herramientas del WebView también en la versión instalada. En la pestaña
«Consola» aparece el error exacto.

Qué enviar si vuelve a pasar: una captura del panel (o de la consola con F12) y,
si el panel no aparece, el archivo `%APPDATA%\NEXUS\logs\nexus-service.log`.

## Comprobado y no comprobado

Hecho en el entorno Linux de desarrollo:

- El servicio compilado como ejecutable único (Node SEA) arranca, crea `nexus.db`,
  aplica las seis migraciones, carga la biblioteca de ejemplo y responde
  `/api/health` con 200.
- Con `NEXUS_DESKTOP=1`: preflight `OPTIONS` 204 con cabeceras CORS, `GET` y `POST`
  desde el origen `http://tauri.localhost`, y 403 para un origen ajeno.
- El servicio termina al cerrarse su entrada estándar (sin huérfanos).
- `npx tsc --noEmit`, `npm test` y `npm run build` pasan con estos cambios.
- El paquete de producción (`dist`) se dibuja completo en un navegador Chromium:
  barra lateral, Inicio y datos reales de la API local.
- El aviso de arranque aparece cuando se bloquea el archivo JavaScript principal:
  enseña el motivo en pantalla en vez de dejar la ventana vacía.
- Iconos de Windows (`.ico`, PNG) generados desde el icono de la app.

No comprobado (no hay Windows ni Rust en este entorno):

- `cargo`/`tauri build` y el instalador NSIS: los compila el workflow en un runner
  Windows. No existe ningún `.exe` generado aquí.
- Abrir la ventana nativa, el icono del menú Inicio y el desinstalador.
- El comportamiento de WebView2 y del atajo global en Windows.

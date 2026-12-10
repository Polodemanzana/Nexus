# Empaquetado para Windows

## Qué genera

```bash
npm run package:windows
```

El resultado es `release/NEXUS-Wooden-Library-v1.0.0.zip`, una carpeta portable
con:

| Contenido | Para qué |
| --- | --- |
| `Iniciar NEXUS.cmd` | Arranca el servicio local y abre el navegador |
| `app/server.mjs` | Servicio local compilado en un solo archivo (esbuild) |
| `app/dist/` | Interfaz compilada de producción |
| `app/src/`, `app/server/`, `app/tests/` | Código fuente completo |
| `app/src-tauri/` | Shell de escritorio, sin compilar |
| `runtime/node/node.exe` | Node 24 LTS para Windows x64 |
| `README.md`, `TESTING.md`, `LEEME-PRIMERO.txt` | Documentación |

No se incluye `node_modules`, ni `data`, ni cachés, ni claves. El ZIP se genera
con el runtime descargado de `nodejs.org` y verificado por HTTPS.

## Por qué no hay un `.exe` con instalador

Tauri 2 necesita Rust, un enlazador de Windows y WebView2 para generar el
ejecutable y el instalador MSI/NSIS. Este entorno no tiene cadena de herramientas
de Rust ni puede instalar paquetes de sistema, así que **no se compiló ningún
ejecutable de NEXUS** y no se simula uno.

La ruta portable usa el mismo servicio y la misma interfaz que la versión de
escritorio. La diferencia es la ventana: un navegador en lugar de WebView2.

Para compilar el instalador en un equipo Windows con Visual Studio Build Tools,
Rust y WebView2:

```bash
npm install
npm run build
# El sidecar necesita bun o un runtime de Node junto al shell.
./scripts/build-sidecar.sh bun
cd src-tauri && cargo tauri build
```

## Qué se comprueba antes de empaquetar

Hecho en este entorno (Linux, Node 24.22):

- `npx tsc --noEmit` sin errores.
- `npx vitest run`: 75 pruebas contra SQLite real, incluidas las de la biblioteca
  de ejemplo y la instalación limpia.
- `npm run build`: compilación de producción.
- Arranque del servicio compilado `app/server.mjs` con Node 24 sobre una carpeta
  de datos vacía: crea la base, aplica las 6 migraciones, carga la demo y sirve
  la interfaz.
- Prueba de humo `npx tsx scripts/smoke.ts` contra ese servicio.

No comprobado aquí:

- Ejecutar `node.exe` ni los `.cmd` en Windows. No hay Windows en este entorno.
- Compilar el shell de Tauri.
- Una petición real a la API de Freebuff (no hay cuenta ni créditos).

## Cómo repetir el empaquetado

```bash
npm install
npm run package:windows
sha256sum release/NEXUS-Wooden-Library-v1.0.0.zip
```

El script descarga Node la primera vez y lo guarda en la carpeta temporal del
sistema; después reutiliza esa copia.

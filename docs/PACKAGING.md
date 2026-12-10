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
ejecutable y el instalador NSIS. Este entorno no tiene cadena de herramientas de
Rust ni puede instalar paquetes de sistema, así que **no se compiló ningún
ejecutable de NEXUS aquí** y no se simula uno.

El instalador nativo se compila en GitHub Actions (`windows-latest`) o en un
equipo Windows. El ZIP portable es solo una alternativa para probar sin instalar.
Pasos completos: [`docs/DESKTOP.md`](DESKTOP.md).

```powershell
npm ci
npm run desktop:prepare   # dist/ + src-tauri/binaries/nexus-server-<triple>.exe
npm run desktop:build     # Tauri 2 + NSIS -> bundle/nsis/NEXUS-Wooden-Library-Setup-1.0.0.exe
```

## Qué se comprueba antes de empaquetar

Hecho en este entorno (Linux, Node 24.22), para el paquete portable:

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

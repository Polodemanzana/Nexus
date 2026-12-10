#!/usr/bin/env node
/**
 * Builds the Windows package for NEXUS.
 *
 *   node scripts/make-icon.mjs            (optional, Tauri only)
 *   npm run build                         (web build, done here)
 *   node scripts/package-windows.mjs      (this script)
 *
 * Result: release/NEXUS-Wooden-Library-v1.0.0.zip
 *
 * The package is portable: it carries a Node runtime for Windows, the compiled
 * local service and the built interface. Nothing has to be installed on the
 * target machine. Rust and Tauri are not needed for this path; the Tauri shell
 * sources travel with the package for anyone who wants the native window.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE = path.join(ROOT, 'release');
const NAME = 'NEXUS-Wooden-Library-v1.0.0';
const STAGE = path.join(RELEASE, NAME);
const NODE_VERSION = 'v24.24.0';
const NODE_ZIP = path.join(os.tmpdir(), `node-${NODE_VERSION}-win-x64.zip`);
const NODE_URL = `https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-win-x64.zip`;

function log(message) {
  console.log(`[package] ${message}`);
}

function copy(source, target) {
  if (!fs.existsSync(source)) {
    log(`omitido (no existe): ${source}`);
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  // Only build output and caches are left out. `src/data` and `server/` stay.
  const skip = new Set(['node_modules', '.git', 'target', 'gen', 'coverage', '.test-data', '.DS_Store']);
  fs.cpSync(source, target, {
    recursive: true,
    filter: (item) => !skip.has(path.basename(item)),
  });
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

/** Windows batch files need CRLF line endings to run reliably. */
function writeCmd(file, lines) {
  write(file, `${lines.join('\r\n')}\r\n`);
}

async function downloadRuntime() {
  if (fs.existsSync(NODE_ZIP) && fs.statSync(NODE_ZIP).size > 20 * 1024 * 1024) {
    log(`runtime en caché: ${NODE_ZIP}`);
    return;
  }
  log(`descargando Node ${NODE_VERSION} para Windows…`);
  const response = await fetch(NODE_URL);
  if (!response.ok) throw new Error(`No se pudo descargar Node (${response.status}).`);
  fs.writeFileSync(NODE_ZIP, Buffer.from(await response.arrayBuffer()));
}

function extractRuntime(destination) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-node-'));
  execFileSync('unzip', ['-q', '-o', NODE_ZIP, '-d', work]);
  const folder = path.join(work, `node-${NODE_VERSION}-win-x64`);
  fs.mkdirSync(destination, { recursive: true });
  fs.copyFileSync(path.join(folder, 'node.exe'), path.join(destination, 'node.exe'));
  if (fs.existsSync(path.join(folder, 'LICENSE'))) {
    fs.copyFileSync(path.join(folder, 'LICENSE'), path.join(destination, 'LICENSE.txt'));
  }
  fs.rmSync(work, { recursive: true, force: true });
  write(
    path.join(destination, 'VERSION.txt'),
    `Node.js ${NODE_VERSION} (win-x64), distribuido por la Node.js Foundation.\n` +
      `Licencia: ver LICENSE.txt. Descargado de ${NODE_URL}\n` +
      'Se incluye solo para ejecutar el servicio local de NEXUS sin instalar nada.\n',
  );
}

async function bundleServer(outfile) {
  log('compilando el servicio local en un solo archivo…');
  await build({
    entryPoints: [path.join(ROOT, 'server/index.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    sourcemap: false,
    minify: true,
    legalComments: 'none',
    alias: { '@': path.join(ROOT, 'src') },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  });
}

async function main() {
  if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) {
    throw new Error('Falta dist/index.html. Ejecuta "npm run build" antes de empaquetar.');
  }

  fs.rmSync(RELEASE, { recursive: true, force: true });
  fs.mkdirSync(STAGE, { recursive: true });

  await downloadRuntime();

  await bundleServer(path.join(STAGE, 'app', 'server.mjs'));

  log('copiando interfaz compilada y código fuente…');
  copy(path.join(ROOT, 'dist'), path.join(STAGE, 'app', 'dist'));
  // `docs` and the two guides live at the root of the package, once.
  for (const folder of ['src', 'server', 'scripts', 'tests', 'src-tauri']) {
    copy(path.join(ROOT, folder), path.join(STAGE, 'app', folder));
  }
  for (const file of [
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vite.config.ts',
    'vitest.config.ts',
    'index.html',
  ]) {
    copy(path.join(ROOT, file), path.join(STAGE, 'app', file));
  }

  const runtime = path.join(STAGE, 'runtime', 'node');
  log('copiando el runtime de Windows…');
  extractRuntime(runtime);

  log('escribiendo lanzadores…');
  writeCmd(path.join(STAGE, 'Iniciar NEXUS.cmd'), [
    '@echo off',
    'setlocal',
    'title NEXUS',
    'cd /d "%~dp0"',
    '',
    'set "NEXUS_APP=%~dp0app"',
    'if not exist "%NEXUS_APP%\\server.mjs" goto :missing',
    'if not exist "%NEXUS_APP%\\dist\\index.html" goto :missing',
    '',
    'rem Carpeta de datos junto al programa: mover la carpeta mueve la biblioteca.',
    'if "%NEXUS_DATA_DIR%"=="" set "NEXUS_DATA_DIR=%~dp0data"',
    'set "NEXUS_STATIC_DIR=%NEXUS_APP%\\dist"',
    'set "NEXUS_HOST=127.0.0.1"',
    'if "%PORT%"=="" set "PORT=3000"',
    'set "NEXUS_AUTO_PORT=1"',
    'set "NEXUS_OPEN_BROWSER=1"',
    'set "NEXUS_SEED_DEMO=1"',
    'set "NODE_ENV=production"',
    '',
    'if exist "%~dp0runtime\\node\\node.exe" (',
    '  "%~dp0runtime\\node\\node.exe" "%NEXUS_APP%\\server.mjs" %*',
    ') else (',
    '  echo No se encuentra runtime\\node\\node.exe. Se usara el Node del sistema.',
    '  node "%NEXUS_APP%\\server.mjs" %*',
    ')',
    '',
    'echo.',
    'echo NEXUS se ha detenido.',
    'echo   - Si la ventana se cerro por un error, lee el mensaje de arriba.',
    'echo   - El README.md explica como solucionar los problemas habituales.',
    'pause',
    'exit /b 0',
    '',
    ':missing',
    'echo No se encuentran los archivos de la aplicacion en "%~dp0app".',
    'echo Descomprime el ZIP completo antes de ejecutar este archivo.',
    'pause',
    'exit /b 1',
  ]);

  writeCmd(path.join(STAGE, 'Crear acceso directo en el escritorio.cmd'), [
    '@echo off',
    'setlocal',
    'cd /d "%~dp0"',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut(([Environment]::GetFolderPath(\'Desktop\'))+\'\\NEXUS.lnk\'); $s.TargetPath=\'%~dp0Iniciar NEXUS.cmd\'; $s.WorkingDirectory=\'%~dp0\'; $s.Save()"',
    'echo Acceso directo creado en el escritorio.',
    'pause',
  ]);

  writeCmd(path.join(STAGE, 'Abrir carpeta de datos.cmd'), [
    '@echo off',
    'setlocal',
    'cd /d "%~dp0"',
    'if not exist "%~dp0data" mkdir "%~dp0data"',
    'start "" "%~dp0data"',
  ]);

  // La documentación se ve sin abrir la carpeta app, y también viaja con el código.
  for (const file of ['README.md', 'TESTING.md']) {
    copy(path.join(ROOT, file), path.join(STAGE, file));
  }
  copy(path.join(ROOT, 'docs'), path.join(STAGE, 'docs'));

  write(
    path.join(STAGE, 'LEEME-PRIMERO.txt'),
    [
      'NEXUS — Biblioteca de conocimiento personal (v1.0.0)',
      '',
      '1. Descomprime el ZIP completo en una carpeta normal, por ejemplo:',
      '   C:\\NEXUS',
      '   No lo ejecutes desde dentro del ZIP y no lo pongas en Archivos de programa.',
      '',
      '2. Haz doble clic en "Iniciar NEXUS.cmd".',
      '   Se abre el navegador en http://127.0.0.1:3000 con la biblioteca de ejemplo.',
      '',
      '3. Deja abierta la ventana negra mientras uses NEXUS.',
      '   Para cerrar la aplicacion, cierra esa ventana o pulsa Ctrl+C.',
      '',
      'Tus datos se guardan en la carpeta "data" que hay junto a este archivo.',
      'Para una copia de seguridad, copia la carpeta "data" con NEXUS cerrado.',
      '',
      'La inteligencia artificial es opcional. Sin configurarla, todo lo demas',
      'funciona. Los pasos para conectar Freebuff estan en README.md.',
      '',
      'No hay instalador .exe: este entorno no puede compilar Tauri. La aplicacion',
      'se ejecuta como servicio local + navegador, con el mismo codigo y los mismos',
      'datos. Los detalles y la compilacion nativa estan en README.md y',
      'docs/ARCHITECTURE.md.',
    ].join('\r\n'),
  );

  log('comprimiendo…');
  execFileSync('zip', ['-r', '-9', '-q', `${NAME}.zip`, NAME], { cwd: RELEASE });

  const file = path.join(RELEASE, `${NAME}.zip`);
  const size = fs.statSync(file).size;
  const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  log(`ZIP: ${file}`);
  log(`Tamaño: ${(size / (1024 * 1024)).toFixed(1)} MB`);
  log(`SHA-256: ${hash}`);
}

main().catch((error) => {
  console.error('[package] error:', error instanceof Error ? error.message : error);
  process.exit(1);
});

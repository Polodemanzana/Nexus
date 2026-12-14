#!/usr/bin/env node
/**
 * Builds the NEXUS local service as one self-contained executable.
 *
 * The Tauri shell starts this file as an `externalBin` sidecar: no Node.js has
 * to be installed on the user's computer, and no console window is opened.
 *
 *   node scripts/build-sidecar.mjs                   # this machine (dev, tests)
 *   node scripts/build-sidecar.mjs --target windows  # Windows x64 (CI runner)
 *
 * What it does:
 *   1. bundles server/index.ts into one CommonJS file (esbuild);
 *   2. turns it into a Node single executable application (SEA blob);
 *   3. copies the matching Node binary and injects the blob (postject);
 *   4. writes src-tauri/binaries/nexus-server-<triple>(.exe);
 *   5. starts the result once against a temporary data folder and waits for
 *      /api/health, so SQLite and the migrations are checked, not assumed.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BINARIES = path.join(ROOT, 'src-tauri', 'binaries');
const WORK = path.join(ROOT, '.sea');
const NODE_VERSION = process.env.NEXUS_NODE_VERSION ?? process.version;
const SENTINEL = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

const args = process.argv.slice(2);
const targetArg = args[args.indexOf('--target') + 1];
const TARGET = args.includes('--target') ? targetArg : 'host';
const VERIFY = !args.includes('--no-verify');

function log(message) {
  console.log(`[sidecar] ${message}`);
}

function run(command, commandArgs, options = {}) {
  execFileSync(command, commandArgs, { stdio: 'inherit', cwd: ROOT, ...options });
}

function triple() {
  if (TARGET === 'windows') return 'x86_64-pc-windows-msvc';
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
  if (process.platform === 'win32') return `${arch}-pc-windows-msvc`;
  if (process.platform === 'darwin') return `${arch}-apple-darwin`;
  return `${arch}-unknown-linux-gnu`;
}

/** Node runtime for Windows x64. Cached in the temp folder between runs. */
async function windowsRuntime() {
  const zip = path.join(os.tmpdir(), `nexus-node-${NODE_VERSION}-win-x64.zip`);
  if (!fs.existsSync(zip) || fs.statSync(zip).size < 20 * 1024 * 1024) {
    const url = `https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-win-x64.zip`;
    log(`descargando ${url}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`No se pudo descargar Node ${NODE_VERSION} (${response.status}).`);
    fs.writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
  }

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-node-win-'));
  if (process.platform === 'win32') {
    run('powershell', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${folder}' -Force`,
    ]);
  } else {
    try {
      run('unzip', ['-q', '-o', zip, '-d', folder]);
    } catch {
      run('tar', ['-xf', zip, '-C', folder]);
    }
  }
  const exe = path.join(folder, `node-${NODE_VERSION}-win-x64`, 'node.exe');
  if (!fs.existsSync(exe)) throw new Error(`No se encontró node.exe en ${zip}.`);
  return exe;
}

async function bundle(outfile) {
  await build({
    entryPoints: [path.join(ROOT, 'server/index.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    sourcemap: false,
    minify: true,
    legalComments: 'none',
    alias: { '@': path.join(ROOT, 'src') },
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': 'nexusModuleUrl' },
    banner: {
      js: 'const nexusModuleUrl = require("node:url").pathToFileURL(__filename).href;',
    },
    logLevel: 'warning',
  });
}

function seaConfig(servicePath, blobPath) {
  const file = path.join(WORK, 'sea-config.json');
  fs.writeFileSync(
    file,
    JSON.stringify(
      {
        main: servicePath,
        output: blobPath,
        disableExperimentalSEAWarning: true,
        useSnapshot: false,
        useCodeCache: false,
      },
      null,
      2,
    ),
  );
  return file;
}

function inject(baseExe, output, blob) {
  const postject = path.join(ROOT, 'node_modules', 'postject', 'dist', 'cli.js');
  if (!fs.existsSync(postject)) {
    throw new Error('Falta postject. Ejecuta "npm install" antes de compilar el servicio.');
  }

  fs.copyFileSync(baseExe, output);

  // A signed PE file can refuse the injected blob, so the signature of the
  // copy is dropped first (the original runtime is never modified). signtool
  // ships with the Windows SDK; without it the injection still runs.
  if (process.platform === 'win32') {
    try {
      execFileSync('signtool', ['remove', '/s', output], { stdio: 'ignore' });
    } catch {
      /* signtool is optional */
    }
  }

  run(process.execPath, [postject, output, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', SENTINEL]);
  if (process.platform !== 'win32') fs.chmodSync(output, 0o755);
}

async function main() {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  fs.mkdirSync(BINARIES, { recursive: true });

  const service = path.join(WORK, 'service.cjs');
  log('compilando el servicio en un solo archivo…');
  await bundle(service);

  const blob = path.join(WORK, 'nexus-server.blob');
  log(`generando el blob SEA con Node ${NODE_VERSION}…`);
  run(process.execPath, ['--experimental-sea-config', seaConfig(service, blob)]);
  if (!fs.existsSync(blob)) throw new Error('Node no generó el blob SEA.');

  const platformTriple = triple();
  const ext = TARGET === 'host' && process.platform !== 'win32' ? '' : '.exe';
  const output = path.join(BINARIES, `nexus-server-${platformTriple}${ext}`);
  const base = TARGET === 'windows' ? await windowsRuntime() : process.execPath;

  log('inyectando el servicio en el runtime…');
  inject(base, output, blob);

  // A copy without the target triple, for `tauri dev` and manual runs.
  const devCopy = path.join(BINARIES, `nexus-server${ext}`);
  fs.copyFileSync(output, devCopy);
  if (ext === '') fs.chmodSync(devCopy, 0o755);

  log(`listo: ${path.relative(ROOT, output)} (${(fs.statSync(output).size / (1024 * 1024)).toFixed(1)} MB)`);

  if (VERIFY && (TARGET === 'host' || process.platform === 'win32')) {
    const { spawn } = await import('node:child_process');
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-sidecar-'));
    const port = 3700 + Math.floor(Math.random() * 200);
    const child = spawn(output, [], {
      env: {
        ...process.env,
        PORT: String(port),
        NEXUS_HOST: '127.0.0.1',
        NEXUS_DATA_DIR: data,
        NEXUS_DESKTOP: '1',
      },
      stdio: ['pipe', 'ignore', 'inherit'],
    });

    const deadline = Date.now() + 60_000;
    let healthy = false;
    while (Date.now() < deadline && child.exitCode === null) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (response.ok) {
          const body = await response.json();
          healthy = body?.ok === true;
          if (healthy) break;
        }
      } catch {
        /* not ready yet */
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    child.kill();
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      const timer = setTimeout(resolve, 3000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });

    if (!healthy) {
      throw new Error(`El servicio compilado no respondió en ${data}. Revisa el error de arriba.`);
    }

    const db = path.join(data, 'nexus.db');
    log(`verificado: salud OK, SQLite creado en ${db} (${fs.existsSync(db) ? 'sí' : 'no'})`);

    // Windows keeps handles on the SQLite files for a moment after the kill.
    // Retry the cleanup and never fail the build because of a temp folder.
    try {
      fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch (error) {
      const code = error instanceof Error ? error.code ?? error.message : String(error);
      log(`aviso: no se pudo borrar ${data} (${code}). Puedes borrarla a mano.`);
    }
  }
}

main().catch((error) => {
  console.error('[sidecar] error:', error instanceof Error ? error.message : error);
  process.exit(1);
});

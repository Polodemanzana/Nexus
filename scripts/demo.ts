/**
 * Carga o quita la biblioteca de ejemplo desde la terminal.
 *
 *   npx tsx scripts/demo.ts status
 *   npx tsx scripts/demo.ts load
 *   npx tsx scripts/demo.ts remove
 *
 * Usa la misma carpeta de datos que la aplicación (`NEXUS_DATA_DIR` o ./data).
 * Útil si prefieres la línea de órdenes a Configuración → Datos.
 */
import { openDatabase } from '../server/nodeDb';
import { ensureDirs, paths } from '../server/paths';
import { demoStatus, loadDemoLibrary, removeDemoLibrary } from '../src/data/db/demo';

const action = (process.argv[2] ?? 'status').toLowerCase();

async function main(): Promise<void> {
  ensureDirs();
  const handle = await openDatabase(paths.db);
  try {
    if (action === 'load') {
      const result = await loadDemoLibrary(handle.client);
      console.log(`Biblioteca de ejemplo cargada en ${paths.data}`);
      console.log(`  ${result.notes} notas, ${result.projects} proyectos, ${result.snippets} comandos,`);
      console.log(`  ${result.resources} recursos y ${result.concepts} conceptos.`);
    } else if (action === 'remove') {
      const result = await removeDemoLibrary(handle.client);
      console.log(`Datos de ejemplo eliminados (${result.removed} registros) de ${paths.data}`);
    } else if (action === 'status') {
      const status = await demoStatus(handle.client);
      console.log(`Carpeta de datos: ${paths.data}`);
      console.log(status.loaded ? 'Biblioteca de ejemplo: cargada' : 'Biblioteca de ejemplo: sin cargar');
      console.log(`  notas de ejemplo: ${status.notes} (total de notas: ${status.totalNotes})`);
      console.log(`  proyectos: ${status.projects}, comandos: ${status.snippets}`);
      console.log(`  recursos: ${status.resources}, conceptos: ${status.concepts}`);
    } else {
      console.error('Uso: npx tsx scripts/demo.ts [status|load|remove]');
      process.exitCode = 1;
    }
  } finally {
    handle.close();
  }
}

main().catch((error) => {
  console.error('Error:', error instanceof Error ? error.message : error);
  process.exit(1);
});

/**
 * The local API executes SQL sent by the NEXUS client. To keep that surface
 * small and safe it only accepts one data statement at a time, refuses
 * dangerous statements, and every value must be a bound parameter.
 *
 * Schema changes, PRAGMA and transactions are NOT accepted here: migrations
 * run inside the service, and transactions belong to the `batch` operation.
 */
const ALLOWED = /^(SELECT|WITH|INSERT|UPDATE|DELETE)\b/i;
const FORBIDDEN = /\b(ATTACH|DETACH|LOAD_EXTENSION|load_extension|PRAGMA|VACUUM|ANALYZE|REINDEX)\b/i;

export class SqlRejected extends Error {}

function stripComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*--.*$/gm, ' ')
    .trim();
}

/** True when the statement contains a second statement after a semicolon. */
function hasMultipleStatements(sql: string): boolean {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    if (char === "'" && !inDouble) inSingle = !inSingle;
    else if (char === '"' && !inSingle) inDouble = !inDouble;
    else if (char === ';' && !inSingle && !inDouble) {
      const rest = sql.slice(i + 1).trim();
      if (rest.length > 0) return true;
    }
  }
  return false;
}

export function assertSafeStatement(sql: string): void {
  if (typeof sql !== 'string' || !sql.trim()) throw new SqlRejected('Empty SQL statement.');
  if (sql.length > 200_000) throw new SqlRejected('SQL statement is too large.');
  const clean = stripComments(sql);
  if (!ALLOWED.test(clean)) throw new SqlRejected('Esta sentencia no está permitida.');
  if (FORBIDDEN.test(clean)) throw new SqlRejected('Esta sentencia no está permitida.');
  if (hasMultipleStatements(clean)) throw new SqlRejected('Solo se permite una sentencia por llamada.');
  if (/;\s*$/.test(clean)) return;
}

export function assertSafeParams(params: unknown): params is (string | number | null)[] {
  return (
    Array.isArray(params) &&
    params.every(
      (value) =>
        value === null ||
        typeof value === 'string' ||
        (typeof value === 'number' && Number.isFinite(value)),
    )
  );
}

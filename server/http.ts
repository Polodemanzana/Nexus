import type { IncomingMessage, ServerResponse } from 'node:http';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  res.end(body);
}

export function sendOk(res: ServerResponse, data: unknown = { done: true }): void {
  sendJson(res, 200, { ok: true, data });
}

export function sendError(res: ServerResponse, error: unknown): void {
  const status = error instanceof HttpError ? error.status : 400;
  const message = error instanceof Error ? error.message : 'Error inesperado.';
  sendJson(res, status, { ok: false, error: { message, code: status === 500 ? 'INTERNAL' : 'REQUEST' } });
}

export async function readBody(req: IncomingMessage, limit = 2 * 1024 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > limit) throw new HttpError(413, 'El cuerpo de la solicitud es demasiado grande.');
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

export async function readJson<T>(req: IncomingMessage, limit = 2 * 1024 * 1024): Promise<T> {
  const body = await readBody(req, limit);
  if (!body.length) return {} as T;
  try {
    return JSON.parse(body.toString('utf8')) as T;
  } catch {
    throw new HttpError(400, 'El cuerpo de la solicitud no es JSON válido.');
  }
}

export function getHeader(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return value;
}

/** True when the local service runs inside the NEXUS desktop shell. */
export function isDesktop(): boolean {
  return process.env.NEXUS_DESKTOP === '1';
}

/**
 * The Tauri window serves the interface from its own scheme, so its requests to
 * the loopback API are cross-origin. Only this shell may do that: a page in a
 * browser is same-origin against the API and needs no CORS grant.
 */
const DESKTOP_ORIGINS = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']);

/**
 * Also accepts extra origins from `NEXUS_DESKTOP_ORIGINS` (comma separated).
 * Only for local testing of the desktop path: the shell never sets it.
 */
function desktopOrigins(): Set<string> {
  const origins = new Set(DESKTOP_ORIGINS);
  for (const entry of (process.env.NEXUS_DESKTOP_ORIGINS ?? '').split(',')) {
    const value = entry.trim().toLowerCase();
    if (value) origins.add(value);
  }
  return origins;
}

export function isDesktopOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  return isDesktop() && desktopOrigins().has(origin.trim().toLowerCase());
}

/**
 * Grants CORS to the desktop window only, and never to a web page. The grant is
 * reflected back so the browser can use it without a wildcard.
 */
export function applyCors(req: IncomingMessage, res: ServerResponse): void {
  const origin = getHeader(req, 'origin');
  if (!isDesktopOrigin(origin)) return;
  res.setHeader('access-control-allow-origin', origin as string);
  res.setHeader('vary', 'origin');
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'access-control-allow-headers',
    'content-type, x-nexus-client, x-filename, x-note-id, x-requested-with',
  );
  res.setHeader('access-control-max-age', '600');
  res.setHeader('access-control-allow-private-network', 'true');
}

function hostnameOf(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']');
    return end === -1 ? trimmed : trimmed.slice(0, end + 1);
  }
  return (trimmed.split(':')[0] ?? '').trim();
}

/**
 * Rejects requests whose Host header is not a loopback name. This blocks DNS
 * rebinding: a page on evil.example that resolves to 127.0.0.1 still sends
 * `Host: evil.example`, which a local-only server must refuse.
 *
 * A reverse proxy (the hosted dev preview, or a desktop-side proxy) can add
 * the public host through X-Forwarded-Host; a browser page cannot set that
 * header without a CORS preflight, which this server never grants.
 */
export function assertTrustedHost(req: IncomingMessage): void {
  const host = getHeader(req, 'host');
  if (!host) throw new HttpError(400, 'Missing Host header.');

  const allowed = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', '::ffff:127.0.0.1']);
  for (const extra of (process.env.NEXUS_ALLOWED_HOSTS ?? '').split(',')) {
    const name = extra.trim().toLowerCase();
    if (name) allowed.add(name);
  }

  const hostname = hostnameOf(host);
  if (allowed.has(hostname)) return;

  const forwarded = getHeader(req, 'x-forwarded-host');
  if (forwarded && hostnameOf(forwarded) === hostname) return;

  console.warn('[api] rejected Host:', host, forwarded ? `(forwarded: ${forwarded})` : '(no forwarded host)');
  throw new HttpError(403, 'Untrusted Host header.');
}

/**
 * Local API guard: the server only answers the NEXUS window.
 * - rejects a Host header that is not loopback (DNS rebinding)
 * - rejects cross-origin requests (Origin host must match the request host)
 * - requires the x-nexus-client header on writes (forces a CORS preflight)
 */
export function assertTrustedRequest(req: IncomingMessage, method: string): void {
  assertTrustedHost(req);

  // The desktop window is the app itself: its own origin, loopback Host, and a
  // preflight for every write. Nothing else gets this pass.
  const originHeader = getHeader(req, 'origin');
  if (isDesktopOrigin(originHeader)) return;

  // Browsers label every request with its relationship to the page. Anything
  // coming from another site is refused, whatever the Origin header claims.
  const site = getHeader(req, 'sec-fetch-site');
  if (site === 'cross-site' || site === 'same-site') {
    throw new HttpError(403, 'Cross-site requests are not allowed.');
  }

  const origin = originHeader;
  if (origin && origin !== 'null' && site !== 'same-origin') {
    // hostname-only comparison, but the Host header is already loopback or
    // proxy-forwarded, so a page cannot claim it.

    try {
      const originHost = new URL(origin).hostname;
      const candidates = [getHeader(req, 'host'), getHeader(req, 'x-forwarded-host')]
        .filter((value): value is string => Boolean(value))
        .map((value) => (value.split(':')[0] ?? '').trim().toLowerCase());
      if (!candidates.includes(originHost.toLowerCase())) {
        throw new HttpError(403, 'Cross-origin requests are not allowed.');
      }
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(403, 'Invalid Origin header.');
    }
  }

  // Writes are accepted from the app window itself (same-origin) or with the
  // NEXUS client header. A cross-site page can do neither: the header forces a
  // CORS preflight that fails, and Sec-Fetch-Site is set by the browser.
  if (method !== 'GET' && method !== 'HEAD') {
    const fromApp = site === 'same-origin' || site === 'none';
    if (!fromApp && getHeader(req, 'x-nexus-client') !== 'web') {
      throw new HttpError(403, 'Missing NEXUS client header.');
    }
  }
}

import { afterEach, describe, expect, it } from 'vitest';
import { HttpError, applyCors, assertTrustedRequest } from '../server/http';

/**
 * The desktop window lives on the Tauri scheme (`http://tauri.localhost` on
 * Windows), so its calls to the loopback API are cross-origin. These tests pin
 * that grant and the fact that a normal web page still gets nothing.
 */

function request(headers: Record<string, string>) {
  return {
    headers: Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])),
  } as never;
}

function response() {
  const headers = new Map<string, string>();
  return {
    headers,
    setHeader: (name: string, value: string) => {
      headers.set(name.toLowerCase(), value);
    },
  } as never;
}

function desktop(on: boolean) {
  if (on) process.env.NEXUS_DESKTOP = '1';
  else delete process.env.NEXUS_DESKTOP;
}

afterEach(() => {
  delete process.env.NEXUS_DESKTOP;
});

describe('desktop origin', () => {
  it('accepts the shell window and grants CORS', () => {
    desktop(true);
    const req = request({
      host: '127.0.0.1:40123',
      origin: 'http://tauri.localhost',
      'sec-fetch-site': 'cross-site',
      'x-nexus-client': 'web',
    });
    const res = response();
    applyCors(req, res);
    expect(() => assertTrustedRequest(req, 'POST')).not.toThrow();
    expect((res as unknown as { headers: Map<string, string> }).headers.get('access-control-allow-origin')).toBe(
      'http://tauri.localhost',
    );
    expect((res as unknown as { headers: Map<string, string> }).headers.get('access-control-allow-headers')).toContain(
      'x-nexus-client',
    );
  });

  it('refuses the same origin when the desktop flag is off', () => {
    desktop(false);
    const req = request({ host: '127.0.0.1:40123', origin: 'http://tauri.localhost', 'sec-fetch-site': 'cross-site' });
    const res = response();
    applyCors(req, res);
    expect((res as unknown as { headers: Map<string, string> }).headers.size).toBe(0);
    expect(() => assertTrustedRequest(req, 'GET')).toThrow(HttpError);
  });

  it('refuses a foreign site even inside the desktop app', () => {
    desktop(true);
    const req = request({ host: '127.0.0.1:40123', origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' });
    const res = response();
    applyCors(req, res);
    expect((res as unknown as { headers: Map<string, string> }).headers.size).toBe(0);
    expect(() => assertTrustedRequest(req, 'POST')).toThrow(HttpError);
  });

  it('keeps a loopback Host mandatory', () => {
    desktop(true);
    const req = request({ host: 'evil.example', origin: 'http://tauri.localhost' });
    expect(() => assertTrustedRequest(req, 'GET')).toThrow(HttpError);
  });
});

import type { DbClient, RunResult, SqlParams, SqlStatement } from './driver';

type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: { message: string; code: string } };

/**
 * HTTP driver: talks to the loopback-only NEXUS API (server/index.ts).
 * The desktop shell loads the same API, so there is exactly one data path.
 */
export class HttpDbClient implements DbClient {
  constructor(private readonly baseUrl = '/api') {}

  private async post<T>(payload: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/db`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-nexus-client': 'web',
        },
        body: JSON.stringify(payload),
      });
    } catch {
      throw new Error('No se puede conectar con el servicio local de NEXUS. ¿Está en marcha?');
    }
    const json = (await response.json().catch(() => null)) as ApiResponse<T> | null;
    if (!json) throw new Error(`El servicio de NEXUS envió una respuesta no válida (${response.status}).`);
    if (!json.ok) throw new Error(json.error.message);
    return json.data;
  }

  async all<T = Record<string, unknown>>(sql: string, params: SqlParams = []): Promise<T[]> {
    return this.post<T[]>({ op: 'all', sql, params });
  }

  async run(sql: string, params: SqlParams = []): Promise<RunResult> {
    return this.post<RunResult>({ op: 'run', sql, params });
  }

  async batch(statements: SqlStatement[]): Promise<void> {
    await this.post<{ done: true }>({ op: 'batch', statements });
  }

  async maintenance(): Promise<void> {
    await this.post<{ done: true }>({ op: 'maintenance' });
  }
}

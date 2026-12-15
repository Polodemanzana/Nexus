import type { DbClient } from '../db/driver';
import type {
  InfraAsset,
  InfraAssetDetail,
  InfraAssetKind,
  InfraAssetLink,
  InfraIdentifier,
  InfraImportItem,
  InfraImportSession,
  InfraImportSummary,
  InfraMatch,
  InfraMergeRecord,
  InfraOverview,
  InfraRelation,
  InfraRelationDraft,
} from '@/types';
import { nowIso, uuid } from '@/lib/utils';
import { analyzeFiles, normalizeIdentifier, type InfraCandidate } from '@/features/infra/analyze';

/**
 * INFRASTRUCTURE INVENTORY
 *
 * Rules that this repository enforces:
 *
 * - An import writes a review session only. A ficha exists after the user
 *   accepts it, one proposal at a time.
 * - A match is information, not an action. Two fichas are never joined because
 *   they share an IP: the user chooses.
 * - A merge keeps every previous row in `infra_merges.snapshot`. Undo restores
 *   that snapshot, so no merged data is lost.
 * - Animus reads this repository through live counts. Merge, delete or confirm
 *   and the percentage changes because the rows changed.
 */

interface AssetsRow {
  id: string;
  kind: InfraAssetKind;
  name: string;
  name_normalized: string;
  hostname: string;
  fqdn: string;
  domain: string;
  os: string;
  description: string;
  status: InfraAsset['status'];
  environment: string;
  tags: string;
  metadata: string;
  source: string;
  import_id: string | null;
  merged_into: string | null;
  merged_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ItemRow extends Omit<InfraImportItem, 'payload'> {
  payload: string;
}

interface MergeRow {
  id: string;
  target_id: string;
  target_name: string;
  merged_ids: string;
  merged_names: string;
  fields: string;
  snapshot: string;
  created_at: string;
  undone_at: string | null;
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return (JSON.parse(value) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

function toAsset(row: AssetsRow): InfraAsset {
  return {
    ...row,
    tags: parseJson<string[]>(row.tags, []),
    metadata: parseJson<Record<string, unknown>>(row.metadata, {}),
  };
}

function placeholders(count: number): string {
  return new Array(count).fill('?').join(', ');
}

function fmtAsset(row: AssetsRow): InfraAsset {
  return toAsset(row);
}

const MATCH_LABEL: Record<string, string> = {
  name: 'Nombre',
  hostname: 'Hostname',
  fqdn: 'FQDN',
  domain: 'Dominio',
  ipv4: 'Dirección IPv4',
  ipv6: 'Dirección IPv6',
  username: 'Usuario',
  service: 'Servicio',
};

export function infraRepo(db: DbClient) {
  /* ------------------------------------------------------------- helpers */

  const assetRows = async (id: string): Promise<AssetsRow | null> => {
    const rows = await db.all<AssetsRow>('SELECT * FROM infra_assets WHERE id = ?', [id]);
    return rows[0] ?? null;
  };

  const addIdentifiers = async (
    assetId: string,
    identifiers: { kind: string; value: string }[],
    source = 'import',
  ): Promise<void> => {
    if (!identifiers.length) return;
    const timestamp = nowIso();
    await db.batch(
      identifiers
        .filter((identifier) => identifier.value.trim())
        .map((identifier) => ({
          sql: `INSERT OR IGNORE INTO infra_identifiers(id, asset_id, kind, value, normalized, source, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          params: [
            uuid(),
            assetId,
            identifier.kind,
            identifier.value.trim().slice(0, 200),
            normalizeIdentifier(identifier.value),
            source,
            timestamp,
          ],
        })),
    );
  };

  /** Finds the reference ficha for a tool, domain or network, or creates it. */
  const ensureAsset = async (
    kind: InfraAssetKind,
    name: string,
    extra: { source?: string; importId?: string | null } = {},
  ): Promise<string> => {
    const normalized = normalizeIdentifier(name);
    if (!normalized) throw new Error('La ficha necesita un nombre.');
    const existing = await db.all<{ id: string }>(
      'SELECT id FROM infra_assets WHERE kind = ? AND name_normalized = ? AND merged_into IS NULL',
      [kind, normalized],
    );
    if (existing[0]) return existing[0].id;
    const id = uuid();
    const timestamp = nowIso();
    await db.run(
      `INSERT OR IGNORE INTO infra_assets(id, kind, name, name_normalized, tags, metadata, source, import_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, '[]', ?, ?, ?, ?, ?)`,
      [
        id,
        kind,
        name.trim().slice(0, 200),
        normalized,
        JSON.stringify({ reference: true }),
        extra.source ?? 'import',
        extra.importId ?? null,
        timestamp,
        timestamp,
      ],
    );
    const again = await db.all<{ id: string }>(
      'SELECT id FROM infra_assets WHERE kind = ? AND name_normalized = ? AND merged_into IS NULL',
      [kind, normalized],
    );
    if (!again[0]) throw new Error(`No se pudo crear la ficha de referencia ${name}.`);
    await addIdentifiers(again[0].id, [{ kind: 'name', value: name }], extra.source ?? 'import');
    return again[0].id;
  };

  const createAsset = async (
    input: {
      kind: InfraAssetKind;
      name: string;
      hostname?: string;
      fqdn?: string;
      domain?: string;
      os?: string;
      description?: string;
      environment?: string;
      tags?: string[];
      metadata?: Record<string, unknown>;
      status?: InfraAsset['status'];
      source?: string;
      importId?: string | null;
      identifiers?: { kind: string; value: string }[];
    },
  ): Promise<string> => {
    const name = input.name.trim();
    if (!name) throw new Error('La ficha necesita un nombre.');
    const id = uuid();
    const timestamp = nowIso();
    await db.run(
      `INSERT INTO infra_assets(id, kind, name, name_normalized, hostname, fqdn, domain, os, description,
          status, environment, tags, metadata, source, import_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.kind,
        name.slice(0, 200),
        normalizeIdentifier(name),
        (input.hostname ?? '').slice(0, 200),
        (input.fqdn ?? '').slice(0, 200),
        (input.domain ?? '').slice(0, 200),
        (input.os ?? '').slice(0, 120),
        (input.description ?? '').slice(0, 4000),
        input.status ?? 'active',
        (input.environment ?? '').slice(0, 120),
        JSON.stringify([...new Set(input.tags ?? [])]),
        JSON.stringify(input.metadata ?? {}),
        input.source ?? 'manual',
        input.importId ?? null,
        timestamp,
        timestamp,
      ],
    );
    await addIdentifiers(id, input.identifiers ?? [{ kind: 'name', value: name }], input.source ?? 'manual');
    return id;
  };

  /** Compares a candidate with the stored fichas. It never writes. */
  const findMatches = async (candidate: InfraCandidate): Promise<InfraMatch[]> => {
    const rows = await db.all<
      { id: string; kind: InfraAssetKind; name: string; hostname: string; fqdn: string; identifier_kind: string; normalized: string }>(
      `SELECT a.id, a.kind, a.name, a.hostname, a.fqdn, i.kind AS identifier_kind, i.normalized
         FROM infra_assets a LEFT JOIN infra_identifiers i ON i.asset_id = a.id
        WHERE a.merged_into IS NULL`,
    );
    const byIdentifier = new Map<string, Set<string>>();
    const info = new Map<string, { id: string; kind: InfraAssetKind; name: string; hostname: string; fqdn: string }>();
    for (const row of rows) {
      info.set(row.id, { id: row.id, kind: row.kind, name: row.name, hostname: row.hostname, fqdn: row.fqdn });
      if (!row.identifier_kind) continue;
      const key = `${row.identifier_kind}|${row.normalized}`;
      const set = byIdentifier.get(key) ?? new Set<string>();
      set.add(row.id);
      byIdentifier.set(key, set);
    }

    const scores = new Map<string, { confidence: number; reasons: string[] }>();
    const bump = (id: string, confidence: number, reason: string) => {
      const entry = scores.get(id) ?? { confidence: 0, reasons: [] };
      entry.confidence = Math.max(entry.confidence, confidence);
      if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
      scores.set(id, entry);
    };

    for (const identifier of candidate.identifiers) {
      // A shared domain says the machines live in the same place, not that they
      // are the same machine. It stays as data, but it never proposes a match.
      if (identifier.kind === 'domain') continue;
      const normalized = normalizeIdentifier(identifier.value);
      if (!normalized) continue;
      const direct = byIdentifier.get(`${identifier.kind}|${normalized}`);
      const confidence =
        identifier.kind === 'fqdn'
          ? 0.97
          : identifier.kind === 'hostname'
            ? 0.95
            : identifier.kind === 'name'
              ? 0.8
              : identifier.kind === 'ipv4' || identifier.kind === 'ipv6'
                ? 0.7
                : 0.75;
      if (direct) {
        for (const id of direct) {
          bump(
            id,
            confidence,
            `${MATCH_LABEL[identifier.kind] ?? 'Identificador'} idéntico: ${identifier.value}${
              identifier.kind === 'ipv4' || identifier.kind === 'ipv6'
                ? '. Una IP puede cambiar o compartirse entre servicios.'
                : ''
            }`,
          );
        }
      }
      // A hostname is the first label of an FQDN even when both fichas store
      // a different identifier kind.
      if (identifier.kind === 'hostname') {
        for (const [key, ids] of byIdentifier) {
          if (!key.startsWith('fqdn|')) continue;
          const fqdn = key.slice('fqdn|'.length);
          if (fqdn.split('.')[0] !== normalized) continue;
          for (const id of ids) bump(id, 0.85, `El hostname coincide con la primera etiqueta de ${fqdn}`);
        }
      }
    }

    return [...scores.entries()]
      .map(([id, entry]) => ({
        assetId: id,
        name: info.get(id)?.name ?? id,
        kind: info.get(id)?.kind ?? 'other',
        confidence: Math.round(entry.confidence * 100) / 100,
        reasons: entry.reasons,
      }))
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3);
  };

  const relationRows = async (ids: string[]): Promise<InfraRelation[]> => {
    if (!ids.length) return [];
    return db.all<InfraRelation & { source_id: string }>(
      `SELECT r.*, s.name AS source_name, s.kind AS source_kind, t.name AS target_name, t.kind AS target_kind
         FROM infra_relations r
         JOIN infra_assets s ON s.id = r.source_id
         JOIN infra_assets t ON t.id = r.target_id
        WHERE r.source_id IN (${placeholders(ids.length)}) OR r.target_id IN (${placeholders(ids.length)})
        ORDER BY r.created_at DESC`,
      [...ids, ...ids],
    );
  };

  /**
   * Name for a ficha the user wants apart from the stored one. The table keeps
   * one live ficha per `kind + name`, so a second one gets a clear suffix and
   * can be renamed afterwards.
   */
  const separateName = async (candidate: InfraCandidate): Promise<string> => {
    const base = candidate.name.trim().slice(0, 190);
    for (let index = 1; index < 50; index += 1) {
      const name = index === 1 ? base : `${base} (${index})`;
      const taken = await db.all<{ id: string }>(
        'SELECT id FROM infra_assets WHERE kind = ? AND name_normalized = ? AND merged_into IS NULL',
        [candidate.kind, normalizeIdentifier(name)],
      );
      if (!taken[0]) return name;
    }
    return `${base} (${Date.now()})`;
  };

  const assetFromCandidate = async (
    candidate: InfraCandidate,
    importId: string,
    options: { separate?: boolean } = {},
  ): Promise<{ assetId: string; created: boolean }> => {
    if (!options.separate) {
      const existing = await db.all<{ id: string }>(
        'SELECT id FROM infra_assets WHERE kind = ? AND name_normalized = ? AND merged_into IS NULL',
        [candidate.kind, normalizeIdentifier(candidate.name)],
      );
      if (existing[0]) {
        await db.run('UPDATE infra_assets SET updated_at = ? WHERE id = ?', [nowIso(), existing[0].id]);
        return { assetId: existing[0].id, created: false };
      }
    }
    const assetId = await createAsset({
      kind: candidate.kind,
      name: options.separate ? await separateName(candidate) : candidate.name,
      hostname: candidate.hostname,
      fqdn: candidate.fqdn,
      domain: candidate.domain,
      os: candidate.os,
      description: candidate.description,
      environment: candidate.environment,
      tags: candidate.tags,
      metadata: { importedFrom: candidate.file, evidence: candidate.evidence },
      source: 'import',
      importId,
      identifiers: candidate.identifiers,
    });
    return { assetId, created: true };
  };

  /** Adds the candidate data to an existing ficha without losing anything. */
  const enrichAsset = async (assetId: string, candidate: InfraCandidate): Promise<void> => {
    const row = await assetRows(assetId);
    if (!row) throw new Error('La ficha ya no existe.');
    const current = toAsset(row);
    const combined = (a: string, b: string) => {
      if (!a.trim()) return b.trim();
      if (!b.trim() || a.toLowerCase().includes(b.trim().toLowerCase())) return a;
      return `${a.trim()}\n\n${b.trim()}`;
    };
    await db.run(
      `UPDATE infra_assets SET hostname = ?, fqdn = ?, domain = ?, os = ?, description = ?,
          environment = ?, tags = ?, metadata = ?, updated_at = ? WHERE id = ?`,
      [
        current.hostname || candidate.hostname,
        current.fqdn || candidate.fqdn,
        current.domain || candidate.domain,
        current.os || candidate.os,
        combined(current.description, candidate.description).slice(0, 4000),
        current.environment || candidate.environment,
        JSON.stringify([...new Set([...current.tags, ...candidate.tags])].slice(0, 30)),
        JSON.stringify({ ...current.metadata, importedFrom: candidate.file, evidence: candidate.evidence }),
        nowIso(),
        assetId,
      ],
    );
    await addIdentifiers(assetId, candidate.identifiers);
  };

  /* ---------------------------------------------------------- inventory */

  const repo = {
    async overview(): Promise<InfraOverview> {
      const [assetCount, relationCount, confirmed, proposed, pendingImports, byKind, merges] = await Promise.all([
        db.all<{ total: number }>('SELECT COUNT(*) AS total FROM infra_assets WHERE merged_into IS NULL'),
        db.all<{ total: number }>('SELECT COUNT(*) AS total FROM infra_relations'),
        db.all<{ total: number }>("SELECT COUNT(*) AS total FROM infra_relations WHERE status = 'confirmed'"),
        db.all<{ total: number }>("SELECT COUNT(*) AS total FROM infra_relations WHERE status = 'proposed'"),
        db.all<{ total: number }>(
          "SELECT COUNT(*) AS total FROM infra_import_items WHERE status = 'pending'",
        ),
        db.all<{ kind: InfraAssetKind; count: number }>(
          'SELECT kind, COUNT(*) AS count FROM infra_assets WHERE merged_into IS NULL GROUP BY kind ORDER BY count DESC',
        ),
        db.all<MergeRow>('SELECT * FROM infra_merges ORDER BY created_at DESC LIMIT 10'),
      ]);
      return {
        assets: Number(assetCount[0]?.total ?? 0),
        relations: Number(relationCount[0]?.total ?? 0),
        confirmed: Number(confirmed[0]?.total ?? 0),
        proposed: Number(proposed[0]?.total ?? 0),
        pendingImports: Number(pendingImports[0]?.total ?? 0),
        byKind: byKind.map((row) => ({ kind: row.kind, count: Number(row.count) })),
        merges: merges.map(toMergeRecord),
      };
    },

    async list(filter: { search?: string; kind?: string; includeMerged?: boolean } = {}): Promise<InfraAsset[]> {
      const clauses: string[] = [];
      const params: (string | number)[] = [];
      if (!filter.includeMerged) clauses.push('a.merged_into IS NULL');
      if (filter.kind && filter.kind !== 'all') {
        clauses.push('a.kind = ?');
        params.push(filter.kind);
      }
      if (filter.search?.trim()) {
        clauses.push('(a.name LIKE ? OR a.hostname LIKE ? OR a.fqdn LIKE ? OR a.domain LIKE ? OR a.os LIKE ?)');
        const term = `%${filter.search.trim()}%`;
        params.push(term, term, term, term, term);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = await db.all<AssetsRow>(
        `SELECT a.* FROM infra_assets a ${where} ORDER BY a.name COLLATE NOCASE LIMIT 500`,
        params,
      );
      const counts = await db.all<{ asset_id: string; total: number }>(
        'SELECT asset_id, COUNT(*) AS total FROM infra_identifiers GROUP BY asset_id',
      );
      const relations = await db.all<{ asset_id: string; total: number }>(
        `SELECT source_id AS asset_id, COUNT(*) AS total FROM infra_relations
          UNION ALL SELECT target_id AS asset_id, COUNT(*) AS total FROM infra_relations`,
      );
      const idCount = new Map(counts.map((row) => [row.asset_id, Number(row.total)]));
      const relCount = new Map<string, number>();
      for (const row of relations) relCount.set(row.asset_id, (relCount.get(row.asset_id) ?? 0) + Number(row.total));
      return rows.map((row) => ({
        ...fmtAsset(row),
        identifier_count: idCount.get(row.id) ?? 0,
        relation_count: relCount.get(row.id) ?? 0,
      }));
    },

    async detail(id: string): Promise<InfraAssetDetail> {
      const row = await assetRows(id);
      if (!row) throw new Error('Ficha no encontrada.');
      const [identifiers, relations, links, merged] = await Promise.all([
        db.all<InfraIdentifier>(
          'SELECT * FROM infra_identifiers WHERE asset_id = ? ORDER BY kind, value',
          [id],
        ),
        relationRows([id]),
        db.all<InfraAssetLink>(
          `SELECT l.*, CASE WHEN l.entity_type = 'note' THEN n.title ELSE p.name END AS title
             FROM infra_asset_links l
             LEFT JOIN notes n ON l.entity_type = 'note' AND n.id = l.entity_id
             LEFT JOIN projects p ON l.entity_type = 'project' AND p.id = l.entity_id
            WHERE l.asset_id = ?`,
          [id],
        ),
        db.all<{ id: string; name: string }>(
          'SELECT id, name FROM infra_assets WHERE merged_into = ? ORDER BY merged_at',
          [id],
        ),
      ]);
      return { asset: fmtAsset(row), identifiers, relations, links, mergedFrom: merged };
    },

    async create(input: Parameters<typeof createAsset>[0]): Promise<string> {
      return createAsset(input);
    },

    async update(
      id: string,
      patch: Partial<
        Pick<
          InfraAsset,
          'kind' | 'name' | 'hostname' | 'fqdn' | 'domain' | 'os' | 'description' | 'status' | 'environment' | 'tags'
        >
      >,
    ): Promise<void> {
      const row = await assetRows(id);
      if (!row) throw new Error('Ficha no encontrada.');
      const current = toAsset(row);
      const name = (patch.name ?? current.name).trim();
      if (!name) throw new Error('La ficha necesita un nombre.');
      await db.run(
        `UPDATE infra_assets SET kind = ?, name = ?, name_normalized = ?, hostname = ?, fqdn = ?, domain = ?,
            os = ?, description = ?, status = ?, environment = ?, tags = ?, updated_at = ? WHERE id = ?`,
        [
          patch.kind ?? current.kind,
          name.slice(0, 200),
          normalizeIdentifier(name),
          (patch.hostname ?? current.hostname).slice(0, 200),
          (patch.fqdn ?? current.fqdn).slice(0, 200),
          (patch.domain ?? current.domain).slice(0, 200),
          (patch.os ?? current.os).slice(0, 120),
          (patch.description ?? current.description).slice(0, 4000),
          patch.status ?? current.status,
          (patch.environment ?? current.environment).slice(0, 120),
          JSON.stringify([...new Set(patch.tags ?? current.tags)]),
          nowIso(),
          id,
        ],
      );
    },

    /** Removes a ficha. Relations, identifiers and links go with it (cascade). */
    async remove(id: string): Promise<void> {
      await db.run('DELETE FROM infra_assets WHERE id = ?', [id]);
    },

    async linkEntity(assetId: string, entityType: 'note' | 'project', entityId: string): Promise<void> {
      const table = entityType === 'note' ? 'notes' : 'projects';
      const found = await db.all<{ id: string }>(`SELECT id FROM ${table} WHERE id = ?`, [entityId]);
      if (!found.length) throw new Error('El elemento que quieres vincular no existe.');
      await db.run(
        `INSERT OR IGNORE INTO infra_asset_links(id, asset_id, entity_type, entity_id, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [uuid(), assetId, entityType, entityId, nowIso()],
      );
    },

    async unlinkEntity(assetId: string, entityType: 'note' | 'project', entityId: string): Promise<void> {
      await db.run(
        'DELETE FROM infra_asset_links WHERE asset_id = ? AND entity_type = ? AND entity_id = ?',
        [assetId, entityType, entityId],
      );
    },

    async createRelation(input: {
      sourceId: string;
      targetId: string;
      kind: string;
      confidence?: number;
      evidence?: string;
      status?: 'proposed' | 'confirmed';
    }): Promise<string> {
      if (input.sourceId === input.targetId) throw new Error('Una ficha no puede relacionarse consigo misma.');
      const found = await db.all<{ id: string }>(
        `SELECT id FROM infra_assets WHERE id IN (?, ?) AND merged_into IS NULL`,
        [input.sourceId, input.targetId],
      );
      if (found.length < 2) throw new Error('Las dos fichas deben existir y no estar fusionadas.');
      const id = uuid();
      await db.run(
        `INSERT OR IGNORE INTO infra_relations(id, source_id, target_id, kind, source, confidence, status, evidence, created_at, decided_at)
         VALUES (?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?)`,
        [
          id,
          input.sourceId,
          input.targetId,
          input.kind,
          Math.min(1, Math.max(0, input.confidence ?? 1)),
          input.status ?? 'confirmed',
          (input.evidence ?? '').slice(0, 500),
          nowIso(),
          input.status === 'proposed' ? null : nowIso(),
        ],
      );
      const rows = await db.all<{ id: string }>(
        'SELECT id FROM infra_relations WHERE source_id = ? AND target_id = ? AND kind = ?',
        [input.sourceId, input.targetId, input.kind],
      );
      return rows[0]?.id ?? id;
    },

    async setRelationStatus(id: string, status: 'confirmed' | 'rejected'): Promise<void> {
      await db.run('UPDATE infra_relations SET status = ?, decided_at = ? WHERE id = ?', [
        status,
        nowIso(),
        id,
      ]);
    },

    /* ------------------------------------------------------------ imports */

    async analyze(files: { name: string; content: string }[]): Promise<InfraImportSession> {
      if (!files.length) throw new Error('Elige al menos un archivo.');
      const analysis = analyzeFiles(files);
      if (!analysis.candidates.length) {
        throw new Error('No se pudo identificar ninguna ficha en los archivos.');
      }
      const id = `imp-${uuid()}`;
      const timestamp = nowIso();
      const filesMeta = files.map((file) => ({ name: file.name, size: file.content.length }));
      await db.run(
        `INSERT INTO infra_imports(id, status, files, totals, created_at) VALUES (?, 'review', ?, ?, ?)`,
        [id, JSON.stringify(filesMeta), JSON.stringify(analysis.totals), timestamp],
      );

      const statements: { sql: string; params: (string | number | null)[] }[] = [];
      for (const candidate of analysis.candidates) {
        const matches = await findMatches(candidate);
        const best = matches[0];
        statements.push({
          sql: `INSERT INTO infra_import_items(id, import_id, section, status, title, payload, match_asset_id, match_confidence, match_reason, created_at)
                VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
          params: [
            uuid(),
            id,
            matches.length ? 'match' : 'new',
            candidate.name,
            JSON.stringify({ candidate, matches }),
            best?.assetId ?? null,
            best?.confidence ?? 0,
            best?.reasons.join(' · ') ?? '',
            timestamp,
          ],
        });
      }

      for (const draft of analysis.relations) {
        const target = await db.all<{ id: string }>(
          'SELECT id FROM infra_assets WHERE kind = ? AND name_normalized = ? AND merged_into IS NULL',
          [draft.targetKind, normalizeIdentifier(draft.targetName)],
        );
        statements.push({
          sql: `INSERT INTO infra_import_items(id, import_id, section, status, title, payload, match_confidence, match_reason, created_at)
                VALUES (?, ?, 'relation', 'pending', ?, ?, ?, ?, ?)`,
          params: [
            uuid(),
            id,
            `${draft.hostName} · ${draft.kind} · ${draft.targetName}`,
            JSON.stringify({ relation: draft, existingTargetId: target[0]?.id ?? null }),
            draft.confidence,
            draft.evidence,
            timestamp,
          ],
        });
      }

      await db.batch(statements);
      return repo.session(id);
    },

    async session(id: string): Promise<InfraImportSession> {
      const rows = await db.all<{
        id: string;
        status: InfraImportSession['status'];
        files: string;
        totals: string;
        created_at: string;
        decided_at: string | null;
        applied_at: string | null;
      }>('SELECT * FROM infra_imports WHERE id = ?', [id]);
      const row = rows[0];
      if (!row) throw new Error('Importación no encontrada.');
      const items = await db.all<ItemRow>(
        `SELECT * FROM infra_import_items WHERE import_id = ?
          ORDER BY CASE section WHEN 'match' THEN 0 WHEN 'new' THEN 1 ELSE 2 END, created_at, title`,
        [id],
      );
      return {
        id: row.id,
        status: row.status,
        files: parseJson(row.files, []),
        totals: parseJson(row.totals, { files: 0, candidates: 0, identifiers: 0, relations: 0 }),
        created_at: row.created_at,
        decided_at: row.decided_at,
        applied_at: row.applied_at,
        items: items.map((item) => ({ ...item, payload: parseJson<Record<string, unknown>>(item.payload, {}) })),
      };
    },

    async sessions(limit = 10): Promise<InfraImportSummary[]> {
      const rows = await db.all<{
        id: string;
        status: InfraImportSummary['status'];
        files: string;
        totals: string;
        created_at: string;
        applied_at: string | null;
        pending: number;
        accepted: number;
        rejected: number;
      }>(
        `SELECT i.id, i.status, i.files, i.totals, i.created_at, i.applied_at,
                SUM(CASE WHEN it.status = 'pending' THEN 1 ELSE 0 END) AS pending,
                SUM(CASE WHEN it.status = 'accepted' THEN 1 ELSE 0 END) AS accepted,
                SUM(CASE WHEN it.status = 'rejected' THEN 1 ELSE 0 END) AS rejected
           FROM infra_imports i LEFT JOIN infra_import_items it ON it.import_id = i.id
          GROUP BY i.id ORDER BY i.created_at DESC LIMIT ?`,
        [Math.min(Math.max(limit, 1), 50)],
      );
      return rows.map((row) => ({
        id: row.id,
        status: row.status,
        files: parseJson(row.files, []),
        totals: parseJson(row.totals, {}),
        created_at: row.created_at,
        applied_at: row.applied_at,
        pending: Number(row.pending ?? 0),
        accepted: Number(row.accepted ?? 0),
        rejected: Number(row.rejected ?? 0),
      }));
    },

    /**
     * Accepts one proposal.
     *  - A new ficha becomes a row.
     *  - A match enriches the chosen existing ficha (or creates a new one when
     *    the user decides the match is wrong).
     *  - A relation needs both fichas accepted; the counterpart tool, domain
     *    or network is created as a reference ficha when it does not exist.
     */
    async acceptItem(
      itemId: string,
      options: { createNewInstead?: boolean } = {},
    ): Promise<{ assetId?: string; relationId?: string; createdFicha: boolean }> {
      const rows = await db.all<ItemRow>('SELECT * FROM infra_import_items WHERE id = ?', [itemId]);
      const item = rows[0];
      if (!item) throw new Error('Propuesta no encontrada.');
      if (item.status !== 'pending') return { createdFicha: false };
      const payload = parseJson<Record<string, unknown>>(item.payload, {});
      const session = await db.all<{ id: string; status: string }>(
        'SELECT id, status FROM infra_imports WHERE id = ?',
        [item.import_id],
      );
      if (session[0]?.status !== 'review') throw new Error('Esta importación ya está cerrada.');
      const timestamp = nowIso();

      if (item.section === 'relation') {
        const relation = payload.relation as InfraRelationDraft | undefined;
        if (!relation) throw new Error('Propuesta de relación incompleta.');
        const hostCandidates = await db.all<ItemRow>(
          `SELECT * FROM infra_import_items
            WHERE import_id = ? AND section IN ('new', 'match') AND status = 'accepted'`,
          [item.import_id],
        );
        const host = hostCandidates.find((candidate) => {
          const data = parseJson<{ candidate?: InfraCandidate }>(candidate.payload, {});
          return data.candidate?.key === relation.hostKey;
        });
        const hostAssetId = host
          ? (parseJson<{ assetId?: string }>(host.payload, {}).assetId ?? null)
          : await (async () => {
              const existing = await db.all<{ id: string }>(
                'SELECT id FROM infra_assets WHERE kind = ? AND name_normalized = ? AND merged_into IS NULL',
                [relation.hostKind, normalizeIdentifier(relation.hostName)],
              );
              return existing[0]?.id ?? null;
            })();
        if (!hostAssetId) {
          throw new Error(
            `Acepta primero la ficha «${relation.hostName}» para poder crear esta relación.`,
          );
        }
        const targetAssetId =
          (payload.existingTargetId as string | null) ??
          (await ensureAsset(relation.targetKind, relation.targetName, {
            importId: item.import_id,
          }));
        const sourceId = relation.direction === 'to_host' ? targetAssetId : hostAssetId;
        const targetId = relation.direction === 'to_host' ? hostAssetId : targetAssetId;
        if (sourceId === targetId) {
          await db.run("UPDATE infra_import_items SET status = 'rejected', decided_at = ? WHERE id = ?", [
            timestamp,
            itemId,
          ]);
          return { createdFicha: false };
        }
        const relationId = uuid();
        await db.run(
          `INSERT OR IGNORE INTO infra_relations(id, source_id, target_id, kind, source, confidence, status, evidence, import_id, created_at, decided_at)
           VALUES (?, ?, ?, ?, 'import', ?, 'confirmed', ?, ?, ?, ?)`,
          [
            relationId,
            sourceId,
            targetId,
            relation.kind,
            relation.confidence,
            relation.evidence.slice(0, 500),
            item.import_id,
            timestamp,
            timestamp,
          ],
        );
        const saved = await db.all<{ id: string }>(
          'SELECT id FROM infra_relations WHERE source_id = ? AND target_id = ? AND kind = ?',
          [sourceId, targetId, relation.kind],
        );
        await db.run("UPDATE infra_import_items SET status = 'accepted', decided_at = ? WHERE id = ?", [
          timestamp,
          itemId,
        ]);
        await refreshSession(item.import_id);
        return { relationId: saved[0]?.id ?? relationId, createdFicha: false };
      }

      const candidate = payload.candidate as InfraCandidate | undefined;
      if (!candidate) throw new Error('Propuesta incompleta.');

      if (!options.createNewInstead && item.section === 'match' && item.match_asset_id) {
        const existing = await assetRows(item.match_asset_id);
        if (existing && !existing.merged_into) {
          await enrichAsset(item.match_asset_id, candidate);
          await db.run(
            `UPDATE infra_import_items SET status = 'accepted', decided_at = ?, payload = ? WHERE id = ?`,
            [
              timestamp,
              JSON.stringify({ ...payload, assetId: item.match_asset_id, appliedAs: 'match' }),
              itemId,
            ],
          );
          await refreshSession(item.import_id);
          return { assetId: item.match_asset_id, createdFicha: false };
        }
      }

      const { assetId, created } = await assetFromCandidate(candidate, item.import_id, {
        separate: options.createNewInstead,
      });
      await db.run(
        `UPDATE infra_import_items SET status = 'accepted', decided_at = ?, payload = ? WHERE id = ?`,
        [timestamp, JSON.stringify({ ...payload, assetId, appliedAs: 'new' }), itemId],
      );
      await refreshSession(item.import_id);
      return { assetId, createdFicha: created };
    },

    async rejectItem(itemId: string): Promise<void> {
      const rows = await db.all<{ import_id: string }>(
        'SELECT import_id FROM infra_import_items WHERE id = ?',
        [itemId],
      );
      await db.run("UPDATE infra_import_items SET status = 'rejected', decided_at = ? WHERE id = ? AND status = 'pending'", [
        nowIso(),
        itemId,
      ]);
      const importId = rows[0]?.import_id;
      if (importId) await refreshSession(importId);
    },

    /** Closes the session. Accepted proposals stay; pending ones are dropped. */
    async cancelSession(id: string): Promise<void> {
      const timestamp = nowIso();
      await db.run(
        "UPDATE infra_imports SET status = 'cancelled', decided_at = ? WHERE id = ? AND status = 'review'",
        [timestamp, id],
      );
      await db.run(
        "UPDATE infra_import_items SET status = 'rejected', decided_at = ? WHERE import_id = ? AND status = 'pending'",
        [timestamp, id],
      );
    },

    /* --------------------------------------------------------------- merge */

    async merge(input: {
      targetId: string;
      sourceIds: string[];
      fields?: Record<string, string>;
    }): Promise<InfraMergeRecord> {
      const sources = [...new Set(input.sourceIds.filter((id) => id && id !== input.targetId))];
      if (!sources.length) throw new Error('Elige al menos una ficha para fusionar.');
      const ids = [input.targetId, ...sources];
      const assets = await db.all<AssetsRow>(
        `SELECT * FROM infra_assets WHERE id IN (${placeholders(ids.length)})`,
        ids,
      );
      const target = assets.find((row) => row.id === input.targetId);
      if (!target) throw new Error('La ficha de destino no existe.');
      if (target.merged_into) throw new Error('La ficha de destino ya está fusionada.');
      const others = sources
        .map((id) => assets.find((row) => row.id === id))
        .filter((row): row is AssetsRow => Boolean(row));
      if (others.length !== sources.length) throw new Error('Alguna de las fichas ya no existe.');
      if (others.some((row) => row.merged_into)) throw new Error('Alguna ficha ya está fusionada.');

      const [identifiers, relations, links] = await Promise.all([
        db.all<InfraIdentifier>(`SELECT * FROM infra_identifiers WHERE asset_id IN (${placeholders(ids.length)})`, ids),
        db.all<Record<string, string | number | null>>(
          `SELECT * FROM infra_relations WHERE source_id IN (${placeholders(ids.length)}) OR target_id IN (${placeholders(ids.length)})`,
          [...ids, ...ids],
        ),
        db.all<InfraAssetLink>(`SELECT * FROM infra_asset_links WHERE asset_id IN (${placeholders(ids.length)})`, ids),
      ]);
      const snapshot = { assets, identifiers, relations, links };

      const timestamp = nowIso();
      const fields = input.fields ?? {};
      const pickText = (field: keyof AssetsRow): string => {
        const choice = fields[field] ?? 'target';
        const targetValue = String(target[field] ?? '');
        if (choice === 'combine') {
          const values = [targetValue, ...others.map((row) => String(row[field] ?? ''))]
            .map((value) => value.trim())
            .filter(Boolean);
          return [...new Set(values)].join('\n\n');
        }
        if (choice !== 'target') {
          const chosen = others.find((row) => row.id === choice);
          if (chosen) return String(chosen[field] ?? '');
        }
        if (targetValue.trim()) return targetValue;
        const fallback = others.find((row) => String(row[field] ?? '').trim());
        return fallback ? String(fallback[field] ?? '') : '';
      };

      // Identifiers move to the target. A duplicate in the target is dropped:
      // the target row keeps its own copy of that same value.
      for (const identifier of identifiers.filter((row) => row.asset_id !== input.targetId)) {
        await db.run('DELETE FROM infra_identifiers WHERE asset_id = ? AND kind = ? AND normalized = ?', [
          input.targetId,
          identifier.kind,
          identifier.normalized,
        ]);
      }
      await db.run(
        `UPDATE infra_identifiers SET asset_id = ? WHERE asset_id IN (${placeholders(sources.length)})`,
        [input.targetId, ...sources],
      );

      // Relations keep their direction unless one endpoint is a merged ficha.
      for (const relation of relations) {
        const sourceId = relation.source_id as string;
        const targetId = relation.target_id as string;
        if (!sources.includes(sourceId) && !sources.includes(targetId)) continue;
        const nextSource = sources.includes(sourceId) ? input.targetId : sourceId;
        const nextTarget = sources.includes(targetId) ? input.targetId : targetId;
        if (nextSource === nextTarget) {
          await db.run('DELETE FROM infra_relations WHERE id = ?', [String(relation.id)]);
          continue;
        }
        await db.run('DELETE FROM infra_relations WHERE id <> ? AND source_id = ? AND target_id = ? AND kind = ?', [
          String(relation.id),
          nextSource,
          nextTarget,
          String(relation.kind),
        ]);
        await db.run('UPDATE infra_relations SET source_id = ?, target_id = ? WHERE id = ?', [
          nextSource,
          nextTarget,
          String(relation.id),
        ]);
      }

      await db.run(
        `UPDATE OR IGNORE infra_asset_links SET asset_id = ? WHERE asset_id IN (${placeholders(sources.length)})`,
        [input.targetId, ...sources],
      );
      await db.run(
        `DELETE FROM infra_asset_links WHERE asset_id IN (${placeholders(sources.length)})`,
        sources,
      );

      const tags = [...new Set([target.tags, ...others.map((row) => row.tags)].flatMap((value) => parseJson<string[]>(value, [])))];
      const metadata = Object.assign({}, ...others.map((row) => parseJson<Record<string, unknown>>(row.metadata, {})), parseJson<Record<string, unknown>>(target.metadata, {}));
      const name = target.name;
      await db.run(
        `UPDATE infra_assets SET name = ?, name_normalized = ?, hostname = ?, fqdn = ?, domain = ?, os = ?,
            description = ?, environment = ?, tags = ?, metadata = ?, status = ?, updated_at = ? WHERE id = ?`,
        [
          name.slice(0, 200),
          normalizeIdentifier(name),
          pickText('hostname').slice(0, 200),
          pickText('fqdn').slice(0, 200),
          pickText('domain').slice(0, 200),
          pickText('os').slice(0, 120),
          pickText('description').slice(0, 4000),
          pickText('environment').slice(0, 120),
          JSON.stringify(tags.slice(0, 40)),
          JSON.stringify(metadata),
          (fields.status && fields.status !== 'target'
            ? String(others.find((row) => row.id === fields.status)?.status ?? target.status)
            : target.status) as InfraAsset['status'],
          timestamp,
          input.targetId,
        ],
      );
      await db.run(
        `UPDATE infra_assets SET merged_into = ?, merged_at = ?, updated_at = ? WHERE id IN (${placeholders(sources.length)})`,
        [input.targetId, timestamp, timestamp, ...sources],
      );

      const mergeId = uuid();
      const mergedNames = others.map((row) => row.name);
      await db.run(
        `INSERT INTO infra_merges(id, target_id, target_name, merged_ids, merged_names, fields, snapshot, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mergeId,
          input.targetId,
          name,
          JSON.stringify(sources),
          JSON.stringify(mergedNames),
          JSON.stringify(fields),
          JSON.stringify(snapshot),
          timestamp,
        ],
      );
      return {
        id: mergeId,
        target_id: input.targetId,
        target_name: name,
        merged_ids: sources,
        merged_names: mergedNames,
        fields,
        created_at: timestamp,
        undone_at: null,
      };
    },

    async merges(limit = 20): Promise<InfraMergeRecord[]> {
      const rows = await db.all<MergeRow>(
        'SELECT * FROM infra_merges ORDER BY created_at DESC LIMIT ?',
        [Math.min(Math.max(limit, 1), 100)],
      );
      return rows.map(toMergeRecord);
    },

    /** Restores the exact rows the merge replaced. The operation is atomic. */
    async undoMerge(id: string): Promise<void> {
      const rows = await db.all<MergeRow>('SELECT * FROM infra_merges WHERE id = ?', [id]);
      const merge = rows[0];
      if (!merge) throw new Error('Fusión no encontrada.');
      if (merge.undone_at) throw new Error('Esta fusión ya se deshizo.');
      const snapshot = parseJson<{
        assets: AssetsRow[];
        identifiers: InfraIdentifier[];
        relations: Record<string, string | number | null>[];
        links: InfraAssetLink[];
      }>(merge.snapshot, { assets: [], identifiers: [], relations: [], links: [] });
      if (!snapshot.assets.length) throw new Error('La fusión no guardó datos que se puedan restaurar.');
      const ids = snapshot.assets.map((row) => row.id);
      const timestamp = nowIso();

      const statements: { sql: string; params: (string | number | null)[] }[] = [
        {
          sql: `DELETE FROM infra_relations WHERE source_id IN (${placeholders(ids.length)}) OR target_id IN (${placeholders(ids.length)})`,
          params: [...ids, ...ids],
        },
        {
          sql: `DELETE FROM infra_identifiers WHERE asset_id IN (${placeholders(ids.length)})`,
          params: ids,
        },
        {
          sql: `DELETE FROM infra_asset_links WHERE asset_id IN (${placeholders(ids.length)})`,
          params: ids,
        },
        // The merged fichas come back first, so their names are free again.
        ...snapshot.assets
          .slice()
          .sort((a, b) => (a.id === merge.target_id ? 1 : b.id === merge.target_id ? -1 : 0))
          .map((row) => ({
            sql: `UPDATE infra_assets SET kind = ?, name = ?, name_normalized = ?, hostname = ?, fqdn = ?, domain = ?,
                    os = ?, description = ?, status = ?, environment = ?, tags = ?, metadata = ?, merged_into = NULL,
                    merged_at = NULL, updated_at = ? WHERE id = ?`,
            params: [
              row.kind,
              row.name,
              row.name_normalized,
              row.hostname,
              row.fqdn,
              row.domain,
              row.os,
              row.description,
              row.status,
              row.environment,
              row.tags,
              row.metadata,
              timestamp,
              row.id,
            ] as (string | number | null)[],
          })),
        ...snapshot.identifiers.map((row) => ({
          sql: `INSERT OR IGNORE INTO infra_identifiers(id, asset_id, kind, value, normalized, source, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          params: [row.id, row.asset_id, row.kind, row.value, row.normalized, row.source, row.created_at] as (string | number | null)[],
        })),
        ...snapshot.relations.map((row) => ({
          sql: `INSERT OR IGNORE INTO infra_relations(id, source_id, target_id, kind, source, confidence, status, evidence, import_id, created_at, decided_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [
            String(row.id),
            String(row.source_id),
            String(row.target_id),
            String(row.kind),
            String(row.source),
            Number(row.confidence ?? 0.5),
            String(row.status),
            String(row.evidence ?? ''),
            row.import_id === null || row.import_id === undefined ? null : String(row.import_id),
            String(row.created_at),
            row.decided_at === null || row.decided_at === undefined ? null : String(row.decided_at),
          ] as (string | number | null)[],
        })),
        ...snapshot.links.map((row) => ({
          sql: `INSERT OR IGNORE INTO infra_asset_links(id, asset_id, entity_type, entity_id, created_at)
                VALUES (?, ?, ?, ?, ?)`,
          params: [row.id, row.asset_id, row.entity_type, row.entity_id, row.created_at] as (string | number | null)[],
        })),
        {
          sql: 'UPDATE infra_merges SET undone_at = ? WHERE id = ?',
          params: [timestamp, id],
        },
      ];
      await db.batch(statements);
    },
  };

  const refreshSession = async (importId: string): Promise<void> => {
    const rows = await db.all<{ pending: number; total: number }>(
      `SELECT SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending, COUNT(*) AS total
         FROM infra_import_items WHERE import_id = ?`,
      [importId],
    );
    const pending = Number(rows[0]?.pending ?? 0);
    const total = Number(rows[0]?.total ?? 0);
    if (total > 0 && pending === 0) {
      const timestamp = nowIso();
      await db.run(
        "UPDATE infra_imports SET status = 'applied', applied_at = ?, decided_at = ? WHERE id = ? AND status = 'review'",
        [timestamp, timestamp, importId],
      );
    }
  };

  return repo;
}

function toMergeRecord(row: MergeRow): InfraMergeRecord {
  return {
    id: row.id,
    target_id: row.target_id,
    target_name: row.target_name,
    merged_ids: parseJson<string[]>(row.merged_ids, []),
    merged_names: parseJson<string[]>(row.merged_names, []),
    fields: parseJson<Record<string, string>>(row.fields, {}),
    created_at: row.created_at,
    undone_at: row.undone_at,
  };
}

export type InfraRepo = ReturnType<typeof infraRepo>;

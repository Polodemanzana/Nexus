import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { infraRepo } from '@/data/repos/infra';
import { animusRepo } from '@/data/repos/animus';
import { graphRepo } from '@/data/repos/graph';
import { universeRepo } from '@/data/repos/universe';
import { computeEagleVision } from '@/features/eagleVision/perception';
import { analyzeFiles, domainOf, extractFacts, isIpv6, looksLikeFqdn } from '@/features/infra/analyze';

const CSV = [
  'nombre,hostname,ipv4,so,dominio,servicios,herramientas,descripcion',
  'SRV-WEB01,SRV-WEB01,192.168.1.50,Ubuntu 22.04,midom57.et,Nginx,Wazuh,Servidor web principal',
  'SV113A,sv113a.midom57.et,192.168.1.113,Windows Server 2019,midom57.et,SQL Server,Active Directory,Servidor de base de datos',
].join('\n');

function candidateName(session: Awaited<ReturnType<ReturnType<typeof infraRepo>['analyze']>>, name: string) {
  return session.items.find((item) => item.title === name);
}

describe('infrastructure analysis', () => {
  it('extracts addresses, hostnames, systems and tools from a CSV', () => {
    const result = analyzeFiles([{ name: 'servidores.csv', content: CSV }]);
    expect(result.candidates.length).toBe(2);

    const web = result.candidates.find((candidate) => candidate.name === 'SRV-WEB01')!;
    expect(web.hostname).toBe('SRV-WEB01');
    expect(web.os).toBe('Ubuntu 22.04');
    expect(web.domain).toBe('midom57.et');
    expect(web.identifiers.some((id) => id.kind === 'ipv4' && id.value === '192.168.1.50')).toBe(true);
    expect(web.mentions.some((mention) => mention.name === 'Wazuh' && mention.relation === 'monitors')).toBe(true);
    expect(web.evidence.join(' ')).toContain('192.168.1.50');

    const db = result.candidates.find((candidate) => candidate.name === 'SV113A')!;
    expect(db.mentions.some((mention) => mention.name === 'SQL Server' && mention.relation === 'runs')).toBe(true);
    expect(db.mentions.some((mention) => mention.name === 'Active Directory')).toBe(true);
    expect(result.relations.some((relation) => relation.kind === 'monitors')).toBe(true);
    expect(result.relations.some((relation) => relation.kind === 'runs')).toBe(true);
    expect(result.relations.some((relation) => relation.kind === 'member_of' && relation.targetName === 'midom57.et')).toBe(true);
  });

  it('reads JSON records and Markdown notes', () => {
    const json = JSON.stringify([
      { nombre: 'fw01', ip: '10.0.0.1', so: 'pfSense', red: '10.0.0.0/24' },
      { hostname: 'nas01', ip: '10.0.0.20', descripcion: 'Almacenamiento' },
    ]);
    const jsonResult = analyzeFiles([{ name: 'inventario.json', content: json }]);
    expect(jsonResult.candidates.length).toBe(2);
    const fw = jsonResult.candidates.find((candidate) => candidate.name === 'fw01')!;
    expect(fw.identifiers.some((id) => id.kind === 'ipv4' && id.value === '10.0.0.1')).toBe(true);
    expect(fw.networks).toContain('10.0.0.0/24');
    // The network address of the CIDR is not a host address.
    expect(fw.identifiers.some((id) => id.kind === 'ipv4' && id.value === '10.0.0.0')).toBe(false);

    const markdown = '# SV113A\n\nHostname: sv113a.midom57.et\nIP: 192.168.1.113\nSO: Windows Server 2019\nAgente Wazuh instalado.';
    const markdownResult = analyzeFiles([{ name: 'sv113a.md', content: markdown }]);
    expect(markdownResult.candidates.length).toBe(1);
    const asset = markdownResult.candidates[0]!;
    expect(asset.name).toBe('SV113A');
    expect(asset.identifiers.some((id) => id.kind === 'ipv4' && id.value === '192.168.1.113')).toBe(true);
    expect(asset.mentions.some((mention) => mention.name === 'Wazuh agent')).toBe(true);
  });

  it('validates addresses and domains before accepting them', () => {
    expect(isIpv6('2001:db8:3333:4444:5555:6666:7777:8888')).toBe(true);
    expect(isIpv6('00:11:22:33:44:55')).toBe(false);
    expect(looksLikeFqdn('sv113a.midom57.et')).toBe(true);
    expect(looksLikeFqdn('notas.md')).toBe(false);
    expect(domainOf('sv113a.midom57.et')).toBe('midom57.et');
    const facts = extractFacts('Servidor SV113A con 192.168.1.113 y 2001:db8::1, dominio midom57.et');
    expect(facts.ipv4).toContain('192.168.1.113');
    expect(facts.ipv6).toContain('2001:db8::1');
    expect(facts.domains).toContain('midom57.et');
  });
});

describe('infrastructure import and matches', () => {
  it('keeps the import as a proposal until the user accepts it', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);

    const session = await repo.analyze([{ name: 'servidores.csv', content: CSV }]);
    expect(session.status).toBe('review');
    expect(session.items.every((item) => item.status === 'pending')).toBe(true);
    expect(await repo.list()).toHaveLength(0);

    const webItem = candidateName(session, 'SRV-WEB01')!;
    const accepted = await repo.acceptItem(webItem.id);
    expect(accepted.assetId).toBeTruthy();
    expect(await repo.list()).toHaveLength(1);

    const detail = await repo.detail(accepted.assetId!);
    expect(detail.identifiers.some((identifier) => identifier.kind === 'ipv4')).toBe(true);
    close();
  });

  it('detects the same machine by hostname, FQDN and IP with a reason and confidence', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);
    const id = await repo.create({
      kind: 'server',
      name: 'SV113A',
      hostname: 'SV113A',
      fqdn: 'sv113a.midom57.et',
      domain: 'midom57.et',
      identifiers: [
        { kind: 'hostname', value: 'SV113A' },
        { kind: 'fqdn', value: 'sv113a.midom57.et' },
        { kind: 'ipv4', value: '192.168.1.113' },
      ],
    });

    const session = await repo.analyze([
      { name: 'otro.csv', content: 'nombre,ipv4,dominio\nsv113a.midom57.et,192.168.1.113,midom57.et' },
    ]);
    const item = session.items.find((entry) => entry.section === 'match')!;
    expect(item).toBeTruthy();
    expect(item.match_asset_id).toBe(id);
    expect(item.match_confidence).toBeGreaterThan(0.9);
    expect(item.match_reason).toMatch(/FQDN|Hostname/i);

    // A shared IP alone is a warning, not a merge.
    const ipOnly = await repo.analyze([
      { name: 'ip.csv', content: 'nombre,ipv4\n192.168.1.113,192.168.1.113' },
    ]);
    const ipItem = ipOnly.items.find((entry) => entry.section === 'match')!;
    expect(ipItem.match_reason).toMatch(/puede cambiar o compartirse/);
    expect(await repo.list()).toHaveLength(1);
    close();
  });

  it('does not propose a match only because two machines share a domain', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);
    await repo.create({
      kind: 'server',
      name: 'SV113A',
      hostname: 'SV113A',
      domain: 'midom57.et',
      identifiers: [
        { kind: 'hostname', value: 'SV113A' },
        { kind: 'domain', value: 'midom57.et' },
      ],
    });

    const session = await repo.analyze([
      {
        name: 'otro.csv',
        content: 'nombre,hostname,dominio,ip\nwazuh-mgr01,wazuh-mgr01,midom57.et,10.20.30.5',
      },
    ]);
    // The domain is kept as data, but it is not a reason to say "same machine".
    expect(session.items.some((item) => item.section === 'match')).toBe(false);
    const candidate = session.items.find((item) => item.section === 'new')!;
    expect((candidate.payload.candidate as { identifiers: { kind: string }[] }).identifiers).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'domain', value: 'midom57.et' })]),
    );
    close();
  });

  it('creates a separate ficha when the user says the match is false', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);
    const id = await repo.create({
      kind: 'server',
      name: 'SV113A',
      hostname: 'SV113A',
      identifiers: [{ kind: 'hostname', value: 'SV113A' }],
    });

    const session = await repo.analyze([{ name: 'otro.csv', content: 'nombre,hostname\nSV113A,SV113A' }]);
    const item = session.items.find((entry) => entry.section === 'match')!;
    expect(item.match_asset_id).toBe(id);

    const result = await repo.acceptItem(item.id, { createNewInstead: true });
    expect(result.createdFicha).toBe(true);
    expect(result.assetId).not.toBe(id);
    const list = await repo.list();
    expect(list).toHaveLength(2);
    expect(list.map((asset) => asset.name).sort()).toEqual(['SV113A', 'SV113A (2)']);
    close();
  });

  it('creates a confirmed relation only when the user accepts it', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);

    const session = await repo.analyze([{ name: 'wazuh.csv', content: CSV }]);
    const serverItem = candidateName(session, 'SV113A')!;
    const { assetId } = await repo.acceptItem(serverItem.id);

    const relationItem = session.items.find(
      (item) => item.section === 'relation' && (item.payload.relation as { hostKey: string }).hostKey ===
        (candidateName(session, 'SV113A')!.payload.candidate as { key: string }).key &&
        (item.payload.relation as { kind: string }).kind === 'runs',
    )!;
    expect(relationItem).toBeTruthy();
    await repo.acceptItem(relationItem.id);

    const detail = (await repo.detail(assetId!))!;
    const relation = detail.relations.find((row) => row.kind === 'runs');
    expect(relation?.status).toBe('confirmed');
    expect(relation?.target_name).toBe('SQL Server');
    expect(relation?.confidence).toBeGreaterThan(0.5);
    close();
  });

  it('refuses a relation whose ficha has not been accepted yet', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);
    const session = await repo.analyze([{ name: 'wazuh.csv', content: CSV }]);
    const relationItem = session.items.find((item) => item.section === 'relation')!;
    await expect(repo.acceptItem(relationItem.id)).rejects.toThrow(/Acepta primero/);
    close();
  });
});

describe('infrastructure merge and undo', () => {
  it('merges fields, tags and relations, and restores everything on undo', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);

    const target = await repo.create({
      kind: 'server',
      name: 'SV113A',
      hostname: 'SV113A',
      domain: 'midom57.et',
      description: 'Servidor',
      tags: ['windows'],
      identifiers: [{ kind: 'hostname', value: 'SV113A' }],
    });
    const source = await repo.create({
      kind: 'server',
      name: 'sv113a.midom57.et',
      fqdn: 'sv113a.midom57.et',
      os: 'Windows Server 2019',
      description: 'Base de datos',
      tags: ['sql'],
      identifiers: [
        { kind: 'fqdn', value: 'sv113a.midom57.et' },
        { kind: 'ipv4', value: '192.168.1.113' },
      ],
    });
    const tool = await repo.create({ kind: 'tool', name: 'Wazuh' });
    await repo.createRelation({ sourceId: tool, targetId: source, kind: 'monitors' });

    const record = await repo.merge({
      targetId: target,
      sourceIds: [source],
      fields: { description: 'combine' },
    });
    expect(record.merged_names).toEqual(['sv113a.midom57.et']);

    const merged = await repo.detail(target);
    expect(merged.asset.description).toContain('Servidor');
    expect(merged.asset.description).toContain('Base de datos');
    expect(merged.asset.os).toBe('Windows Server 2019');
    expect(new Set(merged.asset.tags)).toEqual(new Set(['windows', 'sql']));
    expect(merged.identifiers.some((identifier) => identifier.kind === 'ipv4')).toBe(true);
    // The relation followed the surviving ficha.
    expect(merged.relations.some((relation) => relation.source_name === 'Wazuh' && relation.target_id === target)).toBe(true);
    expect(await repo.list()).toHaveLength(2);
    expect(await repo.list({ includeMerged: true })).toHaveLength(3);

    await repo.undoMerge(record.id);
    const restored = await repo.detail(source);
    expect(restored.asset.merged_into).toBeNull();
    expect(restored.asset.os).toBe('Windows Server 2019');
    expect(restored.identifiers.some((identifier) => identifier.kind === 'ipv4')).toBe(true);
    const targetAfter = await repo.detail(target);
    expect(targetAfter.asset.description).toBe('Servidor');
    expect(targetAfter.asset.tags).toEqual(['windows']);
    await expect(repo.undoMerge(record.id)).rejects.toThrow(/ya se deshizo/);
    close();
  });

  it('resolves identifier conflicts without losing or duplicating rows', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);
    const a = await repo.create({
      kind: 'server',
      name: 'A',
      identifiers: [{ kind: 'ipv4', value: '10.0.0.5' }],
    });
    const b = await repo.create({
      kind: 'server',
      name: 'B',
      identifiers: [
        { kind: 'ipv4', value: '10.0.0.5' },
        { kind: 'hostname', value: 'B' },
      ],
    });
    await repo.merge({ targetId: a, sourceIds: [b] });
    const detail = await repo.detail(a);
    expect(detail.identifiers.filter((identifier) => identifier.kind === 'ipv4')).toHaveLength(1);
    expect(detail.identifiers.some((identifier) => identifier.kind === 'hostname' && identifier.value === 'B')).toBe(true);
    expect(await repo.list()).toHaveLength(1);
    close();
  });

  it('keeps the merge in the history with its origin', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);
    const a = await repo.create({ kind: 'server', name: 'A' });
    const b = await repo.create({ kind: 'server', name: 'B' });
    await repo.merge({ targetId: a, sourceIds: [b] });
    const history = await repo.merges();
    expect(history).toHaveLength(1);
    expect(history[0]?.target_name).toBe('A');
    expect(history[0]?.merged_ids).toEqual([b]);
    const events = await db.all<{ kind: string }>("SELECT kind FROM memory_events WHERE entity_type = 'asset'");
    expect(events.some((event) => event.kind === 'asset_merged')).toBe(true);
    close();
  });
});

describe('infrastructure feeds Animus, the graph and the Universe', () => {
  it('counts fichas and confirmed relations, and falls when a ficha is deleted', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);
    const animus = animusRepo(db);

    const before = await animus.snapshot();
    expect(before.totals.infraAssets).toBe(0);

    const session = await repo.analyze([{ name: 'servidores.csv', content: CSV }]);
    const item = candidateName(session, 'SV113A')!;
    const { assetId } = await repo.acceptItem(item.id);
    const relationItem = session.items.find(
      (entry) =>
        entry.section === 'relation' &&
        (entry.payload.relation as { hostKey: string }).hostKey ===
          (item.payload.candidate as { key: string }).key &&
        (entry.payload.relation as { kind: string }).kind === 'member_of',
    )!;
    await repo.acceptItem(relationItem.id);

    const after = await animus.snapshot();
    expect(after.totals.infraAssets).toBe(2); // the server and the domain
    expect(after.totals.infraRelations).toBe(1);
    const exploration = after.categories.find((category) => category.id === 'exploration')!;
    const connections = after.categories.find((category) => category.id === 'connections')!;
    const explorationBefore = before.categories.find((category) => category.id === 'exploration')!;
    expect(exploration.value).toBeGreaterThan(explorationBefore.value);
    expect(connections.value).toBeGreaterThan(0);
    expect(after.percent).toBeGreaterThan(0);

    await repo.remove(assetId!);
    const removed = await animus.snapshot();
    expect(removed.totals.infraAssets).toBe(1);
    expect(removed.totals.infraRelations).toBe(0);
    expect(removed.percent).toBeLessThanOrEqual(after.percent);

    const run = await animus.runSync();
    expect(run.run.phases.some((phase) => phase.key === 'assets')).toBe(true);
    close();
  });

  it('shows fichas and confirmed relations in the graph, the Universe and Eagle Vision', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);
    const graph = graphRepo(db);
    const universe = universeRepo(db);

    const session = await repo.analyze([{ name: 'servidores.csv', content: CSV }]);
    const item = candidateName(session, 'SRV-WEB01')!;
    const { assetId } = await repo.acceptItem(item.id);
    const relationItem = session.items.find(
      (entry) =>
        entry.section === 'relation' &&
        (entry.payload.relation as { hostKey: string }).hostKey ===
          (item.payload.candidate as { key: string }).key &&
        (entry.payload.relation as { kind: string }).kind === 'monitors',
    )!;
    await repo.acceptItem(relationItem.id);

    const graphData = await graph.load();
    expect(graphData.nodes.some((node) => node.kind === 'asset' && node.id === assetId)).toBe(true);
    expect(graphData.edges.some((edge) => edge.kind === 'infra')).toBe(true);

    const universeData = await universe.load();
    expect(universeData.nodes.some((node) => node.kind === 'asset')).toBe(true);
    expect(universeData.edges.some((edge) => edge.kind === 'infra')).toBe(true);

    const eagle = computeEagleVision({
      universe: universeData,
      notes: [],
      projects: [],
      memoryFragments: [],
      animus: null,
    });
    expect(eagle.connections.some((entry) => entry.kind === 'asset')).toBe(true);
    close();
  });

  it('records provenance events without duplicates', async () => {
    const { db, close } = await createTestDb();
    const repo = infraRepo(db);
    const id = await repo.create({ kind: 'server', name: 'SV113A', hostname: 'SV113A' });
    await repo.update(id, { description: 'Actualizado' });
    const events = await db.all<{ kind: string; source_key: string }>(
      "SELECT kind, source_key FROM memory_events WHERE entity_type = 'asset' ORDER BY occurred_at",
    );
    expect(events.some((event) => event.kind === 'asset_created')).toBe(true);
    expect(events.some((event) => event.kind === 'asset_updated')).toBe(true);
    const keys = events.map((event) => event.source_key);
    expect(new Set(keys).size).toBe(keys.length);
    close();
  });
});

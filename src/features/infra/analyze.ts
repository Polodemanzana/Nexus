import type {
  InfraAssetKind,
  InfraIdentifierKind,
  InfraMention,
  InfraRelationDraft,
  InfraRelationKind,
} from '@/types';

/**
 * LOCAL ANALYSIS OF AN IMPORTED FILE
 *
 * This module reads CSV, JSON, Markdown and plain text without any network
 * call. It produces candidates (possible fichas) and relation proposals from
 * what the file really says. It never writes to SQLite and it never merges
 * anything: the repository compares the candidates with the stored fichas and
 * the user decides.
 *
 * What it can recognise: equipment names, hostnames, IPv4 and IPv6 addresses,
 * domains and FQDN, operating systems, applications, services, databases,
 * monitoring and security agents (Wazuh, Zabbix, Proxmox, Active Directory…),
 * users, groups and networks.
 */

export interface InfraFile {
  name: string;
  content: string;
}

export interface InfraIdentifierDraft {
  kind: InfraIdentifierKind;
  value: string;
}

export interface InfraCandidate {
  key: string;
  file: string;
  kind: InfraAssetKind;
  name: string;
  hostname: string;
  fqdn: string;
  domain: string;
  os: string;
  description: string;
  environment: string;
  tags: string[];
  identifiers: InfraIdentifierDraft[];
  mentions: InfraMention[];
  networks: string[];
  users: string[];
  groups: string[];
  evidence: string[];
}

export interface InfraAnalysis {
  candidates: InfraCandidate[];
  relations: InfraRelationDraft[];
  warnings: string[];
  totals: { files: number; candidates: number; identifiers: number; relations: number };
}

/* ------------------------------------------------------------------ catalog */

interface CatalogEntry {
  name: string;
  kind: InfraAssetKind;
  relation: InfraRelationKind;
  direction: 'from_host' | 'to_host';
  aliases: string[];
}

/**
 * Known tools. `relation` is the relation the tool has with a machine:
 * a monitoring platform watches it, an agent runs inside it, a hypervisor
 * hosts it, a database engine runs on it.
 */
const CATALOG: CatalogEntry[] = [
  { name: 'Wazuh agent', kind: 'agent', relation: 'installed_on', direction: 'to_host', aliases: ['wazuh agent', 'agente wazuh', 'wazuh-agent'] },
  { name: 'Wazuh', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['wazuh'] },
  { name: 'Zabbix', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['zabbix'] },
  { name: 'Nagios', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['nagios'] },
  { name: 'Prometheus', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['prometheus'] },
  { name: 'Grafana', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['grafana'] },
  { name: 'Centreon', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['centreon'] },
  { name: 'PRTG', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['prtg'] },
  { name: 'LibreNMS', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['librenms'] },
  { name: 'Proxmox VE', kind: 'tool', relation: 'hosts', direction: 'to_host', aliases: ['proxmox', 'pve'] },
  { name: 'VMware ESXi', kind: 'tool', relation: 'hosts', direction: 'to_host', aliases: ['esxi', 'vsphere', 'vcenter'] },
  { name: 'Hyper-V', kind: 'tool', relation: 'hosts', direction: 'to_host', aliases: ['hyper-v'] },
  { name: 'Active Directory', kind: 'tool', relation: 'manages', direction: 'to_host', aliases: ['active directory', 'ad ds', 'domain controller', 'controlador de dominio'] },
  { name: 'SQL Server', kind: 'database', relation: 'runs', direction: 'from_host', aliases: ['sql server', 'mssql', 'sqlserver'] },
  { name: 'MySQL', kind: 'database', relation: 'runs', direction: 'from_host', aliases: ['mysql'] },
  { name: 'MariaDB', kind: 'database', relation: 'runs', direction: 'from_host', aliases: ['mariadb'] },
  { name: 'PostgreSQL', kind: 'database', relation: 'runs', direction: 'from_host', aliases: ['postgresql', 'postgres'] },
  { name: 'MongoDB', kind: 'database', relation: 'runs', direction: 'from_host', aliases: ['mongodb', 'mongo'] },
  { name: 'Redis', kind: 'service', relation: 'runs', direction: 'from_host', aliases: ['redis'] },
  { name: 'Oracle Database', kind: 'database', relation: 'runs', direction: 'from_host', aliases: ['oracle database', 'oracle db'] },
  { name: 'Nginx', kind: 'service', relation: 'runs', direction: 'from_host', aliases: ['nginx'] },
  { name: 'Apache HTTP Server', kind: 'service', relation: 'runs', direction: 'from_host', aliases: ['apache http', 'httpd', 'apache2', 'apache'] },
  { name: 'IIS', kind: 'service', relation: 'runs', direction: 'from_host', aliases: ['iis'] },
  { name: 'Docker', kind: 'service', relation: 'runs', direction: 'from_host', aliases: ['docker'] },
  { name: 'Kubernetes', kind: 'service', relation: 'runs', direction: 'from_host', aliases: ['kubernetes', 'k8s'] },
  { name: 'Veeam Backup', kind: 'tool', relation: 'manages', direction: 'to_host', aliases: ['veeam'] },
  { name: 'pfSense', kind: 'tool', relation: 'manages', direction: 'to_host', aliases: ['pfsense', 'opnsense'] },
  { name: 'Graylog', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['graylog'] },
  { name: 'Elastic Stack', kind: 'tool', relation: 'monitors', direction: 'to_host', aliases: ['elastic stack', 'elasticsearch', 'elk'] },
];

const OPERATING_SYSTEMS = [
  'windows server 2022',
  'windows server 2019',
  'windows server 2016',
  'windows server 2012',
  'windows 11',
  'windows 10',
  'ubuntu 24.04',
  'ubuntu 22.04',
  'ubuntu 20.04',
  'ubuntu',
  'debian',
  'rocky linux',
  'almalinux',
  'red hat enterprise linux',
  'rhel',
  'centos',
  'fedora',
  'suse linux',
  'alpine linux',
  'oracle linux',
  'freebsd',
  'macos',
  'proxmox ve',
  'vmware esxi',
];

const FILE_EXTENSIONS = new Set([
  'md', 'markdown', 'txt', 'csv', 'tsv', 'json', 'yml', 'yaml', 'log', 'db', 'sqlite',
  'exe', 'dll', 'conf', 'cfg', 'ini', 'html', 'htm', 'ts', 'tsx', 'js', 'jsx', 'pdf',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'zip', 'tar', 'gz', 'bak', 'sh', 'ps1',
  'py', 'java', 'class', 'jar', 'xml', 'toml', 'env', 'lock', 'map', 'css',
]);

/* -------------------------------------------------------------- extraction */

/** A CIDR network (`10.20.30.0/24`) is not a host address: `(?!\/)` skips it. */
const IPV4 = /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b(?!\/)/g;
/** IPv6 candidates; a broad match keeps `::` short forms, isIpv6 validates. */
const IPV6 = /[0-9A-Fa-f:]{3,}/g;
const FQDN = /\b(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}\b/g;
const SHORT_HOST = /\b[A-Z]{2,}[0-9][A-Z0-9]{0,10}\b/g;
const NAMED_HOST = /\b(?:srv|vm|db|web|app|dc|fw|nas|srv|host)[-_]?[a-z0-9]{1,12}\d[a-z0-9-]*\b/gi;

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export function isIpv6(value: string): boolean {
  if (!value.includes(':') || !/^[0-9A-Fa-f:]+$/.test(value)) return false;
  if (value.includes(':::')) return false;
  const compressed = value.includes('::');
  if (compressed && value.split('::').length !== 2) return false;
  const groups = value.split(':');
  if (groups.some((group) => group.length > 4)) return false;
  if (compressed) return groups.length >= 3 && groups.length <= 8;
  return groups.length === 8;
}

export function looksLikeFqdn(value: string): boolean {
  if (/\s/.test(value)) return false;
  const parts = value.split('.');
  if (parts.length < 2) return false;
  const tld = parts[parts.length - 1]?.toLowerCase() ?? '';
  if (FILE_EXTENSIONS.has(tld)) return false;
  if (!/^[a-z]{2,24}$/i.test(tld)) return false;
  return parts.every((part) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(part));
}

/** Public suffix-ish domain of an FQDN: `sv113a.midom57.et` -> `midom57.et`. */
export function domainOf(fqdn: string): string {
  const parts = fqdn.split('.');
  if (parts.length < 3) return fqdn;
  return parts.slice(-2).join('.');
}

export function normalizeIdentifier(value: string): string {
  return value.trim().toLowerCase().replace(/\.$/, '').replace(/\s+/g, '');
}

export function detectOperatingSystem(text: string): string {
  const lower = text.toLowerCase();
  for (const system of OPERATING_SYSTEMS) {
    if (lower.includes(system)) return system;
  }
  return '';
}

function matchesAlias(text: string, alias: string): boolean {
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text);
}

export function detectMentions(text: string, source: 'column' | 'text'): InfraMention[] {
  const found: InfraMention[] = [];
  const seen = new Set<string>();
  for (const entry of CATALOG) {
    const hit = entry.aliases.some((alias) => matchesAlias(text, alias));
    if (!hit) continue;
    // "Wazuh agent" wins over the generic "Wazuh" entry for the same text.
    if (entry.name === 'Wazuh' && found.some((mention) => mention.name === 'Wazuh agent')) continue;
    const key = `${entry.kind}:${entry.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      name: entry.name,
      kind: entry.kind,
      relation: entry.relation,
      direction: entry.direction,
      confidence: source === 'column' ? 0.8 : 0.6,
      evidence: source === 'column' ? `Columna del archivo: ${text.trim().slice(0, 80)}` : `Aparece en el texto: ${entry.name}`,
    });
  }
  return found;
}

export interface ExtractedFacts {
  ipv4: string[];
  ipv6: string[];
  fqdns: string[];
  hostnames: string[];
  domains: string[];
  os: string;
  mentions: InfraMention[];
}

export function extractFacts(text: string, source: 'column' | 'text' = 'text'): ExtractedFacts {
  const ipv4 = unique([...(text.match(IPV4) ?? [])]);
  const ipv6 = unique([...(text.match(IPV6) ?? [])].filter(isIpv6));
  const fqdns = unique([...(text.match(FQDN) ?? [])].filter(looksLikeFqdn));
  const hostnames = unique([
    ...fqdns.map((fqdn) => fqdn.split('.')[0] ?? ''),
    ...(text.match(SHORT_HOST) ?? []),
    ...(text.match(NAMED_HOST) ?? []),
  ]).filter((name) => /[a-z0-9]/i.test(name) && name.length >= 3 && name.length <= 32);
  const domains = unique([
    ...fqdns.map(domainOf),
    ...(text.match(FQDN) ?? []).filter(looksLikeFqdn).map(domainOf),
  ]);
  return {
    ipv4,
    ipv6,
    fqdns,
    hostnames,
    domains,
    os: detectOperatingSystem(text),
    mentions: detectMentions(text, source),
  };
}

/* ------------------------------------------------------------------ mapping */

const KIND_WORDS: { kind: InfraAssetKind; words: string[] }[] = [
  { kind: 'vm', words: ['vm', 'máquina virtual', 'maquina virtual', 'virtual machine', 'vdi'] },
  { kind: 'workstation', words: ['portátil', 'portatil', 'laptop', 'workstation', 'puesto', 'pc'] },
  { kind: 'device', words: ['switch', 'router', 'firewall', 'appliance', 'dispositivo', 'device', 'impresora', 'printer', 'ups'] },
  { kind: 'domain', words: ['dominio', 'domain'] },
  { kind: 'network', words: ['red', 'network', 'vlan', 'subred', 'subnet'] },
  { kind: 'operating_system', words: ['sistema operativo', 'operating system'] },
  { kind: 'database', words: ['base de datos', 'database', 'bbdd', 'db'] },
  { kind: 'agent', words: ['agente', 'agent'] },
  { kind: 'tool', words: ['herramienta', 'tool', 'software', 'producto', 'product', 'plataforma', 'platform'] },
  { kind: 'service', words: ['servicio', 'service', 'aplicación', 'aplicacion', 'application', 'app'] },
  { kind: 'user', words: ['usuario', 'user'] },
  { kind: 'group', words: ['grupo', 'group'] },
  { kind: 'server', words: ['servidor', 'server', 'host', 'máquina', 'maquina', 'equipo'] },
];

export function kindFromText(value: string): InfraAssetKind {
  const lower = value.toLowerCase();
  for (const entry of KIND_WORDS) {
    if (entry.words.some((word) => matchesAlias(lower, word))) return entry.kind;
  }
  return 'server';
}

const COLUMN_HINTS: { field: string; words: string[] }[] = [
  { field: 'fqdn', words: ['fqdn', 'nombre completo'] },
  { field: 'ipv6', words: ['ipv6'] },
  { field: 'ipv4', words: ['ipv4', 'dirección ip', 'direccion ip', 'ip address', 'ip', 'address'] },
  { field: 'hostname', words: ['hostname', 'host name', 'nombre de equipo', 'netbios'] },
  { field: 'domain', words: ['dominio', 'domain'] },
  { field: 'os', words: ['sistema operativo', 'operating system', 'so', 'os', 'platform'] },
  { field: 'kind', words: ['tipo', 'type', 'categoría', 'categoria', 'category', 'clase'] },
  { field: 'description', words: ['descripción', 'descripcion', 'description', 'notes', 'notas', 'detalle', 'observaciones'] },
  { field: 'environment', words: ['entorno', 'environment', 'env', 'ubicación', 'ubicacion', 'site', 'sitio'] },
  { field: 'databases', words: ['base de datos', 'database', 'db', 'bbdd', 'motor'] },
  { field: 'agents', words: ['agente', 'agentes', 'agent', 'agents'] },
  { field: 'tools', words: ['herramienta', 'herramientas', 'tool', 'tools', 'software', 'producto', 'product'] },
  { field: 'services', words: ['servicio', 'servicios', 'service', 'services', 'aplicación', 'aplicacion', 'application', 'app'] },
  { field: 'networks', words: ['red', 'redes', 'network', 'subred', 'subnet', 'vlan'] },
  { field: 'users', words: ['usuario', 'usuarios', 'user', 'users'] },
  { field: 'groups', words: ['grupo', 'grupos', 'group', 'groups'] },
  { field: 'name', words: ['nombre', 'name', 'equipo', 'asset', 'servidor', 'server', 'ficha', 'dispositivo', 'device', 'title', 'titulo', 'host'] },
];

function columnField(header: string): string | null {
  const clean = header
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!clean) return null;
  for (const hint of COLUMN_HINTS) {
    if (hint.words.some((word) => clean === word)) return hint.field;
  }
  for (const hint of COLUMN_HINTS) {
    if (hint.words.some((word) => clean.includes(word))) return hint.field;
  }
  return null;
}

function splitList(value: string): string[] {
  return unique(value.split(/[;,|]/g));
}

/* ------------------------------------------------------------------- parsers */

/** Minimal RFC 4180 CSV reader: quoted fields, escaped quotes, , ; or tab. */
export function parseDelimited(content: string): string[][] {
  const firstLine = content.split(/\r?\n/, 1)[0] ?? '';
  const counts: Record<string, number> = {
    ',': (firstLine.match(/,/g) ?? []).length,
    ';': (firstLine.match(/;/g) ?? []).length,
    '\t': (firstLine.match(/\t/g) ?? []).length,
  };
  const delimiter = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index]!;
    if (quoted) {
      if (char === '"') {
        if (content[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === delimiter) {
      row.push(field);
      field = '';
      continue;
    }
    if (char === '\n') {
      row.push(field.replace(/\r$/, ''));
      field = '';
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      continue;
    }
    field += char;
  }
  row.push(field.replace(/\r$/, ''));
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

interface RecordInput {
  fields: Record<string, string>;
  source: string;
  fileName: string;
}

function candidateFromRecord(input: RecordInput, index: number): InfraCandidate {
  const get = (field: string): string => (input.fields[field] ?? '').trim();
  const file = input.fileName;

  const name =
    get('name') ||
    get('hostname') ||
    get('fqdn') ||
    get('ipv4') ||
    `${file} #${index + 1}`;
  const factText = Object.values(input.fields).join(' ');
  const facts = extractFacts(factText, input.source === 'column' ? 'column' : 'text');

  const os = get('os') || facts.os;
  const kind = get('kind') ? kindFromText(get('kind')) : os.toLowerCase().includes('windows') || os.toLowerCase().includes('linux') ? 'server' : 'server';

  const identifiers: InfraIdentifierDraft[] = [];
  const pushId = (idKind: InfraIdentifierKind, value: string) => {
    const clean = value.trim();
    if (!clean) return;
    if (!identifiers.some((id) => id.kind === idKind && normalizeIdentifier(id.value) === normalizeIdentifier(clean))) {
      identifiers.push({ kind: idKind, value: clean.slice(0, 200) });
    }
  };

  const hostname = get('hostname') || facts.hostnames[0] || (name.includes('.') ? name.split('.')[0]! : name);
  const fqdn = get('fqdn') || facts.fqdns[0] || (looksLikeFqdn(hostname) ? hostname : '');
  const domain = get('domain') || (fqdn ? domainOf(fqdn) : facts.domains[0] ?? '');

  pushId('name', name);
  if (hostname) pushId('hostname', hostname);
  if (fqdn) pushId('fqdn', fqdn);
  if (domain) pushId('domain', domain);
  for (const address of [get('ipv4'), ...facts.ipv4]) pushId('ipv4', address);
  for (const address of [get('ipv6'), ...facts.ipv6]) pushId('ipv6', address);

  const mentions = [...facts.mentions];
  const addMentions = (value: string, source: 'column' | 'text') => {
    for (const mention of detectMentions(value, source)) {
      if (!mentions.some((item) => item.kind === mention.kind && item.name === mention.name)) mentions.push(mention);
    }
  };
  for (const value of [get('tools'), get('agents'), get('services'), get('databases')]) {
    if (value) addMentions(value, 'column');
  }

  const services = unique([
    ...splitList(get('services')),
    ...mentions.filter((mention) => mention.kind === 'service').map((mention) => mention.name),
  ]);

  return {
    key: `candidate-${index}`,
    file,
    kind,
    name: name.slice(0, 200),
    hostname: hostname.slice(0, 200),
    fqdn: fqdn.slice(0, 200),
    domain: domain.slice(0, 200),
    os: os.slice(0, 120),
    description: get('description').slice(0, 2000),
    environment: get('environment').slice(0, 120),
    tags: unique([kind, domain, os, ...services].filter(Boolean)).slice(0, 12),
    identifiers,
    mentions,
    networks: unique(splitList(get('networks'))),
    users: unique(splitList(get('users'))),
    groups: unique(splitList(get('groups'))),
    evidence: [
      `Archivo ${file}`,
      ...(get('hostname') ? [`Hostname: ${get('hostname')}`] : []),
      ...(fqdn ? [`FQDN: ${fqdn}`] : []),
      ...(facts.ipv4.length ? [`IP: ${facts.ipv4.join(', ')}`] : []),
      ...(os ? [`Sistema operativo: ${os}`] : []),
    ],
  };
}

function recordsFromCsv(content: string, fileName: string): RecordInput[] {
  const rows = parseDelimited(content);
  const header = rows[0];
  if (!header || rows.length < 2) return [];
  const mapped = header.map((cell) => columnField(cell));
  const records: RecordInput[] = [];
  for (const row of rows.slice(1)) {
    const fields: Record<string, string> = {};
    row.forEach((cell, index) => {
      const field = mapped[index];
      if (!field) return;
      fields[field] = fields[field] ? `${fields[field]}; ${cell}` : cell;
    });
    if (Object.values(fields).some((value) => value.trim())) {
      records.push({ fields, source: 'column', fileName });
    }
  }
  return records;
}

function recordsFromJson(content: string, fileName: string): RecordInput[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return [];
  }
  const flatten = (value: unknown): Record<string, string> => {
    const fields: Record<string, string> = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return fields;
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
      if (raw === null || raw === undefined) continue;
      if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') {
        const field = columnField(key) ?? key.toLowerCase();
        fields[field] = fields[field] ? `${fields[field]}; ${String(raw)}` : String(raw);
      } else if (Array.isArray(raw)) {
        const joined = raw
          .map((item) =>
            typeof item === 'object' && item !== null
              ? Object.values(item as Record<string, unknown>).filter((v) => typeof v !== 'object').join(' ')
              : String(item),
          )
          .join('; ');
        const field = columnField(key) ?? key.toLowerCase();
        if (joined.trim()) fields[field] = fields[field] ? `${fields[field]}; ${joined}` : joined;
      } else {
        const nested = flatten(raw);
        for (const [field, value2] of Object.entries(nested)) {
          fields[field] = fields[field] ? `${fields[field]}; ${value2}` : value2;
        }
      }
    }
    return fields;
  };

  const records: RecordInput[] = [];
  const push = (fields: Record<string, string>) => {
    if (Object.values(fields).some((value) => value.trim())) {
      records.push({ fields, source: 'column', fileName });
    }
  };

  if (Array.isArray(parsed)) {
    for (const item of parsed) push(flatten(item));
    return records;
  }
  if (parsed && typeof parsed === 'object') {
    const object = parsed as Record<string, unknown>;
    const arrayKeys = Object.entries(object).filter(([, value]) => Array.isArray(value));
    if (arrayKeys.length) {
      for (const [key, value] of arrayKeys) {
        for (const item of value as unknown[]) {
          const fields = flatten(item);
          // The collection name says what the items are when they have no kind.
          if (!fields.kind && !fields.name) fields.name = key;
          push(fields);
        }
      }
      return records;
    }
    push(flatten(object));
  }
  return records;
}

function recordsFromText(content: string, fileName: string): RecordInput[] {
  const titleMatch = content.match(/^\s*#\s+(.+)$/m) ?? content.match(/^title:\s*(.+)$/m);
  const nameFromFile = fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
  const fields: Record<string, string> = { name: (titleMatch?.[1] ?? nameFromFile).trim().slice(0, 200) };
  for (const line of content.split(/\r?\n/)) {
    const pair = /^\s*([A-Za-zÁÉÍÓÚÜÑáéíóúüñ][\w .áéíóúüñ-]{1,40})\s*:\s*(.+)$/.exec(line);
    if (!pair) continue;
    const field = columnField(pair[1]!);
    if (!field) continue;
    fields[field] = fields[field] ? `${fields[field]}; ${pair[2]!.trim()}` : pair[2]!.trim();
  }
  const facts = extractFacts(content, 'text');
  if (!fields.hostname && facts.hostnames[0]) fields.hostname = facts.hostnames[0];
  if (!fields.ipv4 && facts.ipv4[0]) fields.ipv4 = facts.ipv4[0];
  if (!fields.domain && facts.domains[0]) fields.domain = facts.domains[0];
  if (!fields.os && facts.os) fields.os = facts.os;
  if (!fields.description) {
    const body = content.replace(/^---[\s\S]*?---/, '').replace(/^\s*#.*$/gm, '').trim();
    fields.description = body.slice(0, 2000);
  }
  const mentions = facts.mentions.map((mention) => mention.name).join('; ');
  if (mentions) fields.tools = fields.tools ? `${fields.tools}; ${mentions}` : mentions;
  return [{ fields, source: 'text', fileName }];
}

/* ---------------------------------------------------------------- relations */

export function relationsFor(candidate: InfraCandidate): InfraRelationDraft[] {
  const drafts: InfraRelationDraft[] = [];
  const push = (draft: Omit<InfraRelationDraft, 'key'>) => {
    if (draft.targetName.trim().toLowerCase() === draft.hostName.trim().toLowerCase()) return;
    const exists = drafts.some(
      (item) => item.targetName === draft.targetName && item.kind === draft.kind && item.hostKey === draft.hostKey,
    );
    if (exists) return;
    drafts.push({ ...draft, key: `relation-${candidate.key}-${drafts.length}` });
  };

  for (const mention of candidate.mentions) {
    push({
      hostKey: candidate.key,
      hostName: candidate.name,
      hostKind: candidate.kind,
      targetName: mention.name,
      targetKind: mention.kind,
      kind: mention.relation,
      direction: mention.direction,
      confidence: mention.confidence,
      evidence: mention.evidence,
    });
  }
  if (candidate.domain) {
    push({
      hostKey: candidate.key,
      hostName: candidate.name,
      hostKind: candidate.kind,
      targetName: candidate.domain,
      targetKind: 'domain',
      kind: 'member_of',
      direction: 'from_host',
      confidence: candidate.fqdn ? 0.9 : 0.7,
      evidence: candidate.fqdn ? `El FQDN ${candidate.fqdn} pertenece a ${candidate.domain}` : `Dominio indicado en el archivo: ${candidate.domain}`,
    });
  }
  for (const network of candidate.networks) {
    push({
      hostKey: candidate.key,
      hostName: candidate.name,
      hostKind: candidate.kind,
      targetName: network,
      targetKind: 'network',
      kind: 'belongs_to_network',
      direction: 'from_host',
      confidence: 0.8,
      evidence: `Red indicada en el archivo: ${network}`,
    });
  }
  return drafts;
}

/* -------------------------------------------------------------------- entry */

function detectFormat(name: string, content: string): 'csv' | 'json' | 'text' {
  const extension = name.toLowerCase().split('.').pop() ?? '';
  if (extension === 'csv' || extension === 'tsv') return 'csv';
  if (extension === 'json') return 'json';
  if (extension === 'md' || extension === 'markdown' || extension === 'txt') return 'text';
  const trimmed = content.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json';
  if (/^[^\n]*[,;\t][^\n]*\n/.test(trimmed)) return 'csv';
  return 'text';
}

export function analyzeFiles(files: InfraFile[]): InfraAnalysis {
  const warnings: string[] = [];
  const candidates: InfraCandidate[] = [];
  for (const file of files) {
    const format = detectFormat(file.name, file.content);
    let records: RecordInput[] = [];
    if (format === 'csv') records = recordsFromCsv(file.content, file.name);
    else if (format === 'json') records = recordsFromJson(file.content, file.name);
    else records = recordsFromText(file.content, file.name);

    if (!records.length) {
      warnings.push(`${file.name}: no se encontraron datos que se puedan estructurar.`);
      continue;
    }
    records.forEach((record) => {
      candidates.push(candidateFromRecord(record, candidates.length));
    });
  }

  // A candidate without a hostname, an address and a domain is only a name.
  const kept = candidates.filter(
    (candidate) => candidate.hostname || candidate.fqdn || candidate.identifiers.some((id) => id.kind.startsWith('ipv')),
  );
  const resolved = kept.length ? kept : candidates;
  const relations = resolved.flatMap(relationsFor);
  return {
    candidates: resolved,
    relations,
    warnings,
    totals: {
      files: files.length,
      candidates: resolved.length,
      identifiers: resolved.reduce((sum, candidate) => sum + candidate.identifiers.length, 0),
      relations: relations.length,
    },
  };
}

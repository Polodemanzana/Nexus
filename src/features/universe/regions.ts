import type { UniverseNodeKind } from '@/types';

/**
 * Knowledge regions. These are the territories of the Universe. A node is
 * placed by its own metadata (tags, category, folder), never at random:
 *
 *   note     -> its tags, then its folder name, then its title
 *   snippet  -> its vault category
 *   resource -> its category and tags
 *   project  -> its technologies and name
 *   concept  -> the region the user picked
 *
 * Everything that matches nothing lands in `general`, which is a real result
 * and not a hidden bucket: the map shows it as its own region.
 */
export interface RegionDefinition {
  id: string;
  name: string;
  color: string;
  description: string;
  keywords: string[];
}

export const REGIONS: RegionDefinition[] = [
  {
    id: 'cybersecurity',
    name: 'Ciberseguridad',
    color: '#c98b7a',
    description: 'Seguridad ofensiva y defensiva, endurecimiento y notas de incidentes.',
    keywords: ['cyber', 'security', 'seguridad', 'pentest', 'malware', 'firewall', 'exploit', 'threat', 'vulnerab', 'siem', 'ids', 'ips', 'harden', 'cve'],
  },
  {
    id: 'networking',
    name: 'Redes',
    color: '#8fa9b8',
    description: 'Enrutamiento, conmutación, DNS, proxys y análisis de tráfico.',
    keywords: ['network', 'red', 'networking', 'dns', 'dhcp', 'vlan', 'route', 'routing', 'switch', 'tcp', 'udp', 'nginx', 'proxy', 'vpn', 'wireguard', 'subnet', 'firewall rules', 'bgp', 'ospf'],
  },
  {
    id: 'systems',
    name: 'Administración de sistemas',
    color: '#b3a48f',
    description: 'Servidores, servicios, tareas cron y tareas del sistema operativo.',
    keywords: ['system', 'sysadmin', 'admin', 'server', 'servicio', 'service', 'systemd', 'cron', 'backup', 'restore', 'monitoring', 'disk', 'storage', 'smb', 'ssh', 'raid'],
  },
  {
    id: 'linux',
    name: 'Linux',
    color: '#c9a45c',
    description: 'Shell, distribuciones, paquetes y el núcleo de Linux.',
    keywords: ['linux', 'ubuntu', 'debian', 'fedora', 'arch', 'bash', 'shell', 'apt', 'dnf', 'pacman', 'kernel', 'gnu', 'posix'],
  },
  {
    id: 'windows',
    name: 'Windows Server',
    color: '#8fa6b8',
    description: 'Active Directory, PowerShell, IIS y servicios de Windows.',
    keywords: ['windows', 'active directory', 'ad', 'powershell', 'iis', 'gpo', 'group policy', 'hyper-v', 'winrm', 'azure ad', 'winsrv'],
  },
  {
    id: 'devops',
    name: 'DevOps',
    color: '#8fa98a',
    description: 'CI/CD, infraestructura como código, contenedores y automatización.',
    keywords: ['devops', 'ci', 'cd', 'pipeline', 'github actions', 'gitlab', 'terraform', 'ansible', 'container', 'docker', 'kubernetes', 'k8s', 'helm', 'compose', 'observability', 'prometheus', 'grafana'],
  },
  {
    id: 'virtualization',
    name: 'Virtualización',
    color: '#a99ab8',
    description: 'Hipervisores, máquinas virtuales y entornos de laboratorio.',
    keywords: ['virtual', 'virtualiz', 'vm', 'vmware', 'esxi', 'proxmox', 'hypervisor', 'qemu', 'kvm', 'virtualbox', 'lab', 'homelab'],
  },
  {
    id: 'programming',
    name: 'Programación',
    color: '#c79a6b',
    description: 'Lenguajes, patrones de código y herramientas.',
    keywords: ['programming', 'code', 'código', 'typescript', 'javascript', 'python', 'rust', 'go', 'java', 'react', 'node', 'api', 'git', 'algorithm', 'regex', 'sql query'],
  },
  {
    id: 'databases',
    name: 'Bases de datos',
    color: '#89a99f',
    description: 'SQL, motores, diseño de esquemas y recuperación de datos.',
    keywords: ['database', 'base de datos', 'sql', 'sqlite', 'postgres', 'postgresql', 'mysql', 'mariadb', 'mongodb', 'redis', 'query', 'index', 'migration'],
  },
  {
    id: 'projects',
    name: 'Proyectos',
    color: '#a79bb5',
    description: 'Trabajo en curso, planes y su documentación.',
    keywords: ['project', 'proyecto', 'plan', 'roadmap', 'milestone', 'initiative'],
  },
  {
    id: 'general',
    name: 'General',
    color: '#a3937f',
    description: 'Notas que aún no encajan en una región. Etiquétalas para ubicarlas.',
    keywords: [],
  },
];

export const REGION_BY_ID = new Map(REGIONS.map((region) => [region.id, region]));

/** Categories used by the Tech Vault and the Resources screen. */
const CATEGORY_REGION: Record<string, string> = {
  linux: 'linux',
  'windows-server': 'windows',
  networking: 'networking',
  cybersecurity: 'cybersecurity',
  devops: 'devops',
  docker: 'devops',
  kubernetes: 'devops',
  virtualization: 'virtualization',
  programming: 'programming',
  databases: 'databases',
  // resource categories
  documentation: 'systems',
  tutorial: 'systems',
  reference: 'systems',
  tool: 'devops',
  article: 'general',
  video: 'general',
  pdf: 'general',
  other: 'general',
};

export interface RegionInput {
  kind: UniverseNodeKind;
  title: string;
  tags?: string[];
  category?: string | null;
  folder?: string | null;
  technologies?: string[] | null;
  region?: string | null;
}

function matches(haystack: string, keywords: string[]): boolean {
  const text = haystack.toLowerCase();
  return keywords.some((keyword) => text.includes(keyword));
}

/** Returns the region id for a node. Deterministic: same data, same region. */
export function regionFor(input: RegionInput): string {
  if (input.kind === 'concept' && input.region && REGION_BY_ID.has(input.region)) {
    return input.region;
  }
  // A generic category (article, other, pdf) says nothing about the subject:
  // let the tags and the title decide instead of pushing it to General.
  const byCategory = input.category ? CATEGORY_REGION[input.category] : undefined;
  if (byCategory && byCategory !== 'general') return byCategory;

  const ordered = REGIONS.filter((region) => region.id !== 'general');
  const tagText = (input.tags ?? []).join(' ');
  const folder = input.folder ?? '';
  const title = input.title;
  const tech = (input.technologies ?? []).join(' ');

  for (const region of ordered) {
    if (matches(tagText, region.keywords)) return region.id;
  }
  for (const region of ordered) {
    if (matches(tech, region.keywords)) return region.id;
  }
  for (const region of ordered) {
    if (matches(folder, region.keywords)) return region.id;
  }
  for (const region of ordered) {
    if (matches(title, region.keywords)) return region.id;
  }
  return 'general';
}

/** Short label for a node: long titles are clipped for the canvas. */
export function shortLabel(value: string, max = 42): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

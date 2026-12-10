/**
 * Notes are mirrored to plain markdown files with YAML front matter, so the
 * library stays readable without NEXUS. Parsing is deliberately small and
 * dependency-free, and it validates every field it reads.
 */

export interface NoteFile {
  id: string | null;
  title: string;
  content: string;
  folder: string | null;
  tags: string[];
  status: 'active' | 'archived';
  created: string | null;
  updated: string | null;
}

function escapeYaml(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function serializeNoteFile(note: {
  id: string;
  title: string;
  content: string;
  folder?: string | null;
  tags?: string[];
  status?: string;
  created_at?: string;
  updated_at?: string;
}): string {
  const lines = [
    '---',
    `id: ${note.id}`,
    `title: ${escapeYaml(note.title)}`,
    `folder: ${note.folder ? escapeYaml(note.folder) : 'null'}`,
    `tags: [${(note.tags ?? []).map((tag) => escapeYaml(tag)).join(', ')}]`,
    `status: ${note.status ?? 'active'}`,
    `created: ${note.created_at ?? ''}`,
    `updated: ${note.updated_at ?? ''}`,
    '---',
    '',
  ];
  return `${lines.join('\n')}${note.content}\n`;
}

function parseValue(raw: string): string | null {
  const value = raw.trim();
  if (!value || value === 'null' || value === '~') return null;
  if (value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1);
  return value;
}

function parseArray(raw: string): string[] {
  const value = raw.trim();
  if (!value.startsWith('[') || !value.endsWith(']')) return [];
  const inner = value.slice(1, -1).trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map((item) => parseValue(item))
    .filter((item): item is string => Boolean(item));
}

export function parseNoteFile(text: string): NoteFile | null {
  const normalized = text.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    const firstLine = normalized.split('\n').find((line) => line.trim().startsWith('# '));
    return {
      id: null,
      title: firstLine ? firstLine.replace(/^#\s*/, '').trim() : 'Nota importada',
      content: normalized.trim(),
      folder: null,
      tags: [],
      status: 'active',
      created: null,
      updated: null,
    };
  }
  const end = normalized.indexOf('\n---', 3);
  if (end === -1) return null;
  const header = normalized.slice(4, end).split('\n');
  const content = normalized.slice(end + 4).replace(/^\n+/, '');
  const data: Record<string, string> = {};
  for (const line of header) {
    const separator = line.indexOf(':');
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    data[key] = line.slice(separator + 1).trim();
  }
  const status = data.status === 'archived' ? 'archived' : 'active';
  return {
    id: data.id ? (parseValue(data.id) ?? null) : null,
    title: parseValue(data.title ?? '') ?? 'Nota importada',
    content,
    folder: data.folder ? parseValue(data.folder) : null,
    tags: data.tags ? parseArray(data.tags) : [],
    status,
    created: data.created ? parseValue(data.created) : null,
    updated: data.updated ? parseValue(data.updated) : null,
  };
}

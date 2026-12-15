import type { DbClient } from '../db/driver';
import type { GraphData, GraphEdge } from '@/types';

/**
 * Knowledge graph. Every node and edge comes from a stored relation:
 * note_links, note_tags, project_notes, resource_notes, note_snippets and
 * notes.folder_id. Nothing is generated to make the graph look denser.
 */
export function graphRepo(db: DbClient) {
  return {
    async load(): Promise<GraphData> {
      const [notes, tags, projects, resources, snippets, links, noteTags, projectNotes, resourceNotes, noteSnippets, assets, infraEdges] =
        await Promise.all([
          db.all<{ id: string; title: string }>('SELECT id, title FROM notes WHERE status = ?', ['active']),
          db.all<{ id: string; name: string }>('SELECT id, name FROM tags'),
          db.all<{ id: string; name: string }>('SELECT id, name FROM projects'),
          db.all<{ id: string; title: string }>('SELECT id, title FROM resources'),
          db.all<{ id: string; name: string }>('SELECT id, name FROM snippets'),
          db.all<{ source_id: string; target_id: string }>('SELECT source_id, target_id FROM note_links'),
          db.all<{ note_id: string; tag_id: string }>('SELECT note_id, tag_id FROM note_tags'),
          db.all<{ project_id: string; note_id: string }>('SELECT project_id, note_id FROM project_notes'),
          db.all<{ resource_id: string; note_id: string }>('SELECT resource_id, note_id FROM resource_notes'),
          db.all<{ note_id: string; snippet_id: string }>('SELECT note_id, snippet_id FROM note_snippets'),
          db.all<{ id: string; name: string }>('SELECT id, name FROM infra_assets WHERE merged_into IS NULL'),
          db.all<{ source_id: string; target_id: string }>(
            "SELECT source_id, target_id FROM infra_relations WHERE status = 'confirmed'",
          ),
        ]);

      const edges: GraphEdge[] = [];
      const push = (source: string, target: string, kind: GraphEdge['kind'], id: string) => {
        edges.push({ id, source, target, kind });
      };

      for (const link of links) push(link.source_id, link.target_id, 'link', `link:${link.source_id}:${link.target_id}`);
      for (const item of noteTags) push(item.note_id, item.tag_id, 'tag', `tag:${item.note_id}:${item.tag_id}`);
      for (const item of projectNotes) push(item.project_id, item.note_id, 'project', `project:${item.project_id}:${item.note_id}`);
      for (const item of resourceNotes) push(item.resource_id, item.note_id, 'resource', `resource:${item.resource_id}:${item.note_id}`);
      for (const item of noteSnippets) push(item.note_id, item.snippet_id, 'snippet', `snippet:${item.note_id}:${item.snippet_id}`);
      // Only confirmed infrastructure relations are edges. A proposal is not a
      // stored fact, so the graph would be lying if it drew it.
      for (const item of infraEdges) push(item.source_id, item.target_id, 'infra', `infra:${item.source_id}:${item.target_id}`);

      const connected = new Set<string>();
      for (const edge of edges) {
        connected.add(edge.source);
        connected.add(edge.target);
      }

      return {
        nodes: [
          ...notes.map((n) => ({ id: n.id, label: n.title, kind: 'note' as const })),
          ...projects.map((p) => ({ id: p.id, label: p.name, kind: 'project' as const })),
          ...tags.map((t) => ({ id: t.id, label: `#${t.name}`, kind: 'tag' as const })),
          ...resources.map((r) => ({ id: r.id, label: r.title, kind: 'resource' as const })),
          ...snippets.map((s) => ({ id: s.id, label: s.name, kind: 'snippet' as const })),
          ...assets.map((a) => ({ id: a.id, label: a.name, kind: 'asset' as const })),
        ],
        edges: edges.filter((edge) => connected.has(edge.source) && connected.has(edge.target)),
      };
    },
  };
}

export type GraphRepo = ReturnType<typeof graphRepo>;

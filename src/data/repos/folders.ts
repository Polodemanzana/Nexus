import type { DbClient } from '../db/driver';
import { nowIso, uuid } from '@/lib/utils';
import type { Folder, FolderNode } from '@/types';
import { logActivity } from './activity';

export const INBOX_NAME = 'Inbox';

export function foldersRepo(db: DbClient) {
  return {
    async all(): Promise<Folder[]> {
      return db.all<Folder>('SELECT * FROM folders ORDER BY position ASC, name COLLATE NOCASE ASC');
    },

    async tree(): Promise<FolderNode[]> {
      const folders = await this.all();
      const counts = await db.all<{ folder_id: string | null; total: number }>(
        'SELECT folder_id, COUNT(*) AS total FROM notes WHERE status = ? GROUP BY folder_id',
        ['active'],
      );
      const countMap = new Map(counts.map((c) => [c.folder_id ?? '', c.total]));
      const nodes = new Map<string, FolderNode>();
      for (const folder of folders) {
        nodes.set(folder.id, { ...folder, children: [], note_count: countMap.get(folder.id) ?? 0 });
      }
      const roots: FolderNode[] = [];
      for (const node of nodes.values()) {
        const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
        if (parent) parent.children.push(node);
        else roots.push(node);
      }
      const sortNodes = (list: FolderNode[]): void => {
        list.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
        for (const item of list) sortNodes(item.children);
      };
      sortNodes(roots);
      return roots;
    },

    async create(input: { name: string; parentId?: string | null }): Promise<string> {
      const name = input.name.trim();
      if (!name) throw new Error('El nombre de la carpeta no puede estar vacío.');
      if (name.length > 80) throw new Error('El nombre de la carpeta es demasiado largo (máx. 80 caracteres).');
      const parentId = input.parentId ?? null;
      if (parentId) {
        const parent = await db.all<{ id: string }>('SELECT id FROM folders WHERE id = ?', [parentId]);
        if (!parent[0]) throw new Error('La carpeta padre no existe.');
      }
      const duplicate = await db.all<{ id: string }>(
        'SELECT id FROM folders WHERE IFNULL(parent_id, \'\') = ? AND name = ? COLLATE NOCASE',
        [parentId ?? '', name],
      );
      if (duplicate[0]) throw new Error(`Ya existe una carpeta llamada «${name}» aquí.`);

      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        `INSERT INTO folders(id, name, parent_id, is_system, position, created_at, updated_at)
         VALUES (?, ?, ?, 0, 0, ?, ?)`,
        [id, name, parentId, timestamp, timestamp],
      );
      await logActivity(db, { entity_type: 'folder', entity_id: id, action: 'created', title: name });
      return id;
    },

    async rename(id: string, name: string): Promise<void> {
      const clean = name.trim();
      if (!clean) throw new Error('El nombre de la carpeta no puede estar vacío.');
      const folder = await db.all<{ parent_id: string | null; is_system: number }>(
        'SELECT parent_id, is_system FROM folders WHERE id = ?',
        [id],
      );
      const row = folder[0];
      if (!row) throw new Error('Carpeta no encontrada.');
      if (row.is_system) throw new Error('Las carpetas del sistema no se pueden renombrar.');
      const duplicate = await db.all<{ id: string }>(
        'SELECT id FROM folders WHERE IFNULL(parent_id, \'\') = ? AND name = ? COLLATE NOCASE AND id <> ?',
        [row.parent_id ?? '', clean, id],
      );
      if (duplicate[0]) throw new Error(`Ya existe una carpeta llamada «${clean}» aquí.`);
      await db.run('UPDATE folders SET name = ?, updated_at = ? WHERE id = ?', [clean, nowIso(), id]);
    },

    async remove(id: string): Promise<void> {
      const folder = await db.all<{ is_system: number; name: string }>(
        'SELECT is_system, name FROM folders WHERE id = ?',
        [id],
      );
      const row = folder[0];
      if (!row) return;
      if (row.is_system) throw new Error('Las carpetas del sistema no se pueden eliminar.');
      await db.run('UPDATE notes SET folder_id = NULL WHERE folder_id = ?', [id]);
      await db.run('DELETE FROM folders WHERE parent_id = ?', [id]).catch(() => undefined);
      await db.run('DELETE FROM folders WHERE id = ?', [id]);
      await logActivity(db, { entity_type: 'folder', entity_id: id, action: 'deleted', title: row.name });
    },

    /** Moves a folder under another folder, rejecting cycles. */
    async reparent(id: string, parentId: string | null): Promise<void> {
      if (id === parentId) throw new Error('Una carpeta no puede contenerse a sí misma.');
      if (parentId) {
        const cycle = await db.all<{ found: number }>(
          `WITH RECURSIVE ancestors(id) AS (
             SELECT id FROM folders WHERE id = ?
             UNION ALL SELECT f.parent_id FROM folders f JOIN ancestors a ON f.id = a.id
             WHERE f.parent_id IS NOT NULL
           ) SELECT COUNT(*) AS found FROM ancestors WHERE id = ?`,
          [parentId, id],
        );
        if ((cycle[0]?.found ?? 0) > 0) throw new Error('Ese movimiento crearía un bucle.');
      }
      await db.run('UPDATE folders SET parent_id = ?, updated_at = ? WHERE id = ?', [
        parentId,
        nowIso(),
        id,
      ]);
    },

    async ensureFolder(name: string): Promise<string> {
      const existing = await db.all<{ id: string }>('SELECT id FROM folders WHERE name = ? COLLATE NOCASE', [
        name,
      ]);
      const found = existing[0];
      if (found) return found.id;
      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        `INSERT INTO folders(id, name, parent_id, is_system, position, created_at, updated_at)
         VALUES (?, ?, NULL, 1, 0, ?, ?)`,
        [id, name, timestamp, timestamp],
      );
      return id;
    },
  };
}

export type FoldersRepo = ReturnType<typeof foldersRepo>;

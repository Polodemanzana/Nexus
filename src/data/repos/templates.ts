import type { DbClient } from '../db/driver';
import { nowIso, uuid } from '@/lib/utils';
import type { Template } from '@/types';

export function templatesRepo(db: DbClient) {
  return {
    async list(): Promise<Template[]> {
      return db.all<Template>(
        'SELECT * FROM templates ORDER BY is_system DESC, name COLLATE NOCASE ASC',
      );
    },

    async get(id: string): Promise<Template | null> {
      const rows = await db.all<Template>('SELECT * FROM templates WHERE id = ?', [id]);
      return rows[0] ?? null;
    },

    async create(input: { name: string; description?: string; content: string; icon?: string }): Promise<string> {
      const name = input.name.trim();
      if (!name) throw new Error('El nombre de la plantilla no puede estar vacío.');
      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        `INSERT INTO templates(id, name, description, icon, content, is_system, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [id, name, input.description ?? '', input.icon ?? 'file-text', input.content, timestamp, timestamp],
      );
      return id;
    },

    async update(id: string, patch: { name?: string; description?: string; content?: string; icon?: string }): Promise<void> {
      const fields: string[] = [];
      const params: (string | number | null)[] = [];
      if (patch.name !== undefined) {
        if (!patch.name.trim()) throw new Error('El nombre de la plantilla no puede estar vacío.');
        fields.push('name = ?');
        params.push(patch.name.trim());
      }
      if (patch.description !== undefined) {
        fields.push('description = ?');
        params.push(patch.description);
      }
      if (patch.content !== undefined) {
        fields.push('content = ?');
        params.push(patch.content);
      }
      if (patch.icon !== undefined) {
        fields.push('icon = ?');
        params.push(patch.icon);
      }
      if (!fields.length) return;
      fields.push('updated_at = ?');
      params.push(nowIso(), id);
      await db.run(`UPDATE templates SET ${fields.join(', ')} WHERE id = ?`, params);
    },

    async remove(id: string): Promise<void> {
      await db.run('DELETE FROM templates WHERE id = ?', [id]);
    },

    async duplicate(id: string): Promise<string> {
      const template = await this.get(id);
      if (!template) throw new Error('Plantilla no encontrada.');
      return this.create({
        name: `${template.name} (copy)`,
        description: template.description,
        content: template.content,
        icon: template.icon,
      });
    },
  };
}

export type TemplatesRepo = ReturnType<typeof templatesRepo>;

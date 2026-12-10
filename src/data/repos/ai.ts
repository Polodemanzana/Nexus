import type { DbClient } from '../db/driver';
import { nowIso, uuid } from '@/lib/utils';
import type { AiConversation, AiMessage, AiSource, AiRole } from '@/types';

export function aiRepo(db: DbClient) {
  return {
    async conversations(): Promise<AiConversation[]> {
      return db.all<AiConversation>('SELECT * FROM ai_conversations ORDER BY updated_at DESC');
    },

    async conversation(id: string): Promise<AiConversation | null> {
      const rows = await db.all<AiConversation>('SELECT * FROM ai_conversations WHERE id = ?', [id]);
      return rows[0] ?? null;
    },

    async createConversation(title = 'Nueva conversación'): Promise<string> {
      const id = uuid();
      const timestamp = nowIso();
      await db.run('INSERT INTO ai_conversations(id, title, created_at, updated_at) VALUES (?, ?, ?, ?)', [
        id,
        title,
        timestamp,
        timestamp,
      ]);
      return id;
    },

    async renameConversation(id: string, title: string): Promise<void> {
      await db.run('UPDATE ai_conversations SET title = ?, updated_at = ? WHERE id = ?', [
        title.trim() || 'Conversación sin título',
        nowIso(),
        id,
      ]);
    },

    async removeConversation(id: string): Promise<void> {
      await db.run('DELETE FROM ai_conversations WHERE id = ?', [id]);
    },

    async messages(conversationId: string): Promise<AiMessage[]> {
      const rows = await db.all<Omit<AiMessage, 'sources'>>(
        'SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY created_at ASC',
        [conversationId],
      );
      const sources = await db.all<AiSource>(
        `SELECT s.* FROM ai_sources s JOIN ai_messages m ON m.id = s.message_id
          WHERE m.conversation_id = ? ORDER BY s.score DESC`,
        [conversationId],
      );
      return rows.map((row) => ({ ...row, sources: sources.filter((s) => s.message_id === row.id) }));
    },

    async addMessage(input: {
      conversationId: string;
      role: AiRole;
      content: string;
      provider?: string | null;
      model?: string | null;
      sources?: Omit<AiSource, 'id' | 'message_id'>[];
    }): Promise<string> {
      const id = uuid();
      const timestamp = nowIso();
      await db.run(
        'INSERT INTO ai_messages(id, conversation_id, role, content, provider, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
          id,
          input.conversationId,
          input.role,
          input.content,
          input.provider ?? null,
          input.model ?? null,
          timestamp,
        ],
      );
      for (const source of input.sources ?? []) {
        await db.run(
          `INSERT INTO ai_sources(id, message_id, entity_type, entity_id, title, excerpt, score)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [uuid(), id, source.entity_type, source.entity_id, source.title, source.excerpt, source.score],
        );
      }
      await db.run('UPDATE ai_conversations SET updated_at = ? WHERE id = ?', [timestamp, input.conversationId]);
      return id;
    },

    async chunkCount(): Promise<{ chunks: number; notes: number }> {
      const rows = await db.all<{ chunks: number; notes: number }>(
        'SELECT COUNT(*) AS chunks, COUNT(DISTINCT note_id) AS notes FROM note_chunks',
      );
      return rows[0] ?? { chunks: 0, notes: 0 };
    },
  };
}

export type AiRepo = ReturnType<typeof aiRepo>;

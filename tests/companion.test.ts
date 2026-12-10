import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { notesRepo } from '@/data/repos/notes';
import { animusRepo } from '@/data/repos/animus';
import { companionRepo, DEFAULT_COMPANION_CONFIG } from '@/data/repos/companion';
import { DEFAULT_AI_CONFIG } from '@/../server/ai/config';
import { answerAsCompanion, guardUnperformedActions } from '@/../server/ai/companion';
import { indexLibrary } from '@/../server/ai/rag';

const AI_OFF = { ...DEFAULT_AI_CONFIG };
const LONG = 'Nginx funciona como proxy inverso con TLS y cabeceras de seguridad. '.repeat(6);

async function setup() {
  const context = await createTestDb();
  const notes = notesRepo(context.db);
  return { ...context, notes };
}

describe('companion configuration', () => {
  it('starts as Ordis and persists a new name and personality', async () => {
    const { db, close } = await setup();
    const repo = companionRepo(db);

    const initial = await repo.config();
    expect(initial.name).toBe(DEFAULT_COMPANION_CONFIG.name);
    expect(initial.name).toBe('Ordis');
    expect(initial.personality).toBe('cercano');

    const saved = await repo.saveConfig({ name: 'Vigil', personality: 'profesional' });
    expect(saved.name).toBe('Vigil');
    expect(saved.personality).toBe('profesional');

    const reread = await companionRepo(db).config();
    expect(reread.name).toBe('Vigil');
    expect(reread.personality).toBe('profesional');
    close();
  });

  it('validates the name and ignores unknown options', async () => {
    const { db, close } = await setup();
    const repo = companionRepo(db);

    await expect(repo.saveConfig({ name: '   ' })).rejects.toThrow(/nombre/i);
    await expect(repo.saveConfig({ name: 'x'.repeat(40) })).rejects.toThrow(/24/);

    const saved = await repo.saveConfig({
      name: '  Ordis  ',
      personality: 'inventada' as never,
      avatar: 'nave' as never,
      frequency: 'constante' as never,
    });
    expect(saved.name).toBe('Ordis');
    expect(saved.personality).toBe('cercano');
    expect(saved.avatar).toBe('orbe');
    expect(saved.frequency).toBe('normal');
    close();
  });

  it('stores the transcript with its citations', async () => {
    const { db, close } = await setup();
    const repo = companionRepo(db);
    await repo.addMessage({
      role: 'assistant',
      content: 'Respuesta con cita.',
      sources: [
        {
          entity_type: 'note',
          entity_id: 'note-1',
          title: 'Nginx',
          excerpt: 'fragmento',
          score: 0.4,
        },
      ],
    });

    const messages = await repo.messages();
    expect(messages).toHaveLength(1);
    expect(messages[0]?.sources[0]?.title).toBe('Nginx');
    expect(messages[0]?.sources[0]?.index).toBe(1);
    close();
  });
});

describe('companion answers', () => {
  it('answers in limited mode with real notes and cites them', async () => {
    const { db, notes, close } = await setup();
    const config = await companionRepo(db).config();
    const noteId = await notes.create({ title: 'Proxy inverso con Nginx', content: LONG, tags: ['nginx'] });

    const reply = await answerAsCompanion(db, AI_OFF, config, {
      question: '¿Cómo configuro nginx como proxy inverso?',
      intent: 'chat',
    });

    expect(reply.mode).toBe('limited');
    expect(reply.usedModel).toBe(false);
    expect(reply.provider).toBe('none');
    expect(reply.sources.map((source) => source.entity_id)).toContain(noteId);
    expect(reply.answer).toContain('Proxy inverso con Nginx');
    close();
  });

  it('cites retrieved text once the library is indexed', async () => {
    const { db, notes, close } = await setup();
    const config = await companionRepo(db).config();
    await notes.create({ title: 'Proxy inverso con Nginx', content: LONG, tags: ['nginx'] });
    await indexLibrary(db, AI_OFF);

    const reply = await answerAsCompanion(db, AI_OFF, config, {
      question: 'proxy inverso nginx TLS',
      intent: 'chat',
    });
    expect(reply.sources).toHaveLength(1);
    expect(reply.sources[0]?.excerpt.length).toBeGreaterThan(0);
    expect(reply.answer).toMatch(/\[1\]/);
    close();
  });

  it('does not invent answers and does not write anything', async () => {
    const { db, notes, close } = await setup();
    const config = await companionRepo(db).config();
    await notes.create({ title: 'Proxy inverso con Nginx', content: LONG });

    const before = await db.all<{ total: number }>('SELECT COUNT(*) AS total FROM notes');
    const reply = await answerAsCompanion(db, AI_OFF, config, {
      question: '¿Cuál es la contraseña del router de la oficina?',
      intent: 'chat',
    });
    const after = await db.all<{ total: number }>('SELECT COUNT(*) AS total FROM notes');

    expect(reply.answer).toMatch(/No encuentro nada/i);
    expect(reply.sources).toHaveLength(0);
    expect(after[0]?.total).toBe(before[0]?.total);
    expect(await db.all('SELECT * FROM companion_messages')).toHaveLength(0);
    close();
  });

  it('reports synchronisation from the real snapshot', async () => {
    const { db, notes, close } = await setup();
    const config = await companionRepo(db).config();
    await notes.create({ title: 'Nota con cuerpo', content: LONG });
    const snapshot = await animusRepo(db).snapshot();

    const reply = await answerAsCompanion(db, AI_OFF, config, { intent: 'sync' });
    expect(reply.answer).toContain(`${snapshot.percent} %`);
    expect(reply.answer).toContain('Conocimiento');
    expect(reply.usedModel).toBe(false);
    close();
  });

  it('lists incomplete documentation from the database', async () => {
    const { db, notes, close } = await setup();
    const config = await companionRepo(db).config();
    await notes.create({ title: 'Apunte suelto', content: '' });
    await db.run(
      `INSERT INTO projects(id, name, description, status, technologies, objectives, documentation, created_at, updated_at)
       VALUES ('p1', 'Proyecto sin documentar', '', 'in_progress', '[]', '', '', ?, ?)`,
      [new Date().toISOString(), new Date().toISOString()],
    );

    const reply = await answerAsCompanion(db, AI_OFF, config, { intent: 'pending' });
    expect(reply.answer).toContain('Apunte suelto');
    expect(reply.answer).toContain('Proyecto sin documentar');
    close();
  });

  it('asks for confirmation before proposing relations and never links', async () => {
    const { db, notes, close } = await setup();
    const config = await companionRepo(db).config();
    const a = await notes.create({ title: 'Firewall rules', content: LONG });
    const b = await notes.create({ title: 'Firewall rules', content: LONG });
    await indexLibrary(db, AI_OFF);

    const ask = await answerAsCompanion(db, AI_OFF, config, { intent: 'relations' });
    expect(ask.requiresConfirmation).toBe(true);
    expect(await db.all('SELECT * FROM link_suggestions')).toHaveLength(0);
    expect(await db.all('SELECT * FROM note_links')).toHaveLength(0);

    const confirmed = await answerAsCompanion(db, AI_OFF, config, { intent: 'relations', confirm: true });
    expect(confirmed.requiresConfirmation).toBe(false);
    expect(await db.all('SELECT * FROM note_links')).toHaveLength(0);
    const suggestions = await db.all<{ source_id: string; target_id: string }>('SELECT source_id, target_id FROM link_suggestions');
    expect(suggestions).toHaveLength(1);
    expect([a, b]).toContain(suggestions[0]?.source_id);
    close();
  });

  it('corrects a model that claims an action it did not take', () => {
    const corrected = guardUnperformedActions('He creado una nota con el resumen.');
    expect(corrected).toMatch(/no he modificado nada/i);
    const clean = 'Tus notas describen un proxy inverso.';
    expect(guardUnperformedActions(clean)).toBe(clean);
  });
});

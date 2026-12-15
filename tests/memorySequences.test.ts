import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { notesRepo } from '@/data/repos/notes';
import { projectsRepo } from '@/data/repos/projects';
import { memorySequencesRepo } from '@/data/repos/memorySequences';
import { universeRepo } from '@/data/repos/universe';

const LONG = 'Contenido técnico sobre redes, sistemas y documentación real. '.repeat(8);

describe('memory sequences', () => {
  it('starts an empty library with only the events that really exist', async () => {
    const { db, close } = await createTestDb();
    const repo = memorySequencesRepo(db);
    const id = await repo.create({ name: 'Memoria personal', category: 'personal' });
    const detail = await repo.get(id);
    expect(detail).not.toBeNull();
    expect(detail!.events.map((event) => event.kind)).toEqual(['sequence_created']);
    expect(detail!.stats.backfilledEvents).toBe(0);
    expect(detail!.milestones).toHaveLength(0);
    close();
  });

  it('links an existing project and shows its real events chronologically', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const projects = projectsRepo(db);
    const noteId = await notes.create({ title: 'Proxmox y la VM', content: LONG });
    const projectId = await projects.create({ name: 'Laboratorio', description: 'Infraestructura local' });
    await projects.linkNote(projectId, noteId);

    const repo = memorySequencesRepo(db);
    const id = await repo.create({
      name: 'Laboratorio doméstico',
      category: 'infrastructure',
      projectIds: [projectId],
    });
    const detail = await repo.get(id);
    expect(detail!.projects.some((project) => project.projectId === projectId)).toBe(true);
    expect(detail!.events.some((event) => event.kind === 'project_created' && event.entityId === projectId)).toBe(true);
    expect(detail!.events.some((event) => event.kind === 'note_created' && event.entityId === noteId)).toBe(true);
    expect(detail!.events.some((event) => event.kind === 'relation_created')).toBe(true);
    const listed = (await repo.list()).find((sequence) => sequence.id === id);
    expect(listed!.eventCount).toBe(detail!.stats.events);
    const times = detail!.events.map((event) => event.occurredAt);
    expect([...times].sort()).toEqual(times);
    close();
  });

  it('records milestones and links them to the sequence', async () => {
    const { db, close } = await createTestDb();
    const repo = memorySequencesRepo(db);
    const id = await repo.create({ name: 'Descubrimientos', category: 'discovery' });
    await repo.addMilestone({ sequenceId: id, title: 'Primera prueba', description: 'Prueba real' });
    const detail = await repo.get(id);
    expect(detail!.milestones).toHaveLength(1);
    expect(detail!.events.some((event) => event.kind === 'milestone')).toBe(true);
    close();
  });

  it('keeps links, events and milestones when the sequence is edited', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const projects = projectsRepo(db);
    const noteId = await notes.create({ title: 'Nota enlazada', content: LONG });
    const projectId = await projects.create({ name: 'Proyecto enlazado', description: 'Real' });
    await projects.linkNote(projectId, noteId);

    const repo = memorySequencesRepo(db);
    const id = await repo.create({ name: 'Original', category: 'project', projectIds: [projectId] });
    await repo.addMilestone({ sequenceId: id, title: 'Hito previo' });
    const before = (await repo.get(id))!;

    await repo.update(id, { name: 'Renombrada', description: 'Descripción real', category: 'learning' });
    const after = (await repo.get(id))!;
    expect(after.sequence.name).toBe('Renombrada');
    expect(after.sequence.category).toBe('learning');
    expect(after.milestones).toHaveLength(1);
    expect(after.projects.some((project) => project.projectId === projectId)).toBe(true);
    expect(after.events.length).toBeGreaterThanOrEqual(before.events.length);
    expect(after.events.some((event) => event.kind === 'note_created' && event.entityId === noteId)).toBe(true);
    close();
  });

  it('archives and removes sequences without touching the library', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const repo = memorySequencesRepo(db);
    const noteId = await notes.create({ title: 'Nota viva', content: LONG });
    const id = await repo.create({ name: 'Secuencia', category: 'learning' });

    await repo.archive(id);
    expect((await repo.get(id))!.sequence.status).toBe('archived');
    await repo.remove(id);
    expect(await repo.get(id)).toBeNull();
    expect(await notes.get(noteId)).not.toBeNull();
    close();
  });

  it('backfills only stored timestamps and marks them as historical', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    await notes.create({ title: 'Nota previa', content: LONG });
    await db.run('DELETE FROM memory_events');

    const repo = memorySequencesRepo(db);
    const result = await repo.backfill();
    expect(result.inserted).toBeGreaterThan(0);
    const rows = await db.all<{ source: string; kind: string }>('SELECT source, kind FROM memory_events');
    expect(rows.some((row) => row.source === 'backfill' && row.kind === 'note_created')).toBe(true);
    close();
  });

  it('relates both ends of a stored concept relation in Eagle Vision', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    const projects = projectsRepo(db);
    const universe = universeRepo(db);

    const noteId = await notes.create({ title: 'Nota del concepto', content: LONG });
    const secondNote = await notes.create({ title: 'Nota del segundo concepto', content: LONG });
    const projectId = await projects.create({ name: 'Proyecto con conceptos', description: 'Real' });
    await projects.linkNote(projectId, noteId);
    await projects.linkNote(projectId, secondNote);
    const zeroTrust = await universe.createConcept({ name: 'Zero trust' });
    const proxy = await universe.createConcept({ name: 'Proxy inverso' });
    await universe.linkConceptNote(zeroTrust, noteId);
    await universe.linkConceptNote(proxy, secondNote);
    await universe.linkConcepts(zeroTrust, proxy);

    const repo = memorySequencesRepo(db);
    const id = await repo.create({ name: 'Conceptos', category: 'learning', projectIds: [projectId] });
    const detail = (await repo.get(id))!;
    const relation = detail.events.find((event) => event.kind === 'relation_created' && event.entityType === 'concept');
    expect(relation).toBeDefined();

    const related = relation!.relatedEventIds
      .map((relatedId) => detail.events.find((event) => event.id === relatedId))
      .filter((event): event is NonNullable<typeof event> => Boolean(event));
    // Both concepts exist in the library, so both ends are real relations.
    expect(related.some((event) => event.entityType === 'concept' && event.entityId === zeroTrust)).toBe(true);
    expect(related.some((event) => event.entityType === 'concept' && event.entityId === proxy)).toBe(true);
    close();
  });

  it('does not duplicate events on repeated reads or backfills', async () => {
    const { db, close } = await createTestDb();
    const notes = notesRepo(db);
    await notes.create({ title: 'Nota única', content: LONG });
    const repo = memorySequencesRepo(db);
    const id = await repo.create({ name: 'Secuencia', category: 'project' });
    const first = (await repo.get(id))!.events.length;
    await repo.backfill();
    const second = (await repo.get(id))!.events.length;
    expect(second).toBe(first);
    close();
  });
});

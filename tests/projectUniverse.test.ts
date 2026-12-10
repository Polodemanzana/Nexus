import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers';
import { projectsRepo } from '@/data/repos/projects';
import { projectUniverseRepo } from '@/data/repos/projectUniverse';

describe('project universe', () => {
  it('creates elements and relations persistently', async () => {
    const { db, close } = await createTestDb();
    const projects = projectsRepo(db);
    const pu = projectUniverseRepo(db);
    const projectId = await projects.create({ name: 'TFG', description: '' });

    const serverId = await pu.createElement({ projectId, name: 'Servidor físico', category: 'Hardware', status: 'implemented' });
    const proxmoxId = await pu.createElement({ projectId, name: 'Proxmox', category: 'Virtualización', status: 'implemented' });
    await pu.addRelation(serverId, proxmoxId, 'hosted_in');

    const data = await pu.load(projectId);
    expect(data.elements).toHaveLength(2);
    expect(data.relations).toHaveLength(1);
    expect(data.relations[0]!.kind).toBe('hosted_in');
    expect(data.stats.isolated).toBe(0);
    close();
  });

  it('computes progress only from goals, not element count', async () => {
    const { db, close } = await createTestDb();
    const projects = projectsRepo(db);
    const pu = projectUniverseRepo(db);
    const projectId = await projects.create({ name: 'P', description: '' });

    // create many empty-ish elements
    for (let i = 0; i < 5; i++) {
      await pu.createElement({ projectId, name: `E${i}`, status: 'pending' });
    }
    const before = await pu.load(projectId);
    expect(before.stats.progress).toBe(0);

    const goalId = await pu.createGoal({ projectId, title: 'Diseño', status: 'pending' });
    await pu.updateGoal(goalId, { status: 'completed' });
    const after = await pu.load(projectId);
    expect(after.stats.progress).toBe(100);
    expect(after.stats.goalsCompleted).toBe(1);
    close();
  });

  it('detects incomplete dependencies', async () => {
    const { db, close } = await createTestDb();
    const projects = projectsRepo(db);
    const pu = projectUniverseRepo(db);
    const projectId = await projects.create({ name: 'P', description: '' });
    const a = await pu.createElement({ projectId, name: 'K8s', status: 'pending' });
    const b = await pu.createElement({ projectId, name: 'VM', status: 'pending' });
    await pu.addRelation(a, b, 'depends_on');

    const data = await pu.load(projectId);
    expect(data.stats.incompleteDependencies).toBe(1);
    close();
  });

  it('cross-category relations persist', async () => {
    const { db, close } = await createTestDb();
    const projects = projectsRepo(db);
    const pu = projectUniverseRepo(db);
    const projectId = await projects.create({ name: 'P', description: '' });
    const hw = await pu.createElement({ projectId, name: 'CPU', category: 'Hardware' });
    const net = await pu.createElement({ projectId, name: 'VLAN', category: 'Redes' });
    await pu.addRelation(hw, net, 'connects_to');
    const data = await pu.load(projectId);
    expect(data.relations[0]!.kind).toBe('connects_to');
    // reload from fresh query
    const data2 = await pu.load(projectId);
    expect(data2.relations).toHaveLength(1);
    close();
  });

  it('handles empty project', async () => {
    const { db, close } = await createTestDb();
    const projects = projectsRepo(db);
    const pu = projectUniverseRepo(db);
    const projectId = await projects.create({ name: 'Empty', description: '' });
    const data = await pu.load(projectId);
    expect(data.elements).toEqual([]);
    expect(data.relations).toEqual([]);
    expect(data.stats.progress).toBe(0);
    close();
  });
});

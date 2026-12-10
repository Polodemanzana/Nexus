import type { DbClient } from '../db/driver';
import type { DashboardData, ProjectStatus } from '@/types';
import { activityRepo } from './activity';
import { notesRepo } from './notes';
import { projectsRepo } from './projects';

export function dashboardRepo(db: DbClient) {
  return {
    async load(): Promise<DashboardData> {
      const count = async (sql: string, params: (string | number)[] = []): Promise<number> => {
        const rows = await db.all<{ total: number }>(sql, params);
        return rows[0]?.total ?? 0;
      };

      const notes = notesRepo(db);
      const projects = projectsRepo(db);
      const activity = activityRepo(db);

      const [notesTotal, projectsTotal, resourcesTotal, snippetsTotal, tagsTotal, favorites, archived, allProjects] =
        await Promise.all([
          count("SELECT COUNT(*) AS total FROM notes WHERE status = 'active'"),
          count("SELECT COUNT(*) AS total FROM projects WHERE status NOT IN ('archived', 'completed')"),
          count('SELECT COUNT(*) AS total FROM resources'),
          count('SELECT COUNT(*) AS total FROM snippets'),
          count('SELECT COUNT(*) AS total FROM tags'),
          count("SELECT COUNT(*) AS total FROM notes WHERE is_favorite = 1 AND status = 'active'"),
          count("SELECT COUNT(*) AS total FROM notes WHERE status = 'archived'"),
          projects.list(),
        ]);

      const inbox = await db.all<{ total: number }>(
        `SELECT COUNT(*) AS total FROM notes n JOIN folders f ON f.id = n.folder_id
          WHERE f.name = 'Inbox' AND n.status = 'active'`,
      );

      const [recentNotes, recentActivity, favoriteNotes, unorganized] = await Promise.all([
        notes.recent(6),
        activity.recent(12),
        notes.favorites(6),
        notes.unorganized(6),
      ]);

      const statuses: ProjectStatus[] = ['planning', 'in_progress', 'on_hold', 'completed', 'archived'];
      const projectsByStatus = statuses.reduce(
        (acc, status) => {
          acc[status] = allProjects.filter((p) => p.status === status).length;
          return acc;
        },
        {} as Record<ProjectStatus, number>,
      );

      return {
        totals: {
          notes: notesTotal,
          projects: projectsTotal,
          resources: resourcesTotal,
          snippets: snippetsTotal,
          tags: tagsTotal,
          favorites,
          archived,
          inbox: inbox[0]?.total ?? 0,
        },
        projectsByStatus,
        recentNotes,
        recentActivity,
        favorites: favoriteNotes,
        unorganized,
        recentProjects: allProjects.slice(0, 4),
      };
    },
  };
}

export type DashboardRepo = ReturnType<typeof dashboardRepo>;

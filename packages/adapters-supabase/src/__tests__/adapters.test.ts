import { describe, expect, it } from 'vitest';
import { getTableName } from 'drizzle-orm';
import {
  DEMO_USERS,
  createDemoBundle,
  issueComments,
  issues,
  projects,
  states,
  workspaceMembers,
  workspaces,
} from '../index.js';

describe('@humanzee/adapters-supabase', () => {
  it('defines Drizzle tables matching the 6 MVP Postgres tables', () => {
    expect(getTableName(workspaces)).toBe('workspaces');
    expect(getTableName(workspaceMembers)).toBe('workspace_members');
    expect(getTableName(projects)).toBe('projects');
    expect(getTableName(states)).toBe('states');
    expect(getTableName(issues)).toBe('issues');
    expect(getTableName(issueComments)).toBe('issue_comments');
  });

  it('seeds Humanzee Labs demo workspace with DOTS, HDEV, OPS, LGL projects', async () => {
    const bundle = createDemoBundle();
    const userWorkspaces = await bundle.workspaceRepo.listForUser(DEMO_USERS.dakshin.id);
    expect(userWorkspaces).toHaveLength(1);
    const ws = userWorkspaces[0]!;

    const wsProjects = await bundle.projectRepo.listByWorkspace(ws.id);
    expect(wsProjects.map((p) => p.key)).toEqual(['DOTS', 'HDEV', 'OPS', 'LGL']);

    const dots = wsProjects.find((p) => p.key === 'DOTS')!;
    const dotsIssues = await bundle.issueRepo.listByProject(dots.id);
    expect(dotsIssues.length).toBeGreaterThanOrEqual(5);
    expect(await bundle.health.ping()).toBe(true);
  });
});

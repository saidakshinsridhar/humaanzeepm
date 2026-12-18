import { describe, expect, it } from 'vitest';
import { IssueService, ProjectService, WorkspaceService } from '@humanzee/core';
import { createDemoBundle } from '@humanzee/adapters-supabase';
import { createApiApp } from '../app.js';

function createTestApp() {
  const bundle = createDemoBundle();
  return createApiApp(() => ({
    mode: 'supabase',
    auth: bundle.auth,
    health: bundle.health,
    workspaceService: new WorkspaceService(bundle.workspaceRepo),
    projectService: new ProjectService(bundle.projectRepo, bundle.workspaceRepo),
    issueService: new IssueService(
      bundle.issueRepo,
      bundle.projectRepo,
      bundle.workspaceRepo,
      bundle.commentRepo,
      bundle.realtime
    ),
    realtime: bundle.realtime,
  }));
}

describe('Hono API MVP endpoints', () => {
  const app = createTestApp();

  it('GET /api/health returns ok: true', async () => {
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; adapter: string };
    expect(body.ok).toBe(true);
    expect(body.adapter).toBe('supabase');
  });

  it('creates an issue atomically, enforces expectedVersion 409 conflict, and supports updated_since', async () => {
    const wsRes = await app.request('/api/workspaces');
    expect(wsRes.status).toBe(200);
    const { workspaces } = (await wsRes.json()) as { workspaces: Array<{ id: string }> };
    const wsId = workspaces[0]!.id;

    const projRes = await app.request(`/api/workspaces/${wsId}/projects`);
    const { projects } = (await projRes.json()) as { projects: Array<{ id: string; key: string }> };
    const dotsProj = projects.find((p) => p.key === 'DOTS')!;

    const createRes = await app.request(`/api/projects/${dotsProj.id}/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'API Integration Test Issue',
        priority: 'high',
        labels: ['api'],
      }),
    });
    expect(createRes.status).toBe(201);
    const { issue: created } = (await createRes.json()) as {
      issue: { id: string; seq_id: number; version: number };
    };
    expect(created.version).toBe(1);
    expect(created.seq_id).toBeGreaterThan(0);

    // Valid PATCH with expectedVersion: 1 -> 200 & version: 2
    const patchOk = await app.request(`/api/issues/${created.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedVersion: 1, title: 'Updated via PATCH' }),
    });
    expect(patchOk.status).toBe(200);
    const { issue: updated } = (await patchOk.json()) as {
      issue: { version: number; title: string };
    };
    expect(updated.version).toBe(2);

    // Stale PATCH with expectedVersion: 1 -> 409 Conflict
    const patchConflict = await app.request(`/api/issues/${created.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedVersion: 1, title: 'Stale edit' }),
    });
    expect(patchConflict.status).toBe(409);

    // Add comment -> 201
    const commentRes = await app.request(`/api/issues/${created.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body_md: 'Comment **markdown**' }),
    });
    expect(commentRes.status).toBe(201);

    // Delta sync with future timestamp -> 0 issues
    const futureIso = new Date(Date.now() + 60_000).toISOString();
    const deltaRes = await app.request(
      `/api/projects/${dotsProj.id}/issues?updated_since=${encodeURIComponent(futureIso)}`
    );
    expect(deltaRes.status).toBe(200);
    const { issues: deltaIssues } = (await deltaRes.json()) as { issues: unknown[] };
    expect(deltaIssues).toHaveLength(0);
  });
});

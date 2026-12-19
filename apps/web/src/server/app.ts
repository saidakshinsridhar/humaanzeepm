import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { DomainError, UnauthorizedError } from '@humanzee/core';
import type { AppContainer } from './container.js';

export function createApiApp(resolveContainer: (env: Record<string, string | undefined>) => AppContainer) {
  const app = new Hono<{ Bindings: Record<string, string | undefined> }>().basePath('/api');

  app.use('*', cors());

  app.onError((err, c) => {
    if (err instanceof DomainError) {
      return c.json(
        {
          error: {
            code: err.code,
            message: err.message,
            details: err.details,
          },
        },
        err.status as 400 | 401 | 403 | 404 | 409
      );
    }

    console.error('[humanzee-api] Unhandled error:', err);
    return c.json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: err instanceof Error ? err.message : 'Internal server error',
        },
      },
      500
    );
  });

  async function requireAuth(c: { req: { header: (name: string) => string | undefined }; env: Record<string, string | undefined> }) {
    const container = resolveContainer(c.env ?? {});
    const user = await container.auth.getCurrentUser(c.req.header('Authorization'));
    if (!user) {
      throw new UnauthorizedError();
    }
    return { container, user };
  }

  // Health endpoint for GitHub Actions 3-day Supabase Free keep-alive cron
  app.get('/health', async (c) => {
    const container = resolveContainer(c.env ?? {});
    const ok = await container.health.ping();
    return c.json({
      ok,
      adapter: container.mode,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/me', async (c) => {
    const { container, user } = await requireAuth(c);
    await container.workspaceService.syncAllowedUser(user.id, user.email);
    return c.json({ user, adapter: container.mode });
  });

  app.get('/workspaces', async (c) => {
    const { container, user } = await requireAuth(c);
    await container.workspaceService.syncAllowedUser(user.id, user.email);
    const workspaces = await container.workspaceService.listForUser(user.id);
    return c.json({ workspaces });
  });

  app.post('/workspaces', async (c) => {
    const { container, user } = await requireAuth(c);
    const body = await c.req.json();
    const workspace = await container.workspaceService.create(body, user.id);
    return c.json({ workspace }, 201);
  });

  app.get('/workspaces/:id/members', async (c) => {
    const { container, user } = await requireAuth(c);
    const members = await container.workspaceService.listMembers(c.req.param('id'), user.id);
    return c.json({ members });
  });

  app.get('/workspaces/:id/allowed-emails', async (c) => {
    const { container, user } = await requireAuth(c);
    const allowedEmails = await container.workspaceService.listAllowedEmails(
      c.req.param('id'),
      user.id
    );
    return c.json({ allowedEmails });
  });

  app.post('/workspaces/:id/allowed-emails', async (c) => {
    const { container, user } = await requireAuth(c);
    const body = await c.req.json();
    const allowedEmail = await container.workspaceService.addAllowedEmail(
      c.req.param('id'),
      body,
      user.id
    );
    return c.json({ allowedEmail }, 201);
  });

  app.delete('/workspaces/:id/allowed-emails/:email', async (c) => {
    const { container, user } = await requireAuth(c);
    await container.workspaceService.removeAllowedEmail(
      c.req.param('id'),
      decodeURIComponent(c.req.param('email')),
      user.id
    );
    return c.json({ ok: true });
  });

  app.get('/workspaces/:id/states', async (c) => {
    const { container, user } = await requireAuth(c);
    const states = await container.projectService.listWorkspaceStates(
      c.req.param('id'),
      user.id
    );
    return c.json({ states });
  });

  app.get('/workspaces/:id/issues', async (c) => {
    const { container, user } = await requireAuth(c);
    const updatedSince = c.req.query('updated_since');
    const issues = await container.issueService.listByWorkspace(
      c.req.param('id'),
      user.id,
      updatedSince
    );
    return c.json({
      issues,
      syncedAt: new Date().toISOString(),
    });
  });

  app.get('/workspaces/:id/projects', async (c) => {
    const { container, user } = await requireAuth(c);
    const projects = await container.projectService.listByWorkspace(c.req.param('id'), user.id);
    return c.json({ projects });
  });

  app.post('/workspaces/:id/projects', async (c) => {
    const { container, user } = await requireAuth(c);
    const body = await c.req.json();
    const result = await container.projectService.create(
      { ...body, workspace_id: c.req.param('id') },
      user.id
    );
    return c.json(result, 201);
  });

  app.get('/projects/:id', async (c) => {
    const { container, user } = await requireAuth(c);
    const result = await container.projectService.getProjectAndStates(c.req.param('id'), user.id);
    return c.json(result);
  });

  // Initial board load + reconnect delta catch-up (?updated_since=ISO)
  app.get('/projects/:id/issues', async (c) => {
    const { container, user } = await requireAuth(c);
    const updatedSince = c.req.query('updated_since');
    const issues = await container.issueService.listByProject(
      c.req.param('id'),
      user.id,
      updatedSince
    );
    return c.json({
      issues,
      syncedAt: new Date().toISOString(),
    });
  });

  // Atomic issue creation via create_issue_atomic -> 201 (seq_id, version: 1)
  app.post('/projects/:id/issues', async (c) => {
    const { container, user } = await requireAuth(c);
    const body = await c.req.json();
    const issue = await container.issueService.create(c.req.param('id'), body, user.id);
    return c.json({ issue }, 201);
  });

  // Optimistic locking update (requires expectedVersion -> 200 or 409 Conflict)
  app.patch('/issues/:id', async (c) => {
    const { container, user } = await requireAuth(c);
    const body = await c.req.json();
    const issue = await container.issueService.update(c.req.param('id'), body, user.id);
    return c.json({ issue });
  });

  app.delete('/issues/:id', async (c) => {
    const { container, user } = await requireAuth(c);
    await container.issueService.delete(c.req.param('id'), user.id);
    return c.json({ ok: true });
  });

  app.get('/issues/:id/comments', async (c) => {
    const { container, user } = await requireAuth(c);
    const comments = await container.issueService.listComments(c.req.param('id'), user.id);
    return c.json({ comments });
  });

  app.post('/issues/:id/comments', async (c) => {
    const { container, user } = await requireAuth(c);
    const body = await c.req.json();
    const comment = await container.issueService.addComment(c.req.param('id'), body, user.id);
    return c.json({ comment }, 201);
  });

  return app;
}

import {
  DEFAULT_WORKFLOW_STATES,
  generateInitialPositions,
  type AtomicCreateIssueParams,
  type AuthPort,
  type AuthUser,
  type CommentRepo,
  type CreateProjectInput,
  type CreateWorkspaceInput,
  type HealthPort,
  type Issue,
  type IssueComment,
  type IssueRepo,
  type Project,
  type ProjectRepo,
  type RealtimeEvent,
  type RealtimePort,
  type RealtimeSubscription,
  type Role,
  type State,
  type UpdateIssueInput,
  type Workspace,
  type WorkspaceMember,
  type WorkspaceRepo,
} from '@humanzee/core';

export const DEMO_USERS: Record<string, AuthUser & { role: Role }> = {
  dakshin: {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'dakshin@humanzee.dev',
    displayName: 'Dakshin',
    role: 'owner',
  },
  dots: {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'team@dots.app',
    displayName: 'Dots Eng',
    role: 'admin',
  },
  ops: {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'ops@humanzee.dev',
    displayName: 'Ops Lead',
    role: 'member',
  },
};

export interface DemoBundle {
  auth: AuthPort;
  workspaceRepo: WorkspaceRepo;
  projectRepo: ProjectRepo;
  issueRepo: IssueRepo;
  commentRepo: CommentRepo;
  realtime: RealtimePort;
  health: HealthPort;
}

export function createDemoBundle(): DemoBundle {
  const workspaces = new Map<string, Workspace>();
  const members = new Map<string, WorkspaceMember>();
  const projects = new Map<string, Project>();
  const statesByProject = new Map<string, State[]>();
  const issues = new Map<string, Issue>();
  const commentsByIssue = new Map<string, IssueComment[]>();
  const listeners = new Map<string, Set<(event: RealtimeEvent) => void>>();

  let seqUuid = 100;
  const nextUuid = () => {
    seqUuid += 1;
    return `aaaaaaaa-aaaa-4aaa-8aaa-${String(seqUuid).padStart(12, '0')}`;
  };

  // Seed Humanzee Labs & Dots workspace + 4 projects: DOTS, HDEV, OPS, LGL
  const wsId = '00000000-0000-4000-8000-000000000001';
  const now = new Date().toISOString();
  workspaces.set(wsId, {
    id: wsId,
    name: 'Humanzee Labs',
    slug: 'humanzee-labs',
    created_at: now,
  });

  for (const user of Object.values(DEMO_USERS)) {
    members.set(`${wsId}:${user.id}`, {
      workspace_id: wsId,
      user_id: user.id,
      role: user.role,
      email: user.email,
      display_name: user.displayName,
      created_at: now,
    });
  }

  const projectDefs = [
    { key: 'DOTS', name: 'Dots Core App' },
    { key: 'HDEV', name: 'Humanzee Platform' },
    { key: 'OPS', name: 'Operations & Infra' },
    { key: 'LGL', name: 'Legal & Compliance' },
  ];

  const seededProjectIds: Record<string, string> = {};
  const statePositions = generateInitialPositions(DEFAULT_WORKFLOW_STATES.length);

  for (const def of projectDefs) {
    const projectId = nextUuid();
    seededProjectIds[def.key] = projectId;
    projects.set(projectId, {
      id: projectId,
      workspace_id: wsId,
      key: def.key,
      name: def.name,
      issue_seq: 0,
      created_at: now,
    });

    const projectStates: State[] = DEFAULT_WORKFLOW_STATES.map((spec, idx) => ({
      id: nextUuid(),
      project_id: projectId,
      name: spec.name,
      category: spec.category,
      color: spec.color,
      position: statePositions[idx]!,
    }));
    statesByProject.set(projectId, projectStates);
  }

  const seedIssues = (
    projectKey: string,
    items: Array<{
      title: string;
      stateIndex: number;
      priority: Issue['priority'];
      assigneeKey?: keyof typeof DEMO_USERS;
      labels?: string[];
      git_branch?: string;
      pr_url?: string;
      due_date?: string;
      description_md: string;
    }>
  ) => {
    const projectId = seededProjectIds[projectKey]!;
    const proj = projects.get(projectId)!;
    const projStates = statesByProject.get(projectId)!;

    const counters = new Map<number, number>();
    for (const item of items) {
      const count = (counters.get(item.stateIndex) ?? 0) + 1;
      counters.set(item.stateIndex, count);
      const state = projStates[item.stateIndex]!;
      const posList = generateInitialPositions(count);
      proj.issue_seq += 1;
      const id = nextUuid();
      const created: Issue = {
        id,
        project_id: projectId,
        workspace_id: wsId,
        seq_id: proj.issue_seq,
        title: item.title,
        description_md: item.description_md,
        state_id: state.id,
        priority: item.priority,
        assignee_id: item.assigneeKey ? DEMO_USERS[item.assigneeKey].id : null,
        position: posList[count - 1]!,
        due_date: item.due_date ?? null,
        labels: item.labels ?? [],
        git_branch: item.git_branch ?? null,
        pr_url: item.pr_url ?? null,
        version: 1,
        created_by: DEMO_USERS.dakshin.id,
        created_at: now,
        updated_at: now,
      };
      issues.set(id, created);
    }
  };

  seedIssues('DOTS', [
    {
      title: 'Implement fractional-indexing Kanban drag & drop',
      stateIndex: 4,
      priority: 'high',
      assigneeKey: 'dakshin',
      labels: ['frontend', 'kanban'],
      git_branch: 'feat/dots-1-fractional-kanban',
      pr_url: 'https://github.com/humanzee-labs/humanzee-pm/pull/12',
      description_md:
        'Use `rocicorp/fractional-indexing` with `@dnd-kit/core` so card reorders are collision-free under concurrent edits.\n\n- Optimistic UI `<16ms`\n- `expectedVersion` sent on `PATCH`',
    },
    {
      title: 'Single-channel Supabase Realtime subscription per project',
      stateIndex: 2,
      priority: 'urgent',
      assigneeKey: 'dakshin',
      labels: ['realtime', 'supabase'],
      git_branch: 'feat/dots-2-realtime-channel',
      due_date: '2026-12-22',
      description_md:
        'Subscribe only to `project:<id>` and auto-unsubscribe when tab is hidden for more than 60s to stay well below the 200 concurrent connection cap.',
    },
    {
      title: 'Add 409 Conflict resolution banner on stale PATCH',
      stateIndex: 3,
      priority: 'high',
      assigneeKey: 'dots',
      labels: ['sync', 'ux'],
      description_md:
        'When `PATCH /api/issues/:id` returns `409 Conflict`, surface a non-destructive toast/banner and trigger delta sync (`?updated_since=`).',
    },
    {
      title: 'Sanitize Markdown rendering with rehype-sanitize',
      stateIndex: 1,
      priority: 'medium',
      assigneeKey: 'dots',
      labels: ['security', 'markdown'],
      description_md:
        'Ensure all issue descriptions and comments strip `<script>` and inline event handlers via `rehype-sanitize`.',
    },
    {
      title: 'v2: Cloudflare R2 binary attachment uploader',
      stateIndex: 0,
      priority: 'low',
      labels: ['v2', 'storage'],
      description_md:
        'Keep attachments out of Supabase 500 MB DB cap using Cloudflare R2 Free (10 GB, $0 egress).',
    },
  ]);

  seedIssues('HDEV', [
    {
      title: 'Extract Ports & Adapters into @humanzee/core',
      stateIndex: 4,
      priority: 'high',
      assigneeKey: 'dakshin',
      labels: ['architecture'],
      description_md:
        'Zero Supabase or Cloudflare imports inside `packages/core` so the app can migrate databases or hosts cleanly.',
    },
    {
      title: 'Configure Cloudflare Pages Functions Hono entrypoint',
      stateIndex: 2,
      priority: 'high',
      assigneeKey: 'dakshin',
      labels: ['infra', 'cloudflare'],
      git_branch: 'chore/hdev-cf-pages',
      description_md:
        'Route `/api/*` through `hono/cloudflare-pages` for 100k req/day free commercial hosting.',
    },
    {
      title: 'Write SQL RLS cross-workspace isolation tests',
      stateIndex: 1,
      priority: 'urgent',
      assigneeKey: 'ops',
      labels: ['security', 'postgres'],
      description_md:
        'Verify `(select auth.uid())` policies prevent cross-workspace reads and writes.',
    },
  ]);

  seedIssues('OPS', [
    {
      title: 'GitHub Actions 3-day /api/health keepalive cron',
      stateIndex: 4,
      priority: 'high',
      assigneeKey: 'ops',
      labels: ['ci', 'supabase'],
      description_md:
        'Prevent Supabase Free 7-day inactivity pause with `.github/workflows/keepalive.yml`.',
    },
    {
      title: 'Audit bundle size and Cloudflare Workers cold start',
      stateIndex: 1,
      priority: 'medium',
      assigneeKey: 'ops',
      labels: ['perf'],
      description_md: 'Verify Hono edge bundle stays compact with zero Node-only APIs.',
    },
  ]);

  seedIssues('LGL', [
    {
      title: 'Verify MIT / Apache-2.0 license compliance across dependencies',
      stateIndex: 3,
      priority: 'medium',
      assigneeKey: 'ops',
      labels: ['legal', 'oss'],
      description_md:
        'Confirm `kaneo`, `fractional-indexing`, `drizzle-orm`, `tiptap`, `dnd-kit`, and `tanstack` licenses.',
    },
  ]);

  const firstDotsIssue = [...issues.values()].find((i) => i.project_id === seededProjectIds.DOTS);
  if (firstDotsIssue) {
    const commentId = nextUuid();
    commentsByIssue.set(firstDotsIssue.id, [
      {
        id: commentId,
        issue_id: firstDotsIssue.id,
        author_id: DEMO_USERS.dots.id,
        author_name: DEMO_USERS.dots.displayName,
        body_md: 'Verified `fractional-indexing` ordering survives rapid column swaps without key collisions.',
        created_at: now,
      },
    ]);
  }

  const auth: AuthPort = {
    async getCurrentUser(authHeader) {
      if (!authHeader) return DEMO_USERS.dakshin;
      const token = authHeader.replace(/^Bearer\s+/i, '').trim().toLowerCase();
      if (token === 'demo-dots') return DEMO_USERS.dots;
      if (token === 'demo-ops') return DEMO_USERS.ops;
      if (token === 'anonymous') return null;
      return DEMO_USERS.dakshin;
    },
  };

  const workspaceRepo: WorkspaceRepo = {
    async listForUser(userId) {
      const wsIds = new Set(
        [...members.values()]
          .filter((m) => m.user_id === userId)
          .map((m) => m.workspace_id)
      );
      return [...workspaces.values()].filter((w) => wsIds.has(w.id));
    },
    async getById(id) {
      return workspaces.get(id) ?? null;
    },
    async getMemberRole(wsId, userId) {
      return members.get(`${wsId}:${userId}`)?.role ?? null;
    },
    async listMembers(wsId) {
      return [...members.values()].filter((m) => m.workspace_id === wsId);
    },
    async createWithOwner(input: CreateWorkspaceInput, ownerId: string) {
      const id = nextUuid();
      const createdAt = new Date().toISOString();
      const ws: Workspace = { id, name: input.name, slug: input.slug, created_at: createdAt };
      workspaces.set(id, ws);
      const user = Object.values(DEMO_USERS).find((u) => u.id === ownerId);
      members.set(`${id}:${ownerId}`, {
        workspace_id: id,
        user_id: ownerId,
        role: 'owner',
        email: user?.email,
        display_name: user?.displayName,
        created_at: createdAt,
      });
      return ws;
    },
  };

  const projectRepo: ProjectRepo = {
    async listByWorkspace(wsId) {
      return [...projects.values()].filter((p) => p.workspace_id === wsId);
    },
    async getById(projectId) {
      return projects.get(projectId) ?? null;
    },
    async createWithStates(input: CreateProjectInput, stateSpecs) {
      const id = nextUuid();
      const project: Project = {
        id,
        workspace_id: input.workspace_id,
        key: input.key,
        name: input.name,
        issue_seq: 0,
        created_at: new Date().toISOString(),
      };
      projects.set(id, project);
      const createdStates: State[] = stateSpecs.map((s) => ({
        id: nextUuid(),
        project_id: id,
        ...s,
      }));
      statesByProject.set(id, createdStates);
      return { project, states: createdStates };
    },
    async listStates(projectId) {
      return (statesByProject.get(projectId) ?? []).slice().sort((a, b) =>
        a.position < b.position ? -1 : 1
      );
    },
    async listStatesByWorkspace(wsId) {
      const wsProjIds = new Set(
        [...projects.values()].filter((p) => p.workspace_id === wsId).map((p) => p.id)
      );
      return [...statesByProject.entries()]
        .filter(([pid]) => wsProjIds.has(pid))
        .flatMap(([, list]) => list)
        .sort((a, b) => (a.position < b.position ? -1 : 1));
    },
  };

  const issueRepo: IssueRepo = {
    async listByProject(projectId, updatedSince) {
      return [...issues.values()]
        .filter((i) => {
          if (i.project_id !== projectId) return false;
          if (updatedSince && i.updated_at <= updatedSince) return false;
          return true;
        })
        .map((i) => ({ ...i, comment_count: commentsByIssue.get(i.id)?.length ?? 0 }))
        .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.seq_id - b.seq_id));
    },
    async listByWorkspace(wsId, updatedSince) {
      return [...issues.values()]
        .filter((i) => {
          if (i.workspace_id !== wsId) return false;
          if (updatedSince && i.updated_at <= updatedSince) return false;
          return true;
        })
        .map((i) => ({ ...i, comment_count: commentsByIssue.get(i.id)?.length ?? 0 }))
        .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.seq_id - b.seq_id));
    },
    async getById(issueId) {
      return issues.get(issueId) ?? null;
    },
    async getLastPositionInState(projectId, stateId) {
      const col = [...issues.values()]
        .filter((i) => i.project_id === projectId && i.state_id === stateId)
        .sort((a, b) => (a.position < b.position ? -1 : 1));
      return col.at(-1)?.position ?? null;
    },
    async createAtomic(params: AtomicCreateIssueParams) {
      const proj = projects.get(params.project_id);
      if (!proj) throw new Error('Project not found');
      proj.issue_seq += 1;
      const timestamp = new Date().toISOString();
      const issue: Issue = {
        id: nextUuid(),
        project_id: params.project_id,
        workspace_id: proj.workspace_id,
        seq_id: proj.issue_seq,
        title: params.title,
        description_md: params.description_md ?? '',
        state_id: params.state_id,
        priority: params.priority ?? 'none',
        assignee_id: params.assignee_id ?? null,
        position: params.position,
        due_date: params.due_date ?? null,
        labels: params.labels ?? [],
        git_branch: params.git_branch ?? null,
        pr_url: params.pr_url ?? null,
        version: 1,
        created_by: params.created_by,
        created_at: timestamp,
        updated_at: timestamp,
      };
      issues.set(issue.id, issue);
      return issue;
    },
    async updateOptimistic(issueId: string, input: UpdateIssueInput) {
      const existing = issues.get(issueId);
      if (!existing || existing.version !== input.expectedVersion) {
        return null;
      }
      const { expectedVersion: _, ...patch } = input;
      const updated: Issue = {
        ...existing,
        ...patch,
        version: existing.version + 1,
        updated_at: new Date().toISOString(),
      };
      issues.set(issueId, updated);
      return updated;
    },
    async delete(issueId: string) {
      return issues.delete(issueId);
    },
  };

  const commentRepo: CommentRepo = {
    async listByIssue(issueId) {
      return commentsByIssue.get(issueId) ?? [];
    },
    async create(issueId, authorId, bodyMd) {
      const user = Object.values(DEMO_USERS).find((u) => u.id === authorId);
      const comment: IssueComment = {
        id: nextUuid(),
        issue_id: issueId,
        author_id: authorId,
        author_name: user?.displayName ?? 'Member',
        body_md: bodyMd,
        created_at: new Date().toISOString(),
      };
      const existing = commentsByIssue.get(issueId) ?? [];
      existing.push(comment);
      commentsByIssue.set(issueId, existing);
      return comment;
    },
  };

  const realtime: RealtimePort = {
    subscribeProject(projectId, onEvent): RealtimeSubscription {
      const set = listeners.get(projectId) ?? new Set();
      set.add(onEvent);
      listeners.set(projectId, set);
      return {
        unsubscribe() {
          set.delete(onEvent);
        },
      };
    },
    publishProjectEvent(event) {
      const set = listeners.get(event.projectId);
      if (!set) return;
      for (const cb of set) {
        cb(event);
      }
    },
  };

  const health: HealthPort = {
    async ping() {
      return true;
    },
  };

  return {
    auth,
    workspaceRepo,
    projectRepo,
    issueRepo,
    commentRepo,
    realtime,
    health,
  };
}

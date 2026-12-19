import { describe, expect, it } from 'vitest';
import {
  ConflictError,
  ForbiddenError,
  IssueService,
  ProjectService,
  ValidationError,
  WorkspaceService,
  computePositionBetween,
  formatIssueKey,
  generateInitialPositions,
  type AtomicCreateIssueParams,
  type CommentRepo,
  type CreateProjectInput,
  type CreateWorkspaceInput,
  type Issue,
  type IssueComment,
  type IssueRepo,
  type Project,
  type ProjectRepo,
  type Role,
  type State,
  type UpdateIssueInput,
  type Workspace,
  type WorkspaceMember,
  type WorkspaceRepo,
} from '../index.js';

function makeInMemoryRepos() {
  const workspaces = new Map<string, Workspace>();
  const memberships = new Map<string, Role>();
  const projects = new Map<string, Project>();
  const states = new Map<string, State[]>();
  const issues = new Map<string, Issue>();
  const comments = new Map<string, IssueComment[]>();

  let idCounter = 1;
  const uuid = () => `00000000-0000-4000-8000-${String(idCounter++).padStart(12, '0')}`;

  const workspaceRepo: WorkspaceRepo = {
    async listForUser(userId) {
      return [...workspaces.values()].filter((w) =>
        memberships.has(`${w.id}:${userId}`)
      );
    },
    async getById(id) {
      return workspaces.get(id) ?? null;
    },
    async getMemberRole(wsId, userId) {
      return memberships.get(`${wsId}:${userId}`) ?? null;
    },
    async listMembers(wsId) {
      const result: WorkspaceMember[] = [];
      for (const [k, role] of memberships.entries()) {
        const [wId, uId] = k.split(':');
        if (wId === wsId) {
          result.push({
            workspace_id: wId,
            user_id: uId,
            role,
            created_at: new Date().toISOString(),
          });
        }
      }
      return result;
    },
    async createWithOwner(input: CreateWorkspaceInput, ownerId: string) {
      const ws: Workspace = {
        id: uuid(),
        name: input.name,
        slug: input.slug,
        created_at: new Date().toISOString(),
      };
      workspaces.set(ws.id, ws);
      memberships.set(`${ws.id}:${ownerId}`, 'owner');
      return ws;
    },
  };

  const projectRepo: ProjectRepo = {
    async listByWorkspace(wsId) {
      return [...projects.values()].filter((p) => p.workspace_id === wsId);
    },
    async getById(id) {
      return projects.get(id) ?? null;
    },
    async createWithStates(input: CreateProjectInput, stateSpecs) {
      const project: Project = {
        id: uuid(),
        workspace_id: input.workspace_id,
        key: input.key,
        name: input.name,
        issue_seq: 0,
        created_at: new Date().toISOString(),
      };
      projects.set(project.id, project);
      const createdStates: State[] = stateSpecs.map((s) => ({
        id: uuid(),
        project_id: project.id,
        ...s,
      }));
      states.set(project.id, createdStates);
      return { project, states: createdStates };
    },
    async listStates(projectId) {
      return states.get(projectId) ?? [];
    },
    async listStatesByWorkspace(wsId) {
      const wsProjectIds = new Set(
        [...projects.values()].filter((p) => p.workspace_id === wsId).map((p) => p.id)
      );
      return [...states.entries()]
        .filter(([pid]) => wsProjectIds.has(pid))
        .flatMap(([, list]) => list);
    },
  };

  const issueRepo: IssueRepo = {
    async listByProject(projectId, updatedSince) {
      return [...issues.values()].filter((i) => {
        if (i.project_id !== projectId) return false;
        if (updatedSince && i.updated_at < updatedSince) return false;
        return true;
      });
    },
    async listByWorkspace(wsId, updatedSince) {
      return [...issues.values()].filter((i) => {
        if (i.workspace_id !== wsId) return false;
        if (updatedSince && i.updated_at < updatedSince) return false;
        return true;
      });
    },
    async getById(id) {
      return issues.get(id) ?? null;
    },
    async getLastPositionInState(projectId, stateId) {
      const matching = [...issues.values()]
        .filter((i) => i.project_id === projectId && i.state_id === stateId)
        .sort((a, b) => (a.position < b.position ? -1 : 1));
      return matching.at(-1)?.position ?? null;
    },
    async createAtomic(params: AtomicCreateIssueParams) {
      const proj = projects.get(params.project_id)!;
      proj.issue_seq += 1;
      const now = new Date().toISOString();
      const issue: Issue = {
        id: uuid(),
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
        created_at: now,
        updated_at: now,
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
  };

  const commentRepo: CommentRepo = {
    async listByIssue(issueId) {
      return comments.get(issueId) ?? [];
    },
    async create(issueId, authorId, bodyMd) {
      const c: IssueComment = {
        id: uuid(),
        issue_id: issueId,
        author_id: authorId,
        body_md: bodyMd,
        created_at: new Date().toISOString(),
      };
      const existing = comments.get(issueId) ?? [];
      existing.push(c);
      comments.set(issueId, existing);
      return c;
    },
  };

  return { workspaceRepo, projectRepo, issueRepo, commentRepo };
}

describe('Humanzee PM Core', () => {
  it('generates monotonic fractional-indexing keys and inserts cleanly between cards', () => {
    const initial = generateInitialPositions(3);
    expect(initial).toHaveLength(3);
    expect(initial[0]! < initial[1]!).toBe(true);
    expect(initial[1]! < initial[2]!).toBe(true);

    const mid = computePositionBetween(initial[0], initial[1]);
    expect(initial[0]! < mid && mid < initial[1]!).toBe(true);
  });

  it('creates projects with 5 default workflow states and atomic issue keys', async () => {
    const { workspaceRepo, projectRepo, issueRepo, commentRepo } = makeInMemoryRepos();
    const userId = '11111111-1111-4111-8111-111111111111';
    const ws = await workspaceRepo.createWithOwner(
      { name: 'Humanzee Labs', slug: 'humanzee-labs' },
      userId
    );

    const projectSvc = new ProjectService(projectRepo, workspaceRepo);
    const { project, states } = await projectSvc.create(
      { workspace_id: ws.id, key: 'dots', name: 'Dots App' },
      userId
    );

    expect(project.key).toBe('DOTS');
    expect(states.map((s) => s.name)).toEqual([
      'Backlog',
      'Todo',
      'In Progress',
      'In Review',
      'Done',
    ]);

    const issueSvc = new IssueService(issueRepo, projectRepo, workspaceRepo, commentRepo);
    const i1 = await issueSvc.create(project.id, { title: 'First task' }, userId);
    const i2 = await issueSvc.create(project.id, { title: 'Second task' }, userId);

    expect(formatIssueKey(project.key, i1.seq_id)).toBe('DOTS-1');
    expect(formatIssueKey(project.key, i2.seq_id)).toBe('DOTS-2');
    expect(i1.version).toBe(1);
    expect(i1.position < i2.position).toBe(true);
  });

  it('enforces optimistic locking (409 ConflictError) on stale expectedVersion', async () => {
    const { workspaceRepo, projectRepo, issueRepo, commentRepo } = makeInMemoryRepos();
    const userId = '11111111-1111-4111-8111-111111111111';
    const ws = await workspaceRepo.createWithOwner(
      { name: 'Humanzee Labs', slug: 'humanzee-labs' },
      userId
    );

    const projectSvc = new ProjectService(projectRepo, workspaceRepo);
    const { project } = await projectSvc.create(
      { workspace_id: ws.id, key: 'HDEV', name: 'Humanzee Dev' },
      userId
    );

    const issueSvc = new IssueService(issueRepo, projectRepo, workspaceRepo, commentRepo);
    const created = await issueSvc.create(project.id, { title: 'Race condition check' }, userId);

    const updated = await issueSvc.update(
      created.id,
      { expectedVersion: 1, title: 'Updated once' },
      userId
    );
    expect(updated.version).toBe(2);

    await expect(
      issueSvc.update(created.id, { expectedVersion: 1, title: 'Stale write' }, userId)
    ).rejects.toThrow(ConflictError);
  });

  it('enforces exec vs member permissions for OPS/LGL and cross-member to-dos', async () => {
    const { workspaceRepo, projectRepo, issueRepo, commentRepo } = makeInMemoryRepos();
    const execId = '11111111-1111-4111-8111-111111111111';
    const memberAId = '22222222-2222-4222-8222-222222222222';
    const memberBId = '33333333-3333-4333-8333-333333333333';
    const ws = await workspaceRepo.createWithOwner(
      { name: 'Humanzee Labs', slug: 'humanzee-labs' },
      execId
    );
    // Add memberA and memberB via test monkey-patch on getMemberRole/listMembers
    const origGetRole = workspaceRepo.getMemberRole.bind(workspaceRepo);
    const origListMembers = workspaceRepo.listMembers.bind(workspaceRepo);
    workspaceRepo.getMemberRole = async (wId, uId) => {
      if (wId === ws.id && (uId === memberAId || uId === memberBId)) return 'member';
      return origGetRole(wId, uId);
    };
    workspaceRepo.listMembers = async (wId) => {
      const base = await origListMembers(wId);
      return [
        ...base.map((m) => ({ ...m, email: 'exec@humanzee.test', display_name: 'Exec' })),
        {
          workspace_id: wId,
          user_id: memberAId,
          role: 'member',
          email: 'a@humanzee.test',
          display_name: 'Member A',
          created_at: '',
        },
        {
          workspace_id: wId,
          user_id: memberBId,
          role: 'member',
          email: 'b@humanzee.test',
          display_name: 'Member B',
          created_at: '',
        },
      ];
    };

    const wsSvc = new WorkspaceService(workspaceRepo);
    const visibleForMemberA = await wsSvc.listMembers(ws.id, memberAId);
    expect(visibleForMemberA.find((m) => m.user_id === execId)?.display_name).toBe('Exec');
    expect(visibleForMemberA.find((m) => m.user_id === execId)?.email).toBeUndefined();
    expect(visibleForMemberA.find((m) => m.user_id === memberAId)?.email).toBe('a@humanzee.test');

    const projectSvc = new ProjectService(projectRepo, workspaceRepo);
    const { project: dots } = await projectSvc.create(
      { workspace_id: ws.id, key: 'DOTS', name: 'Dots Core App' },
      execId
    );
    const { project: ops } = await projectSvc.create(
      { workspace_id: ws.id, key: 'OPS', name: 'Operations & Infra' },
      execId
    );
    const { project: lgl } = await projectSvc.create(
      { workspace_id: ws.id, key: 'LGL', name: 'Legal & Compliance' },
      execId
    );

    // Members do not see OPS or LGL
    const memberProjects = await projectSvc.listByWorkspace(ws.id, memberAId);
    expect(memberProjects.map((p) => p.key)).toEqual(['DOTS']);

    const issueSvc = new IssueService(issueRepo, projectRepo, workspaceRepo, commentRepo);
    const opsIssue = await issueSvc.create(ops.id, { title: 'OPS Secret' }, execId);
    await issueSvc.create(lgl.id, { title: 'LGL Secret' }, execId);
    const dotsForB = await issueSvc.create(
      dots.id,
      { title: 'Task for B', assignee_id: memberBId },
      execId
    );

    // Master board for memberA omits OPS/LGL issues
    const masterForA = await issueSvc.listByWorkspace(ws.id, memberAId);
    expect(masterForA.map((i) => i.title)).toEqual(['Task for B']);

    // MemberA cannot view OPS or edit MemberB's assigned task
    await expect(issueSvc.listByProject(ops.id, memberAId)).rejects.toThrow(ForbiddenError);
    await expect(
      issueSvc.update(opsIssue.id, { expectedVersion: 1, title: 'Hack' }, memberAId)
    ).rejects.toThrow(ForbiddenError);
    await expect(
      issueSvc.update(dotsForB.id, { expectedVersion: 1, title: 'Hack B' }, memberAId)
    ).rejects.toThrow(ForbiddenError);

    // Exec CAN edit MemberB's assigned task
    const editedByExec = await issueSvc.update(
      dotsForB.id,
      { expectedVersion: 1, title: 'Updated by Exec' },
      execId
    );
    expect(editedByExec.title).toBe('Updated by Exec');
  });

  it('rejects non-members and invalid project keys', async () => {
    const { workspaceRepo, projectRepo, issueRepo, commentRepo } = makeInMemoryRepos();
    const ownerId = '11111111-1111-4111-8111-111111111111';
    const outsiderId = '22222222-2222-4222-8222-222222222222';
    const ws = await workspaceRepo.createWithOwner(
      { name: 'Dots', slug: 'dots' },
      ownerId
    );

    const projectSvc = new ProjectService(projectRepo, workspaceRepo);
    await expect(
      projectSvc.create({ workspace_id: ws.id, key: 'x', name: 'Too Short' }, ownerId)
    ).rejects.toThrow(ValidationError);

    const { project } = await projectSvc.create(
      { workspace_id: ws.id, key: 'OPS', name: 'Operations' },
      ownerId
    );

    const issueSvc = new IssueService(issueRepo, projectRepo, workspaceRepo, commentRepo);
    await expect(issueSvc.listByProject(project.id, outsiderId)).rejects.toThrow(
      ForbiddenError
    );
  });
});

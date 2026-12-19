import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../domain/errors.js';
import {
  CreateCommentInputSchema,
  CreateIssueInputSchema,
  UpdateIssueInputSchema,
  type Issue,
  type IssueComment,
} from '../domain/schemas.js';
import {
  canAccessProject,
  canEditIssueForAssignee,
  canEditWorkspaceContent,
  isExecRole,
} from '../ports/auth.js';
import type { RealtimePort } from '../ports/realtime.js';
import type {
  CommentRepo,
  IssueRepo,
  ProjectRepo,
  WorkspaceRepo,
} from '../ports/repositories.js';
import { normalizeMarkdownInput } from '../utils/formatting.js';
import { computePositionBetween } from '../utils/ordering.js';

export class IssueService {
  constructor(
    private readonly issueRepo: IssueRepo,
    private readonly projectRepo: ProjectRepo,
    private readonly workspaceRepo: WorkspaceRepo,
    private readonly commentRepo: CommentRepo,
    private readonly realtime?: RealtimePort
  ) {}

  async listByProject(
    projectId: string,
    userId: string,
    updatedSince?: string
  ): Promise<Issue[]> {
    const project = await this.projectRepo.getById(projectId);
    if (!project) {
      throw new NotFoundError('Project not found');
    }
    const role = await this.workspaceRepo.getMemberRole(project.workspace_id, userId);
    if (!role) {
      throw new ForbiddenError('Not a member of this workspace');
    }
    if (!canAccessProject(role, project.key)) {
      throw new ForbiddenError('You do not have access to this project');
    }
    if (updatedSince && Number.isNaN(Date.parse(updatedSince))) {
      throw new ValidationError('Invalid updated_since timestamp');
    }
    return this.issueRepo.listByProject(projectId, updatedSince);
  }

  async listByWorkspace(
    workspaceId: string,
    userId: string,
    updatedSince?: string
  ): Promise<Issue[]> {
    const role = await this.workspaceRepo.getMemberRole(workspaceId, userId);
    if (!role) {
      throw new ForbiddenError('Not a member of this workspace');
    }
    if (updatedSince && Number.isNaN(Date.parse(updatedSince))) {
      throw new ValidationError('Invalid updated_since timestamp');
    }
    const [projects, issues] = await Promise.all([
      this.projectRepo.listByWorkspace(workspaceId),
      this.issueRepo.listByWorkspace(workspaceId, updatedSince),
    ]);
    const allowedProjectIds = new Set(
      projects.filter((p) => canAccessProject(role, p.key)).map((p) => p.id)
    );
    return issues.filter((i) => allowedProjectIds.has(i.project_id));
  }

  async create(projectId: string, rawInput: unknown, userId: string): Promise<Issue> {
    const parsed = CreateIssueInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Invalid issue payload', parsed.error.flatten());
    }

    const project = await this.projectRepo.getById(projectId);
    if (!project) {
      throw new NotFoundError('Project not found');
    }
    const role = await this.workspaceRepo.getMemberRole(project.workspace_id, userId);
    if (!role || !canEditWorkspaceContent(role)) {
      throw new ForbiddenError('Insufficient permissions to create issues');
    }
    if (!canAccessProject(role, project.key)) {
      throw new ForbiddenError('You do not have access to this project');
    }
    if (!isExecRole(role) && parsed.data.assignee_id && parsed.data.assignee_id !== userId) {
      throw new ForbiddenError('Only execs can assign tasks to other team members');
    }

    const states = await this.projectRepo.listStates(projectId);
    if (states.length === 0) {
      throw new ValidationError('Project has no workflow states configured');
    }

    let targetStateId = parsed.data.state_id;
    if (targetStateId) {
      const validState = states.some((s) => s.id === targetStateId);
      if (!validState) {
        throw new ValidationError('Invalid state_id for this project');
      }
    } else {
      const defaultState = states.find((s) => s.category === 'backlog') ?? states[0]!;
      targetStateId = defaultState.id;
    }

    let position = parsed.data.position;
    if (!position) {
      const lastPos = await this.issueRepo.getLastPositionInState(projectId, targetStateId);
      position = computePositionBetween(lastPos, null);
    }

    const created = await this.issueRepo.createAtomic({
      ...parsed.data,
      description_md: normalizeMarkdownInput(parsed.data.description_md),
      project_id: projectId,
      state_id: targetStateId,
      position,
      created_by: userId,
    });

    await this.realtime?.publishProjectEvent?.({
      type: 'issue.created',
      projectId,
      issue: created,
    });

    return created;
  }

  async update(issueId: string, rawInput: unknown, userId: string): Promise<Issue> {
    const parsed = UpdateIssueInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Invalid issue update payload', parsed.error.flatten());
    }

    const existing = await this.issueRepo.getById(issueId);
    if (!existing) {
      throw new NotFoundError('Issue not found');
    }

    const role = await this.workspaceRepo.getMemberRole(existing.workspace_id, userId);
    if (!role || !canEditWorkspaceContent(role)) {
      throw new ForbiddenError('Insufficient permissions to update issues');
    }

    const project = await this.projectRepo.getById(existing.project_id);
    if (!project || !canAccessProject(role, project.key)) {
      throw new ForbiddenError('You do not have access to this project');
    }

    if (!canEditIssueForAssignee(role, existing.assignee_id, userId)) {
      throw new ForbiddenError('Only execs can edit another member’s to-do task');
    }

    if (
      !isExecRole(role) &&
      parsed.data.assignee_id !== undefined &&
      parsed.data.assignee_id !== null &&
      parsed.data.assignee_id !== userId
    ) {
      throw new ForbiddenError('Only execs can assign tasks to other team members');
    }

    if (parsed.data.state_id && parsed.data.state_id !== existing.state_id) {
      const states = await this.projectRepo.listStates(existing.project_id);
      if (!states.some((s) => s.id === parsed.data.state_id)) {
        throw new ValidationError('Target state_id does not belong to this project');
      }
    }

    const payload = {
      ...parsed.data,
      ...(parsed.data.description_md !== undefined
        ? { description_md: normalizeMarkdownInput(parsed.data.description_md) }
        : {}),
    };

    const updated = await this.issueRepo.updateOptimistic(issueId, payload);
    if (!updated) {
      const latest = await this.issueRepo.getById(issueId);
      throw new ConflictError(
        `Version conflict on issue ${issueId}: expected version ${parsed.data.expectedVersion}, found ${latest?.version ?? 'unknown'}`,
        latest?.version,
        latest ?? undefined
      );
    }

    await this.realtime?.publishProjectEvent?.({
      type: 'issue.updated',
      projectId: updated.project_id,
      issue: updated,
    });

    return updated;
  }

  async delete(issueId: string, userId: string): Promise<void> {
    const existing = await this.issueRepo.getById(issueId);
    if (!existing) {
      throw new NotFoundError('Issue not found');
    }
    const role = await this.workspaceRepo.getMemberRole(existing.workspace_id, userId);
    if (!role || !isExecRole(role)) {
      throw new ForbiddenError('Only execs can delete tasks');
    }
    if (!this.issueRepo.delete) {
      throw new Error('Delete is not supported by this adapter');
    }
    await this.issueRepo.delete(issueId);
  }

  async listComments(issueId: string, userId: string): Promise<IssueComment[]> {
    const issue = await this.issueRepo.getById(issueId);
    if (!issue) {
      throw new NotFoundError('Issue not found');
    }
    const role = await this.workspaceRepo.getMemberRole(issue.workspace_id, userId);
    if (!role) {
      throw new ForbiddenError('Not a member of this workspace');
    }
    const project = await this.projectRepo.getById(issue.project_id);
    if (!project || !canAccessProject(role, project.key)) {
      throw new ForbiddenError('You do not have access to this project');
    }
    return this.commentRepo.listByIssue(issueId);
  }

  async addComment(issueId: string, rawInput: unknown, userId: string): Promise<IssueComment> {
    const parsed = CreateCommentInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Invalid comment payload', parsed.error.flatten());
    }

    const issue = await this.issueRepo.getById(issueId);
    if (!issue) {
      throw new NotFoundError('Issue not found');
    }
    const role = await this.workspaceRepo.getMemberRole(issue.workspace_id, userId);
    if (!role || !canEditWorkspaceContent(role)) {
      throw new ForbiddenError('Insufficient permissions to comment');
    }
    const project = await this.projectRepo.getById(issue.project_id);
    if (!project || !canAccessProject(role, project.key)) {
      throw new ForbiddenError('You do not have access to this project');
    }

    const comment = await this.commentRepo.create(
      issueId,
      userId,
      normalizeMarkdownInput(parsed.data.body_md)
    );

    await this.realtime?.publishProjectEvent?.({
      type: 'comment.created',
      projectId: issue.project_id,
      issueId,
      comment,
    });

    return comment;
  }
}

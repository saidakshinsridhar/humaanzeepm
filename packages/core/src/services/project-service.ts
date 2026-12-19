import { ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';
import {
  CreateProjectInputSchema,
  DEFAULT_WORKFLOW_STATES,
  type Project,
  type State,
} from '../domain/schemas.js';
import { canAccessProject, canManageWorkspace } from '../ports/auth.js';
import type { ProjectRepo, WorkspaceRepo } from '../ports/repositories.js';
import { generateInitialPositions } from '../utils/ordering.js';

export class ProjectService {
  constructor(
    private readonly projectRepo: ProjectRepo,
    private readonly workspaceRepo: WorkspaceRepo
  ) {}

  async listByWorkspace(workspaceId: string, userId: string): Promise<Project[]> {
    const role = await this.workspaceRepo.getMemberRole(workspaceId, userId);
    if (!role) {
      throw new ForbiddenError('Not a member of this workspace');
    }
    const projects = await this.projectRepo.listByWorkspace(workspaceId);
    return projects.filter((p) => canAccessProject(role, p.key));
  }

  async getProjectAndStates(
    projectId: string,
    userId: string
  ): Promise<{ project: Project; states: State[] }> {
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
    const states = await this.projectRepo.listStates(projectId);
    return { project, states };
  }

  async listWorkspaceStates(workspaceId: string, userId: string): Promise<State[]> {
    const role = await this.workspaceRepo.getMemberRole(workspaceId, userId);
    if (!role) {
      throw new ForbiddenError('Not a member of this workspace');
    }
    const [projects, states] = await Promise.all([
      this.projectRepo.listByWorkspace(workspaceId),
      this.projectRepo.listStatesByWorkspace(workspaceId),
    ]);
    const allowedProjectIds = new Set(
      projects.filter((p) => canAccessProject(role, p.key)).map((p) => p.id)
    );
    return states.filter((s) => allowedProjectIds.has(s.project_id));
  }

  async create(
    rawInput: unknown,
    userId: string
  ): Promise<{ project: Project; states: State[] }> {
    const parsed = CreateProjectInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Invalid project payload', parsed.error.flatten());
    }

    const role = await this.workspaceRepo.getMemberRole(parsed.data.workspace_id, userId);
    if (!role || !canManageWorkspace(role)) {
      throw new ForbiddenError('Only workspace owners or admins can create projects');
    }

    const positions = generateInitialPositions(DEFAULT_WORKFLOW_STATES.length);
    const states = DEFAULT_WORKFLOW_STATES.map((spec, idx) => ({
      name: spec.name,
      category: spec.category,
      color: spec.color,
      position: positions[idx]!,
    }));

    return this.projectRepo.createWithStates(parsed.data, states);
  }
}

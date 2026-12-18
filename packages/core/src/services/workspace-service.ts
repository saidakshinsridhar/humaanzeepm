import { ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';
import {
  CreateWorkspaceInputSchema,
  type Workspace,
  type WorkspaceMember,
} from '../domain/schemas.js';
import type { WorkspaceRepo } from '../ports/repositories.js';

export class WorkspaceService {
  constructor(private readonly workspaceRepo: WorkspaceRepo) {}

  async listForUser(userId: string): Promise<Workspace[]> {
    return this.workspaceRepo.listForUser(userId);
  }

  async create(rawInput: unknown, userId: string): Promise<Workspace> {
    const parsed = CreateWorkspaceInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Invalid workspace payload', parsed.error.flatten());
    }
    return this.workspaceRepo.createWithOwner(parsed.data, userId);
  }

  async requireMembership(workspaceId: string, userId: string): Promise<void> {
    const workspace = await this.workspaceRepo.getById(workspaceId);
    if (!workspace) {
      throw new NotFoundError('Workspace not found');
    }
    const role = await this.workspaceRepo.getMemberRole(workspaceId, userId);
    if (!role) {
      throw new ForbiddenError('Not a member of this workspace');
    }
  }

  async listMembers(workspaceId: string, userId: string): Promise<WorkspaceMember[]> {
    await this.requireMembership(workspaceId, userId);
    return this.workspaceRepo.listMembers(workspaceId);
  }
}

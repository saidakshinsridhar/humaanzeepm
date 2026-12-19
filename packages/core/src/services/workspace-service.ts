import { ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';
import {
  AddAllowedEmailInputSchema,
  CreateWorkspaceInputSchema,
  type AllowedEmail,
  type Workspace,
  type WorkspaceMember,
} from '../domain/schemas.js';
import { canManageWorkspace, isExecRole } from '../ports/auth.js';
import type { WorkspaceRepo } from '../ports/repositories.js';

export class WorkspaceService {
  constructor(private readonly workspaceRepo: WorkspaceRepo) {}

  async syncAllowedUser(userId: string, email: string): Promise<void> {
    if (email && this.workspaceRepo.ensureAllowedEmailMembership) {
      await this.workspaceRepo.ensureAllowedEmailMembership(userId, email);
    }
    if (this.workspaceRepo.isUserAuthorized) {
      const allowed = await this.workspaceRepo.isUserAuthorized(userId, email);
      if (!allowed) {
        throw new ForbiddenError(
          'Your email is not authorized for Humanzee PM. Ask an exec to add your email.'
        );
      }
    }
  }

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

  async requireAdmin(workspaceId: string, userId: string): Promise<void> {
    const workspace = await this.workspaceRepo.getById(workspaceId);
    if (!workspace) {
      throw new NotFoundError('Workspace not found');
    }
    const role = await this.workspaceRepo.getMemberRole(workspaceId, userId);
    if (!role || !canManageWorkspace(role)) {
      throw new ForbiddenError('Only workspace owners or admins can manage access');
    }
  }

  async listMembers(workspaceId: string, userId: string): Promise<WorkspaceMember[]> {
    const workspace = await this.workspaceRepo.getById(workspaceId);
    if (!workspace) {
      throw new NotFoundError('Workspace not found');
    }
    const role = await this.workspaceRepo.getMemberRole(workspaceId, userId);
    if (!role) {
      throw new ForbiddenError('Not a member of this workspace');
    }
    const members = await this.workspaceRepo.listMembers(workspaceId);
    // Execs receive full member details; non-exec members get teammate display names
    // (with peer emails redacted) so Master Board cards always show assignee names.
    return isExecRole(role)
      ? members
      : members.map((m) => (m.user_id === userId ? m : { ...m, email: undefined }));
  }

  async listAllowedEmails(workspaceId: string, userId: string): Promise<AllowedEmail[]> {
    await this.requireAdmin(workspaceId, userId);
    return this.workspaceRepo.listAllowedEmails?.(workspaceId) ?? [];
  }

  async addAllowedEmail(
    workspaceId: string,
    rawInput: unknown,
    userId: string
  ): Promise<AllowedEmail> {
    await this.requireAdmin(workspaceId, userId);
    const parsed = AddAllowedEmailInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Invalid email payload', parsed.error.flatten());
    }
    if (!this.workspaceRepo.addAllowedEmail) {
      throw new Error('Allowed email management is not supported by this adapter');
    }
    return this.workspaceRepo.addAllowedEmail(
      workspaceId,
      parsed.data.email,
      parsed.data.role,
      parsed.data.display_name
    );
  }

  async removeAllowedEmail(
    workspaceId: string,
    email: string,
    userId: string
  ): Promise<void> {
    await this.requireAdmin(workspaceId, userId);
    await this.workspaceRepo.removeAllowedEmail?.(workspaceId, email.toLowerCase());
  }
}

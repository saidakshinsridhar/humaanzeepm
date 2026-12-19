import type { Role } from '../domain/schemas.js';

export interface AuthUser {
  id: string;
  email: string;
  displayName?: string;
}

export interface AuthPort {
  /**
   * Resolves the authenticated user from a request's Authorization header or session token.
   * Returns null if unauthenticated.
   */
  getCurrentUser(authHeader: string | undefined | null): Promise<AuthUser | null>;
}

const EXEC_ONLY_PROJECT_KEYS = new Set(['OPS', 'LGL']);

export function isExecRole(role: Role): boolean {
  return role === 'owner' || role === 'admin';
}

export function canEditWorkspaceContent(role: Role): boolean {
  return role === 'owner' || role === 'admin' || role === 'member';
}

export function canManageWorkspace(role: Role): boolean {
  return role === 'owner' || role === 'admin';
}

export function canAccessProject(role: Role, projectKey: string): boolean {
  if (isExecRole(role)) return true;
  return !EXEC_ONLY_PROJECT_KEYS.has(projectKey.toUpperCase());
}

export function canEditIssueForAssignee(
  role: Role,
  assigneeId: string | null,
  actorUserId: string
): boolean {
  if (isExecRole(role)) return true;
  return assigneeId === null || assigneeId === actorUserId;
}

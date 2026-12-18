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

export function canEditWorkspaceContent(role: Role): boolean {
  return role === 'owner' || role === 'admin' || role === 'member';
}

export function canManageWorkspace(role: Role): boolean {
  return role === 'owner' || role === 'admin';
}

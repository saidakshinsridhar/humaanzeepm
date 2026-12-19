import type {
  AllowedEmail,
  AuthUser,
  CreateIssueInput,
  Issue,
  IssueComment,
  Project,
  Role,
  State,
  UpdateIssueInput,
  Workspace,
  WorkspaceMember,
} from '@humanzee/core';
import { supabaseClient } from './supabase';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  if (!supabaseClient) {
    throw new Error('Supabase client is not configured');
  }
  const { data } = await supabaseClient.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    return {};
  }
  return { Authorization: `Bearer ${token}` };
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
      ...(init?.headers ?? {}),
    },
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (payload as { error?: { code?: string; message?: string; details?: unknown } })
      ?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'HTTP_ERROR',
      err?.message ?? `Request failed (${res.status})`,
      err?.details
    );
  }
  return payload as T;
}

export const api = {
  getMe: () => apiFetch<{ user: AuthUser; adapter: 'supabase' }>('/api/me'),
  listWorkspaces: () => apiFetch<{ workspaces: Workspace[] }>('/api/workspaces'),
  createWorkspace: (body: { name: string; slug: string }) =>
    apiFetch<{ workspace: Workspace }>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listMembers: (wsId: string) =>
    apiFetch<{ members: WorkspaceMember[] }>(`/api/workspaces/${wsId}/members`),
  listAllowedEmails: (wsId: string) =>
    apiFetch<{ allowedEmails: AllowedEmail[] }>(
      `/api/workspaces/${wsId}/allowed-emails`
    ),
  addAllowedEmail: (
    wsId: string,
    body: { email: string; role: Role; display_name?: string | null }
  ) =>
    apiFetch<{ allowedEmail: AllowedEmail }>(
      `/api/workspaces/${wsId}/allowed-emails`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  removeAllowedEmail: (wsId: string, email: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/workspaces/${wsId}/allowed-emails/${encodeURIComponent(email)}`,
      { method: 'DELETE' }
    ),
  listProjects: (wsId: string) =>
    apiFetch<{ projects: Project[] }>(`/api/workspaces/${wsId}/projects`),
  createProject: (wsId: string, body: { key: string; name: string }) =>
    apiFetch<{ project: Project; states: State[] }>(`/api/workspaces/${wsId}/projects`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listWorkspaceStates: (wsId: string) =>
    apiFetch<{ states: State[] }>(`/api/workspaces/${wsId}/states`),
  listWorkspaceIssues: (wsId: string, updatedSince?: string) => {
    const qs = updatedSince
      ? `?updated_since=${encodeURIComponent(updatedSince)}`
      : '';
    return apiFetch<{ issues: Issue[]; syncedAt: string }>(
      `/api/workspaces/${wsId}/issues${qs}`
    );
  },
  getProject: (projectId: string) =>
    apiFetch<{ project: Project; states: State[] }>(`/api/projects/${projectId}`),
  listIssues: (projectId: string, updatedSince?: string) => {
    const qs = updatedSince
      ? `?updated_since=${encodeURIComponent(updatedSince)}`
      : '';
    return apiFetch<{ issues: Issue[]; syncedAt: string }>(
      `/api/projects/${projectId}/issues${qs}`
    );
  },
  createIssue: (projectId: string, body: CreateIssueInput) =>
    apiFetch<{ issue: Issue }>(`/api/projects/${projectId}/issues`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateIssue: (issueId: string, body: UpdateIssueInput) =>
    apiFetch<{ issue: Issue }>(`/api/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteIssue: (issueId: string) =>
    apiFetch<{ ok: boolean }>(`/api/issues/${issueId}`, {
      method: 'DELETE',
    }),
  listComments: (issueId: string) =>
    apiFetch<{ comments: IssueComment[] }>(`/api/issues/${issueId}/comments`),
  addComment: (issueId: string, body_md: string) =>
    apiFetch<{ comment: IssueComment }>(`/api/issues/${issueId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body_md }),
    }),
};

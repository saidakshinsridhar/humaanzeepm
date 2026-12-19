import type {
  AllowedEmail,
  CreateIssueInput,
  CreateProjectInput,
  CreateWorkspaceInput,
  Issue,
  IssueComment,
  Project,
  Role,
  State,
  UpdateIssueInput,
  Workspace,
  WorkspaceMember,
} from '../domain/schemas.js';

export interface WorkspaceRepo {
  listForUser(userId: string): Promise<Workspace[]>;
  getById(workspaceId: string): Promise<Workspace | null>;
  getMemberRole(workspaceId: string, userId: string): Promise<Role | null>;
  listMembers(workspaceId: string): Promise<WorkspaceMember[]>;
  createWithOwner(input: CreateWorkspaceInput, ownerId: string): Promise<Workspace>;
  ensureAllowedEmailMembership?(userId: string, email: string): Promise<void>;
  isUserAuthorized?(userId: string, email: string): Promise<boolean>;
  listAllowedEmails?(workspaceId: string): Promise<AllowedEmail[]>;
  addAllowedEmail?(
    workspaceId: string,
    email: string,
    role: Role,
    displayName?: string | null
  ): Promise<AllowedEmail>;
  removeAllowedEmail?(workspaceId: string, email: string): Promise<void>;
}

export interface ProjectRepo {
  listByWorkspace(workspaceId: string): Promise<Project[]>;
  getById(projectId: string): Promise<Project | null>;
  createWithStates(
    input: CreateProjectInput,
    states: Array<Omit<State, 'id' | 'project_id'>>
  ): Promise<{ project: Project; states: State[] }>;
  listStates(projectId: string): Promise<State[]>;
  listStatesByWorkspace(workspaceId: string): Promise<State[]>;
}

export interface AtomicCreateIssueParams extends CreateIssueInput {
  project_id: string;
  state_id: string;
  position: string;
  created_by: string;
}

export interface IssueRepo {
  listByProject(projectId: string, updatedSince?: string): Promise<Issue[]>;
  listByWorkspace(workspaceId: string, updatedSince?: string): Promise<Issue[]>;
  getById(issueId: string): Promise<Issue | null>;
  getLastPositionInState(projectId: string, stateId: string): Promise<string | null>;
  createAtomic(params: AtomicCreateIssueParams): Promise<Issue>;
  /**
   * Updates an issue only when current DB version === input.expectedVersion.
   * Returns updated issue or null if version did not match (stale).
   */
  updateOptimistic(issueId: string, input: UpdateIssueInput): Promise<Issue | null>;
  delete?(issueId: string): Promise<boolean>;
}

export interface CommentRepo {
  listByIssue(issueId: string): Promise<IssueComment[]>;
  create(issueId: string, authorId: string, bodyMd: string): Promise<IssueComment>;
}

export interface HealthPort {
  ping(): Promise<boolean>;
}

import {
  IssueService,
  ProjectService,
  WorkspaceService,
  type AuthPort,
  type HealthPort,
  type RealtimePort,
} from '@humanzee/core';
import {
  DrizzleCommentRepo,
  DrizzleHealthPort,
  DrizzleIssueRepo,
  DrizzleProjectRepo,
  DrizzleWorkspaceRepo,
  SupabaseAuthAdapter,
  createDrizzleDb,
} from '@humanzee/adapters-supabase';

export interface ServerEnv {
  PM_ADAPTER?: string;
  DATABASE_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

export interface AppContainer {
  mode: 'supabase';
  auth: AuthPort;
  health: HealthPort;
  workspaceService: WorkspaceService;
  projectService: ProjectService;
  issueService: IssueService;
  realtime?: RealtimePort;
  close?: () => Promise<void>;
}

export function createContainer(env: ServerEnv = {}): AppContainer {
  if (!env.DATABASE_URL || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new Error(
      'Missing required environment variables: DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY'
    );
  }

  const { db, close } = createDrizzleDb(env.DATABASE_URL);
  const workspaceRepo = new DrizzleWorkspaceRepo(db);
  const projectRepo = new DrizzleProjectRepo(db);
  const issueRepo = new DrizzleIssueRepo(db);
  const commentRepo = new DrizzleCommentRepo(db);
  const auth = new SupabaseAuthAdapter(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
  const health = new DrizzleHealthPort(db);

  return {
    mode: 'supabase',
    auth,
    health,
    workspaceService: new WorkspaceService(workspaceRepo),
    projectService: new ProjectService(projectRepo, workspaceRepo),
    issueService: new IssueService(issueRepo, projectRepo, workspaceRepo, commentRepo),
    close,
  };
}

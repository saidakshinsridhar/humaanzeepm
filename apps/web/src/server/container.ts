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
  createDemoBundle,
  createDrizzleDb,
} from '@humanzee/adapters-supabase';

export interface ServerEnv {
  PM_ADAPTER?: string;
  DATABASE_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

export interface AppContainer {
  mode: 'demo' | 'supabase';
  auth: AuthPort;
  health: HealthPort;
  workspaceService: WorkspaceService;
  projectService: ProjectService;
  issueService: IssueService;
  realtime?: RealtimePort;
  close?: () => Promise<void>;
}

let cachedDemoBundle: ReturnType<typeof createDemoBundle> | null = null;

export function getDemoContainer(): AppContainer {
  if (!cachedDemoBundle) {
    cachedDemoBundle = createDemoBundle();
  }
  const bundle = cachedDemoBundle;
  return {
    mode: 'demo',
    auth: bundle.auth,
    health: bundle.health,
    workspaceService: new WorkspaceService(bundle.workspaceRepo),
    projectService: new ProjectService(bundle.projectRepo, bundle.workspaceRepo),
    issueService: new IssueService(
      bundle.issueRepo,
      bundle.projectRepo,
      bundle.workspaceRepo,
      bundle.commentRepo,
      bundle.realtime
    ),
    realtime: bundle.realtime,
  };
}

export function createContainer(env: ServerEnv = {}): AppContainer {
  const wantsSupabase =
    env.PM_ADAPTER === 'supabase' &&
    Boolean(env.DATABASE_URL) &&
    Boolean(env.SUPABASE_URL) &&
    Boolean(env.SUPABASE_ANON_KEY);

  if (!wantsSupabase) {
    return getDemoContainer();
  }

  const { db, close } = createDrizzleDb(env.DATABASE_URL!);
  const workspaceRepo = new DrizzleWorkspaceRepo(db);
  const projectRepo = new DrizzleProjectRepo(db);
  const issueRepo = new DrizzleIssueRepo(db);
  const commentRepo = new DrizzleCommentRepo(db);
  const auth = new SupabaseAuthAdapter(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!);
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

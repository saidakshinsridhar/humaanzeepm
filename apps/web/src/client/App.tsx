import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Issue, Priority } from '@humanzee/core';
import {
  AlertTriangle,
  Columns3,
  FolderPlus,
  Layers,
  List,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CreateIssueModal } from './components/CreateIssueModal';
import { CreateProjectModal } from './components/CreateProjectModal';
import { IssueDrawer } from './components/IssueDrawer';
import { KanbanBoard } from './components/KanbanBoard';
import { ListView } from './components/ListView';
import {
  useCreateIssueMutation,
  useProjectIssues,
  useUpdateIssueMutation,
} from './hooks/useProjectData';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { api, getDemoToken, setDemoToken } from './lib/api';
import { isSupabaseConfigured, supabaseClient } from './lib/supabase';

export function App() {
  const queryClient = useQueryClient();
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [hasSession, setHasSession] = useState(!isSupabaseConfigured);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<Priority | 'all'>('all');
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createInitialStateId, setCreateInitialStateId] = useState<string | undefined>();
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [demoUser, setDemoUser] = useState(getDemoToken());

  useEffect(() => {
    if (!supabaseClient) return;
    void supabaseClient.auth.getSession().then(({ data }) => {
      setHasSession(Boolean(data.session));
      setAuthReady(true);
    });
    const { data: sub } = supabaseClient.auth.onAuthStateChange((_event, session) => {
      setHasSession(Boolean(session));
      setAuthReady(true);
      void queryClient.invalidateQueries();
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [queryClient]);

  const meQuery = useQuery({
    queryKey: ['me', demoUser, hasSession],
    enabled: authReady && hasSession,
    queryFn: api.getMe,
  });

  const workspacesQuery = useQuery({
    queryKey: ['workspaces', demoUser, hasSession],
    enabled: authReady && hasSession,
    queryFn: async () => (await api.listWorkspaces()).workspaces,
  });

  const activeWorkspace = workspacesQuery.data?.[0] ?? null;

  const membersQuery = useQuery({
    queryKey: ['members', activeWorkspace?.id],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async () => (await api.listMembers(activeWorkspace!.id)).members,
  });

  const projectsQuery = useQuery({
    queryKey: ['projects', activeWorkspace?.id],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async () => (await api.listProjects(activeWorkspace!.id)).projects,
  });

  useEffect(() => {
    const list = projectsQuery.data;
    if (list && list.length > 0 && !selectedProjectId) {
      setSelectedProjectId(list[0]!.id);
    }
  }, [projectsQuery.data, selectedProjectId]);

  const activeProjectQuery = useQuery({
    queryKey: ['project', selectedProjectId],
    enabled: Boolean(selectedProjectId),
    queryFn: () => api.getProject(selectedProjectId!),
  });

  const issuesQuery = useProjectIssues(selectedProjectId);
  const { status: realtimeStatus } = useRealtimeSync(selectedProjectId);

  const createIssueMutation = useCreateIssueMutation(selectedProjectId);
  const updateIssueMutation = useUpdateIssueMutation(selectedProjectId, () => {
    setConflictBanner(
      '409 Version Conflict detected: another edit landed first. Board has been refreshed.'
    );
  });

  // Keyboard shortcut: 'c' to create issue
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'c' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target as HTMLElement | null)?.isContentEditable
      ) {
        e.preventDefault();
        setCreateInitialStateId(undefined);
        setCreateModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredIssues = useMemo(() => {
    const list = issuesQuery.data ?? [];
    const q = search.trim().toLowerCase();
    const keyPrefix = activeProjectQuery.data?.project.key.toLowerCase() ?? '';
    return list.filter((issue) => {
      if (priorityFilter !== 'all' && issue.priority !== priorityFilter) {
        return false;
      }
      if (!q) return true;
      const issueKey = `${keyPrefix}-${issue.seq_id}`;
      return (
        issueKey.includes(q) ||
        issue.title.toLowerCase().includes(q) ||
        issue.labels.some((l) => l.toLowerCase().includes(q)) ||
        (issue.git_branch?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [issuesQuery.data, search, priorityFilter, activeProjectQuery.data?.project.key]);

  const selectedIssue = useMemo(
    () => (issuesQuery.data ?? []).find((i) => i.id === selectedIssueId) ?? null,
    [issuesQuery.data, selectedIssueId]
  );

  const handleMoveIssue = (
    issue: Issue,
    targetStateId: string,
    targetPosition: string
  ) => {
    updateIssueMutation.mutate({
      issueId: issue.id,
      input: {
        expectedVersion: issue.version,
        state_id: targetStateId,
        position: targetPosition,
      },
    });
  };

  const handleSwitchDemoUser = (token: string) => {
    setDemoToken(token);
    setDemoUser(token);
    void queryClient.invalidateQueries();
  };

  const activeProject = activeProjectQuery.data?.project ?? null;
  const activeStates = activeProjectQuery.data?.states ?? [];
  const members = membersQuery.data ?? [];

  if (isSupabaseConfigured && !authReady) {
    return (
      <div className="flex h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400">
        Checking session...
      </div>
    );
  }

  if (isSupabaseConfigured && !hasSession) {
    return <AuthScreen />;
  }

  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950">
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 font-bold text-xs text-white shadow-sm">
              HZ
            </div>
            <div>
              <div className="text-sm font-semibold leading-none text-zinc-100">
                {activeWorkspace?.name ?? 'Humanzee PM'}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                Dots & Humanzee Labs
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div>
            <div className="flex items-center justify-between px-2 mb-2">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <Layers className="h-3 w-3" /> Projects
              </span>
              <button
                type="button"
                onClick={() => setProjectModalOpen(true)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                title="New Project"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            </div>

            <nav className="space-y-1">
              {(projectsQuery.data ?? []).map((proj) => {
                const active = proj.id === selectedProjectId;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => {
                      setSelectedProjectId(proj.id);
                      setSelectedIssueId(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                      active
                        ? 'bg-indigo-600/15 text-indigo-300 border border-indigo-500/30'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 border border-transparent'
                    }`}
                  >
                    <span className="truncate">{proj.name}</span>
                    <span className="font-mono text-[10px] rounded bg-zinc-900 px-1.5 py-0.5 text-zinc-400">
                      {proj.key}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="border-t border-zinc-800/80 p-3 space-y-2.5">
          {meQuery.data?.adapter === 'demo' && (
            <div>
              <label className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                <Users className="h-3 w-3" /> Active Persona (Demo)
              </label>
              <select
                value={demoUser}
                onChange={(e) => handleSwitchDemoUser(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none"
              >
                <option value="demo-dakshin">Dakshin (owner)</option>
                <option value="demo-dots">Dots Eng (admin)</option>
                <option value="demo-ops">Ops Lead (member)</option>
              </select>
            </div>
          )}

          <div className="flex items-center justify-between rounded-lg bg-zinc-900/80 px-2.5 py-2 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <Radio
                className={`h-3 w-3 ${
                  realtimeStatus === 'connected'
                    ? 'text-emerald-400'
                    : realtimeStatus === 'paused'
                    ? 'text-amber-400'
                    : 'text-indigo-400'
                }`}
              />
              {realtimeStatus === 'connected'
                ? 'Realtime: 1 channel'
                : realtimeStatus === 'paused'
                ? 'Realtime paused (>60s)'
                : 'Local Demo Mode'}
            </span>
            <span className="text-[10px] text-zinc-500">$0/mo</span>
          </div>

          {supabaseClient && hasSession && (
            <button
              type="button"
              onClick={() => void supabaseClient?.auth.signOut()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-800 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex flex-1 flex-col min-w-0">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-6 py-3.5 bg-zinc-950/90">
          <div className="flex items-center gap-3">
            {activeProject ? (
              <>
                <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-200">
                  {activeProject.key}
                </span>
                <h1 className="text-base font-semibold text-zinc-100">
                  {activeProject.name}
                </h1>
              </>
            ) : (
              <h1 className="text-base font-semibold text-zinc-300">Loading...</h1>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search key, title, label..."
                className="w-48 sm:w-56 rounded-lg border border-zinc-800 bg-zinc-900 pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as Priority | 'all')}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="none">None</option>
            </select>

            <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'kanban'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" /> Board
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'list'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <List className="h-3.5 w-3.5" /> List
              </button>
            </div>

            <button
              type="button"
              onClick={() => void issuesQuery.refetch()}
              className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
              title="Sync issues"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${issuesQuery.isFetching ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              disabled={!activeProject}
              onClick={() => {
                setCreateInitialStateId(undefined);
                setCreateModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> New Issue
              <kbd className="hidden sm:inline rounded bg-indigo-700/80 px-1 text-[10px]">
                C
              </kbd>
            </button>
          </div>
        </header>

        {conflictBanner && (
          <div className="mx-6 mt-4 flex items-center justify-between rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span>{conflictBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setConflictBanner(null)}
              className="text-amber-300 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="flex-1 overflow-auto p-6">
          {activeProject && activeStates.length > 0 ? (
            viewMode === 'kanban' ? (
              <KanbanBoard
                project={activeProject}
                states={activeStates}
                issues={filteredIssues}
                members={members}
                onMoveIssue={handleMoveIssue}
                onSelectIssue={(issue) => setSelectedIssueId(issue.id)}
                onCreateInState={(stateId) => {
                  setCreateInitialStateId(stateId);
                  setCreateModalOpen(true);
                }}
              />
            ) : (
              <ListView
                project={activeProject}
                states={activeStates}
                issues={filteredIssues}
                members={members}
                onSelectIssue={(issue) => setSelectedIssueId(issue.id)}
              />
            )
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-zinc-500">
              Loading project workspace...
            </div>
          )}
        </div>
      </main>

      {activeProject && (
        <IssueDrawer
          issue={selectedIssue}
          project={activeProject}
          states={activeStates}
          members={members}
          onClose={() => setSelectedIssueId(null)}
          onSave={async (issue, patch) => {
            await updateIssueMutation.mutateAsync({
              issueId: issue.id,
              input: {
                expectedVersion: issue.version,
                ...patch,
              },
            });
          }}
        />
      )}

      <CreateIssueModal
        open={createModalOpen}
        states={activeStates}
        members={members}
        initialStateId={createInitialStateId}
        onClose={() => setCreateModalOpen(false)}
        onSubmit={async (input) => {
          await createIssueMutation.mutateAsync(input);
        }}
      />

      {activeWorkspace && (
        <CreateProjectModal
          open={projectModalOpen}
          onClose={() => setProjectModalOpen(false)}
          onSubmit={async (input) => {
            const { project } = await api.createProject(activeWorkspace.id, input);
            await queryClient.invalidateQueries({
              queryKey: ['projects', activeWorkspace.id],
            });
            setSelectedProjectId(project.id);
          }}
        />
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import {
  canEditIssueForAssignee,
  comparePositions,
  computePositionBetween,
  formatIssueKey,
  isExecRole,
  type Issue,
  type Priority,
  type Project,
  type Role,
  type State,
  type WorkspaceMember,
} from '@humanzee/core';
import { AuthScreen } from './components/AuthScreen';
import { HumanzeeMark, HumanzeeWordmarkBanner } from './components/HumanzeeLogo';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import {
  useCreateIssueMutation,
  useDeleteIssueMutation,
  useUpdateIssueMutation,
  useWorkspaceIssues,
} from './hooks/useProjectData';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { ApiError, api } from './lib/api';
import { isSupabaseConfigured, supabaseClient } from './lib/supabase';

const paths = {
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  board: 'M3 4h18v16H3zM9 4v16m6-16v16',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  plus: 'M12 5v14M5 12h14',
  search: 'M21 21l-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  chevron: 'm8 10 4 4 4-4',
  right: 'm10 7 5 5-5 5',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  filter: 'M4 7h16M7 12h10m-7 5h4',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  inbox: 'M4 4h16l2 10v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-5L4 4ZM2 14h6l2 3h4l2-3h6',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m12-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  check: 'm5 12 4 4L19 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M18 6 6 18',
  bolt: 'm13 2-9 12h7l-1 8 10-12h-7l1-8Z',
  stack: 'm12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5',
  box: 'm3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4m-9 4v10',
  shield: 'M12 2 4 5v6c0 5 8 10 8 10s8-5 8-10V5l-8-3Z',
  comment: 'M20 11.5a7.5 7.5 0 0 1-7.5 7.5H4l1.5-4A7.5 7.5 0 1 1 20 11.5Z',
  high: 'm6 14 6-6 6 6',
  urgent: 'm6 11 6-6 6 6M6 17l6-6 6 6',
  medium: 'M6 10h12M6 15h12',
  low: 'm6 9 6 6 6-6',
  people:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m11-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm9 14v-2a4 4 0 0 0-3-3.9M17 3a4 4 0 0 1 0 8',
  circle: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  trash: 'M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14',
} as const;

function Icon({
  name,
  size = 18,
  className = '',
}: {
  name: keyof typeof paths;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={paths[name]} />
    </svg>
  );
}

// Keep status color-coded indicators intact as requested
const STATUSES = [
  { id: 'Backlog', color: '#626862', soft: '#ebece8', lane: 'bg-[#f6f6f3]' },
  { id: 'Todo', color: '#426990', soft: '#e7eef6', lane: 'bg-[#f3f6f9]' },
  { id: 'In Progress', color: '#88621f', soft: '#f7ecd6', lane: 'bg-[#faf7ee]' },
  { id: 'In Review', color: '#785995', soft: '#eee7f3', lane: 'bg-[#f7f4fa]' },
  { id: 'Done', color: '#367054', soft: '#e3efe5', lane: 'bg-[#f1f6f0]' },
] as const;

type StatusName = (typeof STATUSES)[number]['id'];

const PRIORITY_META: Record<
  Priority,
  { label: string; icon: keyof typeof paths; badgeClass: string }
> = {
  urgent: { label: 'Urgent', icon: 'urgent', badgeClass: 'text-[#a7293c] bg-[#ffebef]' },
  high: { label: 'High', icon: 'high', badgeClass: 'text-[#a23839] bg-[#ffedec]' },
  medium: { label: 'Medium', icon: 'medium', badgeClass: 'text-[#84520f] bg-[#fff2dc]' },
  low: { label: 'Low', icon: 'low', badgeClass: 'text-[#2f5da6] bg-[#eaf1ff]' },
  none: { label: 'None', icon: 'dots', badgeClass: 'text-[#586781] bg-[#edf0f6]' },
};

const PRIORITY_ORDER: Priority[] = ['urgent', 'high', 'medium', 'low', 'none'];

const PROJECT_THEME: Record<
  string,
  { icon: keyof typeof paths; style: string; desc: string }
> = {
  DOTS: {
    icon: 'grid',
    style: 'bg-[#111111] text-[#F5E600]',
    desc: 'Core product design, engineering, and growth for Dots.',
  },
  HDEV: {
    icon: 'bolt',
    style: 'bg-[#fef49c] text-[#111111]',
    desc: 'Experiments and product engineering at Humanzee Labs.',
  },
  OPS: {
    icon: 'box',
    style: 'bg-[#111111] text-[#F5E600]',
    desc: 'Internal systems and day-to-day operations (Exec only).',
  },
  LGL: {
    icon: 'shield',
    style: 'bg-[#27272a] text-[#F5E600]',
    desc: 'Policies, agreements, and compliance (Exec only).',
  },
};

const AVATAR_COLORS = [
  'bg-[#111111] text-[#F5E600]',
  'bg-[#fef387] text-[#111111] ring-1 ring-black/15',
  'bg-[#27272a] text-white',
  'bg-[#f5e600] text-[#111111]',
];

const LABEL_STYLES: Record<string, string> = {
  Design: 'bg-[#fef49c] text-[#111111]',
  Engineering: 'bg-[#111111] text-[#F5E600]',
  Product: 'bg-[#e2f4ee] text-[#216950]',
  Bug: 'bg-[#fce8ec] text-[#9a354d]',
  Docs: 'bg-[#ecebe2] text-[#27272a]',
  Growth: 'bg-[#f4f1cf] text-[#111111]',
};

const dateOffset = (offset = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
};

const shortDate = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

// Humanzee Labs Black & Yellow button / input styling
const control =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 font-semibold text-sm transition-colors';
const neutral = `${control} border border-[#dfddd1] bg-white text-[#27272a] hover:bg-[#f4f3ec]`;
const primary = `${control} bg-[#111111] px-4 text-[#F5E600] shadow-sm hover:bg-[#242424] disabled:bg-zinc-400 disabled:text-zinc-100`;
const inputClass =
  'min-h-11 min-w-0 w-full rounded-lg border border-[#dedcd2] bg-white px-3 text-sm text-[#18181b]';

function getMemberDisplay(member: WorkspaceMember): string {
  return member.display_name ?? member.email ?? member.user_id.slice(0, 8);
}

function getMemberInitials(member: WorkspaceMember): string {
  const name = getMemberDisplay(member).trim();
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function Avatar({
  member,
  index = 0,
  large = false,
}: {
  member?: WorkspaceMember;
  index?: number;
  large?: boolean;
}) {
  if (!member) {
    return (
      <span
        title="Unassigned"
        className="grid size-7 shrink-0 place-items-center rounded-full border border-dashed border-zinc-400 text-zinc-500"
      >
        <Icon name="user" size={14} />
        <span className="sr-only">Unassigned</span>
      </span>
    );
  }
  const color = AVATAR_COLORS[index % AVATAR_COLORS.length]!;
  const label = getMemberDisplay(member);
  return (
    <span
      title={label}
      aria-label={label}
      className={`grid shrink-0 place-items-center rounded-full font-bold ${
        large ? 'size-8 text-sm' : 'size-7 text-xs'
      } ${color}`}
    >
      {getMemberInitials(member)}
    </span>
  );
}

function LabelPill({ value }: { value: string }) {
  return (
    <span
      className={`max-w-full truncate rounded-md px-2 py-1 text-xs font-bold leading-none ${
        LABEL_STYLES[value] ?? 'bg-[#efeee6] text-[#27272a]'
      }`}
    >
      {value}
    </span>
  );
}

function PriorityBadge({ value }: { value: Priority }) {
  const meta = PRIORITY_META[value];
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-xs font-bold leading-none ${meta.badgeClass}`}
    >
      <Icon name={meta.icon} size={13} />
      {meta.label}
    </span>
  );
}

function StatusMark({ status }: { status: (typeof STATUSES)[number] }) {
  return (
    <span
      className={`grid size-[17px] shrink-0 place-items-center rounded-full border-[1.5px] ${
        status.id === 'Backlog' ? 'border-dashed' : ''
      }`}
      style={{
        borderColor: status.color,
        background: status.id === 'Done' ? status.color : status.soft,
      }}
    >
      {status.id === 'Done' ? (
        <Icon name="check" size={11} className="text-white" />
      ) : (
        status.id !== 'Backlog' && (
          <span className="size-1.5 rounded-full" style={{ background: status.color }} />
        )
      )}
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-[#27272a]">
      {label}
      {children}
    </label>
  );
}

function IssueCard({
  issue,
  issueKey,
  statusName,
  assignee,
  assigneeIdx,
  draggableEnabled,
  open,
  start,
  end,
  drop,
}: {
  issue: Issue;
  issueKey: string;
  statusName: StatusName;
  assignee?: WorkspaceMember;
  assigneeIdx: number;
  draggableEnabled: boolean;
  open: () => void;
  start: () => void;
  end: () => void;
  drop: () => void;
}) {
  const overdue = Boolean(
    issue.due_date && issue.due_date < dateOffset() && statusName !== 'Done'
  );
  const commentCount = issue.comment_count ?? 0;

  return (
    <article
      draggable={draggableEnabled}
      onDragStart={(e) => {
        if (!draggableEnabled) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.setData('text/plain', issue.id);
        e.dataTransfer.effectAllowed = 'move';
        start();
      }}
      onDragEnd={end}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        drop();
      }}
      className="relative min-w-0 rounded-[10px] border border-black/[.08] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-[#111111]/50 focus-within:ring-2 focus-within:ring-[#111111]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-xs font-semibold tracking-[.035em] text-zinc-500">
          {issueKey}
        </span>
        <PriorityBadge value={issue.priority} />
      </div>
      <button
        onClick={open}
        className="mt-0.5 flex min-h-11 w-full items-center rounded text-left text-sm leading-[1.35] font-semibold text-[#18181b] after:absolute after:inset-0 after:rounded-[10px]"
      >
        {issue.title}
      </button>
      {issue.labels.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {issue.labels.map((label) => (
            <LabelPill key={label} value={label} />
          ))}
        </div>
      )}
      <div className="mt-2.5 flex items-center gap-2 border-t border-[#efeee8] pt-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Avatar member={assignee} index={assigneeIdx} />
          <span className="truncate text-xs font-medium text-zinc-700">
            {assignee ? getMemberDisplay(assignee) : 'Unassigned'}
          </span>
        </div>
        {issue.due_date && (
          <span
            className={`ml-auto flex shrink-0 items-center gap-1 text-xs font-semibold whitespace-nowrap ${
              overdue ? 'text-[#a7293c]' : 'text-zinc-600'
            }`}
          >
            <Icon name="calendar" size={13} />
            {shortDate(issue.due_date)}
          </span>
        )}
        {commentCount > 0 && (
          <span
            aria-label={`${commentCount} comments`}
            className={`flex shrink-0 items-center gap-0.5 text-xs font-semibold text-zinc-600 ${
              !issue.due_date ? 'ml-auto' : ''
            }`}
          >
            <Icon name="comment" size={13} />
            {commentCount}
          </span>
        )}
      </div>
    </article>
  );
}

type DraftIssue = {
  id: string;
  project_id: string;
  title: string;
  status: StatusName;
  priority: Priority;
  assignee_id: string;
  due_date: string;
  labelsText: string;
  description_md: string;
  git_branch: string;
  pr_url: string;
  version: number;
  readOnly: boolean;
};

export function App() {
  const queryClient = useQueryClient();
  const [authReady, setAuthReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);

  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(null);
  const [scope, setScope] = useState<'master' | 'project' | 'member' | 'inbox'>('master');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [view, setView] = useState<'Board' | 'List'>('Board');
  const [completion, setCompletion] = useState<'Open' | 'Completed' | 'All'>('Open');

  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<Priority | ''>('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [sort, setSort] = useState('Board order');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [draft, setDraft] = useState<DraftIssue | null>(null);
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [previewDesc, setPreviewDesc] = useState(false);

  const [dragIssueId, setDragIssueId] = useState('');
  const [dropZone, setDropZone] = useState<StatusName | null>(null);
  const [notice, setNotice] = useState('');
  const [dismissedInboxIds, setDismissedInboxIds] = useState<string[]>([]);

  // Project creation dialog (execs only)
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjKey, setNewProjKey] = useState('');
  const [newProjName, setNewProjName] = useState('');
  const [projCreating, setProjCreating] = useState(false);
  const [projError, setProjError] = useState('');

  // Team access (allowed emails) dialog (execs only)
  const [accessOpen, setAccessOpen] = useState(false);
  const [allowEmailInput, setAllowEmailInput] = useState('');
  const [allowNameInput, setAllowNameInput] = useState('');
  const [allowRoleInput, setAllowRoleInput] = useState<Role>('member');
  const [allowError, setAllowError] = useState('');

  const searchRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!supabaseClient) {
      setAuthReady(true);
      setHasSession(false);
      return;
    }
    void supabaseClient.auth.getSession().then(({ data }) => {
      setHasSession(Boolean(data.session));
      setAuthReady(true);
    });
    const { data: sub } = supabaseClient.auth.onAuthStateChange((_event, session) => {
      setHasSession(Boolean(session));
      setAuthReady(true);
      void queryClient.invalidateQueries();
    });
    return () => sub.subscription.unsubscribe();
  }, [queryClient]);

  const meQuery = useQuery({
    queryKey: ['me', hasSession],
    enabled: authReady && hasSession,
    retry: false,
    queryFn: api.getMe,
  });

  const workspacesQuery = useQuery({
    queryKey: ['workspaces', hasSession],
    enabled: authReady && hasSession && meQuery.isSuccess,
    queryFn: async () => (await api.listWorkspaces()).workspaces,
  });

  useEffect(() => {
    const list = workspacesQuery.data;
    if (list && list.length > 0 && !selectedWorkspaceId) {
      setSelectedWorkspaceId(list[0]!.id);
    }
  }, [workspacesQuery.data, selectedWorkspaceId]);

  const activeWorkspace = useMemo(
    () => (workspacesQuery.data ?? []).find((w) => w.id === selectedWorkspaceId) ?? null,
    [workspacesQuery.data, selectedWorkspaceId]
  );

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

  const statesQuery = useQuery({
    queryKey: ['workspace-states', activeWorkspace?.id],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async () => (await api.listWorkspaceStates(activeWorkspace!.id)).states,
  });

  const issuesQuery = useWorkspaceIssues(activeWorkspace?.id ?? null);
  const { status: realtimeStatus } = useRealtimeSync(activeWorkspace?.id ?? null);

  const members = membersQuery.data ?? [];
  const projects = projectsQuery.data ?? [];
  const allStates = statesQuery.data ?? [];
  const issues = issuesQuery.data ?? [];
  const currentUserId = meQuery.data?.user.id ?? '';

  const currentMember = useMemo(
    () => members.find((m) => m.user_id === currentUserId) ?? null,
    [members, currentUserId]
  );
  const currentRole: Role = currentMember?.role ?? 'member';
  const isExec = isExecRole(currentRole);

  const allowedEmailsQuery = useQuery({
    queryKey: ['allowed-emails', activeWorkspace?.id],
    enabled: Boolean(activeWorkspace?.id) && accessOpen && isExec,
    queryFn: async () =>
      (await api.listAllowedEmails(activeWorkspace!.id)).allowedEmails,
  });

  const draftCommentsQuery = useQuery({
    queryKey: ['comments', draft?.id],
    enabled: Boolean(draft?.id),
    queryFn: async () => (await api.listComments(draft!.id)).comments,
  });

  useEffect(() => {
    if (projects.length > 0 && !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0]!.id);
    }
  }, [projects, selectedProjectId]);

  const sidebarMembers = useMemo(
    () => (isExec ? members : members.filter((m) => m.user_id === currentUserId)),
    [isExec, members, currentUserId]
  );

  useEffect(() => {
    if (
      sidebarMembers.length > 0 &&
      !sidebarMembers.some((m) => m.user_id === selectedMemberId)
    ) {
      setSelectedMemberId(sidebarMembers[0]!.user_id);
    }
  }, [sidebarMembers, selectedMemberId]);

  const createIssueMutation = useCreateIssueMutation(activeWorkspace?.id ?? null);
  const deleteIssueMutation = useDeleteIssueMutation(activeWorkspace?.id ?? null);
  const updateIssueMutation = useUpdateIssueMutation(
    activeWorkspace?.id ?? null,
    (err) => {
      const msg =
        err.status === 409
          ? 'This task changed in another view or browser. Reopen it to edit the latest version.'
          : err.message;
      setEditError(msg);
      setNotice(msg);
    }
  );

  const addCommentMutation = useMutation({
    mutationFn: ({ issueId, body }: { issueId: string; body: string }) =>
      api.addComment(issueId, body),
    onSuccess: (_res, { issueId }) => {
      setCommentText('');
      void queryClient.invalidateQueries({ queryKey: ['comments', issueId] });
      queryClient.setQueryData<Issue[]>(
        ['workspace-issues', activeWorkspace?.id],
        (prev = []) =>
          prev.map((i) =>
            i.id === issueId
              ? { ...i, comment_count: (i.comment_count ?? 0) + 1 }
              : i
          )
      );
      setNotice('Comment posted');
    },
  });

  const editing = Boolean(draft);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (editing && !dialog?.open) dialog?.showModal();
    if (!editing && dialog?.open) dialog.close();
  }, [editing]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !editing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === 'Escape') {
        if (newProjectOpen) setNewProjectOpen(false);
        if (accessOpen) setAccessOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, newProjectOpen, accessOpen]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const projectById = useMemo(
    () => new Map<string, Project>(projects.map((p) => [p.id, p])),
    [projects]
  );
  const stateById = useMemo(
    () => new Map<string, State>(allStates.map((s) => [s.id, s])),
    [allStates]
  );
  const memberIndexById = useMemo(
    () => new Map<string, number>(members.map((m, idx) => [m.user_id, idx])),
    [members]
  );

  function getStatusName(issue: Issue): StatusName {
    const name = stateById.get(issue.state_id)?.name;
    return (STATUSES.find((s) => s.id === name)?.id ?? 'Todo') as StatusName;
  }

  function findStateIdForProject(projectId: string, statusName: StatusName): string | undefined {
    const exact = allStates.find(
      (s) => s.project_id === projectId && s.name === statusName
    );
    if (exact) return exact.id;
    return allStates.find((s) => s.project_id === projectId)?.id;
  }

  function getIssueKey(issue: Issue): string {
    const proj = projectById.get(issue.project_id);
    return proj ? formatIssueKey(proj.key, issue.seq_id) : `#${issue.seq_id}`;
  }

  function canEditIssue(issue: Issue): boolean {
    return canEditIssueForAssignee(currentRole, issue.assignee_id, currentUserId);
  }

  function navigate(
    next: typeof scope,
    projectId?: string,
    memberId?: string
  ) {
    setScope(next);
    if (projectId) setSelectedProjectId(projectId);
    if (memberId) setSelectedMemberId(memberId);
    if (next === 'member') setCompletion('Open');
    setSearch('');
    setPriorityFilter('');
    setAssigneeFilter('');
    setProjectFilter('');
    setFiltersOpen(false);
    setSort('Board order');
    setMobileNavOpen(false);
  }

  const upcoming = (item: Issue) =>
    Boolean(
      item.due_date &&
        item.due_date <= dateOffset(3) &&
        getStatusName(item) !== 'Done'
    );

  const base = useMemo(
    () =>
      issues.filter((item) => {
        if (scope === 'member') return item.assignee_id === selectedMemberId;
        if (scope === 'inbox')
          return upcoming(item) && !dismissedInboxIds.includes(item.id);
        if (scope === 'project') return item.project_id === selectedProjectId;
        return true;
      }),
    [issues, scope, selectedMemberId, selectedProjectId, dismissedInboxIds, stateById]
  );

  const inboxCount = useMemo(
    () =>
      issues.filter(
        (item) => upcoming(item) && !dismissedInboxIds.includes(item.id)
      ).length,
    [issues, dismissedInboxIds, stateById]
  );

  const doneCount = base.filter((i) => getStatusName(i) === 'Done').length;
  const inProgressCount = base.filter(
    (i) => getStatusName(i) === 'In Progress'
  ).length;
  const percent = base.length ? Math.round((doneCount / base.length) * 100) : 0;

  const query = search.trim().toLowerCase();
  const visible = useMemo(() => {
    const filtered = base.filter((item) => {
      const statusName = getStatusName(item);
      if (scope === 'member' && completion !== 'All') {
        const isDone = statusName === 'Done';
        if (isDone !== (completion === 'Completed')) return false;
      }
      if (priorityFilter && item.priority !== priorityFilter) return false;
      if (assigneeFilter && item.assignee_id !== assigneeFilter) return false;
      if (projectFilter && item.project_id !== projectFilter) return false;
      if (query) {
        const key = getIssueKey(item).toLowerCase();
        const matches = [item.title, key, ...item.labels].some((v) =>
          v.toLowerCase().includes(query)
        );
        if (!matches) return false;
      }
      return true;
    });

    const sorted = filtered.slice();
    if (sort === 'Due date') {
      sorted.sort((a, b) =>
        (a.due_date || '9999').localeCompare(b.due_date || '9999')
      );
    } else if (sort === 'Priority') {
      sorted.sort(
        (a, b) =>
          PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority)
      );
    } else if (sort === 'Title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      sorted.sort(
        (a, b) => comparePositions(a.position, b.position) || a.seq_id - b.seq_id
      );
    }
    return sorted;
  }, [
    base,
    scope,
    completion,
    priorityFilter,
    assigneeFilter,
    projectFilter,
    query,
    sort,
    stateById,
    projectById,
  ]);

  const activeFilterCount =
    Number(Boolean(priorityFilter)) +
    Number(Boolean(assigneeFilter)) +
    Number(Boolean(projectFilter)) +
    Number(sort !== 'Board order');

  function openIssue(item: Issue) {
    setDraft({
      id: item.id,
      project_id: item.project_id,
      title: item.title,
      status: getStatusName(item),
      priority: item.priority,
      assignee_id: item.assignee_id ?? '',
      due_date: item.due_date ?? '',
      labelsText: item.labels.join(', '),
      description_md: item.description_md,
      git_branch: item.git_branch ?? '',
      pr_url: item.pr_url ?? '',
      version: item.version,
      readOnly: !canEditIssue(item),
    });
    setCommentText('');
    setEditError('');
    setPreviewDesc(false);
  }

  function newTask(status: StatusName = 'Todo') {
    const defaultProjId =
      projectFilter ||
      (scope === 'project' ? selectedProjectId : projects[0]?.id ?? '');
    if (!defaultProjId) {
      if (isExec) setNewProjectOpen(true);
      return;
    }
    setDraft({
      id: '',
      project_id: defaultProjId,
      title: '',
      status,
      priority: 'none',
      assignee_id: isExec
        ? scope === 'member'
          ? selectedMemberId
          : assigneeFilter
        : currentUserId,
      due_date: '',
      labelsText: '',
      description_md: '',
      git_branch: '',
      pr_url: '',
      version: 1,
      readOnly: false,
    });
    setCommentText('');
    setEditError('');
    setPreviewDesc(false);
  }

  async function saveDraft(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft || draft.readOnly || !draft.title.trim()) return;
    setSaving(true);
    setEditError('');

    const labels = [
      ...new Set(
        draft.labelsText
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
      ),
    ];
    const targetStateId = findStateIdForProject(draft.project_id, draft.status);

    try {
      if (draft.id) {
        const latest = issues.find((i) => i.id === draft.id);
        if (latest && latest.version !== draft.version) {
          setEditError(
            'This task changed in another view or browser. Reopen it to edit the latest version.'
          );
          return;
        }
        const { issue } = await updateIssueMutation.mutateAsync({
          issueId: draft.id,
          input: {
            expectedVersion: draft.version,
            title: draft.title.trim(),
            description_md: draft.description_md,
            state_id: targetStateId,
            priority: draft.priority,
            assignee_id: draft.assignee_id || null,
            due_date: draft.due_date || null,
            labels,
            git_branch: draft.git_branch.trim() || null,
            pr_url: draft.pr_url.trim() || null,
          },
        });
        setDraft(null);
        setNotice(`${getIssueKey(issue)} updated`);
      } else {
        const { issue } = await createIssueMutation.mutateAsync({
          projectId: draft.project_id,
          input: {
            title: draft.title.trim(),
            description_md: draft.description_md,
            state_id: targetStateId,
            priority: draft.priority,
            assignee_id: draft.assignee_id || null,
            due_date: draft.due_date || null,
            labels,
            git_branch: draft.git_branch.trim() || null,
            pr_url: draft.pr_url.trim() || null,
          },
        });
        if (scope === 'member' && draft.status === 'Done') setCompletion('Completed');
        else if (scope === 'member') setCompletion('Open');
        setDraft(null);
        setNotice(`${getIssueKey(issue)} created`);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setEditError(
          'This task changed in another view or browser. Reopen it to edit the latest version.'
        );
      } else {
        setEditError(
          err instanceof Error
            ? err.message
            : 'Could not save. Check your connection and try again.'
        );
      }
    } finally {
      setSaving(false);
    }
  }

  function moveIssue(targetStatus: StatusName, beforeIssueId?: string) {
    setDropZone(null);
    const draggedId = dragIssueId;
    setDragIssueId('');
    if (!draggedId || draggedId === beforeIssueId) return;

    const dragged = issues.find((i) => i.id === draggedId);
    if (!dragged || !canEditIssue(dragged)) return;

    const targetStateId = findStateIdForProject(dragged.project_id, targetStatus);
    if (!targetStateId) return;

    // Always calculate fractional position against position-sorted column order
    const col = issues
      .filter((i) => getStatusName(i) === targetStatus && i.id !== dragged.id)
      .sort((a, b) => comparePositions(a.position, b.position) || a.seq_id - b.seq_id);

    let beforePos: string | null = null;
    let afterPos: string | null = null;

    if (beforeIssueId) {
      const idx = col.findIndex((i) => i.id === beforeIssueId);
      if (idx >= 0) {
        beforePos = idx > 0 ? col[idx - 1]!.position : null;
        afterPos = col[idx]!.position;
      } else {
        beforePos = col.at(-1)?.position ?? null;
      }
    } else {
      beforePos = col.at(-1)?.position ?? null;
    }

    const newPos = computePositionBetween(beforePos, afterPos);
    const prevStatus = getStatusName(dragged);

    updateIssueMutation.mutate(
      {
        issueId: dragged.id,
        input: {
          expectedVersion: dragged.version,
          state_id: targetStateId,
          position: newPos,
        },
      },
      {
        onSuccess: ({ issue }) => {
          setNotice(
            prevStatus !== targetStatus
              ? `${getIssueKey(issue)} moved to ${targetStatus}`
              : `${getIssueKey(issue)} reordered`
          );
        },
      }
    );
  }

  function toggleComplete(item: Issue) {
    if (!canEditIssue(item)) {
      setNotice('Only execs can edit another member’s to-do task');
      return;
    }
    const currentStatus = getStatusName(item);
    const nextStatus: StatusName = currentStatus === 'Done' ? 'Todo' : 'Done';
    const nextStateId = findStateIdForProject(item.project_id, nextStatus);
    if (!nextStateId) return;

    updateIssueMutation.mutate(
      {
        issueId: item.id,
        input: {
          expectedVersion: item.version,
          state_id: nextStateId,
        },
      },
      {
        onSuccess: ({ issue }) => {
          setNotice(
            nextStatus === 'Done'
              ? `${getIssueKey(issue)} completed`
              : `${getIssueKey(issue)} reopened`
          );
        },
      }
    );
  }

  async function handleDeleteDraft() {
    if (!draft?.id || !isExec) return;
    setSaving(true);
    try {
      const key = getIssueKey(issues.find((i) => i.id === draft.id)!);
      await deleteIssueMutation.mutateAsync(draft.id);
      setDraft(null);
      setNotice(`${key} deleted`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not delete task');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddComment() {
    const body = commentText.trim();
    if (!body || !draft?.id) return;
    addCommentMutation.mutate({ issueId: draft.id, body });
  }

  async function handleCreateProject(e: FormEvent) {
    e.preventDefault();
    if (!activeWorkspace) return;
    setProjCreating(true);
    setProjError('');
    try {
      const { project } = await api.createProject(activeWorkspace.id, {
        key: newProjKey.trim().toUpperCase(),
        name: newProjName.trim(),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects', activeWorkspace.id] }),
        queryClient.invalidateQueries({
          queryKey: ['workspace-states', activeWorkspace.id],
        }),
      ]);
      setSelectedProjectId(project.id);
      setNewProjectOpen(false);
      setNewProjKey('');
      setNewProjName('');
      setNotice(`${project.key} project created`);
    } catch (err) {
      setProjError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setProjCreating(false);
    }
  }

  async function handleAddAllowedEmail(e: FormEvent) {
    e.preventDefault();
    if (!activeWorkspace || !allowEmailInput.trim()) return;
    setAllowError('');
    try {
      await api.addAllowedEmail(activeWorkspace.id, {
        email: allowEmailInput.trim(),
        role: allowRoleInput,
        display_name: allowNameInput.trim() || null,
      });
      setAllowEmailInput('');
      setAllowNameInput('');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['allowed-emails', activeWorkspace.id],
        }),
        queryClient.invalidateQueries({ queryKey: ['members', activeWorkspace.id] }),
      ]);
      setNotice('Allowed email updated');
    } catch (err) {
      setAllowError(err instanceof Error ? err.message : 'Failed to add email');
    }
  }

  async function signOut() {
    if (saving || !supabaseClient) return;
    const { error } = await supabaseClient.auth.signOut({ scope: 'local' });
    if (error) {
      setNotice('Could not sign out. Try again.');
      return;
    }
    setDraft(null);
    setDismissedInboxIds([]);
    setSelectedWorkspaceId(null);
    navigate('master');
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f5ef] p-6">
        <div className="max-w-md rounded-2xl border border-[#e5e3d8] bg-white p-6 shadow-lg space-y-4">
          <HumanzeeWordmarkBanner />
          <h1 className="text-lg font-bold text-[#111111]">
            Missing Supabase Configuration
          </h1>
          <p className="text-sm text-zinc-600">
            Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>.
          </p>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f5ef] text-sm font-medium text-zinc-600">
        Loading session…
      </div>
    );
  }

  if (!hasSession) {
    return <AuthScreen />;
  }

  if (meQuery.isError) {
    const errMsg =
      meQuery.error instanceof Error
        ? meQuery.error.message
        : 'Access check failed';
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f5ef] p-6">
        <div className="max-w-md rounded-2xl border border-[#e5e3d8] bg-white p-6 shadow-xl space-y-4">
          <HumanzeeWordmarkBanner />
          <h1 className="text-lg font-bold text-[#111111]">Access Restricted</h1>
          <p className="text-sm text-[#84492d]">{errMsg}</p>
          <button type="button" onClick={() => void signOut()} className={primary}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (workspacesQuery.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f5ef] p-6">
        <div className="max-w-md rounded-2xl border border-[#e5e3d8] bg-white p-6 shadow-lg space-y-4">
          <HumanzeeWordmarkBanner />
          <h1 className="text-lg font-bold text-[#111111]">Unable to reach workspace</h1>
          <p className="text-sm text-[#84492d]">
            {workspacesQuery.error instanceof Error
              ? workspacesQuery.error.message
              : 'API request failed'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void workspacesQuery.refetch()}
              className={primary}
            >
              Retry
            </button>
            <button type="button" onClick={() => void signOut()} className={neutral}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeProject = projectById.get(selectedProjectId) ?? projects[0];
  const activeProjectTheme = activeProject
    ? PROJECT_THEME[activeProject.key] ?? {
        icon: 'grid' as const,
        style: 'bg-[#111111] text-[#F5E600]',
        desc: `${activeProject.name} project tasks and sprints.`,
      }
    : {
        icon: 'grid' as const,
        style: 'bg-[#111111] text-[#F5E600]',
        desc: '',
      };
  const selectedMember = members.find((m) => m.user_id === selectedMemberId);

  const pageTitle =
    scope === 'master'
      ? 'Master Board'
      : scope === 'member'
      ? isExec
        ? `${getMemberDisplay(
            selectedMember ?? {
              workspace_id: '',
              user_id: selectedMemberId,
              role: 'member',
              created_at: '',
            }
          ).split(/[\s@]/)[0]}’s to-do list`
        : 'My to-do list'
      : scope === 'inbox'
      ? 'Inbox'
      : activeProject?.name ?? 'Projects';

  const pageSubtitle =
    scope === 'master'
      ? isExec
        ? 'Every task across every project at Humanzee Labs & Dots.'
        : 'Tasks across your accessible projects (Dots Core & Humanzee Platform).'
      : scope === 'member'
      ? `Tasks assigned to ${selectedMember ? getMemberDisplay(selectedMember) : 'you'} across projects.`
      : scope === 'inbox'
      ? 'Overdue tasks and everything due in the next three days.'
      : activeProjectTheme.desc;

  const navRow = (active: boolean) =>
    `flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors ${
      active
        ? 'bg-[#fef6b8] font-bold text-[#111111] ring-1 ring-[#e8db68]'
        : 'font-medium text-[#3f3f46] hover:bg-[#ecebe3]'
    }`;

  const canWrite = Boolean(activeWorkspace) && !saving && !updateIssueMutation.isPending;
  const activeView = scope === 'member' ? 'List' : view;
  const syncError = issuesQuery.isError
    ? issuesQuery.error instanceof Error
      ? issuesQuery.error.message
      : 'Sync unavailable'
    : '';

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[236px_minmax(0,1fr)]">
      {mobileNavOpen && (
        <button
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      )}

      <aside
        className={`${
          mobileNavOpen ? 'flex' : 'hidden'
        } fixed inset-y-0 left-0 z-40 w-[236px] flex-col overflow-y-auto border-r border-[#e7e5da] bg-[#f6f5ef] text-[#18181b] lg:sticky lg:top-0 lg:flex lg:h-dvh`}
      >
        <div className="flex items-center gap-3 px-4 pt-5 pb-6">
          <HumanzeeMark size={38} />
          <div className="min-w-0">
            <div className="truncate text-[15px] leading-tight font-extrabold tracking-[-.02em] text-[#111111]">
              Humanzee PM
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-zinc-600">
              <span className="truncate">{activeWorkspace?.name ?? 'Humanzee Labs'}</span>
              {isExec && (
                <span className="rounded bg-[#111111] px-1.5 py-0.5 text-[10px] font-bold text-[#F5E600]">
                  EXEC
                </span>
              )}
            </div>
          </div>
        </div>

        <nav aria-label="Workspace navigation" className="px-3">
          <p className="px-2.5 pb-1.5 text-xs font-bold tracking-[.11em] text-zinc-500 uppercase">
            Workspace
          </p>
          {(
            [
              { id: 'master', name: 'Master Board', icon: 'board' },
              { id: 'inbox', name: 'Inbox', icon: 'inbox' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              aria-current={scope === item.id ? 'page' : undefined}
              onClick={() => navigate(item.id)}
              className={navRow(scope === item.id)}
            >
              <Icon name={item.icon} size={17} />
              {item.name}
              {item.id === 'inbox' && inboxCount > 0 && (
                <span className="ml-auto rounded-md bg-[#111111] px-1.5 py-0.5 text-xs font-bold text-[#F5E600]">
                  {inboxCount}
                </span>
              )}
            </button>
          ))}

          <div className="mt-5 border-t border-[#e5e3d8] pt-4">
            <p className="px-2.5 pb-1.5 text-xs font-bold tracking-[.11em] text-zinc-500 uppercase">
              {isExec ? 'Team to-dos' : 'My to-dos'}
            </p>
            {sidebarMembers.map((m) => {
              const idx = memberIndexById.get(m.user_id) ?? 0;
              return (
                <button
                  key={m.user_id}
                  aria-current={
                    scope === 'member' && selectedMemberId === m.user_id ? 'page' : undefined
                  }
                  onClick={() => navigate('member', undefined, m.user_id)}
                  className={navRow(scope === 'member' && selectedMemberId === m.user_id)}
                >
                  <Avatar member={m} index={idx} />
                  <span className="truncate">
                    {isExec ? getMemberDisplay(m) : 'My to-do list'}
                  </span>
                  <span className="ml-auto text-xs font-semibold tabular-nums text-zinc-600">
                    {
                      issues.filter(
                        (item) =>
                          item.assignee_id === m.user_id && getStatusName(item) !== 'Done'
                      ).length
                    }
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-5 border-t border-[#e5e3d8] pt-4">
            <div className="flex items-center justify-between px-2.5 pb-1.5">
              <p className="text-xs font-bold tracking-[.11em] text-zinc-500 uppercase">
                Projects
              </p>
              {isExec && (
                <button
                  type="button"
                  aria-label="Create project"
                  onClick={() => setNewProjectOpen(true)}
                  className="grid size-6 place-items-center rounded text-zinc-600 hover:bg-[#fef6b8] hover:text-[#111111]"
                >
                  <Icon name="plus" size={14} />
                </button>
              )}
            </div>
            {projects.map((p) => {
              const theme = PROJECT_THEME[p.key] ?? {
                icon: 'grid' as const,
                style: 'bg-[#111111] text-[#F5E600]',
              };
              return (
                <button
                  key={p.id}
                  aria-current={
                    scope === 'project' && selectedProjectId === p.id ? 'page' : undefined
                  }
                  onClick={() => navigate('project', p.id)}
                  className={navRow(scope === 'project' && selectedProjectId === p.id)}
                >
                  <span
                    className={`grid size-6 shrink-0 place-items-center rounded-md ${theme.style}`}
                  >
                    <Icon name={theme.icon} size={13} />
                  </span>
                  <span className="truncate">{p.name}</span>
                  <span className="ml-auto text-xs font-semibold text-zinc-500">
                    {p.key}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="mt-auto px-4 pt-8 pb-4">
          {isExec && (
            <button
              type="button"
              onClick={() => setAccessOpen(true)}
              className="mb-3 flex min-h-10 w-full items-center gap-2 rounded-lg border border-[#dfddd1] bg-white px-2.5 text-xs font-semibold text-[#18181b] hover:bg-[#fef9c3]"
            >
              <Icon name="people" size={15} />
              Team access
            </button>
          )}
          <div className="flex items-center gap-2 border-t border-[#e5e3d8] pt-4 text-sm font-medium text-zinc-700">
            <span
              className={`size-2 shrink-0 rounded-full ${
                realtimeStatus === 'connected' && !syncError
                  ? 'bg-[#367054]'
                  : 'bg-[#d9b800]'
              }`}
            />
            {saving
              ? 'Saving changes'
              : syncError
              ? 'Sync unavailable'
              : realtimeStatus === 'paused'
              ? 'Realtime paused'
              : 'Shared workspace'}
          </div>
          {meQuery.data?.user.email && (
            <p className="mt-1 truncate text-xs text-zinc-500">
              {meQuery.data.user.email}
            </p>
          )}
          <button
            onClick={() => void signOut()}
            className={`${neutral} mt-3 w-full`}
            disabled={saving}
          >
            Sign out
            <Icon name="arrow" size={15} />
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="flex min-h-[63px] flex-wrap items-center justify-between gap-2 border-b border-[#ecebe2] bg-white px-4 py-2 sm:px-7 lg:px-9">
          <div className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-zinc-600">
            <button
              aria-label="Open navigation"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
              className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[#f4f3ec] lg:hidden"
            >
              <Icon name="menu" />
            </button>
            <span className="hidden sm:inline">
              {scope === 'member'
                ? isExec
                  ? 'Team to-dos'
                  : 'My to-dos'
                : scope === 'project'
                ? 'Projects'
                : 'Workspace'}
            </span>
            <span aria-hidden="true" className="hidden text-zinc-400 sm:block">
              /
            </span>
            <span className="truncate font-semibold text-[#111111]">{pageTitle}</span>
          </div>
          <div className="relative min-w-0 w-full sm:w-auto">
            <Icon
              name="search"
              size={17}
              className="pointer-events-none absolute top-3.5 left-3 text-zinc-500"
            />
            <input
              ref={searchRef}
              aria-label="Search tasks"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks…"
              className="min-h-11 w-full rounded-lg border border-[#e5e3d8] bg-[#faf9f4] pr-14 pl-9 text-sm placeholder:text-zinc-500 sm:w-[224px]"
            />
            {!search && (
              <kbd className="pointer-events-none absolute top-2.5 right-2.5 rounded border border-[#e5e3d8] bg-white px-1.5 py-0.5 font-sans text-xs font-semibold text-zinc-600">
                ⌘ K
              </kbd>
            )}
            {search && (
              <button
                aria-label="Clear search"
                onClick={() => {
                  setSearch('');
                  searchRef.current?.focus();
                }}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-zinc-600 hover:bg-[#f0efe7]"
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] px-4 pt-7 pb-8 sm:px-7 lg:px-9 lg:pt-9">
          <section aria-label="Task overview">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-bold tracking-[.13em] text-[#111111] uppercase">
                  <span className="grid size-9 place-items-center rounded-[10px] bg-[#111111] text-[#F5E600]">
                    <Icon
                      name={
                        scope === 'project'
                          ? activeProjectTheme.icon
                          : scope === 'member'
                          ? 'user'
                          : scope === 'inbox'
                          ? 'inbox'
                          : 'board'
                      }
                      size={19}
                    />
                  </span>
                  {scope === 'master'
                    ? 'Humanzee Labs · Overview'
                    : scope === 'project'
                    ? `Project / ${activeProject?.key ?? ''}`
                    : scope === 'member'
                    ? 'Personal checklist'
                    : 'Upcoming work'}
                </div>
                <h1 className="mt-3 font-display text-[35px] leading-[1.06] font-bold tracking-[-.05em] text-[#111111] sm:text-[44px]">
                  {pageTitle}
                </h1>
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 sm:text-[15px]">
                  {pageSubtitle}
                </p>
              </div>
              <button disabled={!canWrite} onClick={() => newTask()} className={primary}>
                <Icon name="plus" size={18} />
                New task
              </button>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {(
                [
                  { title: 'Total tasks', value: base.length, icon: 'stack' },
                  { title: 'In progress', value: inProgressCount, icon: 'clock' },
                  { title: 'Completed', value: doneCount, icon: 'check' },
                  { title: 'Completion', value: `${percent}%`, icon: 'circle' },
                ] as const
              ).map((metric, i) => (
                <div
                  key={metric.title}
                  className={`min-w-0 rounded-xl border px-3 py-3 sm:px-4 ${
                    i === 3
                      ? 'border-[#e8db68] bg-[#fefbe8]'
                      : 'border-[#ecebe2] bg-[#faf9f4]'
                  }`}
                >
                  <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-600">
                    <Icon name={metric.icon} size={15} />
                    {metric.title}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-2xl font-semibold tracking-[-.04em] tabular-nums text-[#111111]">
                      {metric.value}
                    </span>
                    {i === 3 && (
                      <div
                        role="progressbar"
                        aria-label="Tasks completed"
                        aria-valuenow={percent}
                        className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-[#e6e2ba]"
                      >
                        <div
                          className="h-full rounded-full bg-[#111111]"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {issuesQuery.isLoading && (
            <p role="status" className="mt-4 text-sm text-zinc-600">
              Loading shared tasks…
            </p>
          )}
          {syncError && (
            <p role="alert" className="mt-4 rounded-lg bg-[#f8efe7] p-3 text-sm text-[#7a4926]">
              {syncError}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-b border-[#e9e7dc] pb-2">
            <div
              className="flex flex-wrap items-center gap-1 rounded-[10px] bg-[#f3f2eb] p-1"
              aria-label="Task view"
            >
              {scope === 'member'
                ? (['Open', 'Completed', 'All'] as const).map((mode) => (
                    <button
                      key={mode}
                      aria-pressed={completion === mode}
                      onClick={() => setCompletion(mode)}
                      className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${
                        completion === mode
                          ? 'bg-[#111111] text-[#F5E600] shadow-sm'
                          : 'text-zinc-600 hover:bg-white/80'
                      }`}
                    >
                      {mode}
                    </button>
                  ))
                : (['Board', 'List'] as const).map((mode) => (
                    <button
                      key={mode}
                      aria-pressed={view === mode}
                      onClick={() => setView(mode)}
                      className={`flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold ${
                        view === mode
                          ? 'bg-[#111111] text-[#F5E600] shadow-sm'
                          : 'text-zinc-600 hover:bg-white/80'
                      }`}
                    >
                      <Icon name={mode === 'Board' ? 'board' : 'list'} size={16} />
                      {mode}
                    </button>
                  ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(query || activeFilterCount > 0) && (
                <span className="px-1 text-sm text-zinc-600" role="status">
                  {visible.length} shown
                </span>
              )}
              <button
                onClick={() => setFiltersOpen(!filtersOpen)}
                aria-controls="issue-filters"
                aria-expanded={filtersOpen}
                className={neutral}
              >
                <Icon name="filter" size={17} />
                Filter & sort
                {activeFilterCount > 0 && (
                  <span className="rounded bg-[#111111] px-1.5 text-xs font-bold text-[#F5E600]">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {filtersOpen && (
            <div
              id="issue-filters"
              className="mt-3 flex flex-wrap items-end gap-3 rounded-xl border border-[#e5e3d8] bg-[#faf9f4] p-3"
            >
              {scope !== 'project' && (
                <Field label="Project">
                  <select
                    className={inputClass}
                    value={projectFilter}
                    onChange={(e) => setProjectFilter(e.target.value)}
                  >
                    <option value="">All projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label="Priority">
                <select
                  className={inputClass}
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as Priority | '')}
                >
                  <option value="">All priorities</option>
                  {PRIORITY_ORDER.map((x) => (
                    <option key={x} value={x}>
                      {PRIORITY_META[x].label}
                    </option>
                  ))}
                </select>
              </Field>
              {scope !== 'member' && (
                <Field label="Assignee">
                  <select
                    className={inputClass}
                    value={assigneeFilter}
                    onChange={(e) => setAssigneeFilter(e.target.value)}
                  >
                    <option value="">All assignees</option>
                    {members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {getMemberDisplay(m)}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label="Sort by">
                <select
                  className={inputClass}
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  {['Board order', 'Due date', 'Priority', 'Title'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <button
                className={`${control} text-[#111111] hover:bg-[#fef6b8]`}
                onClick={() => {
                  setPriorityFilter('');
                  setAssigneeFilter('');
                  setProjectFilter('');
                  setSort('Board order');
                }}
              >
                Reset filters
              </button>
            </div>
          )}

          {activeView === 'Board' ? (
            <div className="mt-4 grid grid-cols-1 items-start gap-3 sm:grid-cols-2 md:grid-cols-3 min-[1230px]:grid-cols-5">
              {STATUSES.map((status) => {
                const items = visible.filter((item) => getStatusName(item) === status.id);
                const newInColumn = () => newTask(status.id);
                return (
                  <section
                    key={status.id}
                    aria-label={`${status.id} column`}
                    onDragOver={(e) => {
                      if (dragIssueId && canWrite) {
                        e.preventDefault();
                        setDropZone(status.id);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (
                        !e.currentTarget.contains(
                          e.relatedTarget instanceof Node ? e.relatedTarget : null
                        )
                      ) {
                        setDropZone(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (canWrite) moveIssue(status.id);
                    }}
                    className={`min-w-0 rounded-xl border p-2 ${
                      dropZone === status.id
                        ? 'border-[#111111] bg-[#fefbe8]'
                        : `border-black/[.04] ${status.lane}`
                    }`}
                  >
                    <div className="flex min-h-11 min-w-0 items-center gap-1.5 pl-1">
                      <h2
                        className="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-semibold leading-tight"
                        style={{ background: status.soft, color: status.color }}
                      >
                        <StatusMark status={status} />
                        {status.id}
                      </h2>
                      <span className="text-xs font-semibold tabular-nums text-zinc-600">
                        {items.length}
                      </span>
                      <button
                        aria-label={`Add task to ${status.id}`}
                        disabled={!canWrite}
                        onClick={newInColumn}
                        className="ml-auto grid size-11 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-white"
                      >
                        <Icon name="plus" size={16} />
                      </button>
                    </div>
                    <div className="mt-1 grid gap-2.5">
                      {items.map((item) => {
                        const assignee = item.assignee_id
                          ? members.find((m) => m.user_id === item.assignee_id)
                          : undefined;
                        const assigneeIdx = item.assignee_id
                          ? memberIndexById.get(item.assignee_id) ?? 0
                          : 0;
                        const editable = canWrite && canEditIssue(item);
                        return (
                          <IssueCard
                            key={item.id}
                            issue={item}
                            issueKey={getIssueKey(item)}
                            statusName={status.id}
                            assignee={assignee}
                            assigneeIdx={assigneeIdx}
                            draggableEnabled={editable}
                            open={() => openIssue(item)}
                            start={() => {
                              if (editable) setDragIssueId(item.id);
                            }}
                            end={() => {
                              setDragIssueId('');
                              setDropZone(null);
                            }}
                            drop={() => {
                              if (canWrite) moveIssue(status.id, item.id);
                            }}
                          />
                        );
                      })}
                    </div>
                    {items.length === 0 && (
                      <p className="px-2 pt-3 pb-1 text-sm text-zinc-500">
                        {query || activeFilterCount ? 'No matching tasks' : 'No tasks yet'}
                      </p>
                    )}
                    <button
                      disabled={!canWrite}
                      onClick={newInColumn}
                      className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-medium text-zinc-600 hover:bg-white"
                    >
                      <Icon name="plus" size={15} />
                      Add task
                    </button>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-[#e5e3d8] bg-white">
              <div
                aria-hidden="true"
                className="hidden grid-cols-[minmax(0,2.4fr)_1fr_1fr_1fr_1fr] gap-2 rounded-t-xl border-b border-[#e5e3d8] bg-[#f6f5ef] px-4 py-3 text-sm font-semibold text-zinc-700 md:grid"
              >
                <span className="pl-11">Task</span>
                <span>Status</span>
                <span>Priority</span>
                <span>{scope === 'member' ? 'Project' : 'Assignee'}</span>
                <span>Due date</span>
              </div>
              {visible.map((item) => {
                const statusName = getStatusName(item);
                const statusMeta =
                  STATUSES.find((s) => s.id === statusName) ?? STATUSES[1];
                const assignee = item.assignee_id
                  ? members.find((m) => m.user_id === item.assignee_id)
                  : undefined;
                const assigneeIdx = item.assignee_id
                  ? memberIndexById.get(item.assignee_id) ?? 0
                  : 0;
                const proj = projectById.get(item.project_id);
                const editable = canWrite && canEditIssue(item);
                return (
                  <div
                    key={item.id}
                    className="grid min-h-14 grid-cols-2 items-center gap-x-2 gap-y-1 border-b border-[#efeee8] px-3 py-2 text-sm last:rounded-b-xl last:border-b-0 hover:bg-[#faf9f4] md:grid-cols-[minmax(0,2.4fr)_1fr_1fr_1fr_1fr] md:px-4"
                  >
                    <div className="col-span-2 flex min-w-0 items-center md:col-span-1">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={statusName === 'Done'}
                        aria-label={`${item.title} completed`}
                        disabled={!editable}
                        onClick={() => toggleComplete(item)}
                        className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[#fef6b8] disabled:opacity-40"
                      >
                        <span
                          className={`grid size-[17px] place-items-center rounded-[5px] border ${
                            statusName === 'Done'
                              ? 'border-[#111111] bg-[#111111] text-[#F5E600]'
                              : 'border-zinc-400 bg-white'
                          }`}
                        >
                          {statusName === 'Done' && <Icon name="check" size={13} />}
                        </span>
                      </button>
                      <button
                        onClick={() => openIssue(item)}
                        className="min-h-11 min-w-0 rounded py-1 text-left font-semibold break-words hover:underline"
                      >
                        <span className="mr-2 text-xs font-medium text-zinc-500">
                          {getIssueKey(item)}
                        </span>
                        <span
                          className={
                            statusName === 'Done' ? 'text-zinc-500 line-through' : ''
                          }
                        >
                          {item.title}
                        </span>
                      </button>
                    </div>
                    <span className="flex items-center gap-1.5">
                      <StatusMark status={statusMeta} />
                      {statusName}
                    </span>
                    <span>
                      <PriorityBadge value={item.priority} />
                    </span>
                    <span className="flex min-w-0 items-center gap-2 text-zinc-700">
                      {scope === 'member' ? (
                        <span className="truncate">{proj?.name ?? '—'}</span>
                      ) : (
                        <>
                          <Avatar member={assignee} index={assigneeIdx} />
                          <span className="truncate font-medium text-[#18181b]">
                            {assignee ? getMemberDisplay(assignee) : 'Unassigned'}
                          </span>
                        </>
                      )}
                    </span>
                    <span className="text-zinc-600">
                      {item.due_date ? shortDate(item.due_date) : '—'}
                    </span>
                  </div>
                );
              })}
              {!visible.length && (
                <p className="p-8 text-center text-sm text-zinc-600">
                  {scope === 'member' &&
                  completion === 'Open' &&
                  !query &&
                  !activeFilterCount
                    ? 'No open tasks on this list.'
                    : 'No tasks match this view.'}
                </p>
              )}
            </div>
          )}

          <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#ecebe2] pt-4 text-sm text-zinc-600">
            <span>
              {activeView === 'Board'
                ? 'Drag tasks between columns, or open a task to edit its status.'
                : 'Check off a task to complete it in every view.'}
            </span>
            <span className="inline-flex items-center gap-2">
              <HumanzeeMark size={18} />
              Humanzee Labs · Real-time workspace sync active
            </span>
          </footer>
        </main>
      </div>

      {/* Right Slide-Over Task Details Dialog */}
      <dialog
        ref={dialogRef}
        aria-labelledby="issue-heading"
        onCancel={(e) => {
          e.preventDefault();
          if (!saving) setDraft(null);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && !saving) setDraft(null);
        }}
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[520px] border-0 bg-white text-[#18181b] shadow-2xl backdrop:bg-black/45"
      >
        {draft && (
          <form key={draft.id || 'new'} onSubmit={saveDraft} className="flex min-h-full flex-col">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#e5e3d8] bg-white px-5 py-3 sm:px-6">
              <div>
                <p className="text-xs font-bold tracking-[.1em] text-zinc-500 uppercase">
                  {draft.id
                    ? `${getIssueKey(issues.find((i) => i.id === draft.id)!)} · v${draft.version}`
                    : projectById.get(draft.project_id)?.key ?? 'TASK'}
                </p>
                <h2 id="issue-heading" className="font-display text-xl font-bold">
                  {draft.id ? 'Task details' : 'New task'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close task"
                disabled={saving}
                onClick={() => setDraft(null)}
                className="grid size-11 place-items-center rounded-lg text-zinc-600 hover:bg-[#f4f3ec]"
              >
                <Icon name="close" size={20} />
              </button>
            </div>

            <div className="grid gap-4 px-5 py-5 sm:px-6">
              {draft.readOnly && (
                <p className="rounded-lg border border-[#e8db68] bg-[#fefbe8] p-3 text-xs font-medium text-[#111111]">
                  Assigned to another team member — only execs can edit this task, though you can leave a comment below.
                </p>
              )}

              <Field label="Title">
                <input
                  autoFocus
                  required
                  disabled={draft.readOnly}
                  maxLength={300}
                  className={inputClass}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="What needs to get done?"
                />
              </Field>

              {!draft.id && (
                <Field label="Project">
                  <select
                    className={inputClass}
                    value={draft.project_id}
                    onChange={(e) => setDraft({ ...draft, project_id: e.target.value })}
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#27272a]">
                    Description
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewDesc(!previewDesc)}
                    className="text-xs font-semibold text-[#111111] underline decoration-[#d9c800]"
                  >
                    {previewDesc ? 'Edit Markdown' : 'Preview'}
                  </button>
                </div>
                {previewDesc || draft.readOnly ? (
                  <div className="min-h-[108px] rounded-lg border border-[#dedcd2] bg-[#faf9f4] p-3">
                    <MarkdownRenderer content={draft.description_md} />
                  </div>
                ) : (
                  <textarea
                    rows={4}
                    maxLength={50000}
                    className={`${inputClass} resize-y py-2`}
                    value={draft.description_md}
                    onChange={(e) =>
                      setDraft({ ...draft, description_md: e.target.value })
                    }
                    placeholder="Add context or acceptance criteria…"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Status">
                  <select
                    disabled={draft.readOnly}
                    className={inputClass}
                    value={draft.status}
                    onChange={(e) =>
                      setDraft({ ...draft, status: e.target.value as StatusName })
                    }
                  >
                    {STATUSES.map((s) => (
                      <option key={s.id}>{s.id}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Priority">
                  <select
                    disabled={draft.readOnly}
                    className={inputClass}
                    value={draft.priority}
                    onChange={(e) =>
                      setDraft({ ...draft, priority: e.target.value as Priority })
                    }
                  >
                    {PRIORITY_ORDER.map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_META[p].label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Assignee">
                  <select
                    disabled={draft.readOnly || !isExec}
                    className={inputClass}
                    value={draft.assignee_id}
                    onChange={(e) => setDraft({ ...draft, assignee_id: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {getMemberDisplay(m)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Due date">
                  <input
                    disabled={draft.readOnly}
                    type="date"
                    className={inputClass}
                    value={draft.due_date}
                    onChange={(e) => setDraft({ ...draft, due_date: e.target.value })}
                  />
                </Field>
              </div>

              <Field label="Labels">
                <input
                  disabled={draft.readOnly}
                  className={inputClass}
                  value={draft.labelsText}
                  onChange={(e) => setDraft({ ...draft, labelsText: e.target.value })}
                  placeholder="Design, Engineering, …"
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Git branch">
                  <input
                    disabled={draft.readOnly}
                    className={inputClass}
                    value={draft.git_branch}
                    onChange={(e) => setDraft({ ...draft, git_branch: e.target.value })}
                    placeholder="feature/issue-name"
                  />
                </Field>
                <Field label="Pull request URL">
                  <input
                    disabled={draft.readOnly}
                    type="url"
                    className={inputClass}
                    value={draft.pr_url}
                    onChange={(e) => setDraft({ ...draft, pr_url: e.target.value })}
                    placeholder="https://…"
                  />
                </Field>
              </div>

              {draft.id && (
                <section className="grid gap-3 border-t border-[#e5e3d8] pt-4">
                  <h3 className="font-bold">
                    Comments{' '}
                    <span className="text-sm text-zinc-500">
                      ({draftCommentsQuery.data?.length ?? 0})
                    </span>
                  </h3>
                  {(draftCommentsQuery.data ?? []).map((c) => (
                    <div
                      key={c.id}
                      className="rounded-lg bg-[#f6f5ef] p-3 text-sm break-words"
                    >
                      <div className="mb-1 flex items-center justify-between text-xs text-zinc-500">
                        <span className="font-semibold text-[#111111]">
                          {c.author_name ?? 'Member'}
                        </span>
                        <span>{new Date(c.created_at).toLocaleString()}</span>
                      </div>
                      <MarkdownRenderer content={c.body_md} />
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <input
                      aria-label="Comment"
                      maxLength={20000}
                      className={`${inputClass} min-w-0 flex-1`}
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddComment();
                        }
                      }}
                      placeholder="Write a comment…"
                    />
                    <button
                      type="button"
                      disabled={
                        !commentText.trim() || !canWrite || addCommentMutation.isPending
                      }
                      className={`${neutral} disabled:cursor-not-allowed disabled:bg-zinc-100`}
                      onClick={() => void handleAddComment()}
                    >
                      {addCommentMutation.isPending ? 'Posting…' : 'Post'}
                    </button>
                  </div>
                </section>
              )}
            </div>

            {editError && (
              <p role="alert" className="mx-5 mb-4 rounded-lg bg-[#faeee7] p-3 text-sm text-[#84492d]">
                {editError}
              </p>
            )}

            <div className="sticky bottom-0 mt-auto flex flex-wrap justify-end gap-2 border-t border-[#e5e3d8] bg-white px-5 py-3 sm:px-6">
              {draft.id && isExec && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteDraft()}
                  className={`${neutral} mr-auto text-[#9a354d] hover:bg-[#ffebef]`}
                >
                  <Icon name="trash" size={15} />
                  Delete
                </button>
              )}
              {scope === 'inbox' && draft.id && (
                <button
                  type="button"
                  onClick={() => {
                    const id = draft.id;
                    const issue = issues.find((i) => i.id === id);
                    setDismissedInboxIds((prev) => [...prev, id]);
                    setDraft(null);
                    setNotice(
                      `${issue ? getIssueKey(issue) : 'Task'} dismissed from inbox`
                    );
                  }}
                  className={neutral}
                >
                  Dismiss from inbox
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => setDraft(null)}
                className={neutral}
              >
                Cancel
              </button>
              {!draft.readOnly && (
                <button type="submit" disabled={!canWrite} className={primary}>
                  {saving ? 'Saving…' : draft.id ? 'Save changes' : 'Create task'}
                </button>
              )}
            </div>
          </form>
        )}
      </dialog>

      {/* New Project Modal (Execs only) */}
      {newProjectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#e5e3d8] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#111111]">Create project</h2>
              <button
                type="button"
                onClick={() => setNewProjectOpen(false)}
                className="grid size-9 place-items-center rounded-lg hover:bg-[#f4f3ec]"
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            {projError && (
              <p role="alert" className="mt-3 rounded-lg bg-[#faeee7] p-3 text-sm text-[#84492d]">
                {projError}
              </p>
            )}
            <form onSubmit={handleCreateProject} className="mt-4 grid gap-3">
              <Field label="Project name">
                <input
                  required
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="Marketing"
                  className={inputClass}
                />
              </Field>
              <Field label="Key (2–8 uppercase letters/numbers)">
                <input
                  required
                  maxLength={8}
                  pattern="[A-Z0-9]{2,8}"
                  value={newProjKey}
                  onChange={(e) => setNewProjKey(e.target.value.toUpperCase())}
                  placeholder="MKT"
                  className={inputClass}
                />
              </Field>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewProjectOpen(false)}
                  className={neutral}
                >
                  Cancel
                </button>
                <button type="submit" disabled={projCreating} className={primary}>
                  {projCreating ? 'Creating…' : 'Create project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Team Access / Allowed Emails Modal (Execs only) */}
      {accessOpen && activeWorkspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-[#e5e3d8] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#111111]">Team access</h2>
                <p className="text-xs text-zinc-600">
                  Execs (Owner/Admin) have full access to OPS, LGL & all to-do lists. Members see Dots & Humanzee Platform + their own to-do list.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccessOpen(false)}
                className="grid size-9 place-items-center rounded-lg hover:bg-[#f4f3ec]"
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            {allowError && (
              <p role="alert" className="mt-3 rounded-lg bg-[#faeee7] p-3 text-sm text-[#84492d]">
                {allowError}
              </p>
            )}

            <form onSubmit={handleAddAllowedEmail} className="mt-4 grid gap-2 sm:grid-cols-[1fr_1.4fr_auto_auto]">
              <input
                type="text"
                value={allowNameInput}
                onChange={(e) => setAllowNameInput(e.target.value)}
                placeholder="Name"
                className={inputClass}
              />
              <input
                type="email"
                required
                value={allowEmailInput}
                onChange={(e) => setAllowEmailInput(e.target.value)}
                placeholder="teammate@gmail.com"
                className={inputClass}
              />
              <select
                value={allowRoleInput}
                onChange={(e) => setAllowRoleInput(e.target.value as Role)}
                className="min-h-11 rounded-lg border border-[#dedcd2] bg-white px-3 text-sm text-[#18181b]"
              >
                <option value="member">Member</option>
                <option value="admin">Exec (Admin)</option>
              </select>
              <button type="submit" className={primary}>
                Allow
              </button>
            </form>

            <div className="mt-4 max-h-64 space-y-2 overflow-y-auto">
              {(allowedEmailsQuery.data ?? []).map((entry) => {
                const joined = members.some(
                  (m) => m.email?.toLowerCase() === entry.email.toLowerCase()
                );
                return (
                  <div
                    key={entry.email}
                    className="flex items-center justify-between rounded-lg border border-[#ecebe2] bg-[#faf9f4] px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-[#111111]">
                          {entry.display_name || entry.email}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            entry.role === 'owner' || entry.role === 'admin'
                              ? 'bg-[#111111] text-[#F5E600]'
                              : 'bg-zinc-200 text-zinc-700'
                          }`}
                        >
                          {entry.role === 'member' ? 'Member' : `Exec (${entry.role})`}
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {joined ? '· Joined' : '· Pending sign-up'}
                        </span>
                      </div>
                      {entry.display_name && (
                        <div className="truncate text-xs text-zinc-500">{entry.email}</div>
                      )}
                    </div>
                    {entry.role !== 'owner' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.removeAllowedEmail(activeWorkspace.id, entry.email);
                          await queryClient.invalidateQueries({
                            queryKey: ['allowed-emails', activeWorkspace.id],
                          });
                        }}
                        className="text-xs font-semibold text-[#984331] hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="fixed right-4 bottom-4 z-50 max-w-[calc(100%-2rem)] rounded-xl bg-[#111111] px-4 py-3 text-sm font-semibold text-[#F5E600] shadow-lg ring-1 ring-[#F5E600]/30"
        >
          {notice}
        </div>
      )}
    </div>
  );
}

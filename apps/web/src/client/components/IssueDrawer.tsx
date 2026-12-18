import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  formatIssueKey,
  type Issue,
  type Priority,
  type Project,
  type State,
  type WorkspaceMember,
} from '@humanzee/core';
import {
  AlertTriangle,
  ExternalLink,
  GitBranch,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { MarkdownEditor } from './MarkdownEditor';
import { MarkdownRenderer } from './MarkdownRenderer';

interface IssueDrawerProps {
  issue: Issue | null;
  project: Project;
  states: State[];
  members: WorkspaceMember[];
  onClose: () => void;
  onSave: (
    issue: Issue,
    patch: {
      title?: string;
      description_md?: string;
      state_id?: string;
      priority?: Priority;
      assignee_id?: string | null;
      due_date?: string | null;
      labels?: string[];
      git_branch?: string | null;
      pr_url?: string | null;
    }
  ) => Promise<void>;
}

export function IssueDrawer({
  issue,
  project,
  states,
  members,
  onClose,
  onSave,
}: IssueDrawerProps) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [stateId, setStateId] = useState('');
  const [priority, setPriority] = useState<Priority>('none');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>('');
  const [labelsInput, setLabelsInput] = useState('');
  const [gitBranch, setGitBranch] = useState('');
  const [prUrl, setPrUrl] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!issue) return;
    setTitle(issue.title);
    setDescription(issue.description_md);
    setStateId(issue.state_id);
    setPriority(issue.priority);
    setAssigneeId(issue.assignee_id ?? '');
    setDueDate(issue.due_date ?? '');
    setLabelsInput(issue.labels.join(', '));
    setGitBranch(issue.git_branch ?? '');
    setPrUrl(issue.pr_url ?? '');
    setSaveError(null);
  }, [issue]);

  const commentsQuery = useQuery({
    queryKey: ['comments', issue?.id],
    enabled: Boolean(issue?.id),
    queryFn: async () => {
      const res = await api.listComments(issue!.id);
      return res.comments;
    },
  });

  const addCommentMutation = useMutation({
    mutationFn: (bodyMd: string) => api.addComment(issue!.id, bodyMd),
    onSuccess: () => {
      setCommentBody('');
      void queryClient.invalidateQueries({ queryKey: ['comments', issue?.id] });
    },
  });

  if (!issue) return null;

  const issueKey = formatIssueKey(project.key, issue.seq_id);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const labels = labelsInput
        .split(',')
        .map((l) => l.trim())
        .filter(Boolean);

      await onSave(issue, {
        title: title.trim() || issue.title,
        description_md: description,
        state_id: stateId,
        priority,
        assignee_id: assigneeId || null,
        due_date: dueDate || null,
        labels,
        git_branch: gitBranch.trim() || null,
        pr_url: prUrl.trim() || null,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setSaveError(
          '409 Version Conflict: Someone else updated this issue. Latest data has been synced—review and save again.'
        );
      } else {
        setSaveError(err instanceof Error ? err.message : 'Failed to save issue');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    addCommentMutation.mutate(commentBody.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-300 border border-indigo-500/30">
              {issueKey}
            </span>
            <span className="font-mono text-xs text-zinc-500">
              version {issue.version}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {saveError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              <span>{saveError}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-base font-semibold text-zinc-100 focus:border-indigo-500 focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1">
                  State
                </label>
                <select
                  value={stateId}
                  onChange={(e) => setStateId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
                >
                  {states.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                  <option value="none">None</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1">
                  Assignee
                </label>
                <select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.display_name ?? m.email ?? m.user_id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1">
                  Labels (comma-separated)
                </label>
                <input
                  type="text"
                  value={labelsInput}
                  onChange={(e) => setLabelsInput(e.target.value)}
                  placeholder="frontend, sync, security"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1">
                  <GitBranch className="h-3 w-3" /> Git Branch
                </label>
                <input
                  type="text"
                  value={gitBranch}
                  onChange={(e) => setGitBranch(e.target.value)}
                  placeholder="feat/dots-12-sync"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs font-mono text-zinc-200 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1">
                  <ExternalLink className="h-3 w-3" /> PR URL
                </label>
                <input
                  type="url"
                  value={prUrl}
                  onChange={(e) => setPrUrl(e.target.value)}
                  placeholder="https://github.com/..."
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1">
                Description (Tiptap / Sanitized Markdown)
              </label>
              <MarkdownEditor
                value={description}
                onChange={setDescription}
                minHeightClass="min-h-[140px]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-zinc-800 px-3.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>

          <div className="border-t border-zinc-800 pt-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <MessageSquare className="h-3.5 w-3.5" />
              Comments ({commentsQuery.data?.length ?? 0})
            </div>

            <div className="space-y-3">
              {(commentsQuery.data ?? []).map((c) => {
                const author = members.find((m) => m.user_id === c.author_id);
                return (
                  <div
                    key={c.id}
                    className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-3"
                  >
                    <div className="flex items-center justify-between text-xs text-zinc-400 mb-1.5">
                      <span className="font-medium text-zinc-200">
                        {c.author_name ?? author?.display_name ?? author?.email ?? 'Member'}
                      </span>
                      <span>{new Date(c.created_at).toLocaleString()}</span>
                    </div>
                    <MarkdownRenderer content={c.body_md} />
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleAddComment} className="space-y-2">
              <textarea
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Add a comment (Markdown supported, sanitized with rehype-sanitize)..."
                rows={3}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-200 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!commentBody.trim() || addCommentMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
                >
                  <Send className="h-3 w-3" />
                  {addCommentMutation.isPending ? 'Posting...' : 'Post Comment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

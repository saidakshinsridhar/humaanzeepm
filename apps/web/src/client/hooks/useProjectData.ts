import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateIssueInput, Issue, UpdateIssueInput } from '@humanzee/core';
import { ApiError, api } from '../lib/api';

export function useWorkspaceIssues(workspaceId: string | null) {
  return useQuery({
    queryKey: ['workspace-issues', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const res = await api.listWorkspaceIssues(workspaceId!);
      return res.issues;
    },
  });
}

export function useCreateIssueMutation(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, input }: { projectId: string; input: CreateIssueInput }) =>
      api.createIssue(projectId, input),
    onSuccess: ({ issue }) => {
      queryClient.setQueryData<Issue[]>(['workspace-issues', workspaceId], (prev = []) => {
        if (prev.some((i) => i.id === issue.id)) return prev;
        return [...prev, { ...issue, comment_count: 0 }];
      });
    },
  });
}

export function useUpdateIssueMutation(
  workspaceId: string | null,
  onConflict?: (err: ApiError, issueId: string) => void
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ issueId, input }: { issueId: string; input: UpdateIssueInput }) =>
      api.updateIssue(issueId, input),
    // <16ms optimistic UI update
    onMutate: async ({ issueId, input }) => {
      await queryClient.cancelQueries({ queryKey: ['workspace-issues', workspaceId] });
      const previous = queryClient.getQueryData<Issue[]>(['workspace-issues', workspaceId]);

      queryClient.setQueryData<Issue[]>(['workspace-issues', workspaceId], (old = []) =>
        old.map((item) => {
          if (item.id !== issueId) return item;
          const { expectedVersion: _, ...patch } = input;
          return {
            ...item,
            ...patch,
            updated_at: new Date().toISOString(),
          };
        })
      );

      return { previous };
    },
    onError: (err, { issueId }, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['workspace-issues', workspaceId], context.previous);
      }
      if (err instanceof ApiError && err.status === 409) {
        onConflict?.(err, issueId);
        void queryClient.invalidateQueries({ queryKey: ['workspace-issues', workspaceId] });
      }
    },
    onSuccess: ({ issue }) => {
      queryClient.setQueryData<Issue[]>(['workspace-issues', workspaceId], (old = []) =>
        old.map((item) =>
          item.id === issue.id
            ? { ...issue, comment_count: item.comment_count ?? issue.comment_count ?? 0 }
            : item
        )
      );
    },
  });
}

export function useDeleteIssueMutation(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (issueId: string) => api.deleteIssue(issueId),
    onSuccess: (_res, issueId) => {
      queryClient.setQueryData<Issue[]>(['workspace-issues', workspaceId], (old = []) =>
        old.filter((item) => item.id !== issueId)
      );
    },
  });
}

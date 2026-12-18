import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateIssueInput, Issue, UpdateIssueInput } from '@humanzee/core';
import { ApiError, api } from '../lib/api';

export function useProjectIssues(projectId: string | null) {
  return useQuery({
    queryKey: ['issues', projectId],
    enabled: Boolean(projectId),
    queryFn: async () => {
      const res = await api.listIssues(projectId!);
      return res.issues;
    },
  });
}

export function useCreateIssueMutation(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateIssueInput) => api.createIssue(projectId!, input),
    onSuccess: ({ issue }) => {
      queryClient.setQueryData<Issue[]>(['issues', projectId], (prev = []) => {
        if (prev.some((i) => i.id === issue.id)) return prev;
        return [...prev, issue];
      });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
    },
  });
}

export function useUpdateIssueMutation(
  projectId: string | null,
  onConflict?: (err: ApiError, issueId: string) => void
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ issueId, input }: { issueId: string; input: UpdateIssueInput }) =>
      api.updateIssue(issueId, input),
    // <16ms optimistic UI update
    onMutate: async ({ issueId, input }) => {
      await queryClient.cancelQueries({ queryKey: ['issues', projectId] });
      const previous = queryClient.getQueryData<Issue[]>(['issues', projectId]);

      queryClient.setQueryData<Issue[]>(['issues', projectId], (old = []) =>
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
        queryClient.setQueryData(['issues', projectId], context.previous);
      }
      if (err instanceof ApiError && err.status === 409) {
        onConflict?.(err, issueId);
        void queryClient.invalidateQueries({ queryKey: ['issues', projectId] });
      }
    },
    onSuccess: ({ issue }) => {
      queryClient.setQueryData<Issue[]>(['issues', projectId], (old = []) =>
        old.map((item) => (item.id === issue.id ? issue : item))
      );
    },
  });
}

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Issue,
  IssueComment,
  RealtimeEvent,
  RealtimePort,
  RealtimeSubscription,
} from '@humanzee/core';

/**
 * Single-channel-per-project Supabase Realtime adapter (`project:<id>`).
 * Keeps concurrent Realtime connections strictly <= 1 per active tab.
 */
export class SupabaseRealtimeAdapter implements RealtimePort {
  constructor(private readonly supabase: SupabaseClient) {}

  subscribeProject(
    projectId: string,
    onEvent: (event: RealtimeEvent) => void
  ): RealtimeSubscription {
    const channel = this.supabase
      .channel(`project:${projectId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'issues',
          filter: `project_id=eq.${projectId}`,
        },
        (payload) => {
          onEvent({
            type: 'issue.created',
            projectId,
            issue: payload.new as Issue,
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'issues',
          filter: `project_id=eq.${projectId}`,
        },
        (payload) => {
          onEvent({
            type: 'issue.updated',
            projectId,
            issue: payload.new as Issue,
          });
        }
      )
      .on(
        'broadcast',
        { event: 'comment.created' },
        (payload) => {
          const data = payload.payload as { issueId: string; comment: IssueComment };
          onEvent({
            type: 'comment.created',
            projectId,
            issueId: data.issueId,
            comment: data.comment,
          });
        }
      )
      .subscribe();

    return {
      unsubscribe: async () => {
        await this.supabase.removeChannel(channel);
      },
    };
  }
}

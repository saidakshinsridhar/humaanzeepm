import type { Issue, IssueComment } from '../domain/schemas.js';

export type RealtimeEvent =
  | { type: 'issue.created'; projectId: string; issue: Issue }
  | { type: 'issue.updated'; projectId: string; issue: Issue }
  | { type: 'comment.created'; projectId: string; issueId: string; comment: IssueComment };

export interface RealtimeSubscription {
  unsubscribe(): Promise<void> | void;
}

/**
 * Port for single-channel-per-project realtime pub/sub (`project:<id>`).
 */
export interface RealtimePort {
  subscribeProject(
    projectId: string,
    onEvent: (event: RealtimeEvent) => void
  ): RealtimeSubscription;
  publishProjectEvent?(event: RealtimeEvent): Promise<void> | void;
}

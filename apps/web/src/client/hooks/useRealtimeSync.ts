import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Issue } from '@humanzee/core';
import { api } from '../lib/api';
import { supabaseClient } from '../lib/supabase';

const TAB_HIDDEN_DISCONNECT_MS = 60_000;

export type RealtimeStatus = 'connecting' | 'connected' | 'paused';

/**
 * Single-channel-per-workspace Realtime subscription (`workspace:<id>`),
 * keeping concurrent connections strictly <= 1 per active tab.
 * Unsubscribes after tab is hidden > 60s and catches up with `?updated_since=` on focus/reconnect.
 */
export function useRealtimeSync(workspaceId: string | null) {
  const queryClient = useQueryClient();
  const lastSyncRef = useRef<string>(new Date().toISOString());
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<RealtimeStatus>('connecting');

  useEffect(() => {
    if (!workspaceId || !supabaseClient) return;
    lastSyncRef.current = new Date().toISOString();
    setStatus('connecting');

    const mergeDeltaIssues = (incoming: Issue[]) => {
      if (incoming.length === 0) return;
      queryClient.setQueryData<Issue[]>(['workspace-issues', workspaceId], (prev = []) => {
        const map = new Map(prev.map((i) => [i.id, i]));
        for (const item of incoming) {
          const existing = map.get(item.id);
          if (!existing || item.version >= existing.version) {
            map.set(item.id, {
              ...item,
              comment_count: item.comment_count ?? existing?.comment_count ?? 0,
            });
          }
        }
        return [...map.values()].sort((a, b) =>
          a.position < b.position ? -1 : a.position > b.position ? 1 : a.seq_id - b.seq_id
        );
      });
    };

    const runDeltaSync = async () => {
      try {
        const res = await api.listWorkspaceIssues(workspaceId, lastSyncRef.current);
        lastSyncRef.current = res.syncedAt;
        mergeDeltaIssues(res.issues);
      } catch {
        // Silent retry on next focus/event
      }
    };

    let activeChannel: ReturnType<NonNullable<typeof supabaseClient>['channel']> | null =
      null;

    const subscribe = () => {
      if (!supabaseClient || activeChannel) return;

      activeChannel = supabaseClient
        .channel(`workspace:${workspaceId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'issues',
            filter: `workspace_id=eq.${workspaceId}`,
          },
          (payload) => {
            if (payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
              mergeDeltaIssues([payload.new as Issue]);
              lastSyncRef.current = new Date().toISOString();
            }
          }
        )
        .subscribe((subState) => {
          if (subState === 'SUBSCRIBED') {
            setStatus('connected');
            void runDeltaSync();
          }
        });
    };

    const unsubscribe = () => {
      if (activeChannel && supabaseClient) {
        void supabaseClient.removeChannel(activeChannel);
        activeChannel = null;
        setStatus('paused');
      }
    };

    subscribe();

    const handleVisibility = () => {
      if (document.hidden) {
        hideTimerRef.current = setTimeout(() => {
          unsubscribe();
        }, TAB_HIDDEN_DISCONNECT_MS);
      } else {
        if (hideTimerRef.current) {
          clearTimeout(hideTimerRef.current);
          hideTimerRef.current = null;
        }
        if (!activeChannel) {
          subscribe();
        }
        void runDeltaSync();
      }
    };

    const handleFocus = () => {
      void runDeltaSync();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      unsubscribe();
    };
  }, [workspaceId, queryClient]);

  return { status };
}

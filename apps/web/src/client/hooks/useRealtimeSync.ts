import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Issue } from '@humanzee/core';
import { api } from '../lib/api';
import { supabaseClient } from '../lib/supabase';

const TAB_HIDDEN_DISCONNECT_MS = 60_000;

export type RealtimeStatus = 'connected' | 'paused' | 'demo';

/**
 * Enforces PRD Realtime Guardrails:
 * 1. Opens at most 1 channel per active project (`project:<id>`).
 * 2. Unsubscribes if tab is hidden > 60s to stay below 200 concurrent connections.
 * 3. Fetches delta updates (`?updated_since=`) on window.focus & reconnect.
 */
export function useRealtimeSync(projectId: string | null) {
  const queryClient = useQueryClient();
  const lastSyncRef = useRef<string>(new Date().toISOString());
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<RealtimeStatus>(
    supabaseClient ? 'connected' : 'demo'
  );

  useEffect(() => {
    if (!projectId) return;
    lastSyncRef.current = new Date().toISOString();

    const mergeDeltaIssues = (incoming: Issue[]) => {
      if (incoming.length === 0) return;
      queryClient.setQueryData<Issue[]>(['issues', projectId], (prev = []) => {
        const map = new Map(prev.map((i) => [i.id, i]));
        for (const item of incoming) {
          const existing = map.get(item.id);
          if (!existing || item.version >= existing.version) {
            map.set(item.id, item);
          }
        }
        return [...map.values()].sort((a, b) =>
          a.position < b.position ? -1 : a.position > b.position ? 1 : a.seq_id - b.seq_id
        );
      });
    };

    const runDeltaSync = async () => {
      try {
        const res = await api.listIssues(projectId, lastSyncRef.current);
        lastSyncRef.current = res.syncedAt;
        mergeDeltaIssues(res.issues);
      } catch {
        // Silent retry on next focus/event
      }
    };

    let activeChannel: ReturnType<NonNullable<typeof supabaseClient>['channel']> | null =
      null;

    const subscribe = () => {
      if (!supabaseClient) {
        setStatus('demo');
        return;
      }
      if (activeChannel) return;

      activeChannel = supabaseClient
        .channel(`project:${projectId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'issues',
            filter: `project_id=eq.${projectId}`,
          },
          (payload) => {
            if (payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
              mergeDeltaIssues([payload.new as Issue]);
              lastSyncRef.current = new Date().toISOString();
            }
          }
        )
        .subscribe((state) => {
          if (state === 'SUBSCRIBED') {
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
        if (!activeChannel && supabaseClient) {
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
  }, [projectId, queryClient]);

  return { status };
}

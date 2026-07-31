import type { RealtimeChannel } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { fetchTrackedPeople, fetchWatchers } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import type { TrackedPerson, Watcher } from '@/lib/types';

import { useAuth } from './AuthProvider';

interface PeopleValue {
  /** Accepted shares — everyone currently on my map. */
  people: TrackedPerson[];
  /** Requests I've sent that haven't been answered yet. */
  outgoing: TrackedPerson[];
  /** People who can see me, plus requests waiting on my answer. */
  watchers: Watcher[];
  incoming: Watcher[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const PeopleContext = createContext<PeopleValue | null>(null);

/**
 * Positions arrive over a realtime socket. A slow 45-second poll runs
 * alongside it as a safety net: sockets die quietly on mobile networks and a
 * stale map is the one failure this app can't afford.
 */
const POLL_INTERVAL_MS = 45_000;

export function PeopleProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user?.id;

  const [rows, setRows] = useState<TrackedPerson[]>([]);
  const [watchers, setWatchers] = useState<Watcher[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const [nextPeople, nextWatchers] = await Promise.all([
        fetchTrackedPeople(),
        fetchWatchers(),
      ]);
      setRows(nextPeople);
      setWatchers(nextWatchers);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setRows([]);
      setWatchers([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    refresh();

    // RLS applies to realtime too, so this only ever delivers rows for people
    // who have actually accepted a share with me.
    const channel = supabase
      .channel(`presence-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'locations' },
        (payload) => {
          const next = payload.new as Partial<TrackedPerson> & { user_id?: string };
          if (!next?.user_id) return;

          setRows((prev) =>
            prev.map((person) =>
              person.user_id === next.user_id
                ? {
                    ...person,
                    lat: next.lat ?? person.lat,
                    lng: next.lng ?? person.lng,
                    accuracy: next.accuracy ?? null,
                    heading: next.heading ?? null,
                    speed: next.speed ?? null,
                    battery_level: next.battery_level ?? null,
                    is_charging: next.is_charging ?? null,
                    recorded_at: next.recorded_at ?? person.recorded_at,
                  }
                : person,
            ),
          );
        },
      )
      // A share changing state adds or removes a whole person, so just refetch.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shares' }, () => {
        refresh();
      })
      .subscribe();

    channelRef.current = channel;

    const poll = setInterval(refresh, POLL_INTERVAL_MS);

    // Coming back from the background is the moment a stale map is most
    // obvious, and the most likely moment for the socket to have dropped.
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });

    return () => {
      clearInterval(poll);
      appStateSub.remove();
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [userId, refresh]);

  const value = useMemo<PeopleValue>(() => {
    return {
      people: rows.filter((r) => r.share_status === 'active'),
      outgoing: rows.filter((r) => r.share_status === 'pending'),
      watchers: watchers.filter((w) => w.share_status === 'active'),
      incoming: watchers.filter((w) => w.share_status === 'pending'),
      loading,
      error,
      refresh,
    };
  }, [rows, watchers, loading, error, refresh]);

  return <PeopleContext.Provider value={value}>{children}</PeopleContext.Provider>;
}

export function usePeople(): PeopleValue {
  const context = useContext(PeopleContext);
  if (!context) throw new Error('usePeople must be used inside <PeopleProvider>');
  return context;
}

import type { Session } from '@supabase/supabase-js';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

import { fetchMyProfile, updateMyProfile } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

interface AuthValue {
  session: Session | null;
  profile: Profile | null;
  /** True until we know whether there's a stored session — gates the splash. */
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setSharingEnabled: (enabled: boolean) => Promise<void>;
  setDisplayName: (name: string) => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setInitializing(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) setProfile(null);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // The profile row is created by a trigger on auth.users. On a brand new
  // signup the insert can land a beat after the session does, so retry briefly
  // rather than showing an empty Finder ID.
  useEffect(() => {
    if (!session) return;

    let cancelled = false;

    (async () => {
      for (let attempt = 0; attempt < 5 && !cancelled; attempt++) {
        try {
          const next = await fetchMyProfile();
          if (!cancelled) setProfile(next);
          return;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  const value = useMemo<AuthValue>(
    () => ({
      session,
      profile,
      initializing,

      async signIn(email, password) {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw error;
      },

      async signUp(email, password, displayName) {
        const { error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { display_name: displayName.trim() } },
        });
        if (error) throw error;
      },

      async signOut() {
        // Tracking is stopped by the caller before this runs — see settings.
        await supabase.auth.signOut();
        setProfile(null);
      },

      async refreshProfile() {
        setProfile(await fetchMyProfile());
      },

      async setSharingEnabled(enabled) {
        setProfile((prev) => (prev ? { ...prev, sharing_enabled: enabled } : prev));
        try {
          setProfile(await updateMyProfile({ sharing_enabled: enabled }));
        } catch (error) {
          setProfile(await fetchMyProfile().catch(() => profile));
          throw error;
        }
      },

      async setDisplayName(name) {
        setProfile(await updateMyProfile({ display_name: name.trim() }));
      },
    }),
    [session, profile, initializing],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}

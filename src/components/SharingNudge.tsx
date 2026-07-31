import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { checkPermissions, isTrackingActive } from '@/lib/tracking';
import { useAuth } from '@/state/AuthProvider';

import { Banner } from './ui';

/**
 * The failure mode this app has to avoid is someone believing they're being
 * found when they aren't. If sharing isn't actually running, say so loudly on
 * the main screen rather than burying it in Settings.
 */
export function SharingNudge() {
  const router = useRouter();
  const { profile } = useAuth();
  const [ready, setReady] = useState(true);

  const check = useCallback(async () => {
    const [permissions, active] = await Promise.all([checkPermissions(), isTrackingActive()]);
    setReady(permissions.servicesEnabled && permissions.background && active);
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, [check]);

  // Someone who has deliberately paused sharing doesn't need to be nagged.
  if (ready || profile?.sharing_enabled === false) return null;

  return (
    <Banner
      tone="warning"
      icon="warning-outline"
      title="You're not being shared"
      body="Turn on location sharing so the people you've allowed can actually find you."
      action={{ label: 'Set it up', onPress: () => router.push('/(tabs)/settings') }}
    />
  );
}

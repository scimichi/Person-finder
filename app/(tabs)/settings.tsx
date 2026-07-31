import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Banner, Button, Card, SectionHeader } from '@/components/ui';
import { friendlyError } from '@/lib/api';
import { prettyFinderId } from '@/lib/format';
import {
  checkPermissions,
  isTrackingActive,
  pushOnce,
  startTracking,
  stopTracking,
  TrackingPermissionError,
  type PermissionSnapshot,
} from '@/lib/tracking';
import { useAuth } from '@/state/AuthProvider';
import { radius, space, type, useTheme } from '@/theme';

export default function SettingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { profile, signOut, setSharingEnabled } = useAuth();

  const [permissions, setPermissions] = useState<PermissionSnapshot | null>(null);
  const [tracking, setTracking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const syncStatus = useCallback(async () => {
    const [next, active] = await Promise.all([checkPermissions(), isTrackingActive()]);
    setPermissions(next);
    setTracking(active);
  }, []);

  useEffect(() => {
    syncStatus();
    // Permission changes happen in the OS Settings app, so re-check whenever we
    // come back to the foreground.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncStatus();
    });
    return () => sub.remove();
  }, [syncStatus]);

  // Sharing on + permissions granted should mean the service is actually
  // running. If the OS killed it, quietly bring it back.
  useEffect(() => {
    if (!profile?.sharing_enabled || !permissions?.background || tracking) return;
    startTracking().then(syncStatus).catch(() => {});
  }, [profile?.sharing_enabled, permissions?.background, tracking, syncStatus]);

  const toggleSharing = async (enabled: boolean) => {
    setBusy(true);
    try {
      if (enabled) {
        await startTracking();
        await setSharingEnabled(true);
        await pushOnce();
      } else {
        await stopTracking();
        await setSharingEnabled(false);
      }
      await syncStatus();
    } catch (error) {
      if (error instanceof TrackingPermissionError) {
        Alert.alert('Location permission needed', error.message, [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]);
      } else {
        Alert.alert('Something went wrong', friendlyError(error));
      }
      await syncStatus();
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!profile) return;
    await Clipboard.setStringAsync(profile.finder_id);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareCode = async () => {
    if (!profile) return;
    await Share.share({
      message: `Add me on Person Finder — my Finder ID is ${prettyFinderId(profile.finder_id)}`,
    });
  };

  const confirmSignOut = () => {
    Alert.alert('Sign out?', 'Location sharing will stop on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await stopTracking();
          await signOut();
          router.replace('/(auth)/welcome');
        },
      },
    ]);
  };

  const needsPermission = permissions != null && !permissions.background;
  const locationOff = permissions != null && !permissions.servicesEnabled;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.lg }}
      >
        <Text style={{ ...type.display, color: theme.text }}>Settings</Text>

        {/* ------------------------------------------------- Finder ID -- */}
        <View>
          <SectionHeader title="Your Finder ID" />
          <Card>
            <View style={{ gap: space.lg, alignItems: 'center' }}>
              <Text style={{ ...type.body, color: theme.textMuted, textAlign: 'center' }}>
                Give this code to someone so they can ask to follow you. It never changes.
              </Text>

              <Pressable
                onPress={copyCode}
                accessibilityRole="button"
                accessibilityLabel={`Your Finder ID is ${profile?.finder_id ?? 'loading'}. Tap to copy.`}
                style={({ pressed }) => ({
                  backgroundColor: theme.primarySoft,
                  paddingVertical: space.lg,
                  paddingHorizontal: space.xl,
                  borderRadius: radius.lg,
                  opacity: pressed ? 0.8 : 1,
                  alignItems: 'center',
                  gap: space.xs,
                  alignSelf: 'stretch',
                })}
              >
                <Text
                  style={{
                    fontSize: 34,
                    fontWeight: '800',
                    letterSpacing: 3,
                    color: theme.primary,
                    // Fixed-width digits keep the code from jittering.
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {prettyFinderId(profile?.finder_id)}
                </Text>
                <Text style={{ ...type.caption, color: theme.primary }}>
                  {copied ? 'Copied!' : 'Tap to copy'}
                </Text>
              </Pressable>

              <Button
                label="Share my Finder ID"
                variant="secondary"
                icon="share-outline"
                onPress={shareCode}
                style={{ alignSelf: 'stretch' }}
              />
            </View>
          </Card>
        </View>

        {/* --------------------------------------------------- sharing -- */}
        <View>
          <SectionHeader title="Location sharing" />
          <View style={{ gap: space.md }}>
            {locationOff && (
              <Banner
                tone="danger"
                icon="warning"
                title="Location is turned off"
                body="Turn on location services for this phone, otherwise nobody can see where you are."
                action={{ label: 'Open Settings', onPress: () => Linking.openSettings() }}
              />
            )}

            {needsPermission && !locationOff && (
              <Banner
                tone="warning"
                icon="alert-circle"
                title="Background access needed"
                body={
                  Platform.OS === 'android'
                    ? 'Choose "Allow all the time" in Location permissions, or sharing stops when you close the app.'
                    : 'Choose "Always" in Location settings, or sharing stops when you close the app.'
                }
                action={{ label: 'Open Settings', onPress: () => Linking.openSettings() }}
              />
            )}

            <Card>
              <View style={{ gap: space.lg }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ ...type.heading, color: theme.text }}>Share my location</Text>
                    <Text style={{ ...type.caption, color: theme.textMuted, lineHeight: 17 }}>
                      {profile?.sharing_enabled
                        ? tracking
                          ? 'On — the people you allowed can see you.'
                          : 'On, but not running. Check permissions above.'
                        : 'Off — nobody can see where you are.'}
                    </Text>
                  </View>
                  <Switch
                    value={profile?.sharing_enabled ?? false}
                    onValueChange={toggleSharing}
                    disabled={busy}
                    trackColor={{ false: theme.border, true: theme.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <View style={{ height: 1, backgroundColor: theme.border }} />

                <StatusLine
                  label="Location services"
                  ok={permissions?.servicesEnabled ?? false}
                />
                <StatusLine label="Location permission" ok={permissions?.foreground ?? false} />
                <StatusLine
                  label={Platform.OS === 'android' ? 'Allow all the time' : 'Always allow'}
                  ok={permissions?.background ?? false}
                />
                <StatusLine label="Background updates running" ok={tracking} />
              </View>
            </Card>
          </View>
        </View>

        {/* --------------------------------------------------- account -- */}
        <View>
          <SectionHeader title="Account" />
          <Card>
            <View style={{ gap: space.lg }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ ...type.body, color: theme.textMuted }}>Name</Text>
                <Text style={{ ...type.body, color: theme.text, fontWeight: '600' }}>
                  {profile?.display_name ?? '—'}
                </Text>
              </View>
              <View style={{ height: 1, backgroundColor: theme.border }} />
              <Button label="Sign out" variant="secondary" onPress={confirmSignOut} />
            </View>
          </Card>
        </View>

        <Text
          style={{
            ...type.caption,
            color: theme.textFaint,
            textAlign: 'center',
            lineHeight: 18,
            paddingHorizontal: space.lg,
          }}
        >
          Person Finder only shares your location with people you have explicitly allowed. You can
          turn sharing off, or remove someone, at any time.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatusLine({ label, ok }: { label: string; ok: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Ionicons
        name={ok ? 'checkmark-circle' : 'close-circle'}
        size={18}
        color={ok ? theme.success : theme.textFaint}
      />
      <Text style={{ ...type.body, color: ok ? theme.text : theme.textMuted }}>{label}</Text>
    </View>
  );
}

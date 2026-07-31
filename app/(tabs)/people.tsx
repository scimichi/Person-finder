import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PersonRow } from '@/components/PersonRow';
import { Avatar, Button, Card, EmptyState, SectionHeader } from '@/components/ui';
import { endShare, friendlyError, respondToRequest } from '@/lib/api';
import { initialsOf } from '@/lib/format';
import type { Watcher } from '@/lib/types';
import { usePeople } from '@/state/PeopleProvider';
import { colorForId, radius, space, type, useTheme } from '@/theme';

export default function PeopleScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { people, outgoing, watchers, incoming, refresh } = usePeople();

  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  const respond = async (shareId: string, accept: boolean) => {
    setBusyId(shareId);
    try {
      await respondToRequest(shareId, accept);
      await refresh();
    } catch (error) {
      Alert.alert('Something went wrong', friendlyError(error));
    } finally {
      setBusyId(null);
    }
  };

  const confirmEnd = (shareId: string, name: string, kind: 'following' | 'watcher') => {
    const message =
      kind === 'following'
        ? `Stop following ${name}? They'll disappear from your map and you'd need a new request to add them back.`
        : `Stop sharing your location with ${name}? They won't be able to see where you are any more.`;

    Alert.alert('Are you sure?', message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Stop',
        style: 'destructive',
        onPress: async () => {
          try {
            await endShare(shareId);
            await refresh();
          } catch (error) {
            Alert.alert('Something went wrong', friendlyError(error));
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.lg }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />
        }
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Text style={{ ...type.display, color: theme.text }}>People</Text>
          <Pressable
            onPress={() => router.push('/add-person')}
            accessibilityRole="button"
            accessibilityLabel="Add someone by Finder ID"
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.xs,
              backgroundColor: theme.primary,
              paddingHorizontal: space.lg,
              height: 42,
              borderRadius: radius.pill,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Ionicons name="add" size={19} color={theme.onPrimary} />
            <Text style={{ color: theme.onPrimary, fontWeight: '600', fontSize: 15 }}>Add</Text>
          </Pressable>
        </View>

        {/* Requests waiting on me — first, because they block someone else. */}
        {incoming.length > 0 && (
          <View>
            <SectionHeader title="Waiting for your answer" count={incoming.length} />
            <View style={{ gap: space.md }}>
              {incoming.map((request) => (
                <RequestCard
                  key={request.share_id}
                  request={request}
                  busy={busyId === request.share_id}
                  onAllow={() => respond(request.share_id, true)}
                  onDecline={() => respond(request.share_id, false)}
                />
              ))}
            </View>
          </View>
        )}

        <View>
          <SectionHeader title="People I can see" count={people.length} />
          <Card padded={false}>
            {people.length === 0 && outgoing.length === 0 ? (
              <EmptyState
                icon="people-outline"
                title="No one on your map"
                body="Ask for their Finder ID, tap Add, and type it in. Once they allow it they stay on your map for good."
              />
            ) : (
              <View style={{ padding: space.xs }}>
                {people.map((person) => (
                  <PersonRow
                    key={person.user_id}
                    person={person}
                    onPress={() => router.push(`/person/${person.user_id}`)}
                  />
                ))}

                {outgoing.map((person) => (
                  <View
                    key={person.user_id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.md,
                      padding: space.md,
                    }}
                  >
                    <Avatar
                      initials={initialsOf(person.display_name)}
                      color={colorForId(person.user_id)}
                      size={46}
                      dimmed
                    />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={{ ...type.heading, color: theme.text }}>
                        {person.display_name}
                      </Text>
                      <Text style={{ ...type.caption, color: theme.warning }}>
                        Waiting for them to allow it
                      </Text>
                    </View>
                    <Pressable
                      onPress={() =>
                        confirmEnd(person.share_id, person.display_name, 'following')
                      }
                      hitSlop={10}
                    >
                      <Text style={{ ...type.label, color: theme.textMuted }}>Cancel</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </Card>
        </View>

        <View>
          <SectionHeader title="People who can see me" count={watchers.length} />
          <Card padded={false}>
            {watchers.length === 0 ? (
              <EmptyState
                icon="eye-off-outline"
                title="Nobody can see you"
                body="Share your Finder ID from Settings if you want someone to be able to find you."
              />
            ) : (
              <View style={{ padding: space.xs }}>
                {watchers.map((watcher) => (
                  <View
                    key={watcher.share_id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.md,
                      padding: space.md,
                    }}
                  >
                    <Avatar
                      initials={initialsOf(watcher.display_name)}
                      color={colorForId(watcher.user_id)}
                      size={46}
                    />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={{ ...type.heading, color: theme.text }}>
                        {watcher.display_name}
                      </Text>
                      <Text style={{ ...type.caption, color: theme.textMuted }}>
                        Can see your location
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => confirmEnd(watcher.share_id, watcher.display_name, 'watcher')}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={`Stop sharing with ${watcher.display_name}`}
                    >
                      <Text style={{ ...type.label, color: theme.danger }}>Stop</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function RequestCard({
  request,
  busy,
  onAllow,
  onDecline,
}: {
  request: Watcher;
  busy: boolean;
  onAllow: () => void;
  onDecline: () => void;
}) {
  const theme = useTheme();

  return (
    <Card>
      <View style={{ gap: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Avatar
            initials={initialsOf(request.display_name)}
            color={colorForId(request.user_id)}
            size={48}
          />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ ...type.heading, color: theme.text }}>{request.display_name}</Text>
            <Text style={{ ...type.caption, color: theme.textMuted }}>
              wants to see your location
            </Text>
          </View>
        </View>

        <Text style={{ ...type.body, color: theme.textMuted, lineHeight: 20 }}>
          If you allow this, they'll be able to see where you are until you stop it. You can stop
          any time from this screen.
        </Text>

        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Button label="Decline" variant="secondary" onPress={onDecline} style={{ flex: 1 }} />
          <Button label="Allow" onPress={onAllow} loading={busy} style={{ flex: 1 }} />
        </View>
      </View>
    </Card>
  );
}

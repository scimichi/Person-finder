import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MapUnavailable } from '@/components/MapUnavailable';
import { PersonMarker } from '@/components/PersonMarker';
import { Avatar, Button, Card, SectionHeader } from '@/components/ui';
import { endShare, fetchTrail, friendlyError } from '@/lib/api';
import {
  formatAccuracy,
  formatSpeed,
  initialsOf,
  isStale,
  prettyFinderId,
  timeAgo,
} from '@/lib/format';
import { canRenderMap, mapProvider, supportsCustomMapStyle } from '@/lib/maps';
import { usePeople } from '@/state/PeopleProvider';
import { colorForId, radius, space, type, useTheme } from '@/theme';
import { darkMapStyle, lightMapStyle } from '@/theme/mapStyle';

export default function PersonDetail() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { people, refresh } = usePeople();

  const person = useMemo(() => people.find((p) => p.user_id === id), [people, id]);
  const [trail, setTrail] = useState<{ latitude: number; longitude: number }[]>([]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    fetchTrail(id, 12)
      .then((points) => {
        if (!cancelled) setTrail(points.map((p) => ({ latitude: p.lat, longitude: p.lng })));
      })
      .catch(() => setTrail([]));
    return () => {
      cancelled = true;
    };
  }, [id, person?.recorded_at]);

  if (!person) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
          <Text style={{ ...type.heading, color: theme.text }}>This person isn't on your map</Text>
          <Button label="Go back" variant="secondary" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  const color = colorForId(person.user_id);
  const hasFix = person.lat != null && person.lng != null;
  const live = hasFix && !isStale(person.recorded_at) && person.sharing_enabled;
  const speed = formatSpeed(person.speed);
  const accuracy = formatAccuracy(person.accuracy);

  const openInMaps = () => {
    if (!hasFix) return;
    const label = encodeURIComponent(person.display_name);
    const url = Platform.select({
      ios: `maps://?q=${label}&ll=${person.lat},${person.lng}`,
      android: `geo:${person.lat},${person.lng}?q=${person.lat},${person.lng}(${label})`,
      default: `https://maps.google.com/?q=${person.lat},${person.lng}`,
    })!;
    Linking.openURL(url).catch(() =>
      Linking.openURL(`https://maps.google.com/?q=${person.lat},${person.lng}`),
    );
  };

  const confirmRemove = () => {
    Alert.alert(
      `Stop following ${person.display_name}?`,
      "They'll be removed from your map. You'd need to send a new request to add them back.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await endShare(person.share_id);
              await refresh();
              router.back();
            } catch (error) {
              Alert.alert('Something went wrong', friendlyError(error));
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={['top']}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingHorizontal: space.lg,
          paddingBottom: space.md,
        }}
      >
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={{ ...type.title, color: theme.text, flex: 1 }} numberOfLines={1}>
          {person.display_name}
        </Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: 0, gap: space.lg }}>
        {hasFix && !canRenderMap ? (
          <View style={{ height: 200, borderRadius: radius.lg, overflow: 'hidden' }}>
            <MapUnavailable compact />
          </View>
        ) : hasFix ? (
          <View style={{ height: 260, borderRadius: radius.lg, overflow: 'hidden' }}>
            <MapView
              style={{ flex: 1 }}
              provider={mapProvider}
              customMapStyle={
                supportsCustomMapStyle
                  ? theme.mode === 'dark'
                    ? darkMapStyle
                    : lightMapStyle
                  : undefined
              }
              // Static preview — the detail screen is for reading, the map tab
              // is for panning around.
              scrollEnabled={false}
              zoomEnabled={false}
              rotateEnabled={false}
              pitchEnabled={false}
              toolbarEnabled={false}
              region={{
                latitude: person.lat!,
                longitude: person.lng!,
                latitudeDelta: 0.006,
                longitudeDelta: 0.006,
              }}
            >
              {trail.length > 1 && (
                <Polyline coordinates={trail} strokeColor={color} strokeWidth={4} lineCap="round" />
              )}
              <Marker
                coordinate={{ latitude: person.lat!, longitude: person.lng! }}
                anchor={{ x: 0.5, y: 1 }}
                tracksViewChanges={false}
              >
                <PersonMarker person={person} selected />
              </Marker>
            </MapView>
          </View>
        ) : (
          <Card>
            <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.lg }}>
              <Ionicons
                name={person.sharing_enabled ? 'location-outline' : 'pause-circle-outline'}
                size={30}
                color={theme.textFaint}
              />
              <Text style={{ ...type.heading, color: theme.text }}>
                {person.sharing_enabled ? 'No location yet' : 'Sharing is paused'}
              </Text>
              <Text style={{ ...type.body, color: theme.textMuted, textAlign: 'center', lineHeight: 20 }}>
                {person.sharing_enabled
                  ? "Their phone hasn't reported a position. They may need to open the app once and allow location access."
                  : `${person.display_name} has turned off location sharing. You'll see them again if they turn it back on.`}
              </Text>
            </View>
          </Card>
        )}

        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Avatar
              initials={initialsOf(person.display_name)}
              color={color}
              size={56}
              dimmed={!live}
            />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ ...type.heading, color: theme.text }}>{person.display_name}</Text>
              <Text style={{ ...type.caption, color: live ? theme.success : theme.textMuted }}>
                {person.sharing_enabled
                  ? live
                    ? `Live · ${timeAgo(person.recorded_at)}`
                    : timeAgo(person.recorded_at)
                  : 'Sharing paused'}
              </Text>
            </View>
          </View>
        </Card>

        <View>
          <SectionHeader title="Details" />
          <Card>
            <View style={{ gap: space.md }}>
              <DetailRow label="Finder ID" value={prettyFinderId(person.finder_id)} />
              <DetailRow label="Last update" value={timeAgo(person.recorded_at)} />
              {speed && <DetailRow label="Moving at" value={speed} />}
              {accuracy && <DetailRow label="Accuracy" value={accuracy} />}
              {person.battery_level != null && (
                <DetailRow
                  label="Battery"
                  value={`${person.battery_level}%${person.is_charging ? ' · charging' : ''}`}
                />
              )}
            </View>
          </Card>
        </View>

        <View style={{ gap: space.md }}>
          {hasFix && (
            <Button
              label="Open in Maps"
              icon="navigate-outline"
              variant="secondary"
              onPress={openInMaps}
            />
          )}
          <Button
            label={`Stop following ${person.display_name.split(' ')[0]}`}
            variant="ghost"
            onPress={confirmRemove}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ ...type.body, color: theme.textMuted }}>{label}</Text>
      <Text style={{ ...type.body, color: theme.text, fontWeight: '600' }}>{value}</Text>
    </View>
  );
}

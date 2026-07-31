import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapUnavailable } from '@/components/MapUnavailable';
import { PersonMarker } from '@/components/PersonMarker';
import { SharingNudge } from '@/components/SharingNudge';
import { Avatar, EmptyState, shadow, StatusDot } from '@/components/ui';
import { fetchTrail } from '@/lib/api';
import { formatAccuracy, formatSpeed, initialsOf, isStale, timeAgo } from '@/lib/format';
import { canRenderMap, mapProvider, supportsCustomMapStyle } from '@/lib/maps';
import type { TrackedPerson } from '@/lib/types';
import { usePeople } from '@/state/PeopleProvider';
import { colorForId, radius, space, type, useTheme } from '@/theme';
import { darkMapStyle, lightMapStyle } from '@/theme/mapStyle';

/** Roughly a few streets across — the useful zoom for "where are they now". */
const CLOSE_DELTA = 0.008;

export default function MapScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { people, loading } = usePeople();

  const mapRef = useRef<MapView>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [trail, setTrail] = useState<{ latitude: number; longitude: number }[]>([]);
  const hasFramedRef = useRef(false);

  const located = useMemo(
    () => people.filter((p) => p.lat != null && p.lng != null),
    [people],
  );

  const selected = useMemo(
    () => located.find((p) => p.user_id === selectedId) ?? null,
    [located, selectedId],
  );

  const focusOn = useCallback((person: TrackedPerson) => {
    if (person.lat == null || person.lng == null) return;
    Haptics.selectionAsync();
    setSelectedId(person.user_id);
    mapRef.current?.animateToRegion(
      {
        latitude: person.lat,
        longitude: person.lng,
        latitudeDelta: CLOSE_DELTA,
        longitudeDelta: CLOSE_DELTA,
      },
      450,
    );
  }, []);

  const fitAll = useCallback(() => {
    if (located.length === 0) return;
    Haptics.selectionAsync();
    setSelectedId(null);

    if (located.length === 1) {
      focusOn(located[0]);
      return;
    }

    mapRef.current?.fitToCoordinates(
      located.map((p) => ({ latitude: p.lat!, longitude: p.lng! })),
      {
        edgePadding: { top: 120, right: 80, bottom: 280, left: 80 },
        animated: true,
      },
    );
  }, [located, focusOn]);

  // Frame everyone once, the first time positions arrive. Re-framing on every
  // update would fight the user every time they panned the map.
  useEffect(() => {
    if (hasFramedRef.current || located.length === 0) return;
    hasFramedRef.current = true;
    setTimeout(fitAll, 350);
  }, [located.length, fitAll]);

  // Breadcrumb trail for whoever is selected.
  useEffect(() => {
    if (!selectedId) {
      setTrail([]);
      return;
    }

    let cancelled = false;
    fetchTrail(selectedId)
      .then((points) => {
        if (cancelled) return;
        setTrail(points.map((p) => ({ latitude: p.lat, longitude: p.lng })));
      })
      .catch(() => setTrail([]));

    return () => {
      cancelled = true;
    };
  }, [selectedId, selected?.recorded_at]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      {!canRenderMap ? (
        <MapUnavailable />
      ) : (
        <MapView
          ref={mapRef}
          style={{ flex: 1 }}
          provider={mapProvider}
          customMapStyle={
            supportsCustomMapStyle
              ? theme.mode === 'dark'
                ? darkMapStyle
                : lightMapStyle
              : undefined
          }
          showsUserLocation
          showsMyLocationButton={false}
          showsCompass={false}
          toolbarEnabled={false}
          onPress={() => setSelectedId(null)}
          initialRegion={{
            latitude: 20,
            longitude: 0,
            latitudeDelta: 100,
            longitudeDelta: 100,
          }}
        >
          {selected && trail.length > 1 && (
            <Polyline
              coordinates={trail}
              strokeColor={colorForId(selected.user_id)}
              strokeWidth={4}
              lineCap="round"
            />
          )}

          {located.map((person) => (
            <Marker
              key={person.user_id}
              coordinate={{ latitude: person.lat!, longitude: person.lng! }}
              onPress={() => focusOn(person)}
              tracksViewChanges={false}
              anchor={{ x: 0.5, y: 1 }}
            >
              <PersonMarker person={person} selected={person.user_id === selectedId} />
            </Marker>
          ))}
        </MapView>
      )}

      {/* --------------------------------------------------------- header -- */}
      <SafeAreaView style={{ position: 'absolute', top: 0, left: 0, right: 0 }} edges={['top']}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: space.lg,
            paddingTop: space.sm,
          }}
        >
          <View
            style={[
              {
                backgroundColor: theme.surface,
                paddingHorizontal: space.lg,
                paddingVertical: space.sm,
                borderRadius: radius.pill,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
              },
              shadow(theme),
            ]}
          >
            <StatusDot live={located.length > 0} />
            <Text style={{ ...type.label, color: theme.text }}>
              {loading
                ? 'Loading…'
                : people.length === 0
                  ? 'No one yet'
                  : `${located.length} of ${people.length} live`}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <RoundButton icon="scan-outline" onPress={fitAll} disabled={located.length === 0} />
            <RoundButton icon="person-add-outline" onPress={() => router.push('/add-person')} />
          </View>
        </View>

        <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
          <SharingNudge />
        </View>
      </SafeAreaView>

      {/* ---------------------------------------------------- bottom card -- */}
      <View
        style={[
          {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: theme.surface,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            paddingTop: space.md,
            paddingBottom: insets.bottom + space.sm,
            borderTopWidth: 1,
            borderColor: theme.border,
          },
          shadow(theme),
        ]}
      >
        <View
          style={{
            alignSelf: 'center',
            width: 38,
            height: 4,
            borderRadius: 2,
            backgroundColor: theme.border,
            marginBottom: space.md,
          }}
        />

        {people.length === 0 ? (
          <EmptyState
            icon="person-add-outline"
            title="Your map is empty"
            body="Tap the add button up top and enter someone's Finder ID to ask to follow them."
          />
        ) : selected ? (
          <SelectedCard person={selected} onOpen={() => router.push(`/person/${selected.user_id}`)} />
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md, paddingBottom: space.sm }}
          >
            {people.map((person) => (
              <PersonChip key={person.user_id} person={person} onPress={() => focusOn(person)} />
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------ subviews -- */

function RoundButton({
  icon,
  onPress,
  disabled = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        {
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: theme.surface,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
        },
        shadow(theme),
      ]}
    >
      <Ionicons name={icon} size={21} color={theme.text} />
    </Pressable>
  );
}

function PersonChip({ person, onPress }: { person: TrackedPerson; onPress: () => void }) {
  const theme = useTheme();
  const live = person.lat != null && !isStale(person.recorded_at) && person.sharing_enabled;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Show ${person.display_name} on the map`}
      style={({ pressed }) => ({
        alignItems: 'center',
        gap: space.sm,
        opacity: pressed ? 0.7 : 1,
        width: 68,
      })}
    >
      <Avatar
        initials={initialsOf(person.display_name)}
        color={colorForId(person.user_id)}
        size={54}
        dimmed={!live}
      />
      <Text style={{ ...type.caption, color: theme.text }} numberOfLines={1}>
        {person.display_name.split(' ')[0]}
      </Text>
    </Pressable>
  );
}

function SelectedCard({ person, onOpen }: { person: TrackedPerson; onOpen: () => void }) {
  const theme = useTheme();
  const speed = formatSpeed(person.speed);
  const accuracy = formatAccuracy(person.accuracy);
  const live = !isStale(person.recorded_at) && person.sharing_enabled;

  return (
    <Pressable
      onPress={onOpen}
      style={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Avatar
          initials={initialsOf(person.display_name)}
          color={colorForId(person.user_id)}
          size={52}
          dimmed={!live}
        />

        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ ...type.title, color: theme.text }} numberOfLines={1}>
            {person.display_name}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <StatusDot live={live} />
            <Text style={{ ...type.caption, color: theme.textMuted }}>
              {person.sharing_enabled ? timeAgo(person.recorded_at) : 'Sharing paused'}
              {speed ? ` · ${speed}` : ''}
              {accuracy ? ` · ${accuracy}` : ''}
            </Text>
          </View>
        </View>

        <Ionicons name="chevron-forward" size={20} color={theme.textFaint} />
      </View>
    </Pressable>
  );
}

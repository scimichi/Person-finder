import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatSpeed, initialsOf, isStale, timeAgo } from '@/lib/format';
import type { TrackedPerson } from '@/lib/types';
import { colorForId, radius, space, type, useTheme } from '@/theme';

import { Avatar, StatusDot } from './ui';

export function PersonRow({
  person,
  onPress,
  selected = false,
}: {
  person: TrackedPerson;
  onPress?: () => void;
  selected?: boolean;
}) {
  const theme = useTheme();
  const color = colorForId(person.user_id);
  const hasFix = person.lat != null && person.lng != null;
  const stale = isStale(person.recorded_at);
  const live = hasFix && !stale && person.sharing_enabled;
  const speed = formatSpeed(person.speed);

  // Distinguish "they turned sharing off" from "their phone is just offline" —
  // the first is a choice, the second is a problem, and conflating them makes
  // people anxious for no reason.
  const statusLine = !person.sharing_enabled
    ? 'Sharing paused'
    : !hasFix
      ? 'Waiting for first location'
      : timeAgo(person.recorded_at);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${person.display_name}, ${statusLine}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: selected ? theme.primarySoft : pressed ? theme.surfaceAlt : 'transparent',
      })}
    >
      <Avatar
        initials={initialsOf(person.display_name)}
        color={color}
        dimmed={!live}
        size={46}
      />

      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ ...type.heading, color: theme.text }} numberOfLines={1}>
          {person.display_name}
        </Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <StatusDot live={live} />
          <Text style={{ ...type.caption, color: theme.textMuted }} numberOfLines={1}>
            {statusLine}
            {speed ? ` · ${speed}` : ''}
          </Text>
        </View>
      </View>

      {person.battery_level != null && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <Ionicons
            name={
              person.is_charging
                ? 'battery-charging'
                : person.battery_level <= 15
                  ? 'battery-dead'
                  : 'battery-half'
            }
            size={16}
            color={
              person.battery_level <= 15 && !person.is_charging ? theme.danger : theme.textFaint
            }
          />
          <Text
            style={{
              ...type.caption,
              color:
                person.battery_level <= 15 && !person.is_charging ? theme.danger : theme.textFaint,
            }}
          >
            {person.battery_level}%
          </Text>
        </View>
      )}

      <Ionicons name="chevron-forward" size={18} color={theme.textFaint} />
    </Pressable>
  );
}

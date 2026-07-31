import React from 'react';
import { Text, View } from 'react-native';

import { initialsOf, isStale } from '@/lib/format';
import type { TrackedPerson } from '@/lib/types';
import { colorForId, useTheme } from '@/theme';

/**
 * Map pin: a circular avatar with a tail, drawn rather than imaged so it picks
 * up the person's colour and their live/stale state without shipping assets.
 */
export function PersonMarker({
  person,
  selected = false,
}: {
  person: TrackedPerson;
  selected?: boolean;
}) {
  const theme = useTheme();
  const color = colorForId(person.user_id);
  const stale = isStale(person.recorded_at) || !person.sharing_enabled;
  const size = selected ? 54 : 46;

  return (
    <View style={{ alignItems: 'center' }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: stale ? theme.textFaint : color,
          borderWidth: 3,
          borderColor: theme.surface,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#000',
          shadowOpacity: 0.3,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 3 },
          elevation: 6,
        }}
      >
        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: size * 0.34 }}>
          {initialsOf(person.display_name)}
        </Text>
      </View>

      {/* Tail, so the pin points at the actual coordinate rather than hovering. */}
      <View
        style={{
          width: 0,
          height: 0,
          marginTop: -2,
          borderLeftWidth: 6,
          borderRightWidth: 6,
          borderTopWidth: 9,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderTopColor: theme.surface,
        }}
      />
    </View>
  );
}

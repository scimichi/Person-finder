import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Text, View } from 'react-native';

import { radius, space, type, useTheme } from '@/theme';

/**
 * Stands in for the map on Android builds made without a Google Maps key.
 * Says what's missing rather than showing a blank grey grid that reads as a
 * bug — and makes clear that location sharing itself is unaffected.
 */
export function MapUnavailable({ compact = false }: { compact?: boolean }) {
  const theme = useTheme();

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: space.xl,
        gap: space.md,
        backgroundColor: theme.surfaceAlt,
        borderRadius: compact ? radius.lg : 0,
      }}
    >
      <View
        style={{
          width: 58,
          height: 58,
          borderRadius: 29,
          backgroundColor: theme.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="map-outline" size={26} color={theme.textFaint} />
      </View>

      <Text style={{ ...type.heading, color: theme.text, textAlign: 'center' }}>
        Map not set up on this build
      </Text>

      {!compact && (
        <Text
          style={{
            ...type.body,
            color: theme.textMuted,
            textAlign: 'center',
            lineHeight: 21,
            maxWidth: 300,
          }}
        >
          This app was built without a Google Maps key, so the map can't be drawn
          here. Your location sharing still works normally — the people you've
          allowed can see you as usual.
        </Text>
      )}
    </View>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { radius, space, type, useTheme } from '@/theme';

const points = [
  {
    icon: 'key-outline' as const,
    title: 'Everyone gets a Finder ID',
    body: 'A permanent 7-character code. Share it once and you never swap details again.',
  },
  {
    icon: 'navigate-outline' as const,
    title: 'Live location on a map',
    body: 'See where your people are, updating in the background as they move.',
  },
  {
    icon: 'shield-checkmark-outline' as const,
    title: 'Only with permission',
    body: 'Nobody appears on your map until they tap Allow. Either side can stop it any time.',
  },
];

export default function Welcome() {
  const theme = useTheme();
  const router = useRouter();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ flex: 1, padding: space.xl, justifyContent: 'space-between' }}>
        <View style={{ flex: 1, justifyContent: 'center', gap: space.xxl }}>
          <View style={{ gap: space.md }}>
            <View
              style={{
                width: 62,
                height: 62,
                borderRadius: radius.lg,
                backgroundColor: theme.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="location" size={32} color={theme.onPrimary} />
            </View>

            <Text style={{ ...type.display, color: theme.text, marginTop: space.sm }}>
              Person Finder
            </Text>
            <Text style={{ ...type.body, color: theme.textMuted, fontSize: 16, lineHeight: 23 }}>
              Keep the people who matter on one map — on iPhone and Android.
            </Text>
          </View>

          <View style={{ gap: space.xl }}>
            {points.map((point) => (
              <View key={point.title} style={{ flexDirection: 'row', gap: space.lg }}>
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: radius.md,
                    backgroundColor: theme.primarySoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name={point.icon} size={20} color={theme.primary} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ ...type.heading, color: theme.text }}>{point.title}</Text>
                  <Text style={{ ...type.body, color: theme.textMuted, lineHeight: 20 }}>
                    {point.body}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={{ gap: space.md }}>
          <Button label="Create an account" onPress={() => router.push('/(auth)/sign-up')} />
          <Button
            label="I already have one"
            variant="secondary"
            onPress={() => router.push('/(auth)/sign-in')}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

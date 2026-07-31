import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CodeInput } from '@/components/CodeInput';
import { Banner, Button } from '@/components/ui';
import { friendlyError, requestTracking } from '@/lib/api';
import { usePeople } from '@/state/PeopleProvider';
import { radius, space, type, useTheme } from '@/theme';

export default function AddPerson() {
  const theme = useTheme();
  const router = useRouter();
  const { refresh } = usePeople();

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async (value: string = code) => {
    if (value.length !== 7) {
      setError('A Finder ID is 7 characters.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result = await requestTracking(value);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSentTo(result.display_name);
      await refresh();
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  /* ------------------------------------------------------ success view -- */
  if (sentTo) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
        <View
          style={{
            flex: 1,
            padding: space.xl,
            justifyContent: 'center',
            alignItems: 'center',
            gap: space.lg,
          }}
        >
          <View
            style={{
              width: 78,
              height: 78,
              borderRadius: 39,
              backgroundColor: theme.primarySoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="paper-plane" size={34} color={theme.primary} />
          </View>

          <Text style={{ ...type.title, color: theme.text, textAlign: 'center' }}>
            Request sent to {sentTo}
          </Text>
          <Text
            style={{
              ...type.body,
              color: theme.textMuted,
              textAlign: 'center',
              lineHeight: 22,
              maxWidth: 320,
            }}
          >
            They'll see it in the People tab. As soon as they tap Allow, they'll appear on your map
            — and stay there. You won't need to add them again.
          </Text>

          <Button
            label="Done"
            onPress={() => router.back()}
            style={{ alignSelf: 'stretch', marginTop: space.lg }}
          />
        </View>
      </SafeAreaView>
    );
  }

  /* -------------------------------------------------------- entry view -- */
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: space.xl, gap: space.xl, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={26} color={theme.textMuted} />
            </Pressable>
          </View>

          <View style={{ gap: space.sm }}>
            <Text style={{ ...type.display, color: theme.text }}>Add someone</Text>
            <Text style={{ ...type.body, color: theme.textMuted, lineHeight: 22 }}>
              Type their 7-character Finder ID. They'll get a request and once they allow it, they
              stay on your map for good.
            </Text>
          </View>

          <View style={{ gap: space.lg }}>
            <CodeInput
              value={code}
              onChange={(next) => {
                setCode(next);
                setError(null);
              }}
              onComplete={submit}
              autoFocus
            />

            {error && <Banner tone="danger" icon="alert-circle" title="Couldn't add them" body={error} />}
          </View>

          <View
            style={{
              flexDirection: 'row',
              gap: space.md,
              padding: space.lg,
              borderRadius: radius.md,
              backgroundColor: theme.surfaceAlt,
            }}
          >
            <Ionicons name="information-circle-outline" size={20} color={theme.textMuted} />
            <Text style={{ ...type.caption, color: theme.textMuted, flex: 1, lineHeight: 18 }}>
              They find their Finder ID under Settings in their own app. Codes never contain the
              letters O, I or L — if you see one of those, it's a zero or a one.
            </Text>
          </View>

          <View style={{ marginTop: 'auto' }}>
            <Button
              label="Send request"
              onPress={() => submit()}
              loading={busy}
              disabled={code.length !== 7}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

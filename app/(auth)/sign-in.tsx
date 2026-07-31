import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Banner, Button, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/api';
import { useAuth } from '@/state/AuthProvider';
import { space, type, useTheme } from '@/theme';

export default function SignIn() {
  const theme = useTheme();
  const router = useRouter();
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      router.replace('/(tabs)');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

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
          <Pressable onPress={() => router.back()} hitSlop={12} style={{ width: 40 }}>
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>

          <View style={{ gap: space.sm }}>
            <Text style={{ ...type.display, color: theme.text }}>Welcome back</Text>
            <Text style={{ ...type.body, color: theme.textMuted }}>
              Sign in to see your people.
            </Text>
          </View>

          {error && <Banner tone="danger" icon="alert-circle" title="Couldn't sign in" body={error} />}

          <View style={{ gap: space.lg }}>
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
            />
            <TextField
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Your password"
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              onSubmitEditing={submit}
              returnKeyType="go"
            />
          </View>

          <View style={{ gap: space.md, marginTop: 'auto' }}>
            <Button label="Sign in" onPress={submit} loading={busy} />
            <Pressable onPress={() => router.replace('/(auth)/sign-up')} hitSlop={8}>
              <Text style={{ ...type.body, color: theme.textMuted, textAlign: 'center' }}>
                No account yet? <Text style={{ color: theme.primary, fontWeight: '600' }}>Create one</Text>
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

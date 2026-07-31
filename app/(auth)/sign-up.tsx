import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Banner, Button, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/api';
import { useAuth } from '@/state/AuthProvider';
import { space, type, useTheme } from '@/theme';

export default function SignUp() {
  const theme = useTheme();
  const router = useRouter();
  const { signUp } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!name.trim()) {
      setError('What should people call you?');
      return;
    }
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    if (password.length < 8) {
      setError('Pick a password of at least 8 characters.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await signUp(email, password, name);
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
            <Text style={{ ...type.display, color: theme.text }}>Create your account</Text>
            <Text style={{ ...type.body, color: theme.textMuted }}>
              You'll get your own Finder ID the moment you're in.
            </Text>
          </View>

          {error && (
            <Banner tone="danger" icon="alert-circle" title="Couldn't create account" body={error} />
          )}

          <View style={{ gap: space.lg }}>
            <TextField
              label="Your name"
              value={name}
              onChangeText={setName}
              placeholder="Mum"
              hint="This is what the people you share with will see."
              autoCapitalize="words"
              autoComplete="name"
            />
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
              placeholder="At least 8 characters"
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              onSubmitEditing={submit}
              returnKeyType="go"
            />
          </View>

          <View style={{ gap: space.md, marginTop: 'auto' }}>
            <Button label="Create account" onPress={submit} loading={busy} />
            <Pressable onPress={() => router.replace('/(auth)/sign-in')} hitSlop={8}>
              <Text style={{ ...type.body, color: theme.textMuted, textAlign: 'center' }}>
                Already have an account?{' '}
                <Text style={{ color: theme.primary, fontWeight: '600' }}>Sign in</Text>
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

import * as Haptics from 'expo-haptics';
import React, { useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';

import { radius, space, useTheme } from '@/theme';

const LENGTH = 7;

/**
 * Seven-box Finder ID entry.
 *
 * It's a single hidden TextInput underneath a row of drawn boxes — trying to
 * juggle seven real inputs with backspace and paste is a losing battle, and
 * this way pasting a whole code just works.
 */
export function CodeInput({
  value,
  onChange,
  onComplete,
  autoFocus = false,
}: {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  autoFocus?: boolean;
}) {
  const theme = useTheme();
  const inputRef = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);

  const handleChange = (raw: string) => {
    // Same normalisation as the server: strip separators, uppercase, and fold
    // the characters people substitute for each other when reading a code out.
    const cleaned = raw
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .replace(/O/g, '0')
      .replace(/[IL]/g, '1')
      .slice(0, LENGTH);

    if (cleaned.length > value.length && Platform.OS !== 'web') {
      Haptics.selectionAsync();
    }

    onChange(cleaned);
    if (cleaned.length === LENGTH) {
      inputRef.current?.blur();
      onComplete?.(cleaned);
    }
  };

  const characters = Array.from({ length: LENGTH }, (_, i) => value[i] ?? '');

  return (
    <Pressable onPress={() => inputRef.current?.focus()} accessibilityLabel="Finder ID entry">
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'center' }}>
        {characters.map((char, index) => {
          const isCursor = focused && index === Math.min(value.length, LENGTH - 1);
          const filled = char !== '';

          return (
            <View
              key={index}
              style={{
                flex: 1,
                maxWidth: 46,
                aspectRatio: 0.78,
                borderRadius: radius.md,
                borderWidth: 1.5,
                borderColor: isCursor ? theme.primary : filled ? theme.border : theme.border,
                backgroundColor: filled ? theme.surface : theme.surfaceAlt,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 22, fontWeight: '700', color: theme.text }}>{char}</Text>
            </View>
          );
        })}
      </View>

      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={handleChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus={autoFocus}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={LENGTH}
        keyboardType={Platform.OS === 'ios' ? 'ascii-capable' : 'visible-password'}
        // Off-screen rather than opacity:0 — some Android keyboards refuse to
        // open for a zero-opacity field.
        style={{ position: 'absolute', opacity: 0, height: 1, width: 1, top: -100 }}
      />
    </Pressable>
  );
}

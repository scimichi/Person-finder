import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';

import { radius, space, type, useTheme, type Theme } from '@/theme';

/* -------------------------------------------------------------- Button -- */

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
}: ButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  const background = {
    primary: theme.primary,
    secondary: theme.surfaceAlt,
    ghost: 'transparent',
    danger: theme.danger,
  }[variant];

  const foreground = {
    primary: theme.onPrimary,
    secondary: theme.text,
    ghost: theme.primary,
    danger: theme.onPrimary,
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        {
          backgroundColor: background,
          opacity: isDisabled ? 0.45 : pressed ? 0.85 : 1,
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: theme.border,
          // 52pt is comfortably above the 44pt minimum — this app gets used
          // one-handed, in a hurry, sometimes by someone in reading glasses.
          height: 52,
          borderRadius: radius.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          paddingHorizontal: space.lg,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={19} color={foreground} />}
          <Text style={{ color: foreground, fontSize: 16, fontWeight: '600' }}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

/* ----------------------------------------------------------- TextField -- */

interface TextFieldProps extends TextInputProps {
  label: string;
  hint?: string;
}

export function TextField({ label, hint, style, ...props }: TextFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = React.useState(false);

  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ ...type.label, color: theme.textMuted }}>{label}</Text>
      <TextInput
        placeholderTextColor={theme.textFaint}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          {
            height: 52,
            borderRadius: radius.md,
            borderWidth: 1.5,
            borderColor: focused ? theme.primary : theme.border,
            backgroundColor: theme.surface,
            paddingHorizontal: space.lg,
            color: theme.text,
            fontSize: 16,
          },
          style,
        ]}
        {...props}
      />
      {hint && <Text style={{ ...type.caption, color: theme.textFaint }}>{hint}</Text>}
    </View>
  );
}

/* ---------------------------------------------------------------- Card -- */

export function Card({
  children,
  style,
  padded = true,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  padded?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: theme.surface,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: theme.border,
          padding: padded ? space.lg : 0,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/* -------------------------------------------------------------- Avatar -- */

export function Avatar({
  initials,
  color,
  size = 44,
  dimmed = false,
  ring,
}: {
  initials: string;
  color: string;
  size?: number;
  dimmed?: boolean;
  ring?: string;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: dimmed ? 0.45 : 1,
        borderWidth: ring ? 3 : 0,
        borderColor: ring,
      }}
    >
      <Text
        style={{
          color: '#FFFFFF',
          fontSize: size * 0.36,
          fontWeight: '700',
          letterSpacing: 0.3,
        }}
      >
        {initials}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------ StatusDot -- */

export function StatusDot({ live, size = 9 }: { live: boolean; size?: number }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: live ? theme.success : theme.textFaint,
      }}
    />
  );
}

/* ------------------------------------------------------------ Callouts -- */

export function Banner({
  tone = 'info',
  icon,
  title,
  body,
  action,
}: {
  tone?: 'info' | 'warning' | 'danger';
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
}) {
  const theme = useTheme();
  const accent = { info: theme.primary, warning: theme.warning, danger: theme.danger }[tone];

  return (
    <View
      style={{
        flexDirection: 'row',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.md,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        borderLeftWidth: 4,
        borderLeftColor: accent,
      }}
    >
      <Ionicons name={icon} size={20} color={accent} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: space.xs }}>
        <Text style={{ ...type.heading, color: theme.text }}>{title}</Text>
        {body && (
          <Text style={{ ...type.body, color: theme.textMuted, lineHeight: 20 }}>{body}</Text>
        )}
        {action && (
          <Pressable onPress={action.onPress} accessibilityRole="button" hitSlop={8}>
            <Text style={{ ...type.label, color: accent, marginTop: space.xs }}>
              {action.label}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: space.xxl, gap: space.md }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: theme.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={28} color={theme.primary} />
      </View>
      <Text style={{ ...type.heading, color: theme.text, textAlign: 'center' }}>{title}</Text>
      <Text
        style={{
          ...type.body,
          color: theme.textMuted,
          textAlign: 'center',
          lineHeight: 21,
          maxWidth: 300,
        }}
      >
        {body}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------- SectionH -- */

export function SectionHeader({ title, count }: { title: string; count?: number }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        marginBottom: space.md,
        marginTop: space.sm,
      }}
    >
      <Text
        style={{
          ...type.caption,
          color: theme.textFaint,
          textTransform: 'uppercase',
          letterSpacing: 0.8,
        }}
      >
        {title}
      </Text>
      {count != null && count > 0 && (
        <View
          style={{
            backgroundColor: theme.primary,
            borderRadius: radius.pill,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 5,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: theme.onPrimary, fontSize: 11, fontWeight: '700' }}>{count}</Text>
        </View>
      )}
    </View>
  );
}

/* --------------------------------------------------------------- Utils -- */

export const shadow = (theme: Theme) =>
  StyleSheet.create({
    soft: {
      shadowColor: theme.shadow,
      shadowOpacity: 1,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
  }).soft;

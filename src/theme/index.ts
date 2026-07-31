import { useColorScheme } from 'react-native';

/**
 * One palette, two modes. Every colour used anywhere in the app comes from
 * here, so a tweak lands everywhere at once.
 */

const palette = {
  blue: '#2F6BFF',
  blueSoft: '#E8EFFF',
  blueDeep: '#1B49C0',
  green: '#12B76A',
  amber: '#F79009',
  red: '#F04438',
  white: '#FFFFFF',
};

export type ThemeMode = 'light' | 'dark';

export const lightTheme = {
  mode: 'light' as ThemeMode,
  bg: '#F6F7FB',
  surface: palette.white,
  surfaceAlt: '#EFF1F7',
  border: '#E3E6EF',
  text: '#0B1220',
  textMuted: '#5D6784',
  textFaint: '#8A93AB',
  primary: palette.blue,
  primarySoft: palette.blueSoft,
  onPrimary: palette.white,
  success: palette.green,
  warning: palette.amber,
  danger: palette.red,
  overlay: 'rgba(11,18,32,0.45)',
  shadow: 'rgba(16,24,40,0.10)',
};

export const darkTheme: typeof lightTheme = {
  mode: 'dark',
  bg: '#0B1220',
  surface: '#151D2E',
  surfaceAlt: '#1E293C',
  border: '#28324A',
  text: '#F2F5FC',
  textMuted: '#9AA5C0',
  textFaint: '#6F7B98',
  primary: '#5A88FF',
  primarySoft: '#1B2946',
  onPrimary: palette.white,
  success: '#3DD68C',
  warning: '#FDB022',
  danger: '#FF6B60',
  overlay: 'rgba(0,0,0,0.6)',
  shadow: 'rgba(0,0,0,0.45)',
};

export type Theme = typeof lightTheme;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}

/** 4pt grid. */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 26,
  pill: 999,
} as const;

export const type = {
  display: { fontSize: 32, fontWeight: '700' as const, letterSpacing: -0.6 },
  title: { fontSize: 22, fontWeight: '700' as const, letterSpacing: -0.3 },
  heading: { fontSize: 17, fontWeight: '600' as const },
  body: { fontSize: 15, fontWeight: '400' as const },
  label: { fontSize: 13, fontWeight: '600' as const },
  caption: { fontSize: 12, fontWeight: '500' as const },
};

/**
 * Deterministic colour per person, so someone's dot is the same colour on
 * every device without storing a choice anywhere.
 */
const avatarColors = [
  '#2F6BFF',
  '#12B76A',
  '#F79009',
  '#7A5AF8',
  '#EE46BC',
  '#06AED4',
  '#F04438',
  '#4E5BA6',
];

export function colorForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return avatarColors[hash % avatarColors.length];
}

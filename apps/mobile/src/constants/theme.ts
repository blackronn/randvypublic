import { Platform, type TextStyle, type ViewStyle } from 'react-native';

// Randvy Design System — Emerald green brand (#0c8a5c) + warm neutrals.
// Token names preserved so every screen rebrands via the theme automatically.
export const lightColors = {
  // Primary Colors (Emerald)
  primary: '#0c8a5c',
  primaryContainer: '#0a6b49',
  primaryLight: '#c6e9d6',
  primaryDim: '#9be8c6',
  onPrimary: '#ffffff',
  onPrimaryContainer: '#e8f6ef',
  inversePrimary: '#9be8c6',
  surfaceTint: '#0a6b49',

  // Secondary Colors (sage support)
  secondary: '#46544e',
  secondaryContainer: '#c6e9d6',
  onSecondary: '#ffffff',
  onSecondaryContainer: '#0a6b49',

  // Tertiary Colors (deep emerald variant)
  tertiary: '#0a6b49',
  tertiaryContainer: '#1fb877',
  onTertiary: '#ffffff',
  onTertiaryContainer: '#e8f6ef',

  // Accent (emerald highlight — chips, active states)
  accent: '#0c8a5c',
  accentLight: '#e8f6ef',

  // Surface Colors (warm neutral greens)
  surface: '#f4f7f5',
  surfaceDim: '#e7ece9',
  surfaceBright: '#ffffff',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#f4f7f5',
  surfaceContainer: '#eef3f0',
  surfaceContainerHigh: '#e7ece9',
  surfaceContainerHighest: '#dfe7e2',
  surfaceVariant: '#e7ece9',

  // Background (clean white per design)
  background: '#ffffff',
  onBackground: '#15211d',

  // Text Colors (warm ink)
  textPrimary: '#15211d',
  textSecondary: '#46544e',
  textTertiary: '#717f79',
  onSurface: '#15211d',
  onSurfaceVariant: '#46544e',
  textOnDark: '#ffffff',
  textOnDarkMuted: 'rgba(255, 255, 255, 0.75)',

  // Inverse Colors
  inverseSurface: '#15211d',
  inverseOnSurface: '#ffffff',

  // Borders & Outlines
  border: '#e7ece9',
  outline: '#717f79',
  outlineVariant: '#e7ece9',

  // Hero/Dark sections → emerald band (search header, hero)
  heroDark: '#0c8a5c',
  heroDarkMid: '#0a6b49',

  // Status Colors
  success: '#0a6b49',
  warning: '#F59E0B',
  error: '#ba1a1a',
  errorContainer: '#ffdad6',
  onError: '#ffffff',
  onErrorContainer: '#93000a',

  // Special Colors
  star: '#f5a623',
  white: '#ffffff',
  black: '#000000',
  overlay: 'rgba(21, 33, 29, 0.45)',
  ratingOverlay: 'rgba(21, 33, 29, 0.72)',
  softAmbientShadow: 'rgba(12, 138, 92, 0.08)',
} as const;

export type ThemeColors = { [K in keyof typeof lightColors]: string };

export const darkColors: ThemeColors = {
  ...lightColors,
  primary: '#52d39a',
  primaryContainer: '#0c8a5c',
  primaryLight: '#164936',
  primaryDim: '#36bd82',
  onPrimary: '#06291d',
  onPrimaryContainer: '#d7f8e8',
  inversePrimary: '#0c8a5c',
  surfaceTint: '#52d39a',
  secondary: '#b8c9c1',
  secondaryContainer: '#244238',
  onSecondary: '#10251d',
  onSecondaryContainer: '#d7f8e8',
  tertiary: '#7ee3b4',
  tertiaryContainer: '#126b4b',
  onTertiary: '#06291d',
  onTertiaryContainer: '#d7f8e8',
  accent: '#52d39a',
  accentLight: '#173d30',
  surface: '#101713',
  surfaceDim: '#0b100d',
  surfaceBright: '#2b3530',
  surfaceContainerLowest: '#090e0b',
  surfaceContainerLow: '#141c18',
  surfaceContainer: '#18221d',
  surfaceContainerHigh: '#202b26',
  surfaceContainerHighest: '#293630',
  surfaceVariant: '#202b26',
  background: '#0d1410',
  onBackground: '#edf5f0',
  textPrimary: '#edf5f0',
  textSecondary: '#b8c4be',
  textTertiary: '#8f9c96',
  onSurface: '#edf5f0',
  onSurfaceVariant: '#b8c4be',
  textOnDark: '#ffffff',
  textOnDarkMuted: 'rgba(255, 255, 255, 0.75)',
  inverseSurface: '#edf5f0',
  inverseOnSurface: '#15211d',
  border: '#34423b',
  outline: '#89978f',
  outlineVariant: '#34423b',
  heroDark: '#07583c',
  heroDarkMid: '#063d2c',
  success: '#52d39a',
  warning: '#fbbf24',
  error: '#ffb4ab',
  errorContainer: '#93000a',
  onError: '#690005',
  onErrorContainer: '#ffdad6',
  star: '#fbbf24',
  white: '#18221d',
  black: '#000000',
  overlay: 'rgba(0, 0, 0, 0.62)',
  ratingOverlay: 'rgba(0, 0, 0, 0.78)',
  softAmbientShadow: 'rgba(0, 0, 0, 0.28)',
};

// Backwards compatibility: legacy screens keep the light palette until migrated
// to useTheme(). New screens must consume theme.colors from the hook.
export const colors = lightColors;

// Typography based on Hanken Grotesk specifications
export const fontSize = {
  xs: 12,    // label-sm
  sm: 14,    // label-md
  md: 16,    // body-md
  lg: 18,    // body-lg
  xl: 24,    // headline-md
  xxl: 28,   // headline-lg-mobile
  xxxl: 32,  // headline-lg
  display: 48, // display-lg
} as const;

export const fontWeight = {
  regular: '400' as TextStyle['fontWeight'],
  medium: '500' as TextStyle['fontWeight'],
  semibold: '600' as TextStyle['fontWeight'],
  bold: '700' as TextStyle['fontWeight'],
  extrabold: '800' as TextStyle['fontWeight'],
};

export const lineHeight = {
  tight: 1.2,    // 16px for 12px text
  normal: 1.5,   // 24px for 16px text
  relaxed: 1.75, // 28px for 16px text
  display: 1.17, // 56px for 48px text
};

export const letterSpacing = {
  tight: -0.02,  // display
  normal: -0.01, // headlines
  wide: 0.05,    // labels (uppercase)
} as const;

// Spacing based on 8px base unit
export const spacing = {
  1: 4,   // stack-sm
  2: 8,   // base
  3: 12,  // stack-md
  4: 16,  // gutter
  5: 20,  // container-margin-mobile
  6: 24,  // stack-lg
  8: 32,
  10: 40, // container-margin-desktop
  12: 48, // section-gap
  16: 64,
} as const;

// Border Radius - Rounded shape language
export const radius = {
  sm: 4,    // 0.25rem
  md: 8,    // 0.5rem - standard UI elements
  lg: 16,   // 1rem - containers, cards
  xl: 24,   // 1.5rem - interactive highlighting
  full: 9999, // pills
} as const;

// Soft shadows for floating elements only
export const shadow = {
  none: Platform.select<ViewStyle>({
    ios: {
      shadowColor: 'transparent',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
    },
    android: { elevation: 0 },
    default: {},
  }),
  sm: Platform.select<ViewStyle>({
    ios: {
      shadowColor: colors.primaryContainer,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
    },
    android: { elevation: 1 },
    default: {},
  }),
  md: Platform.select<ViewStyle>({
    ios: {
      shadowColor: colors.primaryContainer,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.06,
      shadowRadius: 12,
    },
    android: { elevation: 3 },
    default: {},
  }),
  lg: Platform.select<ViewStyle>({
    ios: {
      shadowColor: colors.primaryContainer,
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.08,
      shadowRadius: 24,
    },
    android: { elevation: 6 },
    default: {},
  }),
} as const;

export const theme = {
  colors,
  fontSize,
  fontWeight,
  lineHeight,
  letterSpacing,
  spacing,
  radius,
  shadow,
} as const;

export type Theme = typeof theme;

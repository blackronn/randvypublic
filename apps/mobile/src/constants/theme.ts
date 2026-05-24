import { Platform, type TextStyle, type ViewStyle } from 'react-native';

// Elysian Booking System - Design System Colors
export const colors = {
  // Primary Colors (Teal)
  primary: '#00535b',
  primaryContainer: '#006d77',
  primaryLight: '#9ff0fb',
  primaryDim: '#82d3de',
  onPrimary: '#ffffff',
  onPrimaryContainer: '#9becf7',
  inversePrimary: '#82d3de',
  surfaceTint: '#006972',
  
  // Secondary Colors (Coral/Brown)
  secondary: '#725950',
  secondaryContainer: '#fddbd0',
  onSecondary: '#ffffff',
  onSecondaryContainer: '#785f56',
  
  // Tertiary Colors (Teal variant)
  tertiary: '#01544f',
  tertiaryContainer: '#286d67',
  onTertiary: '#ffffff',
  onTertiaryContainer: '#a9ece4',
  
  // Accent (using secondary coral for highlights)
  accent: '#fddbd0',
  accentLight: '#fddbd0',
  
  // Surface Colors
  surface: '#fbf8ff',
  surfaceDim: '#d7d8f4',
  surfaceBright: '#fbf8ff',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#f4f2ff',
  surfaceContainer: '#edecff',
  surfaceContainerHigh: '#e6e6ff',
  surfaceContainerHighest: '#e0e0fc',
  surfaceVariant: '#e0e0fc',
  
  // Background
  background: '#fbf8ff',
  onBackground: '#181a2e',
  
  // Text Colors
  textPrimary: '#181a2e',
  textSecondary: '#3e494a',
  textTertiary: '#6f797a',
  onSurface: '#181a2e',
  onSurfaceVariant: '#3e494a',
  textOnDark: '#f1efff',
  textOnDarkMuted: 'rgba(241, 239, 255, 0.75)',
  
  // Inverse Colors
  inverseSurface: '#2d2f44',
  inverseOnSurface: '#f1efff',
  
  // Borders & Outlines
  border: '#bec8ca',
  outline: '#6f797a',
  outlineVariant: '#bec8ca',
  
  // Hero/Dark sections
  heroDark: '#181a2e',
  heroDarkMid: '#2d2f44',
  
  // Status Colors
  success: '#2d6a4f',
  warning: '#F59E0B',
  error: '#ba1a1a',
  errorContainer: '#ffdad6',
  onError: '#ffffff',
  onErrorContainer: '#93000a',
  
  // Special Colors
  star: '#FFB800',
  white: '#ffffff',
  black: '#000000',
  overlay: 'rgba(24, 26, 46, 0.45)',
  ratingOverlay: 'rgba(24, 26, 46, 0.72)',
  softAmbientShadow: 'rgba(0, 109, 119, 0.08)',
} as const;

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

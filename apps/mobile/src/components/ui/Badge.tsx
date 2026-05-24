import { StyleSheet, Text, View, type ViewProps } from 'react-native';
import type { ReactNode } from 'react';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

export type BadgeVariant =
  | 'primary'
  | 'success'
  | 'warning'
  | 'error'
  | 'neutral'
  | 'secondary';

export interface BadgeProps extends ViewProps {
  label?: string | number;
  /** `label` yerine children (Faz 9 ekranları) */
  children?: ReactNode;
  variant?: BadgeVariant;
}

const variantColors: Record<BadgeVariant, { bg: string; text: string }> = {
  // Elysian: Primary uses light teal background with dark teal text
  primary: { bg: colors.primaryLight, text: colors.primary },
  // Elysian: Secondary uses coral for promotional/featured badges
  secondary: { bg: colors.secondaryContainer, text: colors.primary },
  // Elysian: Success uses desaturated green
  success: { bg: '#DCFCE7', text: colors.success },
  // Elysian: Warning maintains visibility
  warning: { bg: '#FEF3C7', text: colors.warning },
  // Elysian: Error uses error container colors
  error: { bg: colors.errorContainer, text: colors.error },
  // Elysian: Neutral uses surface colors
  neutral: { bg: colors.surfaceContainer, text: colors.textSecondary },
};

export function Badge({
  label,
  children,
  variant = 'primary',
  style,
  ...props
}: BadgeProps) {
  const text = label ?? (typeof children === 'string' || typeof children === 'number' ? children : '');
  const c = variantColors[variant];
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }, style]} {...props}>
      <Text style={[styles.text, { color: c.text }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[1],
    borderRadius: radius.full, // Full pill shape
    alignSelf: 'flex-start',
  },
  text: { 
    fontSize: fontSize.xs, // label-sm (12px)
    fontWeight: fontWeight.semibold,
  },
});

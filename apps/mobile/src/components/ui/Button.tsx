import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useState, type ReactNode } from 'react';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<PressableProps, 'children'> {
  title: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const sizeStyles: Record<ButtonSize, { height: number; paddingH: number; font: number }> = {
  sm: { height: 36, paddingH: spacing[3], font: fontSize.sm },
  md: { height: 48, paddingH: spacing[5], font: fontSize.md },
  lg: { height: 56, paddingH: spacing[6], font: fontSize.lg },
};

function getVariantStyles(variant: ButtonVariant, disabled: boolean) {
  const map = {
    // Primary: Solid Teal with white text - high contrast, no shadow
    primary: {
      bg: disabled ? colors.textTertiary : colors.primaryContainer,
      text: colors.onPrimary,
      border: 'transparent',
    },
    // Secondary: Solid Coral with Teal text - for "Book Now" or "Featured" actions
    secondary: {
      bg: disabled ? colors.surfaceContainer : colors.secondaryContainer,
      text: disabled ? colors.textTertiary : colors.primary,
      border: 'transparent',
    },
    // Outline: Transparent background with border
    outline: {
      bg: 'transparent',
      text: disabled ? colors.textTertiary : colors.primary,
      border: disabled ? colors.outlineVariant : colors.primary,
    },
    // Ghost: Transparent background with Teal border and text
    ghost: {
      bg: 'transparent',
      text: disabled ? colors.textTertiary : colors.primary,
      border: disabled ? colors.outlineVariant : colors.primary,
    },
    // Danger: Error color for destructive actions
    danger: {
      bg: disabled ? colors.surfaceContainer : colors.error,
      text: colors.onError,
      border: 'transparent',
    },
  };
  return map[variant];
}

export function Button({
  title,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  leftIcon,
  rightIcon,
  fullWidth,
  style,
  ...props
}: ButtonProps) {
  const [pressed, setPressed] = useState(false);
  const isDisabled = disabled || loading;
  const vs = getVariantStyles(variant, !!isDisabled);
  const sz = sizeStyles[size];
  const hasBorder = vs.border !== 'transparent';

  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      onPressIn={() => { if (!isDisabled) setPressed(true); }}
      onPressOut={() => setPressed(false)}
      style={[
        styles.base,
        {
          height: sz.height,
          paddingHorizontal: sz.paddingH,
          backgroundColor: vs.bg,
          borderColor: hasBorder ? vs.border : undefined,
          borderWidth: hasBorder ? 1 : 0,
          opacity: pressed && !isDisabled ? 0.88 : 1,
        },
        fullWidth && styles.fullWidth,
        style as StyleProp<ViewStyle>,
      ]}
      {...props}
    >
      {loading ? (
        <ActivityIndicator color={vs.text} size="small" />
      ) : (
        <>
          {leftIcon}
          <Text style={[styles.label, { color: vs.text, fontSize: sz.font }]}>{title}</Text>
          {rightIcon}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    borderRadius: radius.md, // 0.5rem - standard UI elements
  },
  fullWidth: { width: '100%' },
  label: { fontWeight: fontWeight.semibold },
});

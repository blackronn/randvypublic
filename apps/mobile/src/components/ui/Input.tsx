import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { ComponentType, ReactNode } from 'react';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

export interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  leftIcon?: ReactNode;
  /** Alanin sag ucuna oturan ek: temizle dugmesi, yukleniyor gostergesi vb. */
  rightIcon?: ReactNode;
  /** Bottom sheet içindeki alanlar için keyboard-aware input bileşeni. */
  inputComponent?: ComponentType<TextInputProps>;
}

export function Input({
  label,
  error,
  leftIcon,
  rightIcon,
  secureTextEntry,
  style,
  onFocus,
  onBlur,
  inputComponent: InputComponent = TextInput,
  ...props
}: InputProps) {
  const [focused, setFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = secureTextEntry;

  return (
    <View style={styles.wrapper}>
      {/* Elysian: Labels sit outside the field in label-sm weight */}
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.inputRow,
          // Elysian: On focus, border thickens to 2px and changes to Primary Teal
          focused && styles.inputFocused,
          error ? styles.inputError : null,
        ]}
      >
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}
        <InputComponent
          style={[styles.input, style]}
          placeholderTextColor={colors.textTertiary}
          secureTextEntry={isPassword && !showPassword}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...props}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setShowPassword((v) => !v)}
            hitSlop={8}
            accessibilityLabel={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
          >
            <Feather
              name={showPassword ? 'eye-off' : 'eye'}
              size={20}
              color={colors.textSecondary}
            />
          </Pressable>
        ) : null}
        {rightIcon ? <View style={styles.rightIcon}>{rightIcon}</View> : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing[2] },
  label: {
    fontSize: fontSize.sm, // label-sm (14px)
    fontWeight: fontWeight.medium, // 500 weight
    color: colors.textSecondary,
    marginBottom: spacing[1],
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: spacing[4], // 16px
    borderRadius: radius.md, // 0.5rem - standard UI elements
    // Elysian: 1px solid border
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    gap: spacing[2],
  },
  // Elysian: On focus, border thickens to 2px and changes to Primary Teal
  inputFocused: { 
    borderWidth: 2, 
    borderColor: colors.primary,
  },
  inputError: { 
    borderWidth: 2,
    borderColor: colors.error,
  },
  leftIcon: { marginRight: spacing[1] },
  rightIcon: { marginLeft: spacing[1], flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  input: {
    flex: 1,
    fontSize: fontSize.md, // body-md (16px)
    fontWeight: fontWeight.regular,
    color: colors.textPrimary,
    paddingVertical: spacing[2],
  },
  error: { 
    fontSize: fontSize.xs, 
    fontWeight: fontWeight.medium,
    color: colors.error, 
    marginTop: spacing[1],
  },
});

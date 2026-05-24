import { useRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

const LENGTH = 6;

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export function OtpInput({ value, onChange, error }: OtpInputProps) {
  const refs = useRef<(TextInput | null)[]>([]);
  const digits = value.padEnd(LENGTH, ' ').slice(0, LENGTH).split('');

  const updateAt = (index: number, char: string) => {
    const clean = char.replace(/\D/g, '');
    const arr = value.split('');
    if (clean.length > 1) {
      const pasted = clean.slice(0, LENGTH);
      onChange(pasted);
      refs.current[Math.min(pasted.length, LENGTH - 1)]?.focus();
      return;
    }
    arr[index] = clean;
    const next = arr.join('').slice(0, LENGTH);
    onChange(next);
    if (clean && index < LENGTH - 1) {
      refs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (index: number, key: string) => {
    if (key === 'Backspace' && !digits[index]?.trim() && index > 0) {
      refs.current[index - 1]?.focus();
      const arr = value.split('');
      arr[index - 1] = '';
      onChange(arr.join('').trim());
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {Array.from({ length: LENGTH }).map((_, index) => (
          <TextInput
            key={index}
            ref={(el) => {
              refs.current[index] = el;
            }}
            style={[
              styles.box,
              digits[index]?.trim() ? styles.boxFilled : null,
              error ? styles.boxError : null,
            ]}
            value={digits[index]?.trim() ? digits[index] : ''}
            onChangeText={(t) => updateAt(index, t)}
            onKeyPress={({ nativeEvent }) => handleKeyPress(index, nativeEvent.key)}
            keyboardType="number-pad"
            maxLength={index === 0 ? LENGTH : 1}
            selectTextOnFocus
            textAlign="center"
          />
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing[2] },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing[2] },
  box: {
    flex: 1,
    height: 52,
    maxWidth: 48,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  boxFilled: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  boxError: { borderColor: colors.error },
  error: { fontSize: fontSize.xs, color: colors.error, textAlign: 'center' },
});

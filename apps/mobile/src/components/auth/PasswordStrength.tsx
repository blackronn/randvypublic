import { StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, spacing } from '@/constants/theme';

export interface PasswordStrengthProps {
  password: string;
}

function getStrength(password: string) {
  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /[0-9]/.test(password),
  };
  const score = Object.values(checks).filter(Boolean).length;
  return { checks, score };
}

export function PasswordStrength({ password }: PasswordStrengthProps) {
  if (!password) return null;

  const { checks, score } = getStrength(password);
  const labels = [
    { key: 'length', label: 'En az 8 karakter', ok: checks.length },
    { key: 'upper', label: 'Büyük harf', ok: checks.upper },
    { key: 'lower', label: 'Küçük harf', ok: checks.lower },
    { key: 'digit', label: 'Rakam', ok: checks.digit },
  ];

  const strengthLabel =
    score <= 1 ? 'Zayıf' : score <= 3 ? 'Orta' : 'Güçlü';
  const strengthColor =
    score <= 1 ? colors.error : score <= 3 ? colors.warning : colors.success;

  return (
    <View style={styles.wrap}>
      <View style={styles.bars}>
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.bar,
              { backgroundColor: i < score ? strengthColor : colors.border },
            ]}
          />
        ))}
      </View>
      <Text style={[styles.strengthText, { color: strengthColor }]}>{strengthLabel}</Text>
      <View style={styles.list}>
        {labels.map((item) => (
          <Text
            key={item.key}
            style={[styles.item, { color: item.ok ? colors.success : colors.textTertiary }]}
          >
            {item.ok ? '✓' : '○'} {item.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing[2] },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  strengthText: { fontSize: fontSize.sm, fontWeight: '600' },
  list: { gap: 2 },
  item: { fontSize: fontSize.xs },
});

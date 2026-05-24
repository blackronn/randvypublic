import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

export type AccountRole = 'CUSTOMER' | 'BUSINESS_OWNER';

export interface RoleToggleProps {
  value: AccountRole;
  onChange: (role: AccountRole) => void;
}

export function RoleToggle({ value, onChange }: RoleToggleProps) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Hesap türü</Text>
      <View style={styles.row}>
        <Pressable
          style={[styles.option, value === 'CUSTOMER' && styles.optionActive]}
          onPress={() => onChange('CUSTOMER')}
        >
          <Feather
            name="user"
            size={20}
            color={value === 'CUSTOMER' ? colors.primary : colors.textSecondary}
          />
          <Text style={[styles.optionText, value === 'CUSTOMER' && styles.optionTextActive]}>
            Müşteri
          </Text>
        </Pressable>
        <Pressable
          style={[styles.option, value === 'BUSINESS_OWNER' && styles.optionActive]}
          onPress={() => onChange('BUSINESS_OWNER')}
        >
          <Feather
            name="briefcase"
            size={20}
            color={value === 'BUSINESS_OWNER' ? colors.primary : colors.textSecondary}
          />
          <Text
            style={[styles.optionText, value === 'BUSINESS_OWNER' && styles.optionTextActive]}
          >
            İşletme Sahibi
          </Text>
        </Pressable>
      </View>
      {value === 'BUSINESS_OWNER' ? (
        <Text style={styles.hint}>
          İşletme hesabıyla hizmetlerini yönetebilirsin.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing[2] },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textSecondary },
  row: { flexDirection: 'row', gap: spacing[2] },
  option: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingVertical: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  optionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  optionText: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textSecondary },
  optionTextActive: { color: colors.primary },
  hint: { fontSize: fontSize.xs, color: colors.textSecondary, lineHeight: 18 },
});

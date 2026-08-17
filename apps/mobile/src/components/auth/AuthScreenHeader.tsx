import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { goBackSafely } from '@/utils/safe-back';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

export interface AuthScreenHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
}

export function AuthScreenHeader({ title, subtitle, showBack = true, onBack }: AuthScreenHeaderProps) {
  return (
    <View style={styles.wrap}>
      {showBack ? (
        <Pressable onPress={onBack ?? (() => goBackSafely())} style={styles.back} hitSlop={12}>
          <Feather name="arrow-left" size={24} color={colors.textPrimary} />
        </Pressable>
      ) : (
        <View style={styles.backPlaceholder} />
      )}
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing[4], paddingTop: spacing[2], paddingBottom: spacing[4] },
  back: { marginBottom: spacing[3], alignSelf: 'flex-start' },
  backPlaceholder: { height: 24, marginBottom: spacing[3] },
  title: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.textPrimary },
  subtitle: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    marginTop: spacing[1],
    lineHeight: 22,
  },
});

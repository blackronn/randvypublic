import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

/**
 * Kisi "Kazancimi goster" tercihini kapattiginda kazanc raporlari yerine
 * gosterilen ekran. Bilerek sade: tercihe yonlendirmez, neden gizli oldugunu
 * anlatmaz (ekrana bakan ucuncu kisiye ipucu vermesin).
 */
export function EarningsHiddenScreen({ title }: { title: string }) {
  return (
    <View style={styles.root}>
      <ScreenHeader title={title} />
      <View style={styles.body}>
        <View style={styles.iconCircle}>
          <Feather name="eye-off" size={26} color={colors.textTertiary} />
        </View>
        <Text style={styles.title}>Kazançlarınız hesaplanmıyor</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[6],
    gap: spacing[3],
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.border + '55',
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
});

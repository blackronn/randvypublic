import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';

import { Button, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

/**
 * Kisi "Kazancimi goster" tercihini kapattiginda kazanc raporlari yerine
 * gosterilen ekran.
 *
 * Veri silinmez; yalnizca gosterilmez. Tercih tekrar acildiginda gecmis
 * kayitlar aynen gorunur. Tercih kisiseldir (Profilim), baskasi degistiremez.
 */
export function EarningsHiddenScreen({ title }: { title: string }) {
  return (
    <View style={styles.root}>
      <ScreenHeader title={title} />
      <View style={styles.body}>
        <View style={styles.iconCircle}>
          <Feather name="eye-off" size={26} color={colors.textTertiary} />
        </View>
        <Text style={styles.title}>Kazanç tutarları gizli</Text>
        <Text style={styles.desc}>
          Kayıtlarınız silinmedi. Profilim → &quot;Kazancımı göster&quot; ile tekrar
          açtığınızda geçmiş kayıtlar olduğu gibi görünür.
        </Text>
        <Button
          title="Profilim'e git"
          variant="outline"
          onPress={() => router.push('/business-panel/my-profile' as never)}
        />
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
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  desc: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
});

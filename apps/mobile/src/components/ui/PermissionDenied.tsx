import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { ScreenHeader } from './ScreenHeader';

export interface PermissionDeniedProps {
  /** Ust bardaki baslik — kullanici hangi ekrani acmaya calistigini gorsun. */
  title?: string;
  /** Baslik cubugu istenmiyorsa (sekme icinde gomulu kullanimda) kapatilir. */
  showHeader?: boolean;
  /** Sahibine ne yapmasi gerektigini soyleyen ek satir. */
  hint?: string;
}

/**
 * YETKISIZ EKRAN.
 *
 * Menude gizlenmis bir ekrana derin baglanti (deep link) ya da geri tusuyla
 * gelinebilir; o yuzden ekranin kendisi de kapiyi tutar. Bos bir liste ya da
 * sunucudan donen 403 hatasi gostermek yerine sebebi acikca yaziyoruz.
 */
export function PermissionDenied({
  title,
  showHeader = true,
  hint = 'Bu ekranı görebilmek için işletme sahibinin sana yetki vermesi gerekiyor.',
}: PermissionDeniedProps) {
  return (
    <View style={s.container}>
      {showHeader && <ScreenHeader title={title ?? 'Yetkisiz'} />}
      <View style={s.body}>
        <View style={s.iconWrap}>
          <Feather name="lock" size={28} color={colors.textTertiary} />
        </View>
        <Text style={s.title}>Bu bölüm için yetkiniz yok.</Text>
        {hint ? <Text style={s.hint}>{hint}</Text> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[8],
    gap: spacing[2],
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[2],
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  hint: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
});

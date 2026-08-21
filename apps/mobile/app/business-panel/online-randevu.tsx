/**
 * QR Kod & Url (eski adi: Online Randevu Sistemi; route adi degismedi)
 *
 * İşletmenin online randevu adresini ve QR kodunu gösterir; link kopyalanabilir,
 * paylaşılabilir ve sayfa doğrudan açılabilir.
 *
 * İçerik `QRSharePanel`'den gelir — İşletme Bilgileri ekranındaki paylaşım
 * sheet'i ile aynı bileşen, böylece iki yerde farklı davranış oluşmaz.
 */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { LoadingSpinner, ScreenHeader } from '@/components/ui';
import { QRSharePanel } from '@/components/business/QRSharePanel';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';

function OnlineRandevuScreen() {
  const { business, isLoading } = useOwnedBusiness();

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={s.container}>
      <ScreenHeader title="QR Kod & Url" />

      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        {business?.slug ? (
          <QRSharePanel slug={business.slug} name={business.name} />
        ) : (
          // Slug yoksa link üretilemez; boş bir QR göstermek yerine sebebi yazılır.
          <View style={s.empty}>
            <Feather name="alert-circle" size={32} color={colors.textTertiary} />
            <Text style={s.emptyText}>
              İşletme adresiniz henüz oluşturulmamış. İşletme bilgilerinizi
              tamamladıktan sonra online randevu linkiniz burada görünecek.
            </Text>
          </View>
        )}

        {business?.isApproved === false && (
          <View style={s.notice}>
            <Feather name="clock" size={16} color="#b45309" />
            <Text style={s.noticeText}>
              İşletmeniz onay bekliyor. Onaylanana kadar bu linkten randevu alınamaz.
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing[5], paddingBottom: spacing[10] },
  empty: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[8] },
  emptyText: {
    fontSize: fontSize.sm, color: colors.textSecondary,
    textAlign: 'center', lineHeight: 20,
  },
  notice: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2],
    marginTop: spacing[5], padding: spacing[3],
    borderRadius: radius.md, backgroundColor: '#fef3c7',
  },
  noticeText: {
    flex: 1, fontSize: fontSize.xs, color: '#92400e',
    lineHeight: 17, fontWeight: fontWeight.medium,
  },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(OnlineRandevuScreen, {
  any: [PERM.SETTINGS_VIEW],
  title: 'Online Randevu',
});

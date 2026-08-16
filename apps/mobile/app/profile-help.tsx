import { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Image,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { api } from '@/services/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { getApiError } from '@/utils/api-error';
import { resolveImageUrl } from '@/utils/resolve-url';

/** Destek kaydina eklenebilecek en fazla ekran goruntusu sayisi. */
const MAX_SHOTS = 3;

const FAQ = [
  { q: 'Randevumu nasıl iptal ederim?', a: 'Randevularım ekranından ilgili randevuyu açıp "İptal Et" diyebilirsin. İşletmenin iptal politikasına göre süre sınırı olabilir.' },
  { q: 'Şifremi unuttum, ne yapmalıyım?', a: 'Giriş ekranında "Şifremi unuttum" bağlantısına dokun; e-postana sıfırlama bağlantısı gönderilir.' },
  { q: 'İşletme kaydı nasıl açarım?', a: 'Profil > "İşletme Kaydı Aç" adımlarını izle. Abonelik ekranından Apple ile 1 ay ücretsiz denemeyi başlatabilirsin.' },
  { q: 'Bildirimler gelmiyor', a: 'Telefon ayarlarından Randvy bildirimlerine izin verdiğinden ve Bildirim Ayarları ekranındaki seçeneklerin açık olduğundan emin ol.' },
];

export default function HelpScreen() {
  const insets = useSafeAreaInsets();
  const { businessId, business } = useOwnedBusiness();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Opsiyonel ekran görüntüleri — yüklenmiş URL'ler. */
  const [shots, setShots] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  const pickScreenshot = async () => {
    if (shots.length >= MAX_SHOTS) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Ekran görüntüsü eklemek için galeri izni vermelisin.');
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (picked.canceled || !picked.assets?.[0]) return;

    const asset = picked.assets[0];
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('image', {
        uri: asset.uri,
        name: asset.fileName ?? 'ekran-goruntusu.jpg',
        type: asset.mimeType ?? 'image/jpeg',
      } as any);

      const res = await api.post<{ data: { url: string } }>(
        '/api/upload/image?type=support',
        form,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      const url = res.data?.data?.url;
      if (url) setShots((current) => [...current, url]);
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setUploading(false);
    }
  };

  const submitTicket = async () => {
    const cleanSubject = subject.trim();
    const cleanDescription = description.trim();
    setError(null);

    if (cleanSubject.length < 3) {
      setError('Konu en az 3 karakter olmalı.');
      return;
    }

    if (cleanDescription.length < 10) {
      setError('Mesajı biraz daha detaylandırır mısın? En az 10 karakter olsun.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/api/support-tickets', {
        subject: cleanSubject,
        description: cleanDescription,
        businessId: businessId ?? undefined,
        // Zorunlu değil: hiç görsel eklenmediyse alan gönderilmez.
        ...(shots.length > 0 && { attachments: shots }),
      });
      setSubject('');
      setDescription('');
      setShots([]);
      Toast.show({
        type: 'success',
        text1: 'Destek kaydı oluşturuldu',
        text2: 'Ekibimiz en kısa sürede sana dönüş yapacaktır.',
      });
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[s.wrap, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>Yardım & Destek</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          <Text style={s.sectionTitle}>DESTEK KAYDI OLUŞTUR</Text>
          <View style={s.ticketCard}>
            <View style={s.ticketIntro}>
              <View style={s.ticketIcon}>
                <Feather name="life-buoy" size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.ticketTitle}>Bize sorunu anlat</Text>
                <Text style={s.ticketSubtitle}>
                  {business
                    ? `${business.name} işletmesiyle ilgili destek talebini bize iletebilirsin.`
                    : 'Hesabınla ilgili destek talebini bize iletebilirsin.'}
                </Text>
              </View>
            </View>

            {error ? (
              <View style={s.errorBox}>
                <Feather name="alert-circle" size={15} color={colors.error} />
                <Text style={s.errorText}>{error}</Text>
              </View>
            ) : null}

            <Text style={s.label}>Konu</Text>
            <TextInput
              style={s.input}
              value={subject}
              onChangeText={setSubject}
              placeholder="Örn. Abonelik ödemem görünmüyor"
              placeholderTextColor={colors.textTertiary}
              maxLength={160}
            />

            <Text style={s.label}>Mesaj</Text>
            <TextInput
              style={[s.input, s.textarea]}
              value={description}
              onChangeText={setDescription}
              placeholder="Yaşadığın problemi, hangi ekranda olduğunu ve varsa hata mesajını yaz."
              placeholderTextColor={colors.textTertiary}
              multiline
              textAlignVertical="top"
              maxLength={5000}
            />

            <Text style={s.label}>Ekran görüntüsü <Text style={s.optional}>(opsiyonel)</Text></Text>
            <View style={s.shotRow}>
              {shots.map((url, i) => (
                <View key={url} style={s.shotThumbWrap}>
                  <Image source={{ uri: resolveImageUrl(url) }} style={s.shotThumb} />
                  <TouchableOpacity
                    style={s.shotRemove}
                    onPress={() => setShots((cur) => cur.filter((_, idx) => idx !== i))}
                    hitSlop={8}
                  >
                    <Feather name="x" size={12} color={colors.white} />
                  </TouchableOpacity>
                </View>
              ))}
              {shots.length < MAX_SHOTS && (
                <TouchableOpacity
                  style={s.shotAdd}
                  onPress={() => void pickScreenshot()}
                  disabled={uploading}
                  activeOpacity={0.75}
                >
                  <Feather
                    name={uploading ? 'loader' : 'image'}
                    size={18}
                    color={colors.primary}
                  />
                  <Text style={s.shotAddText}>{uploading ? 'Yükleniyor…' : 'Ekle'}</Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              style={[s.btn, (submitting || uploading) && { opacity: 0.6 }]}
              onPress={submitTicket}
              disabled={submitting || uploading}
              activeOpacity={0.85}
            >
              <Text style={s.btnText}>{submitting ? 'Gönderiliyor...' : 'Destek Kaydı Aç'}</Text>
            </TouchableOpacity>
          </View>

          <Text style={s.sectionTitle}>SIKÇA SORULANLAR</Text>
          <View style={s.card}>
            {FAQ.map((f, i) => (
              <View key={f.q} style={[s.faqItem, i < FAQ.length - 1 && s.faqBorder]}>
                <Text style={s.q}>{f.q}</Text>
                <Text style={s.a}>{f.a}</Text>
              </View>
            ))}
          </View>

          <Text style={s.sectionTitle}>BİZE ULAŞ</Text>
          <View style={s.card}>
            <TouchableOpacity style={s.contactRow} onPress={() => void Linking.openURL('mailto:destek@randvy.com')}>
              <View style={[s.cIcon, { backgroundColor: colors.primary + '15' }]}>
                <Feather name="mail" size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.cLabel}>E-posta</Text>
                <Text style={s.cValue}>destek@randvy.com</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </TouchableOpacity>
            <View style={s.divider} />
            <TouchableOpacity style={s.contactRow} onPress={() => void Linking.openURL('https://randvy.com')}>
              <View style={[s.cIcon, { backgroundColor: '#10b98115' }]}>
                <Feather name="globe" size={18} color="#10b981" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.cLabel}>Web Sitesi</Text>
                <Text style={s.cValue}>randvy.com</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingVertical: spacing[3],
  },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  body: { padding: spacing[4], paddingTop: spacing[2] },
  sectionTitle: {
    fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.textTertiary,
    letterSpacing: 1.2, marginBottom: spacing[2], marginTop: spacing[4],
  },
  card: {
    backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden',
    borderWidth: 1, borderColor: colors.border + '40',
  },
  ticketCard: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.primary + '20',
    padding: spacing[4],
  },
  ticketIntro: { flexDirection: 'row', gap: spacing[3], marginBottom: spacing[4] },
  ticketIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.primary + '12',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticketTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  ticketSubtitle: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20, marginTop: 3 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
    backgroundColor: '#FEE2E2',
    borderRadius: radius.lg,
    padding: spacing[3],
    marginBottom: spacing[3],
  },
  errorText: { flex: 1, color: colors.error, fontSize: fontSize.sm, lineHeight: 20 },
  label: { fontSize: fontSize.xs, fontWeight: fontWeight.medium, color: colors.textSecondary, marginBottom: 6 },
  input: {
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    paddingHorizontal: spacing[3],
    paddingVertical: 13,
    fontSize: fontSize.md,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.border + '70',
    marginBottom: spacing[3],
  },
  textarea: { minHeight: 118, lineHeight: 21 },
  btn: { backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: 15, alignItems: 'center' },
  btnText: { color: colors.white, fontSize: fontSize.md, fontWeight: fontWeight.semibold },
  optional: { color: colors.textTertiary, fontWeight: fontWeight.regular },
  shotRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginBottom: spacing[3] },
  shotThumbWrap: { position: 'relative' },
  shotThumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.surfaceVariant },
  shotRemove: {
    position: 'absolute', top: -6, right: -6,
    width: 20, height: 20, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.error,
  },
  shotAdd: {
    width: 64, height: 64, borderRadius: radius.md,
    alignItems: 'center', justifyContent: 'center', gap: 2,
    borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary,
  },
  shotAddText: { fontSize: 10, color: colors.primary, fontWeight: fontWeight.medium },
  faqItem: { padding: spacing[3] },
  faqBorder: { borderBottomWidth: 1, borderBottomColor: colors.border + '30' },
  q: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginBottom: 4 },
  a: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20 },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[3] },
  cIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  cValue: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.border + '30', marginLeft: 60 },
});

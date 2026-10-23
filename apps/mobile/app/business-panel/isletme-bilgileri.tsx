/**
 * Isletme Bilgilerini Duzenle
 * - Ad, aciklama, telefon, e-posta, web sitesi → PUT /api/businesses/:id
 * - Adres (il/ilce/acik adres/posta kodu) + harita konumu → PUT /api/businesses/:id/address
 * - slug / kategori / onay durumu buradan DEGISMEZ (URL ve QR kodlar kirilir).
 *
 * Iki ayri uc oldugu icin ikisi de sirayla cagrilir; ilki basarili olup ikincisi
 * duserse kullaniciya hangi kismin kaydedilmedigi soylenir (sessiz yarim kayit yok).
 */
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Button, Card, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { BusinessAddressForm, EMPTY_ADDRESS, type AddressDraft } from '@/components/business/BusinessAddressForm';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';

interface FieldErrors {
  name?: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
}

// Sunucu validator'uyla (businesses.validators.ts) AYNI kurallar; aksi halde
// istemci gecirir, sunucu 400 doner ve kullanici neden kaydedemedigini anlamaz.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// isURL({ protocols: [http,https], require_protocol: true }) karsiligi.
const URL_RE = /^https?:\/\/[^\s/$.?#]+\.[^\s]+$/i;

/** Kullanici "randvy.com" yazarsa sunucunun istedigi https:// on ekini biz ekleriz. */
function normalizeWebsite(raw: string): string {
  const v = raw.trim();
  if (!v) return '';
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

function BusinessInfoEditScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { business, businessId, isLoading } = useOwnedBusiness();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [cancellationMinHours, setCancellationMinHours] = useState(2);
  const [address, setAddress] = useState<AddressDraft>(EMPTY_ADDRESS);
  const [errs, setErrs] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [filled, setFilled] = useState(false);

  // Form yalnizca ILK veri gelisinde dolar; kullanici yazarken arka planda
  // /auth/me yenilenirse (refetchOnFocus vb.) girdikleri silinmesin.
  useEffect(() => {
    if (!business || filled) return;
    setName(business.name ?? '');
    setDescription(business.description ?? '');
    setPhone(business.phone ?? '');
    setEmail(business.email ?? '');
    setWebsite(business.website ?? '');
    setCancellationMinHours(business.cancellationMinHours ?? 2);
    setAddress({
      street: business.address?.street ?? '',
      city: business.address?.city ?? '',
      district: business.address?.district ?? '',
      postalCode: business.address?.postalCode ?? '',
      latitude: business.address?.latitude ?? null,
      longitude: business.address?.longitude ?? null,
    });
    setFilled(true);
  }, [business, filled]);

  const validate = (): boolean => {
    const next: FieldErrors = {};
    if (!name.trim()) next.name = 'İşletme adı boş olamaz.';
    else if (name.trim().length > 200) next.name = 'İşletme adı en fazla 200 karakter olabilir.';
    if (!phone.trim()) next.phone = 'Telefon boş olamaz.';
    if (email.trim() && !EMAIL_RE.test(email.trim())) next.email = 'Geçerli bir e-posta girin.';
    const site = normalizeWebsite(website);
    if (site && !URL_RE.test(site)) next.website = 'Geçerli bir web adresi girin (örn. https://ornek.com).';
    if (!address.city.trim() || !address.street.trim()) next.address = 'İl ve açık adres zorunludur.';
    setErrs(next);
    // Aciklama alaninin kendi hata satiri yok (maxLength zaten engelliyor);
    // yapistirma ile asilirsa Toast yeter.
    if (description.length > 2000) {
      Toast.show({ type: 'error', text1: 'Açıklama en fazla 2000 karakter olabilir' });
      return false;
    }
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (!businessId || !validate()) return;
    setSaving(true);
    const hasCoords = address.latitude != null && address.longitude != null;
    try {
      await api.put(`/api/businesses/${businessId}`, {
        name: name.trim(),
        description: description.trim() || null,
        phone: phone.trim(),
        email: email.trim() || null,
        website: normalizeWebsite(website) || null,
        cancellationMinHours,
      });
    } catch (error: any) {
      setSaving(false);
      Alert.alert('Kaydedilemedi', error?.response?.data?.message ?? 'İşletme bilgileri güncellenemedi.');
      return;
    }
    try {
      await api.put(`/api/businesses/${businessId}/address`, {
        street: address.street.trim(),
        city: address.city.trim(),
        district: address.district.trim() || null,
        postalCode: address.postalCode.trim() || null,
        // Validator ikisini birlikte ister; tek koordinat gonderilmez.
        latitude: hasCoords ? address.latitude : null,
        longitude: hasCoords ? address.longitude : null,
      });
    } catch (error: any) {
      setSaving(false);
      invalidate();
      Alert.alert(
        'Adres kaydedilemedi',
        `İşletme bilgileri kaydedildi ancak adres güncellenemedi: ${error?.response?.data?.message ?? 'bilinmeyen hata'}`,
      );
      return;
    }
    setSaving(false);
    invalidate();
    Toast.show({ type: 'success', text1: 'İşletme bilgileri güncellendi' });
    router.back();
  };

  /**
   * Panel (useOwnedBusiness → /auth/me), musteri detay sayfasi ve kurulum
   * sayaci ayni veriyi ayri anahtarlarla tutuyor; hepsi dusurulmezse profil
   * ekrani staleTime boyunca eski adi/adresi gosterir.
   */
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['auth', 'me', 'business'] });
    void qc.invalidateQueries({ queryKey: ['business-detail'] });
    void qc.invalidateQueries({ queryKey: ['business-setup-status', businessId] });
    void qc.invalidateQueries({ queryKey: ['business', businessId] });
  };

  if (isLoading || !filled) {
    return (
      <View style={s.container}>
        <ScreenHeader title="İşletme Bilgilerini Düzenle" />
        <LoadingSpinner />
      </View>
    );
  }

  return (
    <View style={s.container}>
      <ScreenHeader title="İşletme Bilgilerini Düzenle" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={s.sectionTitle}>Genel</Text>
          <Card padding="md">
            <View style={{ gap: spacing[3] }}>
              <Input label="İşletme adı" value={name} onChangeText={setName} error={errs.name} maxLength={200} />
              <Input
                label="Açıklama (opsiyonel)"
                value={description}
                onChangeText={setDescription}
                multiline
                maxLength={2000}
                style={s.multiline}
                placeholder="Müşterilerin işletme sayfasında göreceği kısa tanıtım"
              />
            </View>
          </Card>

          <Text style={s.sectionTitle}>İletişim</Text>
          <Card padding="md">
            <View style={{ gap: spacing[3] }}>
              <Input
                label="Telefon"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                error={errs.phone}
                placeholder="0 5xx xxx xx xx"
              />
              <Input
                label="E-posta (opsiyonel)"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                error={errs.email}
                placeholder="iletisim@ornek.com"
              />
              <Input
                label="Web sitesi (opsiyonel)"
                value={website}
                onChangeText={setWebsite}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                error={errs.website}
                placeholder="https://ornek.com"
              />
            </View>
          </Card>

          <Text style={s.sectionTitle}>Adres</Text>
          <BusinessAddressForm value={address} onChange={setAddress} error={errs.address} />

          <Text style={s.sectionTitle}>Randevu İptal Politikası</Text>
          <Card padding="md">
            <Text style={s.policyDesc}>
              Müşterilerin randevuyu kendi başlarına en geç ne kadar süre öncesine kadar iptal edebileceğini belirleyin:
            </Text>
            <View style={s.hoursRow}>
              {[1, 2, 4, 12, 24].map((hours) => {
                const isSelected = cancellationMinHours === hours;
                return (
                  <TouchableOpacity
                    key={hours}
                    activeOpacity={0.7}
                    onPress={() => setCancellationMinHours(hours)}
                    style={[s.hourChip, isSelected && s.hourChipActive]}
                  >
                    <Text style={[s.hourChipText, isSelected && s.hourChipTextActive]}>
                      {hours} saat
                    </Text>
                    {hours === 2 && (
                      <Text style={[s.defaultBadge, isSelected && s.defaultBadgeActive]}>
                        Varsayılan
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={s.policyHint}>
              Randevu saatine bu süreden daha az kaldığında müşteriler online iptal gerçekleştiremez, sizinle iletişime geçmeleri gerekir.
            </Text>
          </Card>

          <View style={s.btnRow}>
            <Button title="İptal" variant="outline" onPress={() => router.back()} disabled={saving} style={{ flex: 1 }} />
            <Button
              title={saving ? 'Kaydediliyor...' : 'Kaydet'}
              onPress={() => void handleSave()}
              loading={saving}
              disabled={saving}
              style={{ flex: 1 }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing[4], paddingBottom: 60 },
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: spacing[4],
    marginBottom: spacing[2],
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  policyDesc: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing[3],
    lineHeight: 20,
  },
  hoursRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
    marginBottom: spacing[3],
  },
  hourChip: {
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  hourChipText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.textPrimary,
  },
  hourChipTextActive: {
    color: colors.primary,
    fontWeight: fontWeight.bold,
  },
  defaultBadge: {
    fontSize: 10,
    color: colors.textTertiary,
    marginTop: 2,
  },
  defaultBadgeActive: {
    color: colors.primary,
  },
  policyHint: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    lineHeight: 16,
  },
  btnRow: { flexDirection: 'row', gap: spacing[3], marginTop: spacing[5] },
});

// Yetki kapisi — settings.manage. Sahip, personel yetki listesini kendine
// daraltmadigi surece gecer (useMyPermissions: bos liste = her sey).
export default withPermission(BusinessInfoEditScreen, {
  any: [PERM.SETTINGS_MANAGE],
  title: 'İşletme Bilgileri',
});

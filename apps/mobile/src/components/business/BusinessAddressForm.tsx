import { useState } from 'react';
import { Keyboard, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Button, Input } from '@/components/ui';
import { LocationPickerModal } from '@/components/LocationPickerModal';
import { api } from '@/services/api';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

/** Formun tuttugu adres taslagi; sunucudaki BusinessAddress satiriyla bire bir. */
export interface AddressDraft {
  street: string;
  city: string;
  district: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
}

export const EMPTY_ADDRESS: AddressDraft = {
  street: '', city: '', district: '', postalCode: '', latitude: null, longitude: null,
};

interface Props {
  value: AddressDraft;
  onChange: (next: AddressDraft) => void;
  /** Ust formun dogrulama mesaji (il/acik adres bos vb.). */
  error?: string;
}

/**
 * Isletme adresi + haritadan konum secimi.
 *
 * Kayit sihirbazindaki (register-business.tsx) "Adresi elle gir" adiminin
 * kontrollu bileseni. Sihirbaz Google autocomplete ile ic ice yazildigi icin
 * oradan cikarilmadi; burada yalnizca elle giris + harita var. Adres metni
 * degisince koordinat SIFIRLANMAZ: kullanici yalnizca yazim duzeltiyorsa
 * haritada isaretledigi noktayi kaybetmesin. Konumu yeniden secmek istiyorsa
 * "Haritada duzenle" zaten orada.
 */
export function BusinessAddressForm({ value, onChange, error }: Props) {
  const [showPicker, setShowPicker] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [pickerInitial, setPickerInitial] = useState<{ latitude: number | null; longitude: number | null }>({
    latitude: null, longitude: null,
  });

  const set = (patch: Partial<AddressDraft>) => onChange({ ...value, ...patch });
  const hasCoords = value.latitude != null && value.longitude != null;

  /**
   * Haritayi acar. Koordinat yoksa adres metninden geocode ile haritanin
   * baslangic merkezini bulmaya calisir; bu yalnizca merkez icindir, sonucu
   * beklemek zorunlu degil — API takilirsa 3 sn sonra harita yine acilir
   * (sihirbazla ayni gerekce).
   */
  const openPicker = async () => {
    Keyboard.dismiss();
    if (hasCoords) {
      setPickerInitial({ latitude: value.latitude, longitude: value.longitude });
      setShowPicker(true);
      return;
    }
    setGeocoding(true);
    let initial = { latitude: null as number | null, longitude: null as number | null };
    try {
      const query = [value.street, value.district, value.city, value.postalCode, 'Türkiye'].filter(Boolean).join(', ');
      if (query !== 'Türkiye') {
        const res: any = await Promise.race([
          api.get(`/api/places/geocode?address=${encodeURIComponent(query)}`),
          new Promise((resolve) => setTimeout(() => resolve(null), 3000)),
        ]);
        const found = res?.data?.data;
        if (found?.latitude && found?.longitude) initial = { latitude: found.latitude, longitude: found.longitude };
      }
    } catch { /* Geocode tutmazsa harita cihaz konumu / Istanbul'dan acilir. */ }
    setGeocoding(false);
    setPickerInitial(initial);
    setShowPicker(true);
  };

  return (
    <View style={s.card}>
      <View style={s.head}>
        <Feather name="map-pin" size={16} color={colors.primary} />
        <Text style={s.title}>Adres</Text>
      </View>
      <View style={{ gap: spacing[3] }}>
        <Input label="İl" placeholder="Örn. İstanbul" value={value.city} onChangeText={(city) => set({ city })} />
        <Input label="İlçe" placeholder="Örn. Kadıköy" value={value.district} onChangeText={(district) => set({ district })} />
        <Input
          label="Mahalle / Sokak / Açık adres"
          placeholder="Mahalle, cadde, sokak, bina no"
          multiline
          style={s.streetInput}
          value={value.street}
          onChangeText={(street) => set({ street })}
        />
        <Input
          label="Posta kodu (opsiyonel)"
          placeholder="34000"
          keyboardType="number-pad"
          value={value.postalCode}
          onChangeText={(postalCode) => set({ postalCode })}
        />
      </View>

      {hasCoords ? (
        <View style={s.foot}>
          <Feather name="crosshair" size={14} color={colors.success} />
          <Text style={s.coord}>Konum haritada işaretli</Text>
          <TouchableOpacity onPress={() => void openPicker()} hitSlop={10} style={s.linkHit}>
            <Text style={s.link}>Haritada düzenle</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ gap: spacing[2] }}>
          <Button
            title={geocoding ? 'Konum aranıyor…' : 'Konumu haritadan seç'}
            variant="outline"
            size="sm"
            loading={geocoding}
            disabled={geocoding}
            onPress={() => void openPicker()}
            leftIcon={<Feather name="map-pin" size={15} color={colors.primary} />}
            style={s.mapBtn}
          />
          <Text style={s.helper}>
            Konum seçilmezse adres metninden otomatik bulunmaya çalışılır; yanlış
            bulunursa işletme haritada farklı yerde görünebilir.
          </Text>
        </View>
      )}
      {error ? <Text style={s.errText}>{error}</Text> : null}

      <LocationPickerModal
        visible={showPicker}
        initial={pickerInitial}
        addressLabel={[value.street, value.district, value.city].filter(Boolean).join(', ')}
        onCancel={() => setShowPicker(false)}
        onConfirm={(coords) => {
          set(coords);
          setShowPicker(false);
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.white, padding: spacing[4], gap: spacing[3],
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  title: { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  streetInput: { minHeight: 72, textAlignVertical: 'top' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  coord: { flex: 1, fontSize: fontSize.xs, color: colors.textSecondary },
  linkHit: { minHeight: 32, justifyContent: 'center' },
  link: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary },
  mapBtn: { alignSelf: 'flex-start' },
  helper: { fontSize: fontSize.xs, lineHeight: 16, color: colors.textTertiary },
  errText: { fontSize: fontSize.xs, color: colors.error, fontWeight: fontWeight.medium },
});

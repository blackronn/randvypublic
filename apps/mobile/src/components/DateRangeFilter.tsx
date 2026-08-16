/**
 * Rapor ekranlarinin ortak tarih filtresi.
 *
 * Hazir kisayollarin (Bugun, Dun, Son 7 gun...) yaninda "Ozel" secenegi ile
 * baslangic-bitis tarihi secilebilir. Kasa Raporu, Masraflar ve Geri
 * Bildirimler ekranlari ayni satiri kullandigi icin tek yerde tutulur.
 *
 * Secilen aralik API'ye YYYY-MM-DD olarak gider; sunucu bunu Istanbul gun
 * basi/sonu olarak yorumlar.
 */
import { useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Feather } from '@expo/vector-icons';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import {
  DATE_PRESETS,
  fromIso,
  iso,
  presetRange,
  type DatePresetKey,
} from '@/utils/date-presets';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

/** Secili aralik. `key` hangi kisayolun aktif oldugunu, 'custom' ise elle secimi belirtir. */
export interface DateRangeValue {
  key: DatePresetKey | 'custom';
  from: string;
  to: string;
}

/** Ekranlarin baslangic degeri icin kisayol. */
export function initialRange(key: DatePresetKey = 'today'): DateRangeValue {
  return { key, ...presetRange(key) };
}

export function DateRangeFilter({
  value,
  onChange,
}: {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
}) {
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);

  const selectPreset = (key: DatePresetKey) => {
    setPicking(null);
    onChange({ key, ...presetRange(key) });
  };

  const openCustom = () => {
    // Ozel'e ilk gecişte mevcut aralik korunur; kullanici oradan daraltir.
    if (value.key !== 'custom') onChange({ ...value, key: 'custom' });
  };

  const applyDate = (which: 'from' | 'to', picked: Date) => {
    const next = iso(picked);
    if (which === 'from') {
      // Baslangic bitisi gecerse bitis de ayni güne cekilir; ters aralik olusmaz.
      onChange({ key: 'custom', from: next, to: value.to < next ? next : value.to });
    } else {
      onChange({ key: 'custom', from: value.from > next ? next : value.from, to: next });
    }
  };

  const pickerValue = fromIso(picking === 'to' ? value.to : value.from);

  return (
    <View style={s.wrap}>
      <View style={s.presetRow}>
        {DATE_PRESETS.map((item) => (
          <TouchableOpacity
            key={item.key}
            style={[s.preset, value.key === item.key && s.presetActive]}
            onPress={() => selectPreset(item.key)}
          >
            <Text style={[s.presetText, value.key === item.key && s.presetTextActive]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        ))}

        <TouchableOpacity
          style={[s.preset, value.key === 'custom' && s.presetActive]}
          onPress={openCustom}
        >
          <Feather
            name="calendar"
            size={11}
            color={value.key === 'custom' ? colors.primary : colors.textSecondary}
          />
          <Text style={[s.presetText, value.key === 'custom' && s.presetTextActive]}>
            {'  '}Özel
          </Text>
        </TouchableOpacity>
      </View>

      {value.key === 'custom' && (
        <View style={s.customRow}>
          <TouchableOpacity style={s.dateBtn} onPress={() => setPicking('from')}>
            <Text style={s.dateBtnLabel}>Başlangıç</Text>
            <Text style={s.dateBtnValue}>
              {format(fromIso(value.from), 'd MMM yyyy', { locale: tr })}
            </Text>
          </TouchableOpacity>

          <Feather name="arrow-right" size={14} color={colors.textTertiary} />

          <TouchableOpacity style={s.dateBtn} onPress={() => setPicking('to')}>
            <Text style={s.dateBtnLabel}>Bitiş</Text>
            <Text style={s.dateBtnValue}>
              {format(fromIso(value.to), 'd MMM yyyy', { locale: tr })}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* iOS: satir ici spinner + Tamam. Android: sistem diyalogu kendi kapanir. */}
      {picking !== null && Platform.OS === 'ios' && (
        <View style={s.pickerBox}>
          <DateTimePicker
            value={pickerValue}
            mode="date"
            display="spinner"
            maximumDate={new Date()}
            locale="tr-TR"
            onChange={(_, picked) => { if (picked) applyDate(picking, picked); }}
            style={{ alignSelf: 'stretch' }}
          />
          <TouchableOpacity style={s.pickerDone} onPress={() => setPicking(null)}>
            <Text style={s.pickerDoneText}>Tamam</Text>
          </TouchableOpacity>
        </View>
      )}
      {picking !== null && Platform.OS !== 'ios' && (
        <DateTimePicker
          value={pickerValue}
          mode="date"
          display="default"
          maximumDate={new Date()}
          onChange={(_, picked) => {
            const which = picking;
            setPicking(null);
            if (picked && which) applyDate(which, picked);
          }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingTop: spacing[3], paddingBottom: spacing[1] },
  // Başlığın alt çizgisine yapışmasın diye üstten boşluk; satır ortalanır.
  presetRow: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center',
    gap: spacing[2], paddingHorizontal: spacing[4],
  },
  preset: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing[3], paddingVertical: 6, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  presetActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight + '30' },
  presetText: { fontSize: fontSize.xs, color: colors.textSecondary },
  presetTextActive: { color: colors.primary, fontWeight: fontWeight.semibold },
  customRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing[2], paddingHorizontal: spacing[4], marginTop: spacing[3],
  },
  dateBtn: {
    flex: 1, maxWidth: 160, alignItems: 'center',
    paddingHorizontal: spacing[3], paddingVertical: spacing[2],
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dateBtnLabel: { fontSize: 10, color: colors.textTertiary },
  dateBtnValue: {
    fontSize: fontSize.sm, color: colors.textPrimary,
    fontWeight: fontWeight.semibold, marginTop: 1,
  },
  pickerBox: {
    marginTop: spacing[2], marginHorizontal: spacing[4],
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, paddingBottom: spacing[2],
  },
  pickerDone: { alignSelf: 'center', paddingVertical: spacing[2], paddingHorizontal: spacing[6] },
  pickerDoneText: {
    fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold,
  },
});

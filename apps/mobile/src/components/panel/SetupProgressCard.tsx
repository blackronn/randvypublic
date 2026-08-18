/**
 * SetupProgressCard — "Isletmeni tamamla"
 * ----------------------------------------
 * Panel menusunun ustunde, Raporlar bolumunden hemen once duran kurulum karti.
 *
 * Eskiden Isletme Bilgileri ekranina gomulu "2/5 tamamlandi" karti buydu:
 * kapak/avatar/aciklama/adres/kategori sayiyordu (kayitta zaten dolan
 * seyler) ve butun adimlar isimsizdi, hepsi tek ekrana gidiyordu. Simdi
 * sunucunun verdigi gercek kurulum adimlarini sayar
 * (GET /api/businesses/:id/setup-status):
 *
 *   hizmet -> personel -> calisma saati -> fotograf
 *
 * Gorsel dil korundu (kart, ust satir, ince cubuk, seviye etiketi); altina
 * adim listesi eklendi. Ilk tamamlanmamis adim "siradaki" olarak vurgulanir
 * ki kullanici "simdi ne yapmaliyim"i tek bakista gorsun; satira dokununca
 * ilgili ekran acilir.
 *
 * Kart yalnizca eksik adim varken gorunur; hepsi bitince (ya da atlaninca)
 * kaybolur. Atlanan adim tamamlanmis SAYILIR ama ikonu farklidir; tercih
 * cihazda saklanir (utils/setup-skips), sunucuya yazilmaz.
 *
 * Tazelik: ilgili ekranlar kayit sonrasi ['business-setup-status', businessId]
 * anahtarini dusuruyor; hizmet ekleyip menuye donen kullanici sayacin
 * ilerledigini gorur.
 */
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useApiQuery } from '@/hooks/useApi';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { loadSkippedSetupSteps, saveSkippedSetupSteps } from '@/utils/setup-skips';

// ─── Adim tanimlari ──────────────────────────────────────────────────────────
type SetupStepKey = 'services' | 'staff' | 'hours' | 'photos' | 'online';

interface SetupStatusResponse {
  steps: { key: string; done: boolean }[];
  completed: number;
  total: number;
  allDone: boolean;
}

interface StepDef {
  label: string;
  /** Yalnizca siradaki adimin altinda gosterilir: "neyi yeterli sayiyoruz". */
  hint: string;
  href: Href;
  /** Atlanabilir adim: tek kisilik salon personel eklemez. */
  skippable?: boolean;
}

/**
 * Sunucu anahtari -> ekran. Sira sunucudan gelir, burada yalnizca eslesme var.
 * `online` bugun sunucudan gelmiyor (linkin paylasildigini olcen veri yok);
 * eslesme hazir dursun diye tutuluyor, gelmedigi surece cizilmez.
 */
const STEP_DEFS: Record<SetupStepKey, StepDef> = {
  services: { label: 'Hizmetlerini ekle', hint: 'En az bir aktif hizmet olmalı', href: '/business-panel/services' },
  staff: { label: 'Personel ekle', hint: 'Tek kişi çalışıyorsan bu adımı atlayabilirsin', href: '/business-panel/staff', skippable: true },
  hours: { label: 'Çalışma saatlerini gir', hint: 'En az bir gün açık olmalı', href: '/business-panel/settings' },
  photos: { label: 'İşletme fotoğrafı ekle', hint: 'En az bir galeri fotoğrafı yeterli', href: '/business-panel/profile' },
  online: { label: 'Online randevu linkini paylaş', hint: 'QR kodunu ve linkini müşterilerinle paylaş', href: '/business-panel/online-randevu' },
};

const isKnownStep = (key: string): key is SetupStepKey => key in STEP_DEFS;

type StepState = 'done' | 'pending' | 'skipped';

// ─── Atlama tercihi (cihazda) ────────────────────────────────────────────────
function useSkippedSteps(businessId: string) {
  // null = cihazdan henuz okunmadi; okunmadan kart cizilmez.
  const [skipped, setSkipped] = useState<string[] | null>(null);

  useEffect(() => {
    let alive = true;
    setSkipped(null);
    void loadSkippedSetupSteps(businessId).then((keys) => {
      if (alive) setSkipped(keys);
    });
    return () => {
      alive = false;
    };
  }, [businessId]);

  const persist = useCallback(
    (next: string[]) => {
      setSkipped(next);
      void saveSkippedSetupSteps(businessId, next);
    },
    [businessId],
  );

  return {
    skipped,
    skip: (key: string) => persist([...(skipped ?? []).filter((k) => k !== key), key]),
    unskip: (key: string) => persist((skipped ?? []).filter((k) => k !== key)),
  };
}

// ─── Kart ────────────────────────────────────────────────────────────────────
export function SetupProgressCard({ businessId }: { businessId: string }) {
  const router = useRouter();
  const { data, isLoading, isError } = useApiQuery<SetupStatusResponse>(
    ['business-setup-status', businessId],
    `/api/businesses/${businessId}/setup-status`,
    { enabled: !!businessId },
  );
  const { skipped, skip, unskip } = useSkippedSteps(businessId);

  // Sunucu yaniti ve cihaz tercihi gelmeden cizilmez: once "personel bekliyor"
  // gosterip sonra atlanmis'a cevirmek, ya da her sey bittiyse karti bir an
  // gosterip kaldirmak goz kirpmasi olurdu.
  //
  // HATA DURUMU: uretimde sessiz — menude bir hatirlatma karti icin hata
  // mesaji gostermeye degmez. Ama GELISTIRMEDE gorunur: kart hata alinca
  // kaybolunca "kurulum bitti" ile "uc yok / sunucu eski" ayirt edilemiyordu
  // ve tam bu yuzden bir kez "calismiyor" sanildi.
  if (isError && __DEV__) {
    return (
      <View style={cp.devError}>
        <Text style={cp.devErrorText}>
          Kurulum kartı yüklenemedi (setup-status ucu yanıt vermedi). Sunucu güncel mi?
        </Text>
      </View>
    );
  }
  if (isLoading || isError || !data || skipped === null) return null;
  if (data.allDone) return null;

  // Sunucunun tanimadigimiz bir adim gondermesi karti kirmasin: cizilmez.
  const steps = data.steps.flatMap((step) => {
    if (!isKnownStep(step.key)) return [];
    const state: StepState = step.done ? 'done' : skipped.includes(step.key) ? 'skipped' : 'pending';
    return [{ key: step.key, state, def: STEP_DEFS[step.key] }];
  });

  const total = steps.length;
  // Atlanan adim tamamlanmis sayilir; hepsi bitince kart gider.
  const completed = steps.filter((step) => step.state !== 'pending').length;
  if (total === 0 || completed === total) return null;

  const nextKey = steps.find((step) => step.state === 'pending')?.key ?? null;
  const pct = completed / total;
  const level =
    pct === 1 ? 'Uzman' : pct >= 0.6 ? 'Gelişmiş' : pct >= 0.3 ? 'Orta' : 'Başlangıç';

  return (
    <View style={cp.card}>
      <View style={cp.top}>
        <View style={{ flex: 1 }}>
          <Text style={cp.title}>İşletmeni tamamla</Text>
          <Text style={cp.count}>{completed}/{total} adım tamamlandı</Text>
        </View>
        <View style={cp.levelPill}>
          <Text style={cp.level}>{level}</Text>
        </View>
      </View>

      <View style={cp.track}>
        <View style={[cp.fill, { width: `${pct * 100}%` }]} />
      </View>

      <View style={cp.list}>
        {steps.map((step) => {
          const isNext = step.key === nextKey;
          const icon: keyof typeof Feather.glyphMap =
            step.state === 'done' ? 'check-circle' : step.state === 'skipped' ? 'minus-circle' : 'circle';
          const iconColor =
            step.state === 'done' ? colors.success : isNext ? colors.primary : colors.textTertiary;

          return (
            <TouchableOpacity
              key={step.key}
              style={[cp.row, isNext && cp.rowNext]}
              activeOpacity={0.7}
              onPress={() => router.push(step.def.href)}
              accessibilityRole="button"
              accessibilityLabel={step.def.label}
            >
              <Feather name={icon} size={18} color={iconColor} />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    cp.rowLabel,
                    step.state !== 'pending' && cp.rowLabelDone,
                    isNext && cp.rowLabelNext,
                  ]}
                >
                  {step.def.label}
                </Text>
                {isNext && <Text style={cp.rowHint}>{step.def.hint}</Text>}
              </View>

              {step.state === 'pending' && step.def.skippable && (
                <TouchableOpacity
                  onPress={() => skip(step.key)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`${step.def.label} adımını atla`}
                >
                  <Text style={cp.skip}>Atla</Text>
                </TouchableOpacity>
              )}
              {step.state === 'skipped' && (
                <TouchableOpacity
                  onPress={() => unskip(step.key)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`${step.def.label} adımını geri al`}
                >
                  <Text style={cp.skip}>Geri al</Text>
                </TouchableOpacity>
              )}

              <Feather
                name="chevron-right"
                size={16}
                color={isNext ? colors.primary : colors.textTertiary}
              />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

// ─── Stiller ─────────────────────────────────────────────────────────────────
// Kart/ust satir/cubuk stilleri profile.tsx'teki eski CompletionCard'dan
// tasindi; altina adim listesi eklendi.
const cp = StyleSheet.create({
  // Yalnizca __DEV__: sunucu ucu eskiyken kart neden gorunmuyor, anlasilsin.
  devError: {
    marginHorizontal: spacing[4],
    marginTop: spacing[3],
    padding: spacing[3],
    borderRadius: radius.md,
    backgroundColor: colors.warning + '18',
  },
  devErrorText: { fontSize: fontSize.xs, color: colors.warning },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing[4],
    marginBottom: spacing[4],
    borderWidth: 1,
    borderColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[3], marginBottom: spacing[3] },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  count: { fontSize: fontSize.sm, color: colors.textTertiary, marginTop: 2 },
  levelPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.primaryLight + '55',
  },
  level: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary },
  track: { height: 6, backgroundColor: colors.border + '44', borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary, borderRadius: 3 },

  list: { marginTop: spacing[3], gap: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: 10,
    paddingHorizontal: spacing[2],
    borderRadius: radius.md,
  },
  rowNext: { backgroundColor: colors.primaryLight + '33' },
  rowLabel: { fontSize: fontSize.sm, color: colors.textPrimary },
  rowLabelDone: { color: colors.textTertiary },
  rowLabelNext: { fontWeight: fontWeight.semibold },
  rowHint: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  skip: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.medium,
    color: colors.textSecondary,
    textDecorationLine: 'underline',
    paddingHorizontal: spacing[1],
  },
});

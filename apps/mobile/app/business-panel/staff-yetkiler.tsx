/**
 * PERSONEL YETKI EKRANI (mobil).
 *
 * Katalog sunucudan gelir (`GET /api/staff-permissions`); mobilde yetki
 * etiketi/aciklamasi TUTULMAZ, aksi halde sunucunun uyguladigi yetki ile
 * ekranda yazan aciklamanin arasi zamanla acilir.
 *
 * Kaydetme: `PUT /api/businesses/:businessId/staff/:staffId` govdesinde
 * `permissions`. Sunucu `assertCanGrant` ile yetki yukselmesini keser —
 * buradaki gizlemeler yalnizca kullaniciyi 403 duvarina carptirmamak icin.
 *
 * ISLETME SAHIBININ EKRANI DA ACILIR. Sahip kullanmadigi ekranlari kapatip
 * paneli sadelestirebilir (ornegin baskasinin takvimini yonetmek istemiyorsa).
 * Iki incelik var:
 *
 *  - Sahibin KAYITLI LISTESI BOSSA sunucu "hic kisit yok" sayar ve her seyi
 *    acar. Ekranda da tum kutucuklar ISARETLI gelmeli; bos listeyi "hepsi
 *    kapali" diye cizersek kullanici hicbir sey degistirmeden kaydettiginde
 *    kendini panelden kilitlerdi.
 *  - `ownerLocked` anahtarlari sahipte kapatilamaz (sunucu 400 doner). Ekran
 *    onlari kilitli gosterir ve kaydederken listeye HER ZAMAN ekler, boylece
 *    kullanici hata mesajiyla karsilasmaz. Baska personelde bu kilit YOKTUR.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERM } from '@/constants/permissions';
import { api } from '@/services/api';
import {
  Avatar,
  Button,
  LoadingSpinner,
  PermissionDenied,
  ScreenHeader,
} from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { PanelStaff } from '@/types/business-panel';

interface CatalogPermission {
  key: string;
  label: string;
  description: string;
}

interface CatalogGroup {
  group: string;
  permissions: CatalogPermission[];
}

interface CatalogResponse {
  groups: CatalogGroup[];
  defaults: string[];
  /** Sahibin KENDINDEN kaldiramayacagi anahtarlar; baska personeli baglamaz. */
  ownerLocked?: string[];
}

export default function StaffPermissionsScreen() {
  const params = useLocalSearchParams<{ staffId?: string }>();
  const staffId = params.staffId ?? '';
  const { businessId } = useOwnedBusiness();
  const perm = useMyPermissions();
  const queryClient = useQueryClient();
  const copySheetRef = useRef<GorhomBottomSheet>(null);

  const [selected, setSelected] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);

  const { data: catalog, isLoading: catalogLoading } = useApiQuery<CatalogResponse>(
    ['staff-permission-catalog'],
    '/api/staff-permissions',
    { enabled: perm.has(PERM.STAFF_PERMISSIONS_VIEW), staleTime: 60 * 60 * 1000 },
  );

  const { data: staffList, isLoading: staffLoading } = useApiQuery<PanelStaff[]>(
    ['business-staff-manage', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId && perm.has(PERM.STAFF_PERMISSIONS_VIEW) },
  );

  const target = useMemo(
    () => (staffList ?? []).find((s) => s.id === staffId) ?? null,
    [staffList, staffId],
  );

  /** Katalogdaki tum anahtarlar, gruplarin sirasiyla. */
  const allKeys = useMemo(
    () => (catalog?.groups ?? []).flatMap((g) => g.permissions.map((p) => p.key)),
    [catalog],
  );
  const catalogKeys = useMemo(() => new Set(allKeys), [allKeys]);

  /**
   * SAHIPTE KILITLI ANAHTARLAR — yalnizca sahibin ekraninda.
   * Baska personelde bunlar sirandan kutucuklardir, o yuzden liste bos kalir.
   */
  const ownerLocked = useMemo(
    () => (target?.isOwner ? catalog?.ownerLocked ?? [] : []),
    [catalog, target],
  );
  const sahipKilidi = (key: string) => ownerLocked.includes(key);

  const canManage = perm.has(PERM.STAFF_PERMISSIONS_MANAGE);
  const isSelf = !!perm.staffId && perm.staffId === staffId;
  // Sunucu ayni kisitlari uyguluyor (assertCanGrant): personel kendi
  // yetkisini duzenleyemez, ama SAHIP kendininkini duzenleyebilir. Sahibin
  // listesine de yalnizca sahip dokunur.
  const editable = canManage && (perm.isOwner || (!isSelf && !target?.isOwner));

  // Sunucudan gelen liste ilk gelisinde forma yazilir. Kullanici bir sey
  // degistirdikten sonra arka planda tazelenen sorgu formu EZMEMELI.
  useEffect(() => {
    if (dirty || !target) return;
    const kayitli = target.permissions ?? [];
    // SAHIBIN BOS LISTESI "KISIT YOK" DEMEK, "hicbir yetki yok" degil. Tum
    // kutucuklar isaretli gelmeli; aksi halde kullanici hicbir sey
    // degistirmeden kaydettiginde tam yetki bos listeden bos listeye degil,
    // "hepsi kapali"ya donerdi.
    if (target.isOwner && kayitli.length === 0 && allKeys.length > 0) {
      setSelected(allKeys);
      return;
    }
    setSelected(kayitli);
  }, [target, dirty, allKeys]);

  // Yetki dagitan personel KENDISINDE OLMAYAN bir yetkiyi veremez. Sunucu
  // reddediyor; kilitli gostermek "kaydet"e basip 403 yemekten iyi.
  const isLocked = (key: string) =>
    !perm.isOwner && !perm.permissions.includes(key) && !selected.includes(key);

  /** Sahipte kilitli anahtarlar listeden hicbir zaman dusmez. */
  const kilitliyiKoru = (liste: string[]) => [...new Set([...liste, ...ownerLocked])];

  const toggle = (key: string) => {
    if (!editable || isLocked(key) || sahipKilidi(key)) return;
    setDirty(true);
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const toggleGroup = (group: CatalogGroup, tumuSecili: boolean) => {
    if (!editable) return;
    const keys = group.permissions
      .map((p) => p.key)
      .filter((k) => !isLocked(k) && !sahipKilidi(k));
    if (keys.length === 0) return;
    setDirty(true);
    setSelected((prev) =>
      tumuSecili
        ? prev.filter((k) => !keys.includes(k))
        : [...new Set([...prev, ...keys])],
    );
  };

  /**
   * EKRANIN EN USTUNDEKI GENEL ANAHTAR. Grup basliklarindaki "tumunu sec"
   * yalnizca o grubu, bu ise katalogun tamamini kapsar.
   *
   * "Tumunu kapat" sahipteyken kilitli anahtarlari KAPATMAZ — kapatsa sunucu
   * 400 doner, kullanici da yetki ekranina bir daha giremezdi.
   */
  // Verilemeyen anahtarlar (isLocked) "acik" sayilir; aksi halde onlari
  // secemeyen bir personel icin anahtar hicbir zaman acik konuma gelmezdi.
  const tumSecili =
    allKeys.length > 0 && allKeys.every((k) => selected.includes(k) || isLocked(k));

  const toggleAll = (ac: boolean) => {
    if (!editable || allKeys.length === 0) return;
    setDirty(true);
    setSelected((prev) =>
      ac ? [...new Set([...prev, ...allKeys.filter((k) => !isLocked(k))])] : kilitliyiKoru([]),
    );
  };

  const applyDefaults = () => {
    if (!editable || !catalog) return;
    setDirty(true);
    setSelected(kilitliyiKoru(catalog.defaults.filter((k) => !isLocked(k))));
  };

  /** Baska personelin listesi oldugu gibi kopyalanir; verilemeyenler elenir. */
  const copyFrom = (source: PanelStaff) => {
    if (!editable) return;
    const kaynak = (source.permissions ?? []).filter((k) => catalogKeys.has(k) && !isLocked(k));
    setDirty(true);
    setSelected(kilitliyiKoru(kaynak));
    copySheetRef.current?.close();
    Toast.show({
      type: 'success',
      text1: `${source.firstName} ${source.lastName} yetkileri kopyalandı`,
      text2: 'Kaydetmeyi unutma',
    });
  };

  const handleSave = async () => {
    if (!businessId || !staffId || !editable) return;
    setSaving(true);
    try {
      // Sahibin listesinde kilitli anahtarlar MUTLAKA bulunmali; eksikse
      // sunucu 400 doner. Kullaniciyi o hata mesajiyla karsilastirmamak icin
      // her kayitta ekleniyor.
      await api.put(`/api/businesses/${businessId}/staff/${staffId}`, {
        permissions: kilitliyiKoru(selected),
      });
      setDirty(false);
      Toast.show({ type: 'success', text1: 'Yetkiler kaydedildi' });
      void queryClient.invalidateQueries({ queryKey: ['business-staff-manage', businessId] });
      void queryClient.invalidateQueries({ queryKey: ['business-staff-me', businessId] });
    } catch (e: unknown) {
      // Sunucunun sebebini goster: "kendinizde olmayan bir yetkiyi veremezsiniz"
      // gibi mesajlar genel bir hata metniyle kaybolmamali.
      Toast.show({ type: 'error', text1: 'Kaydedilemedi', text2: getApiError(e).message });
    } finally {
      setSaving(false);
    }
  };

  if (!perm.isLoading && !perm.has(PERM.STAFF_PERMISSIONS_VIEW)) {
    return <PermissionDenied title="Yetkiler" />;
  }

  if (perm.isLoading || catalogLoading || staffLoading) {
    return <LoadingSpinner fullScreen message="Yetkiler yükleniyor..." />;
  }

  if (!target) {
    return (
      <View style={s.container}>
        <ScreenHeader title="Yetkiler" />
        <View style={s.center}>
          <Text style={s.infoTitle}>Personel bulunamadı</Text>
        </View>
      </View>
    );
  }

  const copyKaynaklari = (staffList ?? []).filter(
    (m) => m.id !== staffId && !m.isOwner && Array.isArray(m.permissions),
  );

  return (
    <View style={s.container}>
      <ScreenHeader
        title="Yetkiler"
        right={
          editable ? (
            <TouchableOpacity
              onPress={() => copySheetRef.current?.expand()}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Feather name="copy" size={20} color={colors.primary} />
            </TouchableOpacity>
          ) : undefined
        }
      />

      <FlatList
        data={catalog?.groups ?? []}
        keyExtractor={(g) => g.group}
        contentContainerStyle={s.list}
        ListHeaderComponent={
          <View>
            <View style={s.personCard}>
              <Avatar
                firstName={target.firstName}
                lastName={target.lastName}
                source={target.avatarUrl}
                size="md"
              />
              <View style={{ flex: 1 }}>
                <Text style={s.personName}>
                  {target.firstName} {target.lastName}
                </Text>
                <Text style={s.personMeta}>
                  {selected.length} / {catalogKeys.size} yetki seçili
                </Text>
              </View>
            </View>

            {!editable && (
              <View style={s.notice}>
                <Feather name="eye" size={14} color={colors.textSecondary} />
                <Text style={s.noticeText}>
                  {!canManage
                    ? 'Yetki düzenleme iznin yok. Liste yalnızca görüntüleniyor.'
                    : target.isOwner
                      ? 'İşletme sahibinin yetkilerini yalnızca kendisi düzenleyebilir.'
                      : 'Kendi yetkilerini düzenleyemezsin. Liste yalnızca görüntüleniyor.'}
                </Text>
              </View>
            )}

            {editable && target.isOwner && (
              <View style={s.notice}>
                <Feather name="star" size={14} color="#92400e" />
                <Text style={s.noticeText}>
                  Kendi yetkilerini kısabilirsin. Kapattığın ekranlar panelinde görünmez;
                  istediğin zaman buradan geri açarsın.
                </Text>
              </View>
            )}

            {editable && allKeys.length > 0 && (
              <View style={s.masterRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.masterTitle}>{tumSecili ? 'Tümünü kapat' : 'Tümünü aç'}</Text>
                  <Text style={s.masterDesc}>
                    Katalogdaki bütün yetkileri tek dokunuşla aç veya kapat.
                  </Text>
                </View>
                <Switch
                  value={tumSecili}
                  onValueChange={() => toggleAll(!tumSecili)}
                  trackColor={{ false: colors.border, true: colors.primaryLight }}
                  thumbColor={tumSecili ? colors.primary : colors.outline}
                />
              </View>
            )}

            {editable && (
              <View style={s.quickRow}>
                <TouchableOpacity style={s.quickBtn} onPress={applyDefaults}>
                  <Feather name="refresh-ccw" size={13} color={colors.primary} />
                  <Text style={s.quickText}>Varsayılana dön</Text>
                </TouchableOpacity>
                {copyKaynaklari.length > 0 && (
                  <TouchableOpacity style={s.quickBtn} onPress={() => copySheetRef.current?.expand()}>
                    <Feather name="copy" size={13} color={colors.primary} />
                    <Text style={s.quickText}>Başka personelden kopyala</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        }
        renderItem={({ item: group }) => {
          const keys = group.permissions.map((p) => p.key);
          const seciliSayi = keys.filter((k) => selected.includes(k)).length;
          const tumuSecili = seciliSayi === keys.length;
          const acik = !collapsed.includes(group.group);

          return (
            <View style={s.groupCard}>
              <TouchableOpacity
                style={s.groupHead}
                activeOpacity={0.7}
                onPress={() =>
                  setCollapsed((prev) =>
                    prev.includes(group.group)
                      ? prev.filter((g) => g !== group.group)
                      : [...prev, group.group],
                  )
                }
              >
                <Feather
                  name={acik ? 'chevron-down' : 'chevron-right'}
                  size={16}
                  color={colors.textTertiary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={s.groupTitle}>{group.group}</Text>
                  <Text style={s.groupMeta}>
                    {seciliSayi}/{keys.length} seçili
                  </Text>
                </View>
                {editable && (
                  <TouchableOpacity
                    style={[s.selectAll, tumuSecili && s.selectAllActive]}
                    onPress={() => toggleGroup(group, tumuSecili)}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={[s.selectAllText, tumuSecili && s.selectAllTextActive]}>
                      {tumuSecili ? 'Tümünü kaldır' : 'Tümünü seç'}
                    </Text>
                  </TouchableOpacity>
                )}
              </TouchableOpacity>

              {acik &&
                group.permissions.map((p, i) => {
                  // Iki ayri kilit: (1) sahibin kendinden kaldiramayacagi
                  // anahtar, (2) yetki dagitanin kendisinde olmayan anahtar.
                  const sahipKilitli = sahipKilidi(p.key);
                  const locked = editable && !sahipKilitli && isLocked(p.key);
                  // Kilitli anahtar sahipte daima acik — isaretli gorunmeli.
                  const secili = sahipKilitli || selected.includes(p.key);
                  return (
                    <View key={p.key}>
                      {i > 0 && <View style={s.divider} />}
                      <TouchableOpacity
                        style={s.permRow}
                        activeOpacity={editable && !locked && !sahipKilitli ? 0.6 : 1}
                        onPress={() => toggle(p.key)}
                      >
                        <View style={{ flex: 1 }}>
                          <View style={s.permLabelRow}>
                            <Text style={s.permLabel}>{p.label}</Text>
                            {(locked || sahipKilitli) && (
                              <Feather name="lock" size={12} color={colors.textTertiary} />
                            )}
                          </View>
                          <Text style={s.permDesc}>{p.description}</Text>
                          {sahipKilitli && (
                            <Text style={s.permLockNote}>
                              Bu yetki kapatılamaz, aksi halde yetki ekranına bir daha
                              giremezsiniz.
                            </Text>
                          )}
                          {locked && (
                            <Text style={s.permLockNote}>
                              Sende olmayan bir yetkiyi veremezsin.
                            </Text>
                          )}
                        </View>
                        <Switch
                          value={secili}
                          disabled={!editable || locked || sahipKilitli}
                          onValueChange={() => toggle(p.key)}
                          trackColor={{ false: colors.border, true: colors.primaryLight }}
                          thumbColor={secili ? colors.primary : colors.outline}
                        />
                      </TouchableOpacity>
                    </View>
                  );
                })}
            </View>
          );
        }}
        ListFooterComponent={<View style={{ height: 100 }} />}
      />

      {editable && (
        <View style={s.saveBar}>
          <Button
            title={dirty ? 'Yetkileri Kaydet' : 'Kaydedildi'}
            onPress={handleSave}
            loading={saving}
            disabled={!dirty || saving}
            fullWidth
          />
        </View>
      )}

      <AppBottomSheet
        ref={copySheetRef}
        title="Başka personelden kopyala"
        snapPoints={['60%']}
      >
        <Text style={s.copyHint}>
          Seçtiğin personelin yetkileri bu listeye kopyalanır. Kaydedene kadar hiçbir şey
          değişmez.
        </Text>
        {copyKaynaklari.length === 0 ? (
          <Text style={s.copyEmpty}>Kopyalanacak başka personel yok.</Text>
        ) : (
          copyKaynaklari.map((m) => (
            <TouchableOpacity key={m.id} style={s.copyRow} onPress={() => copyFrom(m)}>
              <Avatar
                firstName={m.firstName}
                lastName={m.lastName}
                source={m.avatarUrl}
                size="sm"
              />
              <View style={{ flex: 1 }}>
                <Text style={s.copyName}>
                  {m.firstName} {m.lastName}
                </Text>
                <Text style={s.copyMeta}>{(m.permissions ?? []).length} yetki</Text>
              </View>
              <Feather name="chevron-right" size={16} color={colors.textTertiary} />
            </TouchableOpacity>
          ))
        )}
        {saving && <ActivityIndicator color={colors.primary} />}
      </AppBottomSheet>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing[8], gap: spacing[2] },
  infoTitle: {
    fontSize: fontSize.lg, fontWeight: fontWeight.semibold,
    color: colors.textPrimary, textAlign: 'center',
  },
  infoText: {
    fontSize: fontSize.sm, color: colors.textSecondary,
    textAlign: 'center', lineHeight: 20,
  },

  list: { padding: spacing[4], paddingBottom: spacing[6] },

  personCard: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    backgroundColor: colors.white, borderRadius: radius.lg,
    padding: spacing[3], borderWidth: 1, borderColor: colors.border + '55',
    marginBottom: spacing[3],
  },
  personName: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  personMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },

  notice: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2],
    backgroundColor: colors.surfaceContainer, borderRadius: radius.md,
    padding: spacing[3], marginBottom: spacing[3],
  },
  noticeText: { flex: 1, fontSize: fontSize.xs, color: colors.textSecondary, lineHeight: 17 },

  masterRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    backgroundColor: colors.white, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border + '55',
    paddingHorizontal: spacing[3], paddingVertical: spacing[3],
    marginBottom: spacing[3],
  },
  masterTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textPrimary },
  masterDesc: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2, lineHeight: 17 },

  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginBottom: spacing[3] },
  quickBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: spacing[3], paddingVertical: 8,
    borderRadius: radius.full, borderWidth: 1, borderColor: colors.primary + '55',
    backgroundColor: colors.primary + '10',
  },
  quickText: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.semibold },

  groupCard: {
    backgroundColor: colors.white, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border + '55',
    marginBottom: spacing[3], overflow: 'hidden',
  },
  groupHead: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingHorizontal: spacing[3], paddingVertical: spacing[3],
    backgroundColor: colors.surfaceContainerLow,
  },
  groupTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textPrimary },
  groupMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 1 },
  selectAll: {
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: radius.full, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.white,
  },
  selectAllActive: { borderColor: colors.primary, backgroundColor: colors.primary + '12' },
  selectAllText: { fontSize: 11, fontWeight: fontWeight.semibold, color: colors.textSecondary },
  selectAllTextActive: { color: colors.primary },

  permRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingHorizontal: spacing[3], paddingVertical: spacing[3],
  },
  permLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  permLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  permDesc: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2, lineHeight: 17 },
  permLockNote: { fontSize: 11, color: colors.textTertiary, marginTop: 3, fontStyle: 'italic' },
  divider: { height: 1, backgroundColor: colors.border + '44', marginLeft: spacing[3] },

  saveBar: {
    padding: spacing[4], backgroundColor: colors.white,
    borderTopWidth: 1, borderTopColor: colors.border + '55',
  },

  copyHint: { fontSize: fontSize.xs, color: colors.textSecondary, lineHeight: 18, marginBottom: spacing[3] },
  copyEmpty: { fontSize: fontSize.sm, color: colors.textTertiary, textAlign: 'center', paddingVertical: spacing[4] },
  copyRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingVertical: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.border + '44',
  },
  copyName: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  copyMeta: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 1 },
});

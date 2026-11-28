/**
 * Personel Profilim Sayfası
 * - STAFF kendi adını, biyografisini ve müsaitliğini düzenleyebilir
 * - Çalışma saatlerini ayarlayabilir
 * - Hangi hizmetleri verdiğini görebilir
 * - Hesap şifresini değiştirebilir (PUT /api/auth/me yok, doğrudan staff update)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import {
  Avatar,
  Button,
  Card,
  Input,
  LoadingSpinner,
  ScreenHeader,
} from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { PanelStaff, StaffWorkHour } from '@/types/business-panel';
import {
  isCustomInterval,
  parseCustomInterval,
  resolveEditableHours,
} from '@/utils/working-hours';
import {
  pickAndUploadStaffAvatar,
  deleteStaffAvatar,
} from '@/utils/avatar-upload';

const DAY_LABELS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function MyProfileScreen() {
  const { hours: hoursParam } = useLocalSearchParams<{ hours?: string }>();
  const router = useRouter();
  const hoursInitialized = useRef(false);
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { businessId, staffId } = useOwnedBusiness();

  // ── Profil formu ──
  const [editMode, setEditMode] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);

  // ── Çalışma saatleri ──
  const [hoursMode, setHoursMode] = useState(false);

  // Tab ekranları unmount olmaz — focus geldiğinde modu resetle
  useFocusEffect(
    useCallback(() => {
      hoursInitialized.current = false;
      setEditMode(false);
      setHoursMode(hoursParam === '1');
    }, [hoursParam]),
  );
  const [workHours, setWorkHours] = useState<StaffWorkHour[]>([]);
  const [savingHours, setSavingHours] = useState(false);
  const [customIntervalOpen, setCustomIntervalOpen] = useState(false);
  const [customInterval, setCustomInterval] = useState('');

  // ── Avatar yükleme ──
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const uploadAvatarFromSource = async (source: 'library' | 'camera') => {
    if (!businessId || !staffId) return;
    setUploadingAvatar(true);
    try {
      const result = await pickAndUploadStaffAvatar(businessId, staffId, source);
      if (!result) return; // cancelled
      void qc.invalidateQueries();
      Toast.show({ type: 'success', text1: 'Profil fotoğrafı güncellendi' });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Yükleme başarısız';
      Toast.show({ type: 'error', text1: msg });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleChangeAvatar = () => {
    const hasAvatar = !!myRecord?.avatarUrl;
    Alert.alert(
      'Profil Fotoğrafı',
      'Bir kaynak seç',
      [
        { text: 'Galeriden Seç', onPress: () => uploadAvatarFromSource('library') },
        { text: 'Fotoğraf Çek', onPress: () => uploadAvatarFromSource('camera') },
        ...(hasAvatar
          ? [{ text: 'Fotoğrafı Sil', style: 'destructive' as const, onPress: handleDeleteAvatar }]
          : []),
        { text: 'İptal', style: 'cancel' as const },
      ],
    );
  };

  const handleDeleteAvatar = async () => {
    if (!businessId || !staffId) return;
    setUploadingAvatar(true);
    try {
      await deleteStaffAvatar(businessId, staffId);
      void qc.invalidateQueries();
      Toast.show({ type: 'success', text1: 'Fotoğraf silindi' });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Silme başarısız';
      Toast.show({ type: 'error', text1: msg });
    } finally {
      setUploadingAvatar(false);
    }
  };

  // ── Veri yükleme ──
  const { data: me, isLoading, refetch } = useApiQuery<PanelStaff[]>(
    ['business-staff-manage', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId },
  );
  const { data: businessHours, isFetched: businessHoursFetched } = useApiQuery<StaffWorkHour[]>(
    ['business-hours', businessId],
    `/api/businesses/${businessId}/hours`,
    { enabled: !!businessId },
  );

  // Kendi staff kaydını bul
  const myRecord = me?.find((s) => s.id === staffId) ?? null;

  useEffect(() => {
    // isFetched: sorgu hata verse de (ör. eski API'de yetki) editor acilsin;
    // yoksa saat listesi bos kalir ve kullanici hicbir sey duzenleyemezdi.
    if (!hoursMode || !myRecord || !businessHoursFetched || hoursInitialized.current) return;
    setWorkHours(resolveEditableHours(DAY_ORDER, myRecord.workHours, businessHours));
    hoursInitialized.current = true;
  }, [hoursMode, myRecord, businessHours, businessHoursFetched]);

  // ── Düzenleme aç ──
  const openEdit = () => {
    if (!myRecord) return;
    setFirstName(myRecord.firstName);
    setLastName(myRecord.lastName);
    setBio(myRecord.bio ?? '');
    setEditMode(true);
  };

  const cancelEdit = () => setEditMode(false);

  // ── Profil kaydet ──
  const handleSave = async () => {
    if (!businessId || !staffId || !firstName.trim() || !lastName.trim()) {
      Toast.show({ type: 'error', text1: 'Ad ve soyad boş olamaz' });
      return;
    }
    setSaving(true);
    try {
      await api.put(`/api/businesses/${businessId}/staff/${staffId}`, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        bio: bio.trim() || undefined,
      });
      Toast.show({ type: 'success', text1: 'Profil güncellendi' });
      void qc.invalidateQueries();
      setEditMode(false);
    } catch {
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    } finally {
      setSaving(false);
    }
  };

  // ── Randevu aralığı kaydet ──
  const handleSaveSlotInterval = async (val: number | null) => {
    if (!businessId || !staffId) return;
    try {
      await api.put(`/api/businesses/${businessId}/staff/${staffId}`, {
        slotIntervalMinutes: val,
      });
      Toast.show({ type: 'success', text1: 'Randevu aralığı güncellendi' });
      void qc.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    }
  };

  const handleSaveCustomInterval = () => {
    const value = parseCustomInterval(customInterval);
    if (value === null) {
      Toast.show({ type: 'error', text1: '5–240 dakika arasında tam sayı girin' });
      return;
    }
    void handleSaveSlotInterval(value);
    setCustomIntervalOpen(false);
  };

  // ── Kazancımı göster (kişisel tercih) ──
  const [savingEarnings, setSavingEarnings] = useState(false);
  const toggleShowEarnings = async (next: boolean) => {
    if (!businessId || !staffId) return;
    setSavingEarnings(true);
    try {
      await api.put(`/api/businesses/${businessId}/staff/${staffId}`, { showEarnings: next });
      Toast.show({
        type: 'success',
        text1: next ? 'Kazanç tutarları gösteriliyor' : 'Kazanç tutarları gizlendi',
      });
      void qc.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    } finally {
      setSavingEarnings(false);
    }
  };

  // ── Müsaitlik toggle ──
  const toggleAvailability = async () => {
    if (!businessId || !staffId) return;
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${staffId}/availability`, {});
      void qc.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    }
  };

  // ── Çalışma saatleri aç ──
  const openHours = () => {
    if (!myRecord) return;
    hoursInitialized.current = false;
    setHoursMode(true);
  };

  const cancelHours = () => {
    hoursInitialized.current = false;
    if (hoursParam === '1') router.back();
    else setHoursMode(false);
  };

  const updateHour = (idx: number, field: keyof StaffWorkHour, value: string | boolean) =>
    setWorkHours((prev) => prev.map((h, i) => (i === idx ? { ...h, [field]: value } : h)));

  const handleSaveHours = async () => {
    if (!businessId || !staffId) return;
    setSavingHours(true);
    try {
      await api.put(`/api/businesses/${businessId}/staff/${staffId}/hours`, { hours: workHours });
      Toast.show({ type: 'success', text1: 'Saatler kaydedildi' });
      void qc.invalidateQueries();
      cancelHours();
    } catch {
      Toast.show({ type: 'error', text1: 'Kayıt başarısız' });
    } finally {
      setSavingHours(false);
    }
  };

  const handleResetHours = async () => {
    if (!businessId || !staffId) return;
    setSavingHours(true);
    try {
      await api.delete(`/api/businesses/${businessId}/staff/${staffId}/hours`);
      await qc.invalidateQueries({ queryKey: ['business-staff-manage', businessId] });
      Toast.show({ type: 'success', text1: 'İşletme saatleri varsayılanına dönüldü' });
      cancelHours();
    } catch {
      Toast.show({ type: 'error', text1: 'Varsayılana dönülemedi' });
    } finally {
      setSavingHours(false);
    }
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  if (!myRecord) {
    return (
      <View style={s.container}>
        <ScreenHeader title="Profilim" />
        <View style={s.empty}>
          <Feather name="user-x" size={40} color={colors.textTertiary} />
          <Text style={s.emptyText}>Profil bulunamadı</Text>
          <Text style={s.emptyDesc}>İşletme sahibi sizi henüz personele eklememiş.</Text>
        </View>
      </View>
    );
  }

  // ── Çalışma saatleri ekranı ──
  if (hoursMode) {
    return (
      <View style={s.container}>
        <ScreenHeader title="Çalışma Saatlerim" />
        <ScrollView contentContainerStyle={s.scroll}>
          <Card padding="md">
            <View style={{ gap: spacing[3] }}>
              {workHours.map((h, i) => (
                <View key={h.dayOfWeek} style={s.hourRow}>
                  <Text style={s.hourDay}>{DAY_LABELS[h.dayOfWeek]}</Text>
                  <Switch
                    value={!h.isClosed}
                    onValueChange={(v) => updateHour(i, 'isClosed', !v)}
                    trackColor={{ false: colors.border, true: colors.primaryLight }}
                    thumbColor={!h.isClosed ? colors.primary : colors.outline}
                  />
                  {!h.isClosed ? (
                    <View style={s.hourTimes}>
                      <TextInput
                        style={s.hourInput}
                        value={h.openTime}
                        onChangeText={(v) => updateHour(i, 'openTime', v)}
                        placeholder="09:00"
                        maxLength={5}
                      />
                      <Text style={{ color: colors.textSecondary }}>–</Text>
                      <TextInput
                        style={s.hourInput}
                        value={h.closeTime}
                        onChangeText={(v) => updateHour(i, 'closeTime', v)}
                        placeholder="18:00"
                        maxLength={5}
                      />
                    </View>
                  ) : (
                    <Text style={s.hourClosed}>Kapalı</Text>
                  )}
                </View>
              ))}
            </View>
          </Card>
          <Card padding="md" style={s.cardGap}>
            <Text style={s.rowTitle}>Randevu Başlangıç Aralığım</Text>
            <Text style={s.rowDesc}>Müşterilerin göreceği başlangıç saatleri arasındaki süre.</Text>
            <View style={s.slotOptionsRow}>
              {[
                { label: 'İşletme Varsayılanı', val: null },
                { label: '15 dk', val: 15 },
                { label: '30 dk', val: 30 },
                { label: '45 dk', val: 45 },
                { label: '60 dk', val: 60 },
              ].map((opt) => (
                <TouchableOpacity key={String(opt.val)}
                  style={[s.slotChip, (myRecord.slotIntervalMinutes ?? null) === opt.val && s.slotChipActive]}
                  onPress={() => handleSaveSlotInterval(opt.val)}>
                  <Text style={s.slotChipText}>{opt.label}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={[s.slotChip, (customIntervalOpen || isCustomInterval(myRecord.slotIntervalMinutes)) && s.slotChipActive]}
                onPress={() => {
                  setCustomInterval(String(myRecord.slotIntervalMinutes ?? 40));
                  setCustomIntervalOpen(true);
                }}>
                <Text style={s.slotChipText}>Özel{isCustomInterval(myRecord.slotIntervalMinutes) ? ` (${myRecord.slotIntervalMinutes} dk)` : ''}</Text>
              </TouchableOpacity>
            </View>
            {customIntervalOpen && (
              <View style={s.slotOptionsRow}>
                <TextInput value={customInterval} onChangeText={setCustomInterval} keyboardType="number-pad"
                  placeholder="40 veya 50 dk" style={s.hourInput} />
                <Button title="Kaydet" onPress={handleSaveCustomInterval} />
              </View>
            )}
          </Card>
          <Button title="İşletme saatlerini kullan" variant="outline" onPress={handleResetHours} loading={savingHours} />
          <View style={s.btnRow}>
            <Button title="İptal" variant="outline" onPress={cancelHours} style={{ flex: 1 }} />
            <Button
              title={savingHours ? 'Kaydediliyor...' : 'Kaydet'}
              onPress={handleSaveHours}
              loading={savingHours}
              style={{ flex: 1 }}
            />
          </View>
        </ScrollView>
      </View>
    );
  }

  // ── Profil düzenleme ekranı ──
  if (editMode) {
    return (
      <View style={s.container}>
        <ScreenHeader title="Profili Düzenle" />
        <ScrollView contentContainerStyle={s.scroll}>
          <Card padding="md">
            <View style={{ gap: spacing[3] }}>
              <Input label="Ad" value={firstName} onChangeText={setFirstName} />
              <Input label="Soyad" value={lastName} onChangeText={setLastName} />
              <Input
                label="Hakkımda (opsiyonel)"
                value={bio}
                onChangeText={setBio}
                multiline
                style={{ minHeight: 80 }}
              />
            </View>
          </Card>
          <View style={s.btnRow}>
            <Button title="İptal" variant="outline" onPress={cancelEdit} style={{ flex: 1 }} />
            <Button
              title={saving ? 'Kaydediliyor...' : 'Kaydet'}
              onPress={handleSave}
              loading={saving}
              style={{ flex: 1 }}
            />
          </View>
        </ScrollView>
      </View>
    );
  }

  // ── Ana profil görünümü ──
  const isAvailable = myRecord.isAvailable !== false;
  const showEarnings = myRecord.showEarnings !== false;

  return (
    <View style={[s.container, { paddingBottom: insets.bottom }]}>
      <ScreenHeader title="Profilim" />
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>

        {/* Kimlik kartı */}
        <Card padding="md">
          <View style={s.identityRow}>
            <TouchableOpacity onPress={handleChangeAvatar} disabled={uploadingAvatar} activeOpacity={0.7}>
              <Avatar
                firstName={myRecord.firstName}
                lastName={myRecord.lastName}
                source={myRecord.avatarUrl}
                size="lg"
              />
              <View style={s.avatarBadge}>
                <Feather name={uploadingAvatar ? 'loader' : 'camera'} size={12} color={colors.white} />
              </View>
            </TouchableOpacity>
            <View style={{ flex: 1, marginLeft: spacing[3] }}>
              <Text style={s.name}>{myRecord.firstName} {myRecord.lastName}</Text>
              <Text style={s.role}>Personel</Text>
              {myRecord.bio ? (
                <Text style={s.bio} numberOfLines={2}>{myRecord.bio}</Text>
              ) : (
                <Text style={s.bioEmpty}>Bio eklenmemiş</Text>
              )}
            </View>
            <TouchableOpacity style={s.editBtn} onPress={openEdit}>
              <Feather name="edit-2" size={16} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </Card>

        {/* Müsaitlik */}
        <Card padding="md" style={s.cardGap}>
          <View style={s.row}>
            <View style={[s.iconBox, { backgroundColor: (isAvailable ? '#10b981' : colors.border) + '22' }]}>
              <Feather name="check-circle" size={18} color={isAvailable ? '#10b981' : colors.textTertiary} />
            </View>
            <View style={{ flex: 1, marginLeft: spacing[3] }}>
              <Text style={s.rowTitle}>Müsaitlik</Text>
              <Text style={s.rowDesc}>{isAvailable ? 'Randevu kabul ediyorsunuz' : 'Şu an randevu kabul etmiyorsunuz'}</Text>
            </View>
            <Switch
              value={isAvailable}
              onValueChange={toggleAvailability}
              trackColor={{ false: colors.border, true: '#10b98155' }}
              thumbColor={isAvailable ? '#10b981' : colors.outline}
            />
          </View>
        </Card>

        {/* Kazancımı göster */}
        <Card padding="md" style={s.cardGap}>
          <View style={s.row}>
            <View style={[s.iconBox, { backgroundColor: (showEarnings ? '#0c8a5c' : colors.border) + '22' }]}>
              <Feather name={showEarnings ? 'eye' : 'eye-off'} size={18} color={showEarnings ? '#0c8a5c' : colors.textTertiary} />
            </View>
            <View style={{ flex: 1, marginLeft: spacing[3] }}>
              <Text style={s.rowTitle}>Kazancımı göster</Text>
              <Text style={s.rowDesc}>
                {showEarnings
                  ? 'Ana ekranda ve raporlarda kazanç tutarları görünür'
                  : 'Kazanç tutarları gizli; kayıtlar silinmez, açınca geri gelir'}
              </Text>
            </View>
            <Switch
              value={showEarnings}
              onValueChange={toggleShowEarnings}
              disabled={savingEarnings}
              trackColor={{ false: colors.border, true: '#0c8a5c55' }}
              thumbColor={showEarnings ? '#0c8a5c' : colors.outline}
            />
          </View>
        </Card>

        {/* Çalışma saatleri */}
        <Card padding="md" style={s.cardGap}>
          <TouchableOpacity style={s.row} onPress={openHours} activeOpacity={0.7}>
            <View style={[s.iconBox, { backgroundColor: colors.primary + '18' }]}>
              <Feather name="clock" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, marginLeft: spacing[3] }}>
              <Text style={s.rowTitle}>Çalışma Saatlerim</Text>
              <Text style={s.rowDesc}>Günlük çalışma saatlerini düzenle</Text>
            </View>
            <Feather name="chevron-right" size={16} color={colors.textTertiary} />
          </TouchableOpacity>
        </Card>

        {/* Randevu aralığı */}
        <Card padding="md" style={s.cardGap}>
          <View style={s.sectionHeader}>
            <View style={[s.iconBox, { backgroundColor: '#8b5cf618' }]}>
              <Feather name="calendar" size={18} color="#8b5cf6" />
            </View>
            <View style={{ flex: 1, marginLeft: spacing[3] }}>
              <Text style={s.rowTitle}>Randevu Aralığı</Text>
              <Text style={s.rowDesc}>Takvimde randevuların başlayacağı dakika aralığı</Text>
            </View>
          </View>
          <View style={s.slotOptionsRow}>
            {[
              { label: 'İşletme Varsayılanı', val: null },
              { label: '15 dk', val: 15 },
              { label: '30 dk', val: 30 },
              { label: '45 dk', val: 45 },
              { label: '60 dk', val: 60 },
            ].map((opt) => {
              const active = (myRecord.slotIntervalMinutes ?? null) === opt.val;
              return (
                <TouchableOpacity
                  key={String(opt.val)}
                  style={[s.slotChip, active && s.slotChipActive]}
                  onPress={() => handleSaveSlotInterval(opt.val)}
                  activeOpacity={0.7}
                >
                  <Text style={[s.slotChipText, active && s.slotChipTextActive]}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={[s.slotChip, (customIntervalOpen || isCustomInterval(myRecord.slotIntervalMinutes)) && s.slotChipActive]}
              onPress={() => {
                setCustomInterval(String(myRecord.slotIntervalMinutes ?? 40));
                setCustomIntervalOpen(true);
              }}
              activeOpacity={0.7}
            >
              <Text style={s.slotChipText}>Özel</Text>
            </TouchableOpacity>
          </View>
          {customIntervalOpen && (
            <View style={s.slotOptionsRow}>
              <TextInput
                value={customInterval}
                onChangeText={setCustomInterval}
                keyboardType="number-pad"
                placeholder="Örn. 40 veya 50 dk"
                style={s.hourInput}
              />
              <Button title="Kaydet" onPress={handleSaveCustomInterval} />
            </View>
          )}
        </Card>

        {/* Hizmetlerim */}
        <Card padding="md" style={s.cardGap}>
          <View style={s.sectionHeader}>
            <View style={[s.iconBox, { backgroundColor: '#0c8a5c18' }]}>
              <Feather name="scissors" size={18} color="#0c8a5c" />
            </View>
            <Text style={[s.rowTitle, { marginLeft: spacing[3] }]}>Hizmetlerim</Text>
          </View>
          {myRecord.services.length === 0 ? (
            <Text style={s.noServices}>Henüz hizmet atanmamış.</Text>
          ) : (
            <View style={s.serviceList}>
              {myRecord.services.map((svc) => (
                <View key={svc.id} style={s.serviceChip}>
                  <Text style={s.serviceChipText}>{svc.name}</Text>
                </View>
              ))}
            </View>
          )}
        </Card>

        {/* Çalışma saatleri özeti */}
        {myRecord.workHours && myRecord.workHours.length > 0 && (
          <Card padding="md" style={s.cardGap}>
            <Text style={s.sectionLabel}>Çalışma Programım</Text>
            {DAY_ORDER.map((day) => {
              const h = myRecord.workHours!.find((x) => x.dayOfWeek === day);
              if (!h) return null;
              return (
                <View key={day} style={s.hourSummaryRow}>
                  <Text style={s.hourSummaryDay}>{DAY_LABELS[day]}</Text>
                  {h.isClosed ? (
                    <Text style={s.hourSummaryClosed}>Kapalı</Text>
                  ) : (
                    <Text style={s.hourSummaryTime}>{h.openTime} – {h.closeTime}</Text>
                  )}
                </View>
              );
            })}
          </Card>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing[4] },

  // Boş durum
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing[8], gap: spacing[3] },
  emptyText: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  emptyDesc: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },

  // Kimlik kartı
  identityRow: { flexDirection: 'row', alignItems: 'flex-start' },
  name: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  role: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.medium, marginTop: 2 },
  bio: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: spacing[1] },
  bioEmpty: { fontSize: fontSize.sm, color: colors.textTertiary, marginTop: spacing[1], fontStyle: 'italic' },
  editBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: colors.primaryLight + '33',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
  },

  // Genel satır
  cardGap: { marginTop: spacing[3] },
  row: { flexDirection: 'row', alignItems: 'center' },
  iconBox: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  rowDesc: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing[3] },
  sectionLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginBottom: spacing[3] },

  // Hizmetler
  noServices: { fontSize: fontSize.sm, color: colors.textTertiary, fontStyle: 'italic' },
  serviceList: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  serviceChip: {
    backgroundColor: colors.primaryLight + '22',
    borderWidth: 1,
    borderColor: colors.primary + '33',
    borderRadius: radius.full,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
  },
  serviceChipText: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.medium },

  // Saatler özeti
  hourSummaryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  hourSummaryDay: { fontSize: fontSize.sm, color: colors.textPrimary, width: 90 },
  hourSummaryTime: { fontSize: fontSize.sm, color: colors.textSecondary },
  hourSummaryClosed: { fontSize: fontSize.sm, color: colors.textTertiary, fontStyle: 'italic' },

  // Saatler düzenleme
  hourRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  hourDay: { width: 78, fontSize: fontSize.sm, color: colors.textPrimary },
  hourTimes: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  hourInput: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 8,
    paddingHorizontal: spacing[2], paddingVertical: spacing[1],
    fontSize: fontSize.sm, color: colors.textPrimary, width: 64, textAlign: 'center',
  },
  hourClosed: { fontSize: fontSize.sm, color: colors.textTertiary },

  // Butonlar
  btnRow: { flexDirection: 'row', gap: spacing[3], marginTop: spacing[4] },

  // Randevu aralığı
  slotOptionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[1] },
  slotChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: spacing[3],
    paddingVertical: 6,
  },
  slotChipActive: {
    backgroundColor: '#8b5cf6',
    borderColor: '#8b5cf6',
  },
  slotChipText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium },
  slotChipTextActive: { color: colors.white, fontWeight: fontWeight.semibold },
});

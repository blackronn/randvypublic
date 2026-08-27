/**
 * İzinler & Tatiller Yönetimi
 * - İşletme sahibi tüm işletmeyi veya bir personeli izinli olarak işaretler
 * - Tarih aralığı seçer (başlangıç + bitiş)
 * - O tarihlere randevu alınamaz
 */
import { useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { format, isAfter } from 'date-fns';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { istanbulTime } from '@/utils/date';
import {
  Button,
  Card,
  EmptyState,
  Input,
  LoadingSpinner,
  ScreenHeader,
} from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { PanelStaff, TimeOff } from '@/types/business-panel';
import { getAppLocale, getDateFnsLocale } from '@/i18n';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

type Scope = 'BUSINESS' | 'STAFF';

interface TimeOffConflictDetails {
  type: 'TIME_OFF_APPOINTMENT_CONFLICT';
  count: number;
  appointments: Array<{
    id: string;
    startTime: string;
    customerName: string;
    staffName: string;
    serviceName: string;
  }>;
}

function TimeOffScreen() {
  const dateLocale = getDateFnsLocale();
  const pickerLocale = getAppLocale() === 'en' ? 'en-US' : 'tr-TR';
  const queryClient = useQueryClient();
  const { businessId } = useOwnedBusiness();
  // Bu ekran ISLETME GENELI izin tanimliyor ("Tum Isletme" secenegi var),
  // o yuzden dar degil GENIS anahtar soruluyor; dar yetkiyle acilan dugme
  // kullaniciyi 403'e goturmus olurdu.
  const canManageTimeOff = useMyPermissions().has(PERM.TIMEOFF_MANAGE_ALL);

  const sheetRef = useRef<GorhomBottomSheet>(null);

  // Form state
  const [scope, setScope] = useState<Scope>('BUSINESS');
  const [staffId, setStaffId] = useState<string>('');
  const [isAllDay, setIsAllDay] = useState(true);
  const [startDate, setStartDate] = useState<Date>(new Date());
  const [endDate, setEndDate] = useState<Date>(new Date());
  const [startTime, setStartTime] = useState<Date>(() => {
    const value = new Date();
    value.setHours(9, 0, 0, 0);
    return value;
  });
  const [endTime, setEndTime] = useState<Date>(() => {
    const value = new Date();
    value.setHours(18, 0, 0, 0);
    return value;
  });
  const [reason, setReason] = useState('');
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const [showStartTimePicker, setShowStartTimePicker] = useState(false);
  const [showEndTimePicker, setShowEndTimePicker] = useState(false);
  // Herhangi bir spinner açıkken sheet kaydırması kilitlenir (iOS gesture çakışması).
  const isAnyPickerOpen =
    showStartPicker || showEndPicker || showStartTimePicker || showEndTimePicker;
  const [saving, setSaving] = useState(false);

  // Veri
  const { data: items, isLoading, refetch, isRefetching } = useApiQuery<TimeOff[]>(
    ['business-time-off', businessId],
    `/api/businesses/${businessId}/time-off`,
    { enabled: !!businessId },
  );

  const { data: staffList } = useApiQuery<PanelStaff[]>(
    ['business-staff-manage', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId },
  );

  const openCreate = () => {
    setScope('BUSINESS');
    setStaffId('');
    setIsAllDay(true);
    setStartDate(new Date());
    setEndDate(new Date());
    const nextStartTime = new Date();
    nextStartTime.setHours(9, 0, 0, 0);
    setStartTime(nextStartTime);
    const nextEndTime = new Date();
    nextEndTime.setHours(18, 0, 0, 0);
    setEndTime(nextEndTime);
    setReason('');
    setShowStartPicker(false);
    setShowEndPicker(false);
    setShowStartTimePicker(false);
    setShowEndTimePicker(false);
    sheetRef.current?.expand();
  };

  const submitTimeOff = async (cancelConflictingAppointments: boolean) => {
    if (!businessId) return;
    setSaving(true);
    try {
      const response = await api.post(`/api/businesses/${businessId}/time-off`, {
        staffId: scope === 'STAFF' ? staffId : null,
        startDate: format(startDate, 'yyyy-MM-dd'),
        endDate: format(endDate, 'yyyy-MM-dd'),
        isAllDay,
        ...(!isAllDay && {
          startTime: format(startTime, 'HH:mm'),
          endTime: format(endTime, 'HH:mm'),
        }),
        reason: reason.trim() || null,
        cancelConflictingAppointments,
      });
      const cancelledCount = Number(response.data?.data?.cancelledAppointmentCount ?? 0);
      sheetRef.current?.close();
      void queryClient.invalidateQueries();
      Toast.show({
        type: 'success',
        text1: cancelledCount > 0
          ? `İzin eklendi, ${cancelledCount} randevu iptal edildi`
          : 'İzin eklendi',
      });
    } catch (e: unknown) {
      const error = e as {
        response?: {
          status?: number;
          data?: { message?: string; details?: TimeOffConflictDetails };
        };
      };
      const conflict = error.response?.data?.details;
      if (
        error.response?.status === 409
        && conflict?.type === 'TIME_OFF_APPOINTMENT_CONFLICT'
      ) {
        const preview = conflict.appointments
          .slice(0, 3)
          .map((appointment) =>
            `• ${format(new Date(appointment.startTime), 'd MMM HH:mm', { locale: dateLocale })} — ${appointment.customerName}`,
          )
          .join('\n');
        const remaining = conflict.count > 3 ? `\n• ve ${conflict.count - 3} randevu daha` : '';
        Alert.alert(
          `${conflict.count} randevu çakışıyor`,
          `${preview}${remaining}\n\nRandevuları takvimden inceleyebilir veya hepsini işletme iptali olarak iptal edip izni oluşturabilirsiniz.`,
          [
            { text: 'Vazgeç', style: 'cancel' },
            {
              text: 'Takvime Git',
              onPress: () => {
                sheetRef.current?.close();
                router.push({ pathname: '/business-panel', params: { tab: 'calendar' } });
              },
            },
            {
              text: `${conflict.count} Randevuyu İptal Et`,
              style: 'destructive',
              onPress: () => { void submitTimeOff(true); },
            },
          ],
        );
        return;
      }
      const msg = error.response?.data?.message ?? 'Kayıt başarısız';
      Toast.show({ type: 'error', text1: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    if (!businessId) return;
    if (scope === 'STAFF' && !staffId) {
      Toast.show({ type: 'error', text1: 'Personel seçin' });
      return;
    }
    if (isAfter(startDate, endDate)) {
      Toast.show({ type: 'error', text1: 'Bitiş tarihi başlangıçtan önce olamaz' });
      return;
    }
    if (!isAllDay) {
      const startsAt = new Date(startDate);
      startsAt.setHours(startTime.getHours(), startTime.getMinutes(), 0, 0);
      const endsAt = new Date(endDate);
      endsAt.setHours(endTime.getHours(), endTime.getMinutes(), 0, 0);
      if (startsAt >= endsAt) {
        Toast.show({ type: 'error', text1: 'Bitiş saati başlangıç saatinden sonra olmalı' });
        return;
      }
    }
    void submitTimeOff(false);
  };

  const handleDelete = (item: TimeOff) => {
    Alert.alert(
      'İzni Sil',
      `Bu izin kaydı silinsin mi?`,
      [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/businesses/${businessId}/time-off/${item.id}`);
              void queryClient.invalidateQueries();
              Toast.show({ type: 'success', text1: 'Silindi' });
            } catch {
              Toast.show({ type: 'error', text1: 'Silinemedi' });
            }
          },
        },
      ],
    );
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  const now = new Date();
  const todayKey = format(now, 'yyyy-MM-dd');
  const list = items ?? [];
  const dateKey = (value: string) => value.slice(0, 10);
  const activeOrFuture = list.filter((t) => dateKey(t.endDate) >= todayKey);
  const past = list.filter((t) => dateKey(t.endDate) < todayKey);

  const renderItem = ({ item }: { item: TimeOff }) => {
    const start = new Date(item.startDate);
    const end = new Date(item.endDate);
    const startKey = dateKey(item.startDate);
    const endKey = dateKey(item.endDate);
    const isActive = startKey <= todayKey && todayKey <= endKey;
    const isPast = endKey < todayKey;
    const isBusiness = !item.staffId;

    return (
      <Card padding="md" style={[s.card, isPast && { opacity: 0.5 }]}>
        <View style={s.cardTop}>
          <View style={[s.iconBox, { backgroundColor: isBusiness ? '#ef444418' : (item.staff?.color ?? colors.primary) + '22' }]}>
            <Feather
              name={isBusiness ? 'home' : 'user'}
              size={18}
              color={isBusiness ? '#ef4444' : (item.staff?.color ?? colors.primary)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={s.cardTitle}>
                {isBusiness ? 'Tüm İşletme' : `${item.staff?.firstName ?? ''} ${item.staff?.lastName ?? ''}`}
              </Text>
              {isActive && (
                <View style={s.activePill}>
                  <Text style={s.activePillText}>AKTİF</Text>
                </View>
              )}
            </View>
            <Text style={s.cardDates}>
              {format(start, 'd MMM', { locale: dateLocale })} – {format(end, 'd MMM yyyy', { locale: dateLocale })}
            </Text>
            {item.isAllDay === false && (
              <View style={s.hourlyRow}>
                <Feather name="clock" size={12} color={colors.primary} />
                <Text style={s.hourlyText}>
                  Saatlik izin · {istanbulTime(start)} – {istanbulTime(end)}
                </Text>
              </View>
            )}
            {item.reason && <Text style={s.cardReason}>{item.reason}</Text>}
          </View>
          {canManageTimeOff && (
            <TouchableOpacity onPress={() => handleDelete(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Feather name="trash-2" size={16} color={colors.error} />
            </TouchableOpacity>
          )}
        </View>
      </Card>
    );
  };

  return (
    <View style={s.container}>
      <ScreenHeader
        title="İzinler & Tatiller"
        right={
          canManageTimeOff ? (
            <TouchableOpacity onPress={openCreate} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Feather name="plus" size={22} color={colors.primary} />
            </TouchableOpacity>
          ) : undefined
        }
      />

      <FlatList
        data={[...activeOrFuture, ...past]}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        contentContainerStyle={s.list}
        ListEmptyComponent={
          <EmptyState
            title="İzin kaydı yok"
            description="Tatil ve izin günlerinizi planlayarak bu tarihlere randevu alınmasını engelleyin."
          />
        }
        renderItem={renderItem}
      />

      {/* ── Yeni İzin Sheet ── */}
      <AppBottomSheet ref={sheetRef} title="İzin / Tatil Ekle" snapPoints={['90%']}>
        {/*
          iOS'ta spinner picker açıkken saran kaydırma alanı parmak hareketini
          kapıyor ve tekerlek yukarı aşağı zıplıyor. Picker açıkken kaydırmayı
          kilitliyoruz; kapanınca geri açılıyor.
        */}
        <BottomSheetScrollView
          showsVerticalScrollIndicator={false}
          scrollEnabled={!isAnyPickerOpen}
          contentContainerStyle={{ paddingBottom: spacing[8] }}
        >
          <View style={{ gap: spacing[4] }}>

            {/* Tip seçimi */}
            <View>
              <Text style={s.label}>Kim İzinli?</Text>
              <View style={s.scopeRow}>
                <TouchableOpacity
                  style={[s.scopeBtn, scope === 'BUSINESS' && s.scopeBtnActive]}
                  onPress={() => setScope('BUSINESS')}
                >
                  <Feather name="home" size={16} color={scope === 'BUSINESS' ? colors.primary : colors.textSecondary} />
                  <Text style={[s.scopeBtnText, scope === 'BUSINESS' && s.scopeBtnTextActive]}>Tüm İşletme</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.scopeBtn, scope === 'STAFF' && s.scopeBtnActive]}
                  onPress={() => setScope('STAFF')}
                >
                  <Feather name="user" size={16} color={scope === 'STAFF' ? colors.primary : colors.textSecondary} />
                  <Text style={[s.scopeBtnText, scope === 'STAFF' && s.scopeBtnTextActive]}>Personel</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Personel seçimi */}
            {scope === 'STAFF' && (
              <View>
                <Text style={s.label}>Personel</Text>
                <View style={{ gap: spacing[2] }}>
                  {(staffList ?? []).map((st) => (
                    <TouchableOpacity
                      key={st.id}
                      style={[s.staffRow, staffId === st.id && s.staffRowActive]}
                      onPress={() => setStaffId(st.id)}
                    >
                      <View style={[s.staffDot, { backgroundColor: st.color ?? colors.primary }]} />
                      <Text style={[s.staffName, staffId === st.id && { color: colors.primary }]}>
                        {st.firstName} {st.lastName}
                      </Text>
                      {staffId === st.id && (
                        <Feather name="check" size={16} color={colors.primary} style={{ marginLeft: 'auto' }} />
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            {/* Süre tipi */}
            <View>
              <Text style={s.label}>İzin Süresi</Text>
              <View style={s.scopeRow}>
                <TouchableOpacity
                  style={[s.scopeBtn, isAllDay && s.scopeBtnActive]}
                  onPress={() => {
                    setIsAllDay(true);
                    setShowStartTimePicker(false);
                    setShowEndTimePicker(false);
                  }}
                >
                  <Feather name="sun" size={16} color={isAllDay ? colors.primary : colors.textSecondary} />
                  <Text style={[s.scopeBtnText, isAllDay && s.scopeBtnTextActive]}>Tam Gün</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.scopeBtn, !isAllDay && s.scopeBtnActive]}
                  onPress={() => setIsAllDay(false)}
                >
                  <Feather name="clock" size={16} color={!isAllDay ? colors.primary : colors.textSecondary} />
                  <Text style={[s.scopeBtnText, !isAllDay && s.scopeBtnTextActive]}>Saatlik</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Başlangıç tarihi */}
            <View>
              <Text style={s.label}>Başlangıç Tarihi</Text>
              <TouchableOpacity style={s.dateBtn} onPress={() => setShowStartPicker(true)}>
                <Feather name="calendar" size={16} color={colors.primary} />
                <Text style={s.dateBtnText}>{format(startDate, 'd MMMM yyyy, EEEE', { locale: dateLocale })}</Text>
              </TouchableOpacity>
              {showStartPicker && Platform.OS === 'ios' && (
                <View style={s.pickerBox}>
                  <DateTimePicker
                    value={startDate}
                    mode="date"
                    display="spinner"
                    minimumDate={new Date()}
                    onChange={(_, d) => {
                      if (d) {
                        setStartDate(d);
                        if (isAfter(d, endDate)) setEndDate(d);
                      }
                    }}
                    style={{ alignSelf: 'stretch' }}
                  />
                  <TouchableOpacity style={s.pickerDoneBtn} onPress={() => setShowStartPicker(false)}>
                    <Text style={s.pickerDoneText}>Tamam</Text>
                  </TouchableOpacity>
                </View>
              )}
              {showStartPicker && Platform.OS !== 'ios' && (
                <DateTimePicker
                  value={startDate}
                  mode="date"
                  display="default"
                  minimumDate={new Date()}
                  onChange={(_, d) => {
                    setShowStartPicker(false);
                    if (d) {
                      setStartDate(d);
                      if (isAfter(d, endDate)) setEndDate(d);
                    }
                  }}
                />
              )}
            </View>

            {/* Bitiş tarihi */}
            <View>
              <Text style={s.label}>Bitiş Tarihi</Text>
              <TouchableOpacity style={s.dateBtn} onPress={() => setShowEndPicker(true)}>
                <Feather name="calendar" size={16} color={colors.primary} />
                <Text style={s.dateBtnText}>{format(endDate, 'd MMMM yyyy, EEEE', { locale: dateLocale })}</Text>
              </TouchableOpacity>
              {showEndPicker && Platform.OS === 'ios' && (
                <View style={s.pickerBox}>
                  <DateTimePicker
                    value={endDate}
                    mode="date"
                    display="spinner"
                    minimumDate={startDate}
                    onChange={(_, d) => {
                      if (d) setEndDate(d);
                    }}
                    style={{ alignSelf: 'stretch' }}
                  />
                  <TouchableOpacity style={s.pickerDoneBtn} onPress={() => setShowEndPicker(false)}>
                    <Text style={s.pickerDoneText}>Tamam</Text>
                  </TouchableOpacity>
                </View>
              )}
              {showEndPicker && Platform.OS !== 'ios' && (
                <DateTimePicker
                  value={endDate}
                  mode="date"
                  display="default"
                  minimumDate={startDate}
                  onChange={(_, d) => {
                    setShowEndPicker(false);
                    if (d) setEndDate(d);
                  }}
                />
              )}
            </View>

            {/* Saat aralığı */}
            {!isAllDay && (
              <View>
                <Text style={s.label}>Saat Aralığı</Text>
                <View style={s.timeRow}>
                  <View style={s.timeColumn}>
                    <Text style={s.timeCaption}>Başlangıç</Text>
                    <TouchableOpacity
                      style={s.timeBtn}
                      onPress={() => {
                        setShowEndTimePicker(false);
                        setShowStartTimePicker(true);
                      }}
                    >
                      <Feather name="clock" size={16} color={colors.primary} />
                      <Text style={s.timeBtnText}>{format(startTime, 'HH:mm')}</Text>
                    </TouchableOpacity>
                  </View>
                  <Feather name="arrow-right" size={18} color={colors.textTertiary} style={{ marginTop: 28 }} />
                  <View style={s.timeColumn}>
                    <Text style={s.timeCaption}>Bitiş</Text>
                    <TouchableOpacity
                      style={s.timeBtn}
                      onPress={() => {
                        setShowStartTimePicker(false);
                        setShowEndTimePicker(true);
                      }}
                    >
                      <Feather name="clock" size={16} color={colors.primary} />
                      <Text style={s.timeBtnText}>{format(endTime, 'HH:mm')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {showStartTimePicker && Platform.OS === 'ios' && (
                  <View style={s.pickerBox}>
                    <DateTimePicker
                      value={startTime}
                      mode="time"
                      display="spinner"
                      minuteInterval={5}
                      locale={pickerLocale}
                      onChange={(_, value) => value && setStartTime(value)}
                      style={{ alignSelf: 'stretch' }}
                    />
                    <TouchableOpacity style={s.pickerDoneBtn} onPress={() => setShowStartTimePicker(false)}>
                      <Text style={s.pickerDoneText}>Tamam</Text>
                    </TouchableOpacity>
                  </View>
                )}
                {showStartTimePicker && Platform.OS !== 'ios' && (
                  <DateTimePicker
                    value={startTime}
                    mode="time"
                    display="default"
                    minuteInterval={5}
                    onChange={(_, value) => {
                      setShowStartTimePicker(false);
                      if (value) setStartTime(value);
                    }}
                  />
                )}

                {showEndTimePicker && Platform.OS === 'ios' && (
                  <View style={s.pickerBox}>
                    <DateTimePicker
                      value={endTime}
                      mode="time"
                      display="spinner"
                      minuteInterval={5}
                      locale={pickerLocale}
                      onChange={(_, value) => value && setEndTime(value)}
                      style={{ alignSelf: 'stretch' }}
                    />
                    <TouchableOpacity style={s.pickerDoneBtn} onPress={() => setShowEndTimePicker(false)}>
                      <Text style={s.pickerDoneText}>Tamam</Text>
                    </TouchableOpacity>
                  </View>
                )}
                {showEndTimePicker && Platform.OS !== 'ios' && (
                  <DateTimePicker
                    value={endTime}
                    mode="time"
                    display="default"
                    minuteInterval={5}
                    onChange={(_, value) => {
                      setShowEndTimePicker(false);
                      if (value) setEndTime(value);
                    }}
                  />
                )}
              </View>
            )}

            {/* Sebep */}
            <Input
              label="Sebep (opsiyonel)"
              value={reason}
              onChangeText={setReason}
              placeholder="Yıllık izin, bayram tatili, hastalık..."
              maxLength={200}
            />

            <Button
              title={saving ? 'Kaydediliyor...' : 'İzni Kaydet'}
              onPress={handleSave}
              loading={saving}
              fullWidth
              style={{ marginTop: spacing[2] }}
            />
          </View>
        </BottomSheetScrollView>
      </AppBottomSheet>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing[4], paddingBottom: spacing[10] },
  card: { marginBottom: spacing[2] },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  iconBox: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  cardDates: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  hourlyRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5 },
  hourlyText: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.medium as any },
  cardReason: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4, fontStyle: 'italic' },

  activePill: { backgroundColor: '#10b981', borderRadius: radius.full, paddingHorizontal: 6, paddingVertical: 1 },
  activePillText: { fontSize: 9, fontWeight: fontWeight.bold as any, color: '#fff', letterSpacing: 0.5 },

  // Form
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.medium as any, color: colors.textPrimary, marginBottom: spacing[2] },

  scopeRow: { flexDirection: 'row', gap: spacing[2] },
  scopeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  scopeBtnActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight + '22' },
  scopeBtnText: { fontSize: fontSize.sm, color: colors.textSecondary, fontWeight: fontWeight.medium as any },
  scopeBtnTextActive: { color: colors.primary },

  staffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  staffRowActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight + '15' },
  staffDot: { width: 10, height: 10, borderRadius: 5 },
  staffName: { fontSize: fontSize.sm, color: colors.textPrimary },

  dateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  dateBtnText: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium as any },

  timeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  timeColumn: { flex: 1 },
  timeCaption: { fontSize: fontSize.xs, color: colors.textSecondary, marginBottom: spacing[1] },
  timeBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  timeBtnText: { fontSize: fontSize.md, color: colors.textPrimary, fontWeight: fontWeight.semibold as any },

  pickerBox: {
    marginTop: spacing[2],
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  pickerDoneBtn: {
    backgroundColor: colors.primary,
    paddingVertical: spacing[3],
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pickerDoneText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    color: colors.white,
  },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(TimeOffScreen, {
  any: [PERM.TIMEOFF_VIEW],
  title: 'İzinler & Tatiller',
});

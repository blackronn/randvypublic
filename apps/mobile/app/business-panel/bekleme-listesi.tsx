import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { BottomSheetTextInput, TouchableOpacity as SheetTouchable } from '@gorhom/bottom-sheet';
import {
  Alert,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { getDateFnsLocale } from '@/i18n';
import { api } from '@/services/api';
import { Button, Card, EmptyState, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { getApiError } from '@/utils/api-error';
import { istanbulTime } from '@/utils/date';
import type {
  PanelService,
  PanelStaff,
  WaitlistEntry,
  WaitlistStatus,
} from '@/types/business-panel';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

const STATUS_META: Record<WaitlistStatus, { label: string; color: string }> = {
  WAITING: { label: 'Bekliyor', color: colors.warning },
  OFFERED: { label: 'Teklif edildi', color: '#3b82f6' },
  FULFILLED: { label: 'Karşılandı', color: colors.success },
  CANCELLED: { label: 'İptal', color: colors.error },
  EXPIRED: { label: 'Süresi doldu', color: colors.textTertiary },
};

const STATUS_ORDER: WaitlistStatus[] = ['WAITING', 'OFFERED', 'FULFILLED', 'CANCELLED', 'EXPIRED'];

interface ManualCustomerLite {
  id: string;
  firstName: string;
  lastName?: string | null;
  phone?: string | null;
}

function personLabel(entry: WaitlistEntry): string {
  const person = entry.customer ?? entry.manualCustomer;
  if (person) return `${person.firstName} ${person.lastName ?? ''}`.trim();
  if (entry.guestName) return entry.guestName;
  return entry.guestPhone ?? 'Bilinmeyen müşteri';
}

function personPhone(entry: WaitlistEntry): string | null {
  return entry.customer?.phone ?? entry.manualCustomer?.phone ?? entry.guestPhone ?? null;
}

/** "HH:mm" penceresi. İkisi de boşsa gün boyu geçerlidir. */
function timeWindowLabel(entry: WaitlistEntry): string {
  if (!entry.earliestTime && !entry.latestTime) return 'Gün boyu';
  return `${entry.earliestTime ?? '00:00'} – ${entry.latestTime ?? '23:59'}`;
}

// ─── Ana ekran ───────────────────────────────────────────────────────────────
function BeklemeListesiScreen() {
  const { businessId } = useOwnedBusiness();
  // Listeyi GORMEK `waitlist.view`; kayit acmak ayri anahtar.
  const canManageWaitlist = useMyPermissions().has(PERM.WAITLIST_MANAGE);
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<WaitlistStatus | null>(null);
  const [priorityEntry, setPriorityEntry] = useState<WaitlistEntry | null>(null);

  const formSheetRef = useRef<GorhomBottomSheet>(null);

  const { data: entries, isLoading } = useApiQuery<WaitlistEntry[]>(
    ['waitlist', businessId, statusFilter],
    `/api/businesses/${businessId}/waitlist${statusFilter ? `?status=${statusFilter}` : ''}`,
    { enabled: !!businessId },
  );

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['waitlist', businessId] });
  };

  const handleRemove = (entry: WaitlistEntry) => {
    Alert.alert(
      'Kaydı Kaldır',
      `${personLabel(entry)} bekleme listesinden çıkarılsın mı? Yer açıldığında haber verilmeyecek.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Kaldır',
          style: 'destructive',
          onPress: async () => {
            if (!businessId) return;
            try {
              await api.delete(`/api/businesses/${businessId}/waitlist/${entry.id}`);
              Toast.show({ type: 'success', text1: 'Bekleme kaydı kaldırıldı' });
              refresh();
            } catch (error) {
              Toast.show({ type: 'error', text1: 'Kaldırılamadı', text2: getApiError(error).message });
            }
          },
        },
      ],
    );
  };

  return (
    <View style={s.root}>
      <ScreenHeader
        title="Bekleme Listesi"
        right={
          canManageWaitlist ? (
            <TouchableOpacity
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => formSheetRef.current?.expand()}
            >
              <Feather name="plus" size={22} color={colors.primary} />
            </TouchableOpacity>
          ) : undefined
        }
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterStrip}>
        <FilterChip label="Tümü" active={!statusFilter} onPress={() => setStatusFilter(null)} />
        {STATUS_ORDER.map((st) => (
          <FilterChip
            key={st}
            label={STATUS_META[st].label}
            active={statusFilter === st}
            onPress={() => setStatusFilter(st)}
          />
        ))}
      </ScrollView>

      {isLoading ? (
        <LoadingSpinner fullScreen />
      ) : (
        <FlatList
          data={entries ?? []}
          keyExtractor={(e) => e.id}
          contentContainerStyle={s.list}
          ListHeaderComponent={
            <Text style={s.introText}>
              Randevu iptal edildiğinde veya ertelendiğinde boşalan saat, listedeki uygun ilk
              kişiye otomatik teklif edilir. Önceliği küçük olan önce sıraya girer.
            </Text>
          }
          ListEmptyComponent={
            <EmptyState
              title="Bekleyen kayıt yok"
              description="İstediği saatte yer bulamayan müşterileri buraya ekle; yer açılınca haber verilir."
            />
          }
          renderItem={({ item }) => (
            <EntryCard
              entry={item}
              onPriority={() => setPriorityEntry(item)}
              onRemove={() => handleRemove(item)}
            />
          )}
        />
      )}

      <WaitlistFormSheet ref={formSheetRef} businessId={businessId} onSaved={refresh} />
      <PriorityModal
        businessId={businessId}
        entry={priorityEntry}
        onClose={() => setPriorityEntry(null)}
        onSaved={() => { setPriorityEntry(null); refresh(); }}
      />
    </View>
  );
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.chip, active && s.chipActive]} onPress={onPress}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ─── Kayıt kartı ─────────────────────────────────────────────────────────────
function EntryCard({
  entry, onPriority, onRemove,
}: {
  entry: WaitlistEntry;
  onPriority: () => void;
  onRemove: () => void;
}) {
  const locale = getDateFnsLocale();
  const meta = STATUS_META[entry.status];
  const lastOffer = entry.offers?.[0] ?? null;
  const phone = personPhone(entry);

  return (
    <Card padding="md" style={s.card}>
      <View style={s.cardRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.cardTitle}>{personLabel(entry)}</Text>
          {phone ? <Text style={s.cardMeta}>{phone}</Text> : null}
          <Text style={s.cardService}>{entry.service?.name ?? 'Hizmet'}</Text>
          <Text style={s.cardMeta}>
            {entry.staff ? `${entry.staff.firstName} ${entry.staff.lastName}` : 'Personel fark etmez'}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: spacing[1] }}>
          <View style={[s.badge, { backgroundColor: meta.color + '18' }]}>
            <Text style={[s.badgeText, { color: meta.color }]}>{meta.label}</Text>
          </View>
          <Text style={s.priorityText}>Öncelik {entry.priority}</Text>
        </View>
      </View>

      <View style={s.detailRow}>
        <Feather name="calendar" size={13} color={colors.textTertiary} />
        <Text style={s.detailText}>
          {format(new Date(entry.fromDate), 'd MMM', { locale })} – {format(new Date(entry.toDate), 'd MMM yyyy', { locale })}
        </Text>
        <Feather name="clock" size={13} color={colors.textTertiary} style={{ marginLeft: spacing[2] }} />
        <Text style={s.detailText}>{timeWindowLabel(entry)}</Text>
      </View>

      {entry.note ? <Text style={s.cardNote}>{entry.note}</Text> : null}

      {lastOffer && (
        <View style={s.offerBox}>
          <Feather name="send" size={13} color={colors.primary} />
          <Text style={s.offerText}>
            Son teklif: {format(new Date(lastOffer.startTime), 'd MMM HH:mm', { locale })}
            {' · '}
            {lastOffer.status === 'OFFERED'
              ? `yanıt bekleniyor (${istanbulTime(lastOffer.expiresAt)}'e kadar)`
              : lastOffer.status === 'ACCEPTED'
                ? 'kabul edildi'
                : lastOffer.status === 'DECLINED'
                  ? 'reddedildi'
                  : 'süresi doldu'}
          </Text>
        </View>
      )}

      <View style={s.actionRow}>
        <TouchableOpacity style={s.action} onPress={onPriority}>
          <Feather name="chevrons-up" size={14} color={colors.primary} />
          <Text style={s.actionText}>Önceliği Değiştir</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.action} onPress={onRemove}>
          <Feather name="trash-2" size={14} color={colors.error} />
          <Text style={[s.actionText, { color: colors.error }]}>Kaldır</Text>
        </TouchableOpacity>
      </View>
    </Card>
  );
}

// ─── Kayıt formu ─────────────────────────────────────────────────────────────
interface WaitlistFormSheetProps {
  businessId: string | null;
  onSaved: () => void;
}

const WaitlistFormSheet = forwardRef<GorhomBottomSheet, WaitlistFormSheetProps>(
  function WaitlistFormSheet({ businessId, onSaved }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);
    const locale = getDateFnsLocale();

    const [serviceId, setServiceId] = useState<string | null>(null);
    const [staffId, setStaffId] = useState<string | null>(null);
    const [fromDate, setFromDate] = useState(new Date());
    const [toDate, setToDate] = useState(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    const [useTimeWindow, setUseTimeWindow] = useState(false);
    const [earliest, setEarliest] = useState(() => {
      const d = new Date();
      d.setHours(9, 0, 0, 0);
      return d;
    });
    const [latest, setLatest] = useState(() => {
      const d = new Date();
      d.setHours(18, 0, 0, 0);
      return d;
    });
    const [picker, setPicker] = useState<'from' | 'to' | 'earliest' | 'latest' | null>(null);
    const [customerQuery, setCustomerQuery] = useState('');
    const [pickedCustomer, setPickedCustomer] = useState<ManualCustomerLite | null>(null);
    const [guestName, setGuestName] = useState('');
    const [guestPhone, setGuestPhone] = useState('');
    const [saveToCustomers, setSaveToCustomers] = useState(false);
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);

    const { data: services } = useApiQuery<PanelService[]>(
      ['business-services-manage', businessId],
      `/api/businesses/${businessId}/services/manage`,
      { enabled: !!businessId },
    );
    const { data: staff } = useApiQuery<PanelStaff[]>(
      ['business-staff-manage', businessId],
      `/api/businesses/${businessId}/staff/manage`,
      { enabled: !!businessId },
    );
    const { data: customerResults } = useApiQuery<{ customers: ManualCustomerLite[] }>(
      ['waitlist-customer-search', businessId, customerQuery],
      `/api/businesses/${businessId}/customers?search=${encodeURIComponent(customerQuery.trim())}`,
      { enabled: !!businessId && customerQuery.trim().length > 1 },
    );

    const reset = () => {
      setServiceId(null); setStaffId(null);
      setFromDate(new Date());
      setToDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
      setUseTimeWindow(false);
      setPicker(null);
      setCustomerQuery(''); setPickedCustomer(null);
      setGuestName(''); setGuestPhone(''); setSaveToCustomers(false); setNote('');
    };

    const handleSave = async () => {
      if (!businessId) return;
      if (!serviceId) {
        Toast.show({ type: 'error', text1: 'Bir hizmet seç' });
        return;
      }
      // Sunucu müşteri/telefon yoksa 422 döner; yer açılınca kimseye haber
      // verilemeyeceği için burada da erken uyarıyoruz.
      if (!pickedCustomer && !guestPhone.trim()) {
        Toast.show({
          type: 'error',
          text1: 'Müşteri veya telefon gerekli',
          text2: 'Yer açıldığında haber verebilmek için iletişim bilgisi zorunlu.',
        });
        return;
      }
      // Müşteri defteri kaydı isimsiz olamaz; sunucu da 422 döner.
      if (!pickedCustomer && saveToCustomers && !guestName.trim()) {
        Toast.show({
          type: 'error',
          text1: 'Ad soyad gerekli',
          text2: 'Müşteri defterine eklemek için isim zorunlu.',
        });
        return;
      }
      if (toDate < fromDate) {
        Toast.show({ type: 'error', text1: 'Bitiş tarihi başlangıçtan önce olamaz' });
        return;
      }
      if (useTimeWindow && latest <= earliest) {
        Toast.show({ type: 'error', text1: 'Saat penceresinin bitişi başlangıçtan sonra olmalı' });
        return;
      }

      setSaving(true);
      try {
        const body: Record<string, unknown> = {
          serviceId,
          staffId: staffId ?? null,
          fromDate: fromDate.toISOString(),
          toDate: toDate.toISOString(),
          earliestTime: useTimeWindow ? format(earliest, 'HH:mm') : null,
          latestTime: useTimeWindow ? format(latest, 'HH:mm') : null,
          note: note.trim() || null,
        };
        if (pickedCustomer) {
          body.manualCustomerId = pickedCustomer.id;
        } else {
          body.guestName = guestName.trim() || null;
          body.guestPhone = guestPhone.trim();
          body.saveToCustomers = saveToCustomers;
        }
        await api.post(`/api/businesses/${businessId}/waitlist`, body);
        Toast.show({ type: 'success', text1: 'Bekleme listesine eklendi' });
        sheetRef.current?.close();
        reset();
        onSaved();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'Eklenemedi', text2: getApiError(error).message });
      } finally {
        setSaving(false);
      }
    };

    return (
      <AppBottomSheet
        ref={sheetRef}
        title="Bekleme Kaydı Ekle"
        snapPoints={['92%']}
        dismissKeyboardOnBlankTap
      >
        <Text style={s.fieldLabel}>Hizmet</Text>
        <View style={s.wrapRow}>
          {(services ?? []).map((sv) => (
            <SheetTouchable
              key={sv.id}
              style={[s.pill, serviceId === sv.id && s.pillActive]}
              onPress={() => setServiceId(sv.id)}
            >
              <Text style={[s.pillText, serviceId === sv.id && s.pillTextActive]}>{sv.name}</Text>
            </SheetTouchable>
          ))}
        </View>

        <Text style={s.fieldLabel}>Tercih edilen personel</Text>
        <View style={s.wrapRow}>
          <SheetTouchable
            style={[s.pill, !staffId && s.pillActive]}
            onPress={() => setStaffId(null)}
          >
            <Text style={[s.pillText, !staffId && s.pillTextActive]}>Fark etmez</Text>
          </SheetTouchable>
          {(staff ?? []).map((st) => (
            <SheetTouchable
              key={st.id}
              style={[s.pill, staffId === st.id && s.pillActive]}
              onPress={() => setStaffId(st.id)}
            >
              <Text style={[s.pillText, staffId === st.id && s.pillTextActive]}>
                {st.firstName} {st.lastName}
              </Text>
            </SheetTouchable>
          ))}
        </View>

        <Text style={s.fieldLabel}>Tarih aralığı</Text>
        <View style={s.formRow}>
          <SheetTouchable style={s.dateBtn} onPress={() => setPicker('from')}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(fromDate, 'd MMM yyyy', { locale })}</Text>
          </SheetTouchable>
          <SheetTouchable style={s.dateBtn} onPress={() => setPicker('to')}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(toDate, 'd MMM yyyy', { locale })}</Text>
          </SheetTouchable>
        </View>

        <Text style={s.fieldLabel}>Saat penceresi</Text>
        <View style={s.wrapRow}>
          <SheetTouchable
            style={[s.pill, !useTimeWindow && s.pillActive]}
            onPress={() => setUseTimeWindow(false)}
          >
            <Text style={[s.pillText, !useTimeWindow && s.pillTextActive]}>Gün boyu</Text>
          </SheetTouchable>
          <SheetTouchable
            style={[s.pill, useTimeWindow && s.pillActive]}
            onPress={() => setUseTimeWindow(true)}
          >
            <Text style={[s.pillText, useTimeWindow && s.pillTextActive]}>Belirli saatler</Text>
          </SheetTouchable>
        </View>
        {useTimeWindow && (
          <View style={[s.formRow, { marginTop: spacing[2] }]}>
            <SheetTouchable style={s.dateBtn} onPress={() => setPicker('earliest')}>
              <Feather name="clock" size={14} color={colors.primary} />
              <Text style={s.dateBtnText}>{format(earliest, 'HH:mm')}</Text>
            </SheetTouchable>
            <SheetTouchable style={s.dateBtn} onPress={() => setPicker('latest')}>
              <Feather name="clock" size={14} color={colors.primary} />
              <Text style={s.dateBtnText}>{format(latest, 'HH:mm')}</Text>
            </SheetTouchable>
          </View>
        )}

        {picker && (
          <DateTimeField
            mode={picker === 'from' || picker === 'to' ? 'date' : 'time'}
            value={
              picker === 'from' ? fromDate
                : picker === 'to' ? toDate
                  : picker === 'earliest' ? earliest : latest
            }
            minimumDate={picker === 'to' ? fromDate : undefined}
            onChange={(picked) => {
              if (picker === 'from') {
                setFromDate(picked);
                if (toDate < picked) setToDate(picked);
              } else if (picker === 'to') {
                setToDate(picked);
              } else if (picker === 'earliest') {
                setEarliest(picked);
              } else {
                setLatest(picked);
              }
            }}
            onClose={() => setPicker(null)}
          />
        )}

        <Text style={s.fieldLabel}>Müşteri</Text>
        <Text style={s.hint}>
          Müşteri seçimi veya telefon zorunlu — yer açıldığında haber verebilmek için gerekli.
        </Text>
        {pickedCustomer ? (
          <View style={s.pickedCustomer}>
            <Text style={s.pickedCustomerText}>
              {pickedCustomer.firstName} {pickedCustomer.lastName ?? ''}
              {pickedCustomer.phone ? ` · ${pickedCustomer.phone}` : ''}
            </Text>
            <SheetTouchable onPress={() => setPickedCustomer(null)}>
              <Feather name="x" size={16} color={colors.textTertiary} />
            </SheetTouchable>
          </View>
        ) : (
          <>
            <Input
              placeholder="Kayıtlı müşteri ara (isim veya telefon)"
              value={customerQuery}
              onChangeText={setCustomerQuery}
              inputComponent={BottomSheetTextInput}
            />
            {(customerResults?.customers ?? []).length > 0 && (
              <View style={s.searchResults}>
                {(customerResults?.customers ?? []).slice(0, 5).map((c) => (
                  <SheetTouchable
                    key={c.id}
                    style={s.searchResultRow}
                    onPress={() => { setPickedCustomer(c); setCustomerQuery(''); }}
                  >
                    <Text style={s.searchResultText}>
                      {c.firstName} {c.lastName ?? ''} · {c.phone ?? '—'}
                    </Text>
                  </SheetTouchable>
                ))}
              </View>
            )}
            <Text style={s.hint}>Bulamadın mı? Misafir bilgilerini gir:</Text>
            <Input
              label="Misafir adı (isteğe bağlı)"
              value={guestName}
              onChangeText={setGuestName}
              placeholder="Ad Soyad"
              inputComponent={BottomSheetTextInput}
            />
            <Input
              label="Telefon"
              value={guestPhone}
              onChangeText={setGuestPhone}
              placeholder="+90 5XX XXX XX XX"
              keyboardType="phone-pad"
              inputComponent={BottomSheetTextInput}
            />

            {/* Yalnızca defterden seçim yapılmamışken görünür; zaten kayıtlı
                birini seçtiyse kutucuk anlamsız olurdu. */}
            <View style={s.toggleRow}>
              <View style={{ flex: 1, marginRight: spacing[2] }}>
                <Text style={s.toggleLabel}>Müşteri defterine de ekle</Text>
                <Text style={s.hint}>
                  Aynı telefon defterde varsa yeni kayıt açılmaz, mevcut müşteriye bağlanır.
                </Text>
              </View>
              <Switch
                value={saveToCustomers}
                onValueChange={setSaveToCustomers}
                trackColor={{ false: colors.border, true: colors.primaryLight }}
                thumbColor={saveToCustomers ? colors.primary : colors.outline}
              />
            </View>
          </>
        )}

        <Input
          label="Not (isteğe bağlı)"
          value={note}
          onChangeText={setNote}
          placeholder="Sabah saatlerini tercih ediyor"
          multiline
          inputComponent={BottomSheetTextInput}
        />

        <Button
          title="Listeye Ekle"
          onPress={handleSave}
          loading={saving}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>
    );
  },
);

/** Platformlar arası tarih/saat seçici. iOS'ta satır içi spinner, Android'de sistem penceresi. */
function DateTimeField({
  mode, value, minimumDate, onChange, onClose,
}: {
  mode: 'date' | 'time';
  value: Date;
  minimumDate?: Date;
  onChange: (date: Date) => void;
  onClose: () => void;
}) {
  if (Platform.OS === 'ios') {
    return (
      <View style={s.pickerBox}>
        <DateTimePicker
          value={value}
          mode={mode}
          display="spinner"
          minimumDate={minimumDate}
          onChange={(_, d) => { if (d) onChange(d); }}
          style={{ alignSelf: 'stretch' }}
        />
        <TouchableOpacity style={s.pickerDone} onPress={onClose}>
          <Text style={s.pickerDoneText}>Tamam</Text>
        </TouchableOpacity>
      </View>
    );
  }
  return (
    <DateTimePicker
      value={value}
      mode={mode}
      display="default"
      minimumDate={minimumDate}
      onChange={(_, d) => {
        onClose();
        if (d) onChange(d);
      }}
    />
  );
}

// ─── Öncelik penceresi ───────────────────────────────────────────────────────
// Alert.prompt kullanılmadı: yalnızca iOS'ta çalışıyor, Android'de sessizce
// hiçbir şey olmuyor.
function PriorityModal({
  businessId, entry, onClose, onSaved,
}: {
  businessId: string | null;
  entry: WaitlistEntry | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [value, setValue] = useState('0');
  const [saving, setSaving] = useState(false);

  useEffect(() => { setValue(entry ? String(entry.priority) : '0'); }, [entry]);

  if (!entry) return null;

  const submit = async () => {
    if (!businessId) return;
    const priority = parseInt(value, 10);
    if (Number.isNaN(priority) || priority < -100 || priority > 100) {
      Toast.show({ type: 'error', text1: 'Öncelik -100 ile 100 arasında olmalı' });
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/api/businesses/${businessId}/waitlist/${entry.id}/priority`, { priority });
      Toast.show({ type: 'success', text1: 'Öncelik güncellendi' });
      onSaved();
    } catch (error) {
      Toast.show({ type: 'error', text1: 'Güncellenemedi', text2: getApiError(error).message });
    } finally {
      setSaving(false);
    }
  };

  const step = (delta: number) => {
    const current = parseInt(value, 10);
    const next = Math.max(-100, Math.min(100, (Number.isNaN(current) ? 0 : current) + delta));
    setValue(String(next));
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.modalOverlay}>
        <TouchableOpacity style={s.modalBackdrop} activeOpacity={1} onPress={onClose} />
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>Önceliği Değiştir</Text>
          <Text style={s.hint}>
            {personLabel(entry)} — küçük sayı önce sıraya girer. Eşitlikte kayıt tarihi belirler.
          </Text>
          <View style={s.stepperRow}>
            <TouchableOpacity style={s.stepBtn} onPress={() => step(-1)}>
              <Feather name="minus" size={18} color={colors.primary} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Input
                value={value}
                onChangeText={setValue}
                keyboardType="numbers-and-punctuation"
                style={{ textAlign: 'center' }}
              />
            </View>
            <TouchableOpacity style={s.stepBtn} onPress={() => step(1)}>
              <Feather name="plus" size={18} color={colors.primary} />
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing[3] }}>
            <Button title="Vazgeç" variant="ghost" onPress={onClose} style={{ flex: 1 }} />
            <Button title="Kaydet" onPress={submit} loading={saving} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  filterStrip: { paddingHorizontal: spacing[4], marginTop: spacing[3], maxHeight: 44 },
  chip: { paddingHorizontal: spacing[3], height: 32, justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, marginRight: spacing[2] },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium },
  chipTextActive: { color: colors.white },

  list: { padding: spacing[4], paddingBottom: spacing[10] },
  introText: { fontSize: 11, color: colors.textTertiary, lineHeight: 16, marginBottom: spacing[3] },
  card: { marginBottom: spacing[2] },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  cardTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  cardService: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium, marginTop: spacing[2] },
  cardMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  cardNote: { fontSize: 11, color: colors.textSecondary, marginTop: spacing[2], fontStyle: 'italic' },
  badge: { paddingHorizontal: spacing[2], paddingVertical: 3, borderRadius: radius.full },
  badgeText: { fontSize: 11, fontWeight: fontWeight.semibold },
  priorityText: { fontSize: 11, color: colors.textTertiary },

  detailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[1], marginTop: spacing[3] },
  detailText: { fontSize: fontSize.xs, color: colors.textSecondary },

  offerBox: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginTop: spacing[3], padding: spacing[2], borderRadius: radius.md, backgroundColor: colors.primaryLight + '30' },
  offerText: { flex: 1, fontSize: 11, color: colors.textSecondary },

  actionRow: { flexDirection: 'row', gap: spacing[2], marginTop: spacing[3], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.border + '60' },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], paddingVertical: spacing[1] },
  actionText: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary },

  formRow: { flexDirection: 'row', gap: spacing[3] },
  fieldLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginTop: spacing[4], marginBottom: spacing[2] },
  hint: { fontSize: 11, color: colors.textTertiary, lineHeight: 16 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  pill: { paddingHorizontal: spacing[3], paddingVertical: 9, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  pillActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pillText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium },
  pillTextActive: { color: colors.primary, fontWeight: fontWeight.semibold },

  dateBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], height: 42, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  dateBtnText: { fontSize: fontSize.xs, color: colors.textPrimary, fontWeight: fontWeight.medium },
  pickerBox: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, marginTop: spacing[2], overflow: 'hidden', backgroundColor: colors.surfaceContainerLowest },
  pickerDone: { alignItems: 'center', paddingVertical: spacing[3], borderTopWidth: 1, borderTopColor: colors.border },
  pickerDoneText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primary },

  pickedCustomer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing[3], borderRadius: radius.lg, backgroundColor: colors.primaryLight + '30', borderWidth: 1, borderColor: colors.primary },
  pickedCustomerText: { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primary },
  searchResults: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, marginTop: spacing[1], overflow: 'hidden' },
  searchResultRow: { padding: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.border + '60' },
  searchResultText: { fontSize: fontSize.sm, color: colors.textPrimary },

  toggleRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing[3] },
  toggleLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary },

  modalOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing[5] },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.overlay },
  modalCard: { width: '100%', backgroundColor: colors.white, borderRadius: radius.xl, padding: spacing[5], gap: spacing[3] },
  modalTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  stepBtn: { width: 44, height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainerLowest },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(BeklemeListesiScreen, {
  any: [PERM.WAITLIST_VIEW],
  title: 'Bekleme Listesi',
});

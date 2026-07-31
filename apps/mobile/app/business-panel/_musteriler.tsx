import { useState, useEffect } from 'react';
import {
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { LoadingSpinner } from '@/components/ui';
import { api } from '@/services/api';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  totalAppointments?: number;
  lastAppointmentAt?: string | null;
  totalSpent?: number;
  notes?: string | null;
}

interface CustomersResp {
  total: number;
  customers: Customer[];
}

function initials(c: Customer) {
  return `${c.firstName?.[0] ?? ''}${c.lastName?.[0] ?? ''}`.toUpperCase() || '?';
}

// Renk hash — müşteriye tutarlı avatar rengi
const AVATAR_COLORS = [
  '#6C47FF', '#10b981', '#f59e0b', '#ef4444',
  '#3b82f6', '#ec4899', '#14b8a6', '#f97316',
];
function avatarColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

export default function MusterilerScreen() {
  const insets = useSafeAreaInsets();
  const { businessId } = useOwnedBusiness();
  const qc = useQueryClient();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selected, setSelected] = useState<Customer | null>(null);

  // Aramayı debounce et — her harfte istek atma
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  const { data, isLoading } = useApiQuery<CustomersResp>(
    ['biz-manual-customers', businessId, debouncedQuery],
    `/api/businesses/${businessId}/customers${debouncedQuery.trim() ? `?search=${encodeURIComponent(debouncedQuery.trim())}` : ''}`,
    // keepPreviousData: arama değişince ekranı (ve klavyeyi) söküp spinner GÖSTERME;
    // önceki sonuçları koru, arka planda güncelle. (Klavyenin kapanma bug'ının kök çözümü.)
    { enabled: !!businessId, placeholderData: keepPreviousData },
  );

  const customers = data?.customers ?? [];

  const refresh = () =>
    qc.invalidateQueries({ queryKey: ['biz-manual-customers', businessId] });

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      {/* ── Header ── */}
      <View style={s.header}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Müşteriler</Text>
          {customers.length > 0 && <Text style={s.count}>{customers.length} kişi</Text>}
        </View>
        <TouchableOpacity
          style={s.addBtn}
          activeOpacity={0.8}
          onPress={() => setModalOpen(true)}
        >
          <Feather name="plus" size={18} color={colors.white} />
          <Text style={s.addBtnText}>Yeni</Text>
        </TouchableOpacity>
      </View>

      {/* ── Arama ── */}
      <View style={s.searchBox}>
        <Feather name="search" size={16} color={colors.textTertiary} style={s.searchIcon} />
        <TextInput
          style={s.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="İsim, telefon veya e-posta..."
          placeholderTextColor={colors.textTertiary}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
        />
      </View>

      {/* ── Liste ── */}
      <FlatList
        data={customers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={s.empty}>
            <Feather name="users" size={40} color={colors.textTertiary} />
            <Text style={s.emptyText}>
              {query ? 'Eşleşen müşteri bulunamadı' : 'Henüz müşteri yok'}
            </Text>
            {!query && (
              <TouchableOpacity
                style={s.emptyCta}
                activeOpacity={0.8}
                onPress={() => setModalOpen(true)}
              >
                <Feather name="plus" size={14} color={colors.primary} />
                <Text style={s.emptyCtaText}>İlk müşteriyi ekle</Text>
              </TouchableOpacity>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const color = avatarColor(item.id);
          return (
            <TouchableOpacity activeOpacity={0.75} style={s.card} onPress={() => setSelected(item)}>
              <View style={[s.avatar, { backgroundColor: color + '22' }]}>
                <Text style={[s.avatarText, { color }]}>{initials(item)}</Text>
              </View>

              <View style={s.info}>
                <Text style={s.name}>
                  {item.firstName} {item.lastName ?? ''}
                </Text>
                <Text style={s.sub} numberOfLines={1}>
                  {item.phone ?? item.email ?? '—'}
                </Text>
                {item.lastAppointmentAt && (
                  <Text style={s.last}>
                    Son randevu:{' '}
                    {format(new Date(item.lastAppointmentAt), 'd MMM yyyy', { locale: tr })}
                  </Text>
                )}
              </View>

              <View style={s.right}>
                {item.totalSpent !== undefined && item.totalSpent > 0 && (
                  <Text style={[s.spent, { color }]}>₺{item.totalSpent.toLocaleString('tr-TR')}</Text>
                )}
                <Feather name="chevron-right" size={16} color={colors.textTertiary} style={{ marginTop: 4 }} />
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {/* ── Yeni Müşteri Modal ── */}
      <AddCustomerModal
        visible={modalOpen}
        businessId={businessId}
        onClose={() => setModalOpen(false)}
        onCreated={refresh}
      />

      {/* ── Müşteri Detay Modal ── */}
      <CustomerDetailModal
        customer={selected}
        businessId={businessId}
        onClose={() => setSelected(null)}
        onUpdated={(updated) => {
          setSelected(updated);
          refresh();
        }}
      />
    </View>
  );
}

// ─── Modal Component ────────────────────────────────────────────────────────
interface AddProps {
  visible: boolean;
  businessId: string | null;
  onClose: () => void;
  onCreated: () => void;
}

function AddCustomerModal({ visible, businessId, onClose, onCreated }: AddProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setFirstName(''); setLastName(''); setPhone('');
    setEmail(''); setNotes('');
  };

  const handleSubmit = async () => {
    if (!businessId) return;
    if (!firstName.trim()) {
      Alert.alert('Eksik bilgi', 'Ad zorunludur.');
      return;
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      Alert.alert('Eksik bilgi', 'Geçerli bir telefon numarası zorunludur.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/api/businesses/${businessId}/customers`, {
        firstName: firstName.trim(),
        lastName: lastName.trim() || undefined,
        phone: phone.trim(),
        email: email.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      reset();
      onClose();
      onCreated();
    } catch (e: any) {
      Alert.alert(
        'Hata',
        e?.response?.data?.message ??
          e?.response?.data?.error ??
          'Müşteri eklenirken bir hata oluştu.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={m.overlay}
      >
        <TouchableOpacity style={m.backdrop} activeOpacity={1} onPress={() => { Keyboard.dismiss(); onClose(); }} />
        <View style={m.sheet}>
          <View style={m.handleBar} />
          <View style={m.headerRow}>
            <Text style={m.title}>Yeni Müşteri</Text>
            <TouchableOpacity onPress={onClose} style={m.closeBtn}>
              <Feather name="x" size={20} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Field label="Ad *" value={firstName} onChangeText={setFirstName} placeholder="Adı" autoCapitalize="words" />
            <Field label="Soyad" value={lastName} onChangeText={setLastName} placeholder="Soyadı" autoCapitalize="words" />
            <Field
              label="Telefon *"
              value={phone}
              onChangeText={setPhone}
              placeholder="+90 5XX XXX XX XX"
              keyboardType="phone-pad"
            />
            <Field
              label="E-posta"
              value={email}
              onChangeText={setEmail}
              placeholder="ornek@mail.com"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <Field
              label="Not"
              value={notes}
              onChangeText={setNotes}
              placeholder="Ekstra bilgi (isteğe bağlı)"
              multiline
            />
          </ScrollView>

          <View style={m.actions}>
            <TouchableOpacity style={[m.btn, m.btnGhost]} onPress={onClose} disabled={submitting}>
              <Text style={m.btnGhostText}>İptal</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[m.btn, m.btnPrimary, submitting && { opacity: 0.6 }]}
              onPress={handleSubmit}
              disabled={submitting}
            >
              <Text style={m.btnPrimaryText}>{submitting ? 'Ekleniyor...' : 'Müşteriyi Ekle'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'phone-pad' | 'email-address';
}

function Field({
  label, value, onChangeText, placeholder,
  multiline, autoCapitalize = 'sentences', keyboardType = 'default',
}: FieldProps) {
  return (
    <View style={{ marginBottom: spacing[3] }}>
      <Text style={m.fieldLabel}>{label}</Text>
      <TextInput
        style={[m.fieldInput, multiline && { height: 80, textAlignVertical: 'top' }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        multiline={multiline}
      />
    </View>
  );
}

// ─── Müşteri Detay Modal ─────────────────────────────────────────────────────
function CustomerDetailModal({
  customer,
  businessId,
  onClose,
  onUpdated,
}: {
  customer: Customer | null;
  businessId: string | null;
  onClose: () => void;
  onUpdated: (customer: Customer) => void;
}) {
  const [note, setNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    setNote(customer?.notes ?? '');
  }, [customer?.id, customer?.notes]);

  if (!customer) return null;
  const color = avatarColor(customer.id);
  const cleanPhone = customer.phone?.replace(/[^\d+]/g, '') ?? '';
  const call = () => {
    if (!cleanPhone) {
      Alert.alert('Telefon yok', 'Bu müşterinin kayıtlı telefon numarası yok.');
      return;
    }
    void Linking.openURL(`tel:${cleanPhone}`);
  };
  const sms = () => {
    if (cleanPhone) void Linking.openURL(`sms:${cleanPhone}`);
  };
  const saveNote = async () => {
    if (!businessId) return;
    setSavingNote(true);
    try {
      await api.patch(`/api/businesses/${businessId}/customers/${customer.id}`, {
        notes: note.trim(),
      });
      onUpdated({ ...customer, notes: note.trim() || null });
      Alert.alert('Kaydedildi', 'Müşteri notu güncellendi.');
    } catch (error: any) {
      Alert.alert('Hata', error?.response?.data?.message ?? 'Müşteri notu kaydedilemedi.');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <Modal visible={!!customer} transparent animationType="slide" onRequestClose={onClose}>
      <View style={m.overlay}>
        <TouchableOpacity style={m.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={m.sheet}>
          <View style={m.handleBar} />
          <View style={d.head}>
            <View style={[s.avatar, { width: 58, height: 58, borderRadius: 29, backgroundColor: color + '22' }]}>
              <Text style={[s.avatarText, { color, fontSize: 22 }]}>{initials(customer)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={d.name}>{customer.firstName} {customer.lastName ?? ''}</Text>
              {(customer.totalSpent ?? 0) > 0 ? (
                <Text style={d.metaSmall}>₺{(customer.totalSpent ?? 0).toLocaleString('tr-TR')} toplam harcama</Text>
              ) : null}
            </View>
            <TouchableOpacity onPress={onClose} style={m.closeBtn}>
              <Feather name="x" size={20} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>

          {/* Telefon — tıkla → ara */}
          {customer.phone ? (
            <TouchableOpacity style={d.row} activeOpacity={0.7} onPress={call}>
              <View style={[d.rowIcon, { backgroundColor: colors.primary + '15' }]}>
                <Feather name="phone" size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={d.rowLabel}>Telefon</Text>
                <Text style={d.rowValue}>{customer.phone}</Text>
              </View>
              <Feather name="phone-call" size={18} color={colors.primary} />
            </TouchableOpacity>
          ) : (
            <View style={d.row}>
              <View style={[d.rowIcon, { backgroundColor: colors.border + '40' }]}>
                <Feather name="phone-off" size={18} color={colors.textTertiary} />
              </View>
              <Text style={[d.rowValue, { color: colors.textTertiary }]}>Telefon kayıtlı değil</Text>
            </View>
          )}

          {/* E-posta */}
          {customer.email ? (
            <TouchableOpacity
              style={d.row}
              activeOpacity={0.7}
              onPress={() => void Linking.openURL(`mailto:${customer.email}`)}
            >
              <View style={[d.rowIcon, { backgroundColor: colors.secondary + '15' }]}>
                <Feather name="mail" size={18} color={colors.secondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={d.rowLabel}>E-posta</Text>
                <Text style={d.rowValue}>{customer.email}</Text>
              </View>
            </TouchableOpacity>
          ) : null}

          {/* Son randevu */}
          {customer.lastAppointmentAt ? (
            <View style={d.row}>
              <View style={[d.rowIcon, { backgroundColor: colors.border + '40' }]}>
                <Feather name="clock" size={18} color={colors.textSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={d.rowLabel}>Son randevu</Text>
                <Text style={d.rowValue}>
                  {format(new Date(customer.lastAppointmentAt), 'd MMMM yyyy', { locale: tr })}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={d.noteSection}>
            <View style={d.noteTitleRow}>
              <Feather name="file-text" size={16} color={colors.primary} />
              <Text style={d.noteTitle}>İşletme Notu</Text>
            </View>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Bu müşteriye özel not ekle..."
              placeholderTextColor={colors.textTertiary}
              multiline
              maxLength={1000}
              style={d.noteInput}
              textAlignVertical="top"
            />
            <View style={d.noteFooter}>
              <Text style={d.noteCount}>{note.length}/1000</Text>
              <TouchableOpacity
                style={[d.noteSave, savingNote && { opacity: 0.55 }]}
                onPress={() => void saveNote()}
                disabled={savingNote || note.trim() === (customer.notes ?? '').trim()}
              >
                <Text style={d.noteSaveText}>{savingNote ? 'Kaydediliyor...' : 'Notu Kaydet'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Aksiyonlar */}
          <View style={m.actions}>
            <TouchableOpacity
              style={[m.btn, m.btnGhost, d.btnRow, !cleanPhone && { opacity: 0.5 }]}
              onPress={sms}
              disabled={!cleanPhone}
            >
              <Feather name="message-circle" size={16} color={colors.textSecondary} />
              <Text style={m.btnGhostText}>SMS</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[m.btn, m.btnPrimary, d.btnRow, !cleanPhone && { opacity: 0.5 }]}
              onPress={call}
              disabled={!cleanPhone}
            >
              <Feather name="phone" size={16} color={colors.white} />
              <Text style={m.btnPrimaryText}>Ara</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────────
const d = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginBottom: spacing[3] },
  name: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  metaSmall: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 3 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingVertical: spacing[3], borderTopWidth: 1, borderTopColor: colors.border + '30',
  },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: fontSize.xs, color: colors.textTertiary },
  rowValue: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium, marginTop: 1 },
  btnRow: { flexDirection: 'row', gap: 6 },
  noteSection: {
    borderTopWidth: 1,
    borderTopColor: colors.border + '30',
    paddingTop: spacing[3],
  },
  noteTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: spacing[2] },
  noteTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  noteInput: {
    minHeight: 88,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    padding: spacing[3],
    fontSize: fontSize.sm,
    color: colors.textPrimary,
  },
  noteFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing[2] },
  noteCount: { fontSize: fontSize.xs, color: colors.textTertiary },
  noteSave: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: spacing[3], paddingVertical: 9 },
  noteSaveText: { color: colors.white, fontSize: fontSize.xs, fontWeight: fontWeight.semibold },
});

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[2],
  },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.textPrimary },
  count: { fontSize: fontSize.sm, color: colors.textTertiary, marginTop: 2 },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing[3], paddingVertical: 8,
    borderRadius: radius.full,
  },
  addBtnText: { color: colors.white, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },

  searchBox: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.white, borderRadius: radius.lg,
    marginHorizontal: spacing[4], marginBottom: spacing[3],
    paddingHorizontal: spacing[3], height: 44,
    borderWidth: 1, borderColor: colors.border + '60',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  searchIcon: { marginRight: spacing[2] },
  searchInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, paddingVertical: 0 },
  list: { paddingHorizontal: spacing[4], paddingBottom: 100 },

  card: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.white, borderRadius: radius.lg,
    padding: spacing[3], marginBottom: spacing[2], gap: spacing[3],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  avatar: {
    width: 46, height: 46, borderRadius: 23,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 15, fontWeight: fontWeight.bold },
  info: { flex: 1 },
  name: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  sub: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  last: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  right: { alignItems: 'flex-end' },
  apptCount: { fontSize: 11, color: colors.textTertiary },
  spent: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, marginTop: 2 },

  empty: {
    alignItems: 'center', justifyContent: 'center',
    paddingTop: 80, gap: spacing[3],
  },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
  emptyCta: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: spacing[4], paddingVertical: spacing[2],
    borderRadius: radius.full,
    backgroundColor: colors.primary + '12',
    marginTop: spacing[2],
  },
  emptyCtaText: { color: colors.primary, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
});

const m = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: spacing[5], paddingBottom: spacing[8],
    maxHeight: '90%',
  },
  handleBar: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: colors.border + '88',
    alignSelf: 'center', marginBottom: spacing[4],
  },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: spacing[4],
  },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  closeBtn: { padding: spacing[1] },

  fieldLabel: { fontSize: fontSize.xs, fontWeight: fontWeight.medium, color: colors.textSecondary, marginBottom: 6 },
  fieldInput: {
    backgroundColor: colors.background,
    borderRadius: radius.lg, paddingHorizontal: spacing[3], paddingVertical: 12,
    fontSize: fontSize.sm, color: colors.textPrimary,
    borderWidth: 1, borderColor: colors.border + '50',
  },

  actions: { flexDirection: 'row', gap: spacing[3], marginTop: spacing[3] },
  btn: { flex: 1, paddingVertical: 14, borderRadius: radius.lg, alignItems: 'center' },
  btnGhost: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border + '60' },
  btnGhostText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textSecondary },
  btnPrimary: { backgroundColor: colors.primary },
  btnPrimaryText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.white },
});

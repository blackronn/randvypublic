/**
 * Borç Takibi
 *
 * Borcu olan müşteriler ve tahsilat. Tahsilat checkout_payments'a yazıldığı
 * için Kasa Raporu'na tahsil edildiği tarihte yansır ve satış geliriyle
 * mükerrer sayılmaz.
 */
import { useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { BottomSheetScrollView, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { Button, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from '@/constants/payment';

interface Debtor {
  key: string;
  manualCustomerId: string | null;
  customerId: string | null;
  name: string;
  phone: string | null;
  debt: number;
  lastActivityAt: string;
  checkoutCount: number;
}

interface DebtCheckout {
  id: string;
  total: number;
  paidAmount: number;
  dueAmount: number;
  checkedOutAt: string;
  /** Adisyon notu — borca dair serbest açıklama, sonradan düzenlenebilir. */
  notes: string | null;
  items: Array<{ id: string; nameSnapshot: string; quantity: number; total: number }>;
  payments: Array<{ id: string; amount: number; method: PaymentMethod; paidAt: string; note: string | null }>;
}

function money(kurus: number): string {
  return `₺${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}`;
}

export default function BorcTakibiScreen() {
  const qc = useQueryClient();
  const { businessId } = useOwnedBusiness();
  const sheetRef = useRef<GorhomBottomSheet>(null);

  const [selected, setSelected] = useState<Debtor | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  /** Notu duzenlenen adisyon ve taslak metni. */
  const [noteEditId, setNoteEditId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);

  const { data, isLoading, error, refetch, isRefetching } = useApiQuery<{
    debtors: Debtor[];
    totalDebt: number;
  }>(
    ['biz-debts', businessId],
    `/api/businesses/${businessId}/debts`,
    { enabled: !!businessId },
  );

  const detailQuery = selected
    ? `/api/businesses/${businessId}/debts/detail?${
        selected.manualCustomerId
          ? `manualCustomerId=${selected.manualCustomerId}`
          : selected.customerId
            ? `customerId=${selected.customerId}`
            : `checkoutId=${selected.key.replace('c:', '')}`
      }`
    : '';

  const { data: detail } = useApiQuery<{ checkouts: DebtCheckout[]; totalDebt: number }>(
    ['biz-debt-detail', businessId, selected?.key],
    detailQuery,
    { enabled: !!businessId && !!selected },
  );

  const openDebtor = (debtor: Debtor) => {
    setSelected(debtor);
    setAmount(String(debtor.debt / 100));
    setMethod('CASH');
    setNote('');
    sheetRef.current?.expand();
  };

  const collect = async () => {
    if (!businessId || !selected) return;
    const kurus = Math.round(parseFloat(amount.replace(',', '.')) * 100);
    if (!Number.isFinite(kurus) || kurus <= 0) {
      Toast.show({ type: 'error', text1: 'Geçerli bir tutar girin' });
      return;
    }
    if (kurus > selected.debt) {
      Toast.show({ type: 'error', text1: 'Tahsilat borçtan fazla olamaz' });
      return;
    }

    setSaving(true);
    try {
      await api.post(`/api/businesses/${businessId}/debts/collect`, {
        amount: kurus,
        method,
        note: note.trim() || undefined,
        ...(selected.manualCustomerId
          ? { manualCustomerId: selected.manualCustomerId }
          : selected.customerId
            ? { customerId: selected.customerId }
            : { checkoutId: selected.key.replace('c:', '') }),
      });
      Toast.show({ type: 'success', text1: 'Tahsilat kaydedildi' });
      sheetRef.current?.close();
      setSelected(null);
      void qc.invalidateQueries({ queryKey: ['biz-debts', businessId] });
      void qc.invalidateQueries({ queryKey: ['biz-cash-report', businessId] });
      void qc.invalidateQueries({ queryKey: ['biz-checkouts', businessId] });
    } catch (e: any) {
      Toast.show({
        type: 'error',
        text1: 'Tahsilat kaydedilemedi',
        text2: e?.response?.data?.message ?? 'Lütfen tekrar deneyin.',
      });
    } finally {
      setSaving(false);
    }
  };

  const cancelPayment = (paymentId: string) => {
    Alert.alert('Tahsilatı iptal et', 'Bu tahsilat iptal edilsin mi?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'İptal Et',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/api/businesses/${businessId}/debts/payments/${paymentId}`);
            Toast.show({ type: 'success', text1: 'Tahsilat iptal edildi' });
            void qc.invalidateQueries({ queryKey: ['biz-debts', businessId] });
            void qc.invalidateQueries({ queryKey: ['biz-debt-detail', businessId] });
            void qc.invalidateQueries({ queryKey: ['biz-cash-report', businessId] });
          } catch (e: any) {
            Toast.show({
              type: 'error',
              text1: 'İptal edilemedi',
              text2: e?.response?.data?.message,
            });
          }
        },
      },
    ]);
  };

  /**
   * Adisyon notunu kaydeder. Not adisyonun kendi `notes` alanında tutulur;
   * tutarlar değişmediği için borç ve kasa raporu etkilenmez.
   */
  const saveNote = async (checkoutId: string) => {
    setNoteSaving(true);
    try {
      await api.patch(`/api/businesses/${businessId}/checkouts/${checkoutId}`, {
        notes: noteDraft.trim() || null,
      });
      setNoteEditId(null);
      setNoteDraft('');
      Toast.show({ type: 'success', text1: 'Not kaydedildi' });
      void qc.invalidateQueries({ queryKey: ['biz-debt-detail', businessId] });
    } catch (e: any) {
      Toast.show({
        type: 'error',
        text1: 'Not kaydedilemedi',
        text2: e?.response?.data?.message ?? 'Lütfen tekrar deneyin.',
      });
    } finally {
      setNoteSaving(false);
    }
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  const debtors = data?.debtors ?? [];

  return (
    <View style={s.container}>
      <ScreenHeader title="Borç Takibi" />

      <View style={s.totalCard}>
        <Text style={s.totalLabel}>Toplam alacak</Text>
        <Text style={s.totalValue}>{money(data?.totalDebt ?? 0)}</Text>
        <Text style={s.totalHint}>{debtors.length} müşteri</Text>
      </View>

      <FlatList
        data={debtors}
        keyExtractor={(item) => item.key}
        contentContainerStyle={s.list}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        ListEmptyComponent={
          error ? (
            <View style={s.empty}>
              <Feather name="alert-circle" size={36} color={colors.error} />
              <Text style={s.emptyText}>Borç listesi yüklenemedi</Text>
              <TouchableOpacity onPress={() => void refetch()}>
                <Text style={s.emptyAction}>Tekrar dene</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={s.empty}>
              <Feather name="check-circle" size={36} color={colors.primary} />
              <Text style={s.emptyText}>Borcu olan müşteri yok</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <TouchableOpacity style={s.card} activeOpacity={0.75} onPress={() => openDebtor(item)}>
            <View style={{ flex: 1 }}>
              <Text style={s.cardName}>{item.name}</Text>
              {item.phone ? <Text style={s.cardMeta}>{item.phone}</Text> : null}
              <Text style={s.cardMeta}>
                Son işlem: {format(new Date(item.lastActivityAt), 'd MMM yyyy', { locale: tr })}
                {item.checkoutCount > 1 ? ` · ${item.checkoutCount} adisyon` : ''}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={s.cardDebt}>{money(item.debt)}</Text>
              <Feather name="chevron-right" size={16} color={colors.textTertiary} />
            </View>
          </TouchableOpacity>
        )}
      />

      <AppBottomSheet
        ref={sheetRef}
        title={selected?.name ?? 'Tahsilat'}
        snapPoints={['88%']}
        dismissKeyboardOnBlankTap
      >
        <BottomSheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.form}>
          <View style={s.dueBox}>
            <Text style={s.dueLabel}>Kalan borç</Text>
            <Text style={s.dueValue}>{money(selected?.debt ?? 0)}</Text>
          </View>

          <Text style={s.label}>Tahsil edilen tutar (₺)</Text>
          <BottomSheetTextInput
            style={s.input}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={colors.textTertiary}
          />

          <Text style={s.label}>Ödeme yöntemi</Text>
          <View style={s.chipRow}>
            {PAYMENT_METHODS.map((item) => (
              <TouchableOpacity
                key={item}
                style={[s.chip, method === item && s.chipActive]}
                onPress={() => setMethod(item)}
              >
                <Text style={[s.chipText, method === item && s.chipTextActive]}>
                  {PAYMENT_METHOD_LABEL[item]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={s.label}>Açıklama</Text>
          <BottomSheetTextInput
            style={s.input}
            value={note}
            onChangeText={setNote}
            placeholder="İsteğe bağlı"
            placeholderTextColor={colors.textTertiary}
          />

          <Button
            title={saving ? 'Kaydediliyor…' : 'Tahsilatı Kaydet'}
            onPress={() => void collect()}
            loading={saving}
            disabled={saving}
            fullWidth
            style={{ marginTop: spacing[3] }}
          />

          <Text style={s.sectionTitle}>Borcu oluşturan adisyonlar</Text>
          {(detail?.checkouts ?? []).map((checkout) => (
            <View key={checkout.id} style={s.detailCard}>
              <View style={s.detailHead}>
                <Text style={s.detailDate}>
                  {format(new Date(checkout.checkedOutAt), 'd MMM yyyy HH:mm', { locale: tr })}
                </Text>
                <Text style={s.detailDue}>{money(checkout.dueAmount)}</Text>
              </View>
              {checkout.items.map((item) => (
                <Text key={item.id} style={s.detailItem}>
                  {item.nameSnapshot} × {item.quantity} — {money(item.total)}
                </Text>
              ))}
              <Text style={s.detailMeta}>
                Toplam {money(checkout.total)} · Tahsil edilen {money(checkout.paidAmount)}
              </Text>
              {checkout.payments.map((payment) => (
                <View key={payment.id} style={s.paymentRow}>
                  <Text style={s.paymentText}>
                    {format(new Date(payment.paidAt), 'd MMM', { locale: tr })} ·{' '}
                    {PAYMENT_METHOD_LABEL[payment.method]} · {money(payment.amount)}
                  </Text>
                  <TouchableOpacity onPress={() => cancelPayment(payment.id)} hitSlop={8}>
                    <Feather name="x-circle" size={14} color={colors.error} />
                  </TouchableOpacity>
                </View>
              ))}

              {/* Adisyon notu — borca dair açıklama sonradan eklenebilir/düzenlenebilir. */}
              {noteEditId === checkout.id ? (
                <View style={s.noteEditWrap}>
                  <BottomSheetTextInput
                    style={s.noteInput}
                    value={noteDraft}
                    onChangeText={setNoteDraft}
                    placeholder="Borç notu"
                    placeholderTextColor={colors.textTertiary}
                    multiline
                  />
                  <View style={s.noteActions}>
                    <TouchableOpacity
                      onPress={() => { setNoteEditId(null); setNoteDraft(''); }}
                      hitSlop={8}
                    >
                      <Text style={s.noteCancel}>Vazgeç</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => void saveNote(checkout.id)}
                      disabled={noteSaving}
                      hitSlop={8}
                    >
                      <Text style={s.noteSave}>{noteSaving ? 'Kaydediliyor…' : 'Kaydet'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <TouchableOpacity
                  style={s.noteRow}
                  onPress={() => {
                    setNoteEditId(checkout.id);
                    setNoteDraft(checkout.notes ?? '');
                  }}
                  activeOpacity={0.7}
                >
                  <Feather
                    name={checkout.notes ? 'edit-2' : 'plus-circle'}
                    size={13}
                    color={colors.primary}
                  />
                  <Text
                    style={[s.noteText, !checkout.notes && s.notePlaceholder]}
                    numberOfLines={3}
                  >
                    {checkout.notes || 'Not ekle'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </BottomSheetScrollView>
      </AppBottomSheet>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  totalCard: {
    margin: spacing[4], padding: spacing[4], borderRadius: radius.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  totalLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  totalValue: { fontSize: 28, fontWeight: fontWeight.bold as any, color: colors.warning, marginTop: 4 },
  totalHint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  list: { paddingHorizontal: spacing[4], paddingBottom: spacing[10] },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    padding: spacing[3], marginBottom: spacing[2], borderRadius: radius.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  cardName: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  cardMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  cardDebt: { fontSize: fontSize.md, fontWeight: fontWeight.bold as any, color: colors.warning },
  empty: { alignItems: 'center', gap: spacing[2], paddingVertical: spacing[10] },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
  emptyAction: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any },
  form: { paddingBottom: spacing[10] },
  dueBox: {
    padding: spacing[3], borderRadius: radius.md,
    backgroundColor: colors.warning + '15', marginBottom: spacing[2],
  },
  dueLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  dueValue: { fontSize: fontSize.lg, fontWeight: fontWeight.bold as any, color: colors.warning },
  label: {
    fontSize: fontSize.sm, fontWeight: fontWeight.medium as any,
    color: colors.textPrimary, marginTop: spacing[3], marginBottom: spacing[2],
  },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing[3], paddingVertical: 10,
    fontSize: fontSize.sm, color: colors.textPrimary,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  chip: {
    paddingHorizontal: spacing[3], paddingVertical: 7, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight + '30' },
  chipText: { fontSize: fontSize.xs, color: colors.textSecondary },
  chipTextActive: { color: colors.primary, fontWeight: fontWeight.semibold as any },
  sectionTitle: {
    fontSize: fontSize.sm, fontWeight: fontWeight.bold as any,
    color: colors.textPrimary, marginTop: spacing[5], marginBottom: spacing[2],
  },
  detailCard: {
    padding: spacing[3], borderRadius: radius.md, marginBottom: spacing[2],
    backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.border,
  },
  detailHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  detailDate: { fontSize: fontSize.xs, color: colors.textSecondary },
  detailDue: { fontSize: fontSize.sm, fontWeight: fontWeight.bold as any, color: colors.warning },
  detailItem: { fontSize: fontSize.xs, color: colors.textPrimary },
  detailMeta: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4 },
  paymentRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 4, paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  paymentText: { fontSize: fontSize.xs, color: colors.textSecondary },
  // Adisyon notu
  noteRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    marginTop: 6, paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  noteText: { flex: 1, fontSize: fontSize.xs, color: colors.textPrimary },
  notePlaceholder: { color: colors.primary },
  noteEditWrap: {
    marginTop: 6, paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  noteInput: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing[3], paddingVertical: spacing[2],
    fontSize: fontSize.sm, color: colors.textPrimary, minHeight: 60,
    textAlignVertical: 'top', backgroundColor: colors.white,
  },
  noteActions: {
    flexDirection: 'row', justifyContent: 'flex-end', gap: spacing[4], marginTop: spacing[2],
  },
  noteCancel: { fontSize: fontSize.sm, color: colors.textSecondary },
  noteSave: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold },
});

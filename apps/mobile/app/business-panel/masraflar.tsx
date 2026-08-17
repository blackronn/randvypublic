/**
 * Raporlar > Masraflar
 *
 * Tarih araligina gore masraf listesi, toplam ve ekleme/duzenleme/iptal.
 * Kategoriler sistem varsayilanlari + isletmeye ozel olanlardan olusur;
 * isletme ayni ekrandan kendi kategorisini olusturabilir.
 */
import { useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Keyboard,
  Modal,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { BottomSheetScrollView, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker from '@react-native-community/datetimepicker';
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
import { resolveImageUrl } from '@/utils/resolve-url';
import {
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  type PaymentMethod,
} from '@/constants/payment';
import { DateRangeFilter, initialRange, type DateRangeValue } from '@/components/DateRangeFilter';
import { fromIso, iso } from '@/utils/date-presets';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

interface ExpenseCategory {
  id: string;
  name: string;
  isCustom: boolean;
}

interface Expense {
  id: string;
  description: string;
  amount: number;
  expenseDate: string;
  paymentMethod: PaymentMethod;
  notes?: string | null;
  receiptUrl?: string | null;
  isCancelled: boolean;
  category?: { id: string; name: string } | null;
  staff?: { id: string; firstName: string; lastName: string } | null;
}

/** Kuruş → görünen tutar. */
function money(kurus: number): string {
  return `₺${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}`;
}

function MasraflarScreen() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { businessId } = useOwnedBusiness();
  // Masrafi GORMEK, EKLEMEK ve IPTAL ETMEK uc ayri anahtar.
  const perm = useMyPermissions();
  const canManageExpense = perm.has(PERM.EXPENSES_MANAGE);
  const canCancelExpense = perm.has(PERM.EXPENSES_CANCEL);
  const canManageCategories = perm.has(PERM.EXPENSES_CATEGORIES_MANAGE);
  const sheetRef = useRef<GorhomBottomSheet>(null);

  const [range, setRange] = useState<DateRangeValue>(() => initialRange('thisMonth'));
  /** Tam ekran gosterilen fis/fatura gorseli. */
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  const [editing, setEditing] = useState<Expense | null>(null);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const { data, isLoading, error, refetch, isRefetching } = useApiQuery<{
    expenses: Expense[];
    total: number;
  }>(
    ['biz-expenses', businessId, range.from, range.to],
    `/api/businesses/${businessId}/expenses?from=${range.from}&to=${range.to}`,
    { enabled: !!businessId },
  );

  const { data: categoryData, refetch: refetchCategories } = useApiQuery<{
    categories: ExpenseCategory[];
  }>(
    ['biz-expense-categories', businessId],
    `/api/businesses/${businessId}/expenses/categories`,
    { enabled: !!businessId },
  );

  const { data: staffData } = useApiQuery<Array<{ id: string; firstName: string; lastName: string }>>(
    ['biz-staff-simple', businessId],
    `/api/businesses/${businessId}/staff`,
    { enabled: !!businessId },
  );

  const expenses = data?.expenses ?? [];
  const categories = categoryData?.categories ?? [];

  const openCreate = () => {
    setEditing(null);
    setShowDatePicker(false);
    setDescription('');
    setAmount('');
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setPaymentMethod('CASH');
    setCategoryId(null);
    setStaffId(null);
    setNotes('');
    setReceiptUrl(null);
    setNewCategory('');
    sheetRef.current?.expand();
  };

  const openEdit = (expense: Expense) => {
    setEditing(expense);
    setShowDatePicker(false);
    setDescription(expense.description);
    setAmount(String(expense.amount / 100));
    setExpenseDate(expense.expenseDate.slice(0, 10));
    setPaymentMethod(expense.paymentMethod);
    setCategoryId(expense.category?.id ?? null);
    setStaffId(expense.staff?.id ?? null);
    setNotes(expense.notes ?? '');
    setReceiptUrl(expense.receiptUrl ?? null);
    setNewCategory('');
    sheetRef.current?.expand();
  };

  const uploadReceipt = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Toast.show({ type: 'error', text1: 'Galeri izni gerekli' });
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (picked.canceled || !picked.assets?.[0]) return;

    const asset = picked.assets[0];
    setUploading(true);
    try {
      const form = new FormData();
      form.append('image', {
        uri: asset.uri,
        name: asset.fileName ?? 'fis.jpg',
        type: asset.mimeType ?? 'image/jpeg',
      } as any);
      const res = await api.post<{ data: { url: string } }>(
        '/api/upload/image?type=expense',
        form,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      if (res.data?.data?.url) setReceiptUrl(res.data.data.url);
    } catch {
      Toast.show({ type: 'error', text1: 'Belge yüklenemedi' });
    } finally {
      setUploading(false);
    }
  };

  const createCategory = async () => {
    const name = newCategory.trim();
    if (!businessId || name.length < 2) return;
    try {
      const res = await api.post<{ data: { category: ExpenseCategory } }>(
        `/api/businesses/${businessId}/expenses/categories`,
        { name },
      );
      const created = res.data?.data?.category;
      setNewCategory('');
      await refetchCategories();
      if (created) setCategoryId(created.id);
      Toast.show({ type: 'success', text1: 'Kategori eklendi' });
    } catch (e: any) {
      Toast.show({
        type: 'error',
        text1: 'Kategori eklenemedi',
        text2: e?.response?.data?.message,
      });
    }
  };

  const save = async () => {
    if (!businessId) return;
    const amountKurus = Math.round(parseFloat(amount.replace(',', '.')) * 100);
    if (!description.trim()) {
      Toast.show({ type: 'error', text1: 'Açıklama zorunlu' });
      return;
    }
    if (!Number.isFinite(amountKurus) || amountKurus <= 0) {
      Toast.show({ type: 'error', text1: 'Geçerli bir tutar girin' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        description: description.trim(),
        amount: amountKurus,
        expenseDate,
        paymentMethod,
        categoryId: categoryId ?? undefined,
        staffId: staffId ?? undefined,
        notes: notes.trim() || undefined,
        receiptUrl: receiptUrl ?? undefined,
      };
      if (editing) {
        await api.patch(`/api/businesses/${businessId}/expenses/${editing.id}`, payload);
        Toast.show({ type: 'success', text1: 'Masraf güncellendi' });
      } else {
        await api.post(`/api/businesses/${businessId}/expenses`, payload);
        Toast.show({ type: 'success', text1: 'Masraf eklendi' });
      }
      sheetRef.current?.close();
      void qc.invalidateQueries({ queryKey: ['biz-expenses', businessId] });
      void qc.invalidateQueries({ queryKey: ['biz-cash-report', businessId] });
    } catch (e: any) {
      Toast.show({
        type: 'error',
        text1: 'Kaydedilemedi',
        text2: e?.response?.data?.message ?? 'Lütfen tekrar deneyin.',
      });
    } finally {
      setSaving(false);
    }
  };

  const cancelExpense = (expense: Expense) => {
    Alert.alert('Masrafı iptal et', `"${expense.description}" iptal edilsin mi?`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'İptal Et',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/api/businesses/${businessId}/expenses/${expense.id}`);
            Toast.show({ type: 'success', text1: 'Masraf iptal edildi' });
            void qc.invalidateQueries({ queryKey: ['biz-expenses', businessId] });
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

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={s.container}>
      <ScreenHeader title="Masraflar" />

      <DateRangeFilter value={range} onChange={setRange} />

      <View style={s.totalCard}>
        <Text style={s.totalLabel}>Toplam masraf</Text>
        <Text style={s.totalValue}>{money(data?.total ?? 0)}</Text>
      </View>

      <FlatList
        data={expenses}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.list}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        ListEmptyComponent={
          error ? (
            <View style={s.empty}>
              <Feather name="alert-circle" size={36} color={colors.error} />
              <Text style={s.emptyText}>Masraflar yüklenemedi</Text>
              <TouchableOpacity onPress={() => void refetch()}>
                <Text style={s.emptyAction}>Tekrar dene</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={s.empty}>
              <Feather name="file-text" size={36} color={colors.textTertiary} />
              <Text style={s.emptyText}>Bu tarih aralığında masraf yok</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[s.card, item.isCancelled && s.cardCancelled]}
            activeOpacity={0.75}
            onPress={() => !item.isCancelled && openEdit(item)}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle} numberOfLines={1}>{item.description}</Text>
              <Text style={s.cardMeta}>
                {item.category?.name ?? 'Kategorisiz'} ·{' '}
                {format(new Date(item.expenseDate), 'd MMM yyyy', { locale: tr })} ·{' '}
                {PAYMENT_METHOD_LABEL[item.paymentMethod]}
              </Text>
              {item.staff && (
                <Text style={s.cardMeta}>{item.staff.firstName} {item.staff.lastName}</Text>
              )}
              {item.isCancelled && <Text style={s.cancelledTag}>İPTAL EDİLDİ</Text>}

              {/* Web'deki "Fiş / faturayı gör" bağlantısının karşılığı. Ek her
                  zaman görsel; dokununca tam ekran önizleme açılır. */}
              {item.receiptUrl ? (
                <TouchableOpacity
                  onPress={() => setReceiptPreview(resolveImageUrl(item.receiptUrl!))}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Text style={s.receiptLink}>Fiş / faturayı gör</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 6 }}>
              <Text style={s.cardAmount}>{money(item.amount)}</Text>
              {canCancelExpense && !item.isCancelled && (
                <TouchableOpacity onPress={() => cancelExpense(item)} hitSlop={8}>
                  <Feather name="trash-2" size={15} color={colors.error} />
                </TouchableOpacity>
              )}
            </View>
          </TouchableOpacity>
        )}
      />

      {canManageExpense && (
        <TouchableOpacity
          style={[s.fab, { bottom: Math.max(insets.bottom, 16) + 8 }]}
          onPress={openCreate}
          activeOpacity={0.85}
        >
          <Feather name="plus" size={24} color={colors.white} />
        </TouchableOpacity>
      )}

      {/* Fiş / fatura önizlemesi — tam ekran, boşluğa dokununca kapanır. */}
      <Modal
        visible={receiptPreview !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReceiptPreview(null)}
      >
        <TouchableOpacity
          style={s.previewBackdrop}
          activeOpacity={1}
          onPress={() => setReceiptPreview(null)}
        >
          <TouchableOpacity
            style={[s.previewClose, { top: insets.top + 12 }]}
            onPress={() => setReceiptPreview(null)}
            hitSlop={10}
            accessibilityLabel="Kapat"
          >
            <Feather name="x" size={22} color={colors.white} />
          </TouchableOpacity>
          {receiptPreview && (
            <Image
              source={{ uri: receiptPreview }}
              style={s.previewImage}
              resizeMode="contain"
            />
          )}
        </TouchableOpacity>
      </Modal>

      <AppBottomSheet
        ref={sheetRef}
        title={editing ? 'Masrafı Düzenle' : 'Yeni Masraf'}
        snapPoints={['92%']}
        dismissKeyboardOnBlankTap
      >
        <BottomSheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.form}>
          <Text style={s.label}>Açıklama *</Text>
          <BottomSheetTextInput
            style={s.input}
            value={description}
            onChangeText={setDescription}
            placeholder="Örn. Ağustos elektrik faturası"
            placeholderTextColor={colors.textTertiary}
          />

          <Text style={s.label}>Tutar (₺) *</Text>
          <BottomSheetTextInput
            style={s.input}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={colors.textTertiary}
          />

          <Text style={s.label}>Tarih *</Text>
          {/* Elle "YYYY-AA-GG" yazmak yerine seçici; değer API'ye yine
              YYYY-MM-DD olarak gider. */}
          <TouchableOpacity
            style={s.dateBtn}
            onPress={() => setShowDatePicker(true)}
            activeOpacity={0.75}
          >
            <Feather name="calendar" size={16} color={colors.primary} />
            <Text style={s.dateBtnText}>
              {format(fromIso(expenseDate), 'd MMMM yyyy', { locale: tr })}
            </Text>
          </TouchableOpacity>

          {showDatePicker && Platform.OS === 'ios' && (
            <View style={s.pickerBox}>
              <DateTimePicker
                value={fromIso(expenseDate)}
                mode="date"
                display="spinner"
                locale="tr-TR"
                maximumDate={new Date()}
                onChange={(_, picked) => { if (picked) setExpenseDate(iso(picked)); }}
                style={{ alignSelf: 'stretch' }}
              />
              <TouchableOpacity style={s.pickerDone} onPress={() => setShowDatePicker(false)}>
                <Text style={s.pickerDoneText}>Tamam</Text>
              </TouchableOpacity>
            </View>
          )}
          {showDatePicker && Platform.OS !== 'ios' && (
            <DateTimePicker
              value={fromIso(expenseDate)}
              mode="date"
              display="default"
              maximumDate={new Date()}
              onChange={(_, picked) => {
                setShowDatePicker(false);
                if (picked) setExpenseDate(iso(picked));
              }}
            />
          )}

          <Text style={s.label}>Ödeme şekli</Text>
          <View style={s.chipRow}>
            {PAYMENT_METHODS.map((method) => (
              <TouchableOpacity
                key={method}
                style={[s.chip, paymentMethod === method && s.chipActive]}
                onPress={() => setPaymentMethod(method)}
              >
                <Text style={[s.chipText, paymentMethod === method && s.chipTextActive]}>
                  {PAYMENT_METHOD_LABEL[method]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={s.label}>Kategori</Text>
          <View style={s.chipRow}>
            {categories.map((category) => (
              <TouchableOpacity
                key={category.id}
                style={[s.chip, categoryId === category.id && s.chipActive]}
                onPress={() => setCategoryId(category.id)}
              >
                <Text style={[s.chipText, categoryId === category.id && s.chipTextActive]}>
                  {category.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {canManageCategories && (
            <View style={s.newCategoryRow}>
              <BottomSheetTextInput
                style={[s.input, { flex: 1, marginBottom: 0 }]}
                value={newCategory}
                onChangeText={setNewCategory}
                placeholder="Yeni kategori adı"
                placeholderTextColor={colors.textTertiary}
              />
              <TouchableOpacity
                style={s.newCategoryBtn}
                onPress={() => void createCategory()}
                disabled={newCategory.trim().length < 2}
              >
                <Text style={s.newCategoryBtnText}>Ekle</Text>
              </TouchableOpacity>
            </View>
          )}

          <Text style={s.label}>Harcamayı yapan personel</Text>
          <View style={s.chipRow}>
            <TouchableOpacity
              style={[s.chip, !staffId && s.chipActive]}
              onPress={() => setStaffId(null)}
            >
              <Text style={[s.chipText, !staffId && s.chipTextActive]}>Belirtilmedi</Text>
            </TouchableOpacity>
            {(staffData ?? []).map((staff) => (
              <TouchableOpacity
                key={staff.id}
                style={[s.chip, staffId === staff.id && s.chipActive]}
                onPress={() => setStaffId(staff.id)}
              >
                <Text style={[s.chipText, staffId === staff.id && s.chipTextActive]}>
                  {staff.firstName} {staff.lastName}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={s.label}>Notlar</Text>
          <BottomSheetTextInput
            style={[s.input, s.textarea]}
            value={notes}
            onChangeText={setNotes}
            multiline
            textAlignVertical="top"
            placeholder="İsteğe bağlı"
            placeholderTextColor={colors.textTertiary}
          />

          <Text style={s.label}>Masraf belgesi (opsiyonel)</Text>
          <TouchableOpacity
            style={s.receiptBtn}
            onPress={() => void uploadReceipt()}
            disabled={uploading}
          >
            <Feather name={receiptUrl ? 'check-circle' : 'upload'} size={16} color={colors.primary} />
            <Text style={s.receiptBtnText}>
              {uploading ? 'Yükleniyor…' : receiptUrl ? 'Belge yüklendi — değiştir' : 'Fiş / fatura yükle'}
            </Text>
          </TouchableOpacity>
          {receiptUrl ? (
            <TouchableOpacity onPress={() => setReceiptUrl(null)}>
              <Text style={s.receiptRemove}>Belgeyi kaldır</Text>
            </TouchableOpacity>
          ) : null}

          <Button
            title={saving ? 'Kaydediliyor…' : editing ? 'Güncelle' : 'Masrafı Kaydet'}
            onPress={() => void save()}
            loading={saving}
            disabled={saving || uploading}
            fullWidth
            style={{ marginTop: spacing[4] }}
          />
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
  totalValue: {
    fontSize: 26, fontWeight: fontWeight.bold as any, color: colors.error, marginTop: 4,
  },
  list: { paddingHorizontal: spacing[4], paddingBottom: 120 },
  card: {
    flexDirection: 'row', gap: spacing[3], padding: spacing[3], marginBottom: spacing[2],
    borderRadius: radius.lg, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border,
  },
  cardCancelled: { opacity: 0.55 },
  cardTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  cardMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  cardAmount: { fontSize: fontSize.md, fontWeight: fontWeight.bold as any, color: colors.textPrimary },
  cancelledTag: { fontSize: 10, color: colors.error, fontWeight: fontWeight.bold as any, marginTop: 4 },
  receiptLink: {
    fontSize: fontSize.xs, color: colors.primary,
    fontWeight: fontWeight.semibold as any, marginTop: 6,
    textDecorationLine: 'underline',
  },
  empty: { alignItems: 'center', gap: spacing[2], paddingVertical: spacing[10] },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
  emptyAction: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any },
  previewBackdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.94)',
    alignItems: 'center', justifyContent: 'center',
  },
  previewImage: { width: '100%', height: '80%' },
  previewClose: {
    position: 'absolute', right: 16, zIndex: 2,
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  fab: {
    position: 'absolute', right: spacing[4],
    width: 56, height: 56, borderRadius: 28,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8 },
      android: { elevation: 6 },
    }),
  },
  form: { paddingBottom: spacing[10] },
  label: {
    fontSize: fontSize.sm, fontWeight: fontWeight.medium as any,
    color: colors.textPrimary, marginTop: spacing[3], marginBottom: spacing[2],
  },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing[3], paddingVertical: 10,
    fontSize: fontSize.sm, color: colors.textPrimary, marginBottom: spacing[1],
  },
  textarea: { minHeight: 80 },
  dateBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing[3], paddingVertical: 11,
    marginBottom: spacing[1], backgroundColor: colors.white,
  },
  dateBtnText: {
    fontSize: fontSize.sm, color: colors.textPrimary,
    fontWeight: fontWeight.semibold as any,
  },
  pickerBox: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg,
    backgroundColor: colors.surface, paddingBottom: spacing[2],
    marginBottom: spacing[2],
  },
  pickerDone: { alignSelf: 'center', paddingVertical: spacing[2], paddingHorizontal: spacing[6] },
  pickerDoneText: {
    fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  chip: {
    paddingHorizontal: spacing[3], paddingVertical: 7, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight + '30' },
  chipText: { fontSize: fontSize.xs, color: colors.textSecondary },
  chipTextActive: { color: colors.primary, fontWeight: fontWeight.semibold as any },
  newCategoryRow: { flexDirection: 'row', gap: spacing[2], alignItems: 'center', marginTop: spacing[2] },
  newCategoryBtn: {
    paddingHorizontal: spacing[4], paddingVertical: 11, borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  newCategoryBtnText: { color: colors.white, fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any },
  receiptBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingVertical: spacing[3], paddingHorizontal: spacing[3],
    borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary,
  },
  receiptBtnText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium as any },
  receiptRemove: { fontSize: fontSize.xs, color: colors.error, marginTop: spacing[2] },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(MasraflarScreen, {
  any: [PERM.EXPENSES_VIEW],
  title: 'Masraflar',
});

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { BottomSheetTextInput, TouchableOpacity as SheetTouchable } from '@gorhom/bottom-sheet';
import {
  Alert,
  FlatList,
  Platform,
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
import type {
  CouponDiscountType,
  PanelCoupon,
  PanelService,
  ServiceCategory,
} from '@/types/business-panel';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

// ─── Para ────────────────────────────────────────────────────────────────────
// Sunucu para alanlarını KURUŞ tutar. Ekranda TL gösterilir, gönderirken
// 100 ile çarpılır. Yüzde alanları para DEĞİL: düz sayı olarak gider.

function money(kurus: number): string {
  return `₺${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

/** Ekrandaki TL metnini sunucunun beklediği kuruşa çevirir. */
function tlToKurus(input: string): number {
  const parsed = parseFloat(input.replace(',', '.'));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

/** Kuruşu forma yazılabilir TL metnine çevirir. */
function kurusToTl(kurus: number | null | undefined): string {
  return kurus ? String(kurus / 100) : '';
}

function discountLabel(coupon: PanelCoupon): string {
  return coupon.discountType === 'PERCENTAGE'
    ? `%${coupon.discountValue}`
    : money(coupon.discountValue);
}

// ─── Ana ekran ───────────────────────────────────────────────────────────────
function KuponlarScreen() {
  const { businessId } = useOwnedBusiness();
  // Kupon LISTESI `coupons.view` ile aciliyor; olusturma/duzenleme ayri anahtar.
  const canManageCoupons = useMyPermissions().has(PERM.COUPONS_MANAGE);
  const qc = useQueryClient();
  const sheetRef = useRef<GorhomBottomSheet>(null);
  const [editing, setEditing] = useState<PanelCoupon | null>(null);

  const { data: coupons, isLoading } = useApiQuery<PanelCoupon[]>(
    ['coupons', businessId],
    `/api/businesses/${businessId}/coupons`,
    { enabled: !!businessId },
  );

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['coupons', businessId] });
  };

  return (
    <View style={s.root}>
      <ScreenHeader
        title="Kuponlar"
        right={
          canManageCoupons ? (
            <TouchableOpacity
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => {
                setEditing(null);
                sheetRef.current?.expand();
              }}
            >
              <Feather name="plus" size={22} color={colors.primary} />
            </TouchableOpacity>
          ) : null
        }
      />

      {isLoading ? (
        <LoadingSpinner fullScreen />
      ) : (
        <FlatList
          data={coupons ?? []}
          keyExtractor={(coupon) => coupon.id}
          contentContainerStyle={s.list}
          ListHeaderComponent={
            <View style={s.infoBox}>
              <Feather name="info" size={14} color={colors.primary} />
              <Text style={s.infoText}>
                Kupon YALNIZCA hizmet kalemlerine uygulanır; ürün satırları indirim dışındadır.
                İndirim tutarını sunucu hesaplar.
              </Text>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              title="Henüz kupon yok"
              description={
                canManageCoupons
                  ? 'İndirim kodu oluştur, adisyonda kodu girerek uygula.'
                  : 'İşletme sahibi kupon tanımladığında burada görünür.'
              }
            />
          }
          renderItem={({ item }) => (
            <CouponCard
              coupon={item}
              editable={canManageCoupons}
              onEdit={() => {
                setEditing(item);
                sheetRef.current?.expand();
              }}
            />
          )}
        />
      )}

      {canManageCoupons && (
        <CouponFormSheet
          ref={sheetRef}
          businessId={businessId}
          editing={editing}
          onSaved={refresh}
        />
      )}
    </View>
  );
}

// ─── Kupon kartı ─────────────────────────────────────────────────────────────
function CouponCard({
  coupon, editable, onEdit,
}: {
  coupon: PanelCoupon;
  editable: boolean;
  onEdit: () => void;
}) {
  const locale = getDateFnsLocale();
  const uses = coupon._count?.redemptions ?? 0;

  const validity = (() => {
    const from = coupon.startsAt ? format(new Date(coupon.startsAt), 'd MMM yyyy', { locale }) : null;
    const to = coupon.endsAt ? format(new Date(coupon.endsAt), 'd MMM yyyy', { locale }) : null;
    if (from && to) return `${from} – ${to}`;
    if (from) return `${from} tarihinden itibaren`;
    if (to) return `${to} tarihine kadar`;
    return 'Süresiz';
  })();

  return (
    <Card padding="md" style={s.card}>
      <TouchableOpacity activeOpacity={editable ? 0.8 : 1} onPress={editable ? onEdit : undefined}>
        <View style={s.cardRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardCode}>{coupon.code}</Text>
            {coupon.description ? (
              <Text style={s.cardDesc} numberOfLines={2}>{coupon.description}</Text>
            ) : null}
            <Text style={s.cardMeta}>{validity}</Text>
            <View style={s.tagRow}>
              <View style={s.tag}>
                <Text style={s.tagText}>
                  {uses} kullanım
                  {coupon.usageLimit ? ` / ${coupon.usageLimit}` : ''}
                </Text>
              </View>
              {coupon.firstTimeOnly && (
                <View style={s.tag}>
                  <Text style={s.tagText}>İlk ziyaret</Text>
                </View>
              )}
              {(coupon.serviceIds.length > 0 || coupon.categoryIds.length > 0) && (
                <View style={s.tag}>
                  <Text style={s.tagText}>Seçili hizmetler</Text>
                </View>
              )}
              {!coupon.isActive && (
                <View style={[s.tag, { backgroundColor: colors.textTertiary + '18' }]}>
                  <Text style={[s.tagText, { color: colors.textTertiary }]}>Pasif</Text>
                </View>
              )}
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.cardDiscount}>{discountLabel(coupon)}</Text>
            <Text style={s.cardDiscountUnit}>indirim</Text>
            {coupon.minSubtotal > 0 && (
              <Text style={s.cardMeta}>alt limit {money(coupon.minSubtotal)}</Text>
            )}
          </View>
        </View>
      </TouchableOpacity>
    </Card>
  );
}

// ─── Kupon formu ─────────────────────────────────────────────────────────────
interface CouponFormSheetProps {
  businessId: string | null;
  editing: PanelCoupon | null;
  onSaved: () => void;
}

const CouponFormSheet = forwardRef<GorhomBottomSheet, CouponFormSheetProps>(
  function CouponFormSheet({ businessId, editing, onSaved }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);

    const [code, setCode] = useState('');
    const [description, setDescription] = useState('');
    const [discountType, setDiscountType] = useState<CouponDiscountType>('PERCENTAGE');
    const [discountValue, setDiscountValue] = useState('');
    const [maxDiscount, setMaxDiscount] = useState('');
    const [minSubtotal, setMinSubtotal] = useState('');
    const [usageLimit, setUsageLimit] = useState('');
    const [perCustomerLimit, setPerCustomerLimit] = useState('');
    const [startsAt, setStartsAt] = useState<Date | null>(null);
    const [endsAt, setEndsAt] = useState<Date | null>(null);
    const [showStart, setShowStart] = useState(false);
    const [showEnd, setShowEnd] = useState(false);
    const [firstTimeOnly, setFirstTimeOnly] = useState(false);
    const [serviceIds, setServiceIds] = useState<string[]>([]);
    const [categoryIds, setCategoryIds] = useState<string[]>([]);
    const [isActive, setIsActive] = useState(true);
    const [saving, setSaving] = useState(false);

    const { data: services } = useApiQuery<PanelService[]>(
      ['business-services-manage', businessId],
      `/api/businesses/${businessId}/services/manage`,
      { enabled: !!businessId },
    );
    const { data: categories } = useApiQuery<ServiceCategory[]>(
      ['business-service-categories', businessId],
      `/api/businesses/${businessId}/service-categories`,
      { enabled: !!businessId },
    );

    useEffect(() => {
      if (editing) {
        setCode(editing.code);
        setDescription(editing.description ?? '');
        setDiscountType(editing.discountType);
        setDiscountValue(
          editing.discountType === 'PERCENTAGE'
            ? String(editing.discountValue)
            : kurusToTl(editing.discountValue),
        );
        setMaxDiscount(kurusToTl(editing.maxDiscount));
        setMinSubtotal(kurusToTl(editing.minSubtotal));
        setUsageLimit(editing.usageLimit ? String(editing.usageLimit) : '');
        setPerCustomerLimit(editing.perCustomerLimit ? String(editing.perCustomerLimit) : '');
        setStartsAt(editing.startsAt ? new Date(editing.startsAt) : null);
        setEndsAt(editing.endsAt ? new Date(editing.endsAt) : null);
        setFirstTimeOnly(editing.firstTimeOnly);
        setServiceIds(editing.serviceIds ?? []);
        setCategoryIds(editing.categoryIds ?? []);
        setIsActive(editing.isActive);
      } else {
        setCode(''); setDescription(''); setDiscountType('PERCENTAGE'); setDiscountValue('');
        setMaxDiscount(''); setMinSubtotal(''); setUsageLimit(''); setPerCustomerLimit('');
        setStartsAt(null); setEndsAt(null); setFirstTimeOnly(false);
        setServiceIds([]); setCategoryIds([]); setIsActive(true);
      }
      setShowStart(false);
      setShowEnd(false);
    }, [editing]);

    const isPercentage = discountType === 'PERCENTAGE';

    const toggle = (list: string[], setList: (next: string[]) => void, id: string) => {
      setList(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
    };

    const deactivate = async () => {
      if (!businessId || !editing) return;
      try {
        await api.patch(`/api/businesses/${businessId}/coupons/${editing.id}`, { isActive: false });
        Toast.show({ type: 'success', text1: 'Kupon pasifleştirildi' });
        sheetRef.current?.close();
        onSaved();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'İşlem başarısız', text2: getApiError(error).message });
      }
    };

    const handleDelete = () => {
      if (!businessId || !editing) return;
      Alert.alert('Kuponu Sil', `"${editing.code}" kalıcı olarak silinecek.`, [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/businesses/${businessId}/coupons/${editing.id}`);
              Toast.show({ type: 'success', text1: 'Kupon silindi' });
              sheetRef.current?.close();
              onSaved();
            } catch (error) {
              const apiError = getApiError(error);
              // Kullanılmış kupon silinemez (409); tek makul çıkış yolu
              // pasifleştirmek, o yüzden doğrudan burada öneriliyor.
              if (apiError.status === 409) {
                Alert.alert('Kupon silinemedi', apiError.message, [
                  { text: 'Vazgeç', style: 'cancel' },
                  { text: 'Pasifleştir', onPress: () => void deactivate() },
                ]);
                return;
              }
              Toast.show({ type: 'error', text1: 'Kupon silinemedi', text2: apiError.message });
            }
          },
        },
      ]);
    };

    const handleSave = async () => {
      if (!businessId) return;
      if (!code.trim()) {
        Toast.show({ type: 'error', text1: 'Kupon kodu gerekli' });
        return;
      }

      // Yüzde ise 1-100 düz sayı, sabit tutar ise TL girilir ve kuruşa çevrilir.
      const value = isPercentage ? parseInt(discountValue, 10) : tlToKurus(discountValue);
      if (!Number.isFinite(value) || value < 1) {
        Toast.show({ type: 'error', text1: 'İndirim değeri sıfırdan büyük olmalı' });
        return;
      }
      if (isPercentage && value > 100) {
        Toast.show({ type: 'error', text1: 'Yüzde indirim 1 ile 100 arasında olmalı' });
        return;
      }
      if (startsAt && endsAt && endsAt < startsAt) {
        Toast.show({ type: 'error', text1: 'Bitiş tarihi başlangıçtan önce olamaz' });
        return;
      }

      const limit = usageLimit.trim() ? parseInt(usageLimit, 10) : null;
      const perCustomer = perCustomerLimit.trim() ? parseInt(perCustomerLimit, 10) : null;
      if ((limit !== null && (!Number.isFinite(limit) || limit < 1))
        || (perCustomer !== null && (!Number.isFinite(perCustomer) || perCustomer < 1))) {
        Toast.show({ type: 'error', text1: 'Kullanım limitleri en az 1 olmalı' });
        return;
      }

      setSaving(true);
      try {
        const body: Record<string, unknown> = {
          code: code.trim(),
          description: description.trim() || null,
          discountType,
          discountValue: value,
          // Üst sınır yalnızca yüzde indirimde anlamlı; sabit tutarda sunucu
          // zaten dikkate almıyor.
          maxDiscount: isPercentage && maxDiscount.trim() ? tlToKurus(maxDiscount) : null,
          minSubtotal: minSubtotal.trim() ? tlToKurus(minSubtotal) : 0,
          usageLimit: limit,
          perCustomerLimit: perCustomer,
          startsAt: startsAt ? startsAt.toISOString() : null,
          endsAt: endsAt ? endsAt.toISOString() : null,
          firstTimeOnly,
          serviceIds,
          categoryIds,
        };
        if (editing) {
          body.isActive = isActive;
          await api.patch(`/api/businesses/${businessId}/coupons/${editing.id}`, body);
          Toast.show({ type: 'success', text1: 'Kupon güncellendi' });
        } else {
          await api.post(`/api/businesses/${businessId}/coupons`, body);
          Toast.show({ type: 'success', text1: 'Kupon oluşturuldu' });
        }
        sheetRef.current?.close();
        onSaved();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'Kayıt başarısız', text2: getApiError(error).message });
      } finally {
        setSaving(false);
      }
    };

    const locale = getDateFnsLocale();

    return (
      <AppBottomSheet
        ref={sheetRef}
        title={editing ? 'Kuponu Düzenle' : 'Yeni Kupon'}
        snapPoints={['92%']}
        dismissKeyboardOnBlankTap
      >
        <Input
          label="Kupon kodu"
          value={code}
          onChangeText={(value) => setCode(value.toUpperCase().replace(/\s+/g, ''))}
          placeholder="YENI20"
          autoCapitalize="characters"
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Açıklama (isteğe bağlı)"
          value={description}
          onChangeText={setDescription}
          placeholder="Yeni müşterilere hoş geldin indirimi"
          multiline
          inputComponent={BottomSheetTextInput}
        />

        <Text style={s.fieldLabel}>İndirim türü</Text>
        <View style={s.wrapRow}>
          <SheetTouchable
            style={[s.pill, isPercentage && s.pillActive]}
            onPress={() => setDiscountType('PERCENTAGE')}
          >
            <Text style={[s.pillText, isPercentage && s.pillTextActive]}>Yüzde</Text>
          </SheetTouchable>
          <SheetTouchable
            style={[s.pill, !isPercentage && s.pillActive]}
            onPress={() => setDiscountType('FIXED_AMOUNT')}
          >
            <Text style={[s.pillText, !isPercentage && s.pillTextActive]}>Sabit tutar</Text>
          </SheetTouchable>
        </View>

        <View style={s.formRow}>
          <View style={{ flex: 1 }}>
            <Input
              label={isPercentage ? 'İndirim (%)' : 'İndirim tutarı (₺)'}
              value={discountValue}
              onChangeText={setDiscountValue}
              keyboardType={isPercentage ? 'number-pad' : 'decimal-pad'}
              placeholder={isPercentage ? '20' : '50'}
              inputComponent={BottomSheetTextInput}
            />
          </View>
          {isPercentage && (
            <View style={{ flex: 1 }}>
              <Input
                label="Üst sınır (₺)"
                value={maxDiscount}
                onChangeText={setMaxDiscount}
                keyboardType="decimal-pad"
                placeholder="Sınırsız"
                inputComponent={BottomSheetTextInput}
              />
            </View>
          )}
        </View>
        <Text style={s.hint}>
          {isPercentage
            ? 'Yüzde 1 ile 100 arasında olmalı. Üst sınır girersen indirim o tutarı aşmaz.'
            : 'Girdiğin tutar adisyondan doğrudan düşülür.'}
        </Text>

        <View style={s.formRow}>
          <View style={{ flex: 1 }}>
            <Input
              label="Alt limit (₺)"
              value={minSubtotal}
              onChangeText={setMinSubtotal}
              keyboardType="decimal-pad"
              placeholder="0"
              inputComponent={BottomSheetTextInput}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Toplam kullanım"
              value={usageLimit}
              onChangeText={setUsageLimit}
              keyboardType="number-pad"
              placeholder="Sınırsız"
              inputComponent={BottomSheetTextInput}
            />
          </View>
        </View>
        <Input
          label="Müşteri başına kullanım"
          value={perCustomerLimit}
          onChangeText={setPerCustomerLimit}
          keyboardType="number-pad"
          placeholder="Sınırsız"
          inputComponent={BottomSheetTextInput}
        />
        <Text style={s.hint}>
          Alt limit, kuponun geçerli olduğu hizmet kalemlerinin toplamına bakar.
        </Text>

        <Text style={s.fieldLabel}>Geçerlilik</Text>
        <View style={s.formRow}>
          <SheetTouchable style={s.dateBtn} onPress={() => { setShowEnd(false); setShowStart(true); }}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>
              {startsAt ? format(startsAt, 'd MMM yyyy', { locale }) : 'Başlangıç yok'}
            </Text>
          </SheetTouchable>
          <SheetTouchable style={s.dateBtn} onPress={() => { setShowStart(false); setShowEnd(true); }}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>
              {endsAt ? format(endsAt, 'd MMM yyyy', { locale }) : 'Bitiş yok'}
            </Text>
          </SheetTouchable>
        </View>
        {(startsAt || endsAt) && (
          <SheetTouchable
            onPress={() => { setStartsAt(null); setEndsAt(null); setShowStart(false); setShowEnd(false); }}
          >
            <Text style={s.clearDate}>Tarihleri temizle</Text>
          </SheetTouchable>
        )}
        <DateField
          visible={showStart}
          value={startsAt ?? new Date()}
          onChange={setStartsAt}
          onClose={() => setShowStart(false)}
        />
        <DateField
          visible={showEnd}
          value={endsAt ?? new Date()}
          minimumDate={startsAt ?? undefined}
          onChange={setEndsAt}
          onClose={() => setShowEnd(false)}
        />

        <View style={s.toggleRow}>
          <View style={{ flex: 1, marginRight: spacing[2] }}>
            <Text style={s.toggleLabel}>Yalnızca ilk ziyaret</Text>
            <Text style={s.hint}>
              Açıksa daha önce bu işletmeden hizmet almış müşteride kupon çalışmaz.
            </Text>
          </View>
          <Switch
            value={firstTimeOnly}
            onValueChange={setFirstTimeOnly}
            trackColor={{ false: colors.border, true: colors.primaryLight }}
            thumbColor={firstTimeOnly ? colors.primary : colors.outline}
          />
        </View>

        <Text style={s.fieldLabel}>Hangi hizmetlerde geçerli</Text>
        <Text style={s.hint}>
          Hiçbir şey seçmezsen kupon TÜM HİZMETLERDE geçerlidir. Kupon ürün satırlarına
          hiçbir durumda uygulanmaz.
        </Text>
        <View style={[s.wrapRow, { marginTop: spacing[2] }]}>
          {(categories ?? []).map((category) => {
            const active = categoryIds.includes(category.id);
            return (
              <SheetTouchable
                key={category.id}
                style={[s.pill, active && s.pillActive]}
                onPress={() => toggle(categoryIds, setCategoryIds, category.id)}
              >
                <Text style={[s.pillText, active && s.pillTextActive]}>{category.name}</Text>
              </SheetTouchable>
            );
          })}
        </View>
        <View style={[s.wrapRow, { marginTop: spacing[2] }]}>
          {(services ?? []).map((service) => {
            const active = serviceIds.includes(service.id);
            return (
              <SheetTouchable
                key={service.id}
                style={[s.pill, active && s.pillActive]}
                onPress={() => toggle(serviceIds, setServiceIds, service.id)}
              >
                <Text style={[s.pillText, active && s.pillTextActive]}>{service.name}</Text>
              </SheetTouchable>
            );
          })}
        </View>

        {editing && (
          <View style={s.toggleRow}>
            <Text style={s.toggleLabel}>Aktif</Text>
            <Switch
              value={isActive}
              onValueChange={setIsActive}
              trackColor={{ false: colors.border, true: colors.primaryLight }}
              thumbColor={isActive ? colors.primary : colors.outline}
            />
          </View>
        )}

        <Button
          title="Kaydet"
          onPress={handleSave}
          loading={saving}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
        {editing && (
          <Button
            title="Kuponu Sil"
            variant="danger"
            onPress={handleDelete}
            fullWidth
            style={{ marginTop: spacing[2] }}
          />
        )}
      </AppBottomSheet>
    );
  },
);

/**
 * Platformlar arası tarih seçici. iOS'ta satır içi spinner, Android'de sistem
 * penceresi. Yalnızca bottom sheet içinde kullanıldığı için sheet'in kendi
 * dokunma bileşeniyle kapatılır.
 */
function DateField({
  visible, value, minimumDate, maximumDate, onChange, onClose,
}: {
  visible: boolean;
  value: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  onChange: (date: Date) => void;
  onClose: () => void;
}) {
  if (!visible) return null;
  if (Platform.OS === 'ios') {
    return (
      <View style={s.pickerBox}>
        <DateTimePicker
          value={value}
          mode="date"
          display="spinner"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={(_, date) => { if (date) onChange(date); }}
          style={{ alignSelf: 'stretch' }}
        />
        <SheetTouchable style={s.pickerDone} onPress={onClose}>
          <Text style={s.pickerDoneText}>Tamam</Text>
        </SheetTouchable>
      </View>
    );
  }
  return (
    <DateTimePicker
      value={value}
      mode="date"
      display="default"
      minimumDate={minimumDate}
      maximumDate={maximumDate}
      onChange={(_, date) => {
        onClose();
        if (date) onChange(date);
      }}
    />
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing[4], paddingBottom: spacing[10] },

  infoBox: { flexDirection: 'row', gap: spacing[2], alignItems: 'flex-start', padding: spacing[3], borderRadius: radius.lg, backgroundColor: colors.primaryLight + '40', marginBottom: spacing[3] },
  infoText: { flex: 1, fontSize: 11, color: colors.textSecondary, lineHeight: 16 },

  card: { marginBottom: spacing[2] },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  cardCode: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary, letterSpacing: 0.5 },
  cardDesc: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  cardMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  cardDiscount: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.primary },
  cardDiscountUnit: { fontSize: 11, color: colors.textTertiary },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[2] },
  tag: { paddingHorizontal: spacing[2], paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.primaryLight + '55' },
  tagText: { fontSize: 11, fontWeight: fontWeight.semibold, color: colors.primary },

  formRow: { flexDirection: 'row', gap: spacing[3] },
  fieldLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginTop: spacing[4], marginBottom: spacing[2] },
  hint: { fontSize: 11, color: colors.textTertiary, lineHeight: 16 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  pill: { paddingHorizontal: spacing[3], paddingVertical: 9, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  pillActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pillText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium },
  pillTextActive: { color: colors.primary, fontWeight: fontWeight.semibold },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing[2], marginTop: spacing[2] },
  toggleLabel: { fontSize: fontSize.sm, color: colors.textPrimary },

  dateBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], height: 42, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  dateBtnText: { fontSize: fontSize.xs, color: colors.textPrimary, fontWeight: fontWeight.medium },
  clearDate: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.semibold, marginTop: spacing[2] },
  pickerBox: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, marginTop: spacing[2], overflow: 'hidden', backgroundColor: colors.surfaceContainerLowest },
  pickerDone: { alignItems: 'center', paddingVertical: spacing[3], borderTopWidth: 1, borderTopColor: colors.border },
  pickerDoneText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primary },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(KuponlarScreen, {
  any: [PERM.COUPONS_VIEW],
  title: 'Kuponlar',
});

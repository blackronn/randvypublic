import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { BottomSheetTextInput, TouchableOpacity as SheetTouchable } from '@gorhom/bottom-sheet';
import {
  Alert,
  FlatList,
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
import { EarningsHiddenScreen } from '@/components/EarningsHiddenScreen';
import { getDateFnsLocale } from '@/i18n';
import { api } from '@/services/api';
import { Button, Card, EmptyState, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { getApiError } from '@/utils/api-error';
import type {
  CommissionBasis,
  CommissionBasisAmount,
  CommissionRateType,
  CommissionSummary,
  PanelCommissionRule,
  PanelService,
  PanelStaff,
} from '@/types/business-panel';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

// ─── Para ────────────────────────────────────────────────────────────────────
// Sunucu para alanlarını KURUŞ tutar. Ekranda TL gösterilir, gönderirken
// 100 ile çarpılır. Yüzde oranı para DEĞİL: düz sayı olarak gider.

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

const BASIS_LABEL: Record<CommissionBasis, string> = {
  SERVICE: 'Hizmet',
  PRODUCT: 'Ürün',
  PACKAGE: 'Paket',
};

const BASIS_AMOUNT_LABEL: Record<CommissionBasisAmount, string> = {
  LINE_NET: 'Satır neti',
  GROSS_PROFIT: 'Brüt kâr',
};

type Tab = 'rules' | 'summary';

// ─── Ana ekran ───────────────────────────────────────────────────────────────
function PrimScreen() {
  const { businessId, showEarnings } = useOwnedBusiness();
  // Ekran `commissions.view.own` ile aciliyor. Kural sekmesi, personel
  // filtresi ve odeme kaydi ayri anahtarlara bagli; bunlar olmadan ekran
  // yalnizca kisinin kendi prim ozetini gosterir.
  const perm = useMyPermissions();
  const canViewRules = perm.has(PERM.COMMISSIONS_RULES_VIEW);
  const canManageRules = perm.has(PERM.COMMISSIONS_RULES_MANAGE);
  const seesAllCommissions = perm.has(PERM.COMMISSIONS_VIEW_ALL);
  const canPayout = perm.has(PERM.COMMISSIONS_PAYOUT);
  const [selectedTab, setSelectedTab] = useState<Tab>('rules');
  const ruleSheetRef = useRef<GorhomBottomSheet>(null);
  const [editingRule, setEditingRule] = useState<PanelCommissionRule | null>(null);

  // Kurallar ucu yetkisiz personelde 403 doner; sekmeyi hic gostermiyoruz.
  const tab: Tab = canViewRules ? selectedTab : 'summary';

  if (!showEarnings) return <EarningsHiddenScreen title="Prim" />;

  return (
    <View style={s.root}>
      <ScreenHeader
        title="Prim"
        right={
          canManageRules && tab === 'rules' ? (
            <TouchableOpacity
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => {
                setEditingRule(null);
                ruleSheetRef.current?.expand();
              }}
            >
              <Feather name="plus" size={22} color={colors.primary} />
            </TouchableOpacity>
          ) : null
        }
      />

      {canViewRules && (
        <View style={s.segmentRow}>
          <SegmentButton
            label="Kurallar"
            active={tab === 'rules'}
            onPress={() => setSelectedTab('rules')}
          />
          <SegmentButton
            label="Özet"
            active={tab === 'summary'}
            onPress={() => setSelectedTab('summary')}
          />
        </View>
      )}

      {tab === 'rules' ? (
        <RulesTab
          businessId={businessId}
          onEdit={(rule) => {
            setEditingRule(rule);
            ruleSheetRef.current?.expand();
          }}
        />
      ) : (
        <SummaryTab businessId={businessId} seesAll={seesAllCommissions} canPayout={canPayout} />
      )}

      {canManageRules && (
        <RuleFormSheet ref={ruleSheetRef} businessId={businessId} editing={editingRule} />
      )}
    </View>
  );
}

function SegmentButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.segment, active && s.segmentActive]} onPress={onPress}>
      <Text style={[s.segmentText, active && s.segmentTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ─── Kurallar sekmesi ────────────────────────────────────────────────────────
function RulesTab({
  businessId, onEdit,
}: {
  businessId: string | null;
  onEdit: (rule: PanelCommissionRule) => void;
}) {
  const { data: rules, isLoading } = useApiQuery<PanelCommissionRule[]>(
    ['commission-rules', businessId],
    `/api/businesses/${businessId}/commissions/rules`,
    { enabled: !!businessId },
  );

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <FlatList
      data={rules ?? []}
      keyExtractor={(rule) => rule.id}
      contentContainerStyle={s.list}
      ListHeaderComponent={
        <View style={s.infoBox}>
          <Feather name="info" size={14} color={colors.primary} />
          <Text style={s.infoText}>
            Bir satır için birden fazla kural uyarsa özgül olan kazanır:{'\n'}
            personel + hizmet {'>'} personel {'>'} hizmet {'>'} işletme varsayılanı.
          </Text>
        </View>
      }
      ListEmptyComponent={
        <EmptyState
          title="Henüz prim kuralı yok"
          description="Kural yoksa hiçbir satıştan prim tahakkuk etmez."
        />
      }
      renderItem={({ item }) => <RuleCard rule={item} onEdit={() => onEdit(item)} />}
    />
  );
}

function RuleCard({ rule, onEdit }: { rule: PanelCommissionRule; onEdit: () => void }) {
  const who = rule.staff
    ? `${rule.staff.firstName} ${rule.staff.lastName}`.trim()
    : 'Tüm personel';
  const what = rule.service ? rule.service.name : `Tüm ${BASIS_LABEL[rule.basis].toLowerCase()}ler`;
  const rate = rule.rateType === 'PERCENTAGE' ? `%${rule.rateValue}` : money(rule.rateValue);

  return (
    <Card padding="md" style={s.card}>
      <TouchableOpacity activeOpacity={0.8} onPress={onEdit}>
        <View style={s.cardRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>{who}</Text>
            <Text style={s.cardMeta}>{what}</Text>
            <View style={s.tagRow}>
              <View style={s.tag}>
                <Text style={s.tagText}>{BASIS_LABEL[rule.basis]}</Text>
              </View>
              <View style={s.tag}>
                <Text style={s.tagText}>{BASIS_AMOUNT_LABEL[rule.basisAmount]}</Text>
              </View>
              {rule.thresholdAmount ? (
                <View style={s.tag}>
                  <Text style={s.tagText}>{money(rule.thresholdAmount)} eşik</Text>
                </View>
              ) : null}
              {!rule.isActive && (
                <View style={[s.tag, { backgroundColor: colors.textTertiary + '18' }]}>
                  <Text style={[s.tagText, { color: colors.textTertiary }]}>Pasif</Text>
                </View>
              )}
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.cardRate}>{rate}</Text>
            <Text style={s.cardRateUnit}>
              {rule.rateType === 'PERCENTAGE' ? 'oran' : 'adet başına'}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    </Card>
  );
}

// ─── Kural formu ─────────────────────────────────────────────────────────────
interface RuleFormSheetProps {
  businessId: string | null;
  editing: PanelCommissionRule | null;
}

const RuleFormSheet = forwardRef<GorhomBottomSheet, RuleFormSheetProps>(
  function RuleFormSheet({ businessId, editing }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);
    const qc = useQueryClient();

    const [staffId, setStaffId] = useState<string | null>(null);
    const [serviceId, setServiceId] = useState<string | null>(null);
    const [basis, setBasis] = useState<CommissionBasis>('SERVICE');
    const [basisAmount, setBasisAmount] = useState<CommissionBasisAmount>('LINE_NET');
    const [rateType, setRateType] = useState<CommissionRateType>('PERCENTAGE');
    const [rateValue, setRateValue] = useState('');
    const [threshold, setThreshold] = useState('');
    const [isActive, setIsActive] = useState(true);
    const [saving, setSaving] = useState(false);

    const { data: staffList } = useApiQuery<PanelStaff[]>(
      ['business-staff-manage', businessId],
      `/api/businesses/${businessId}/staff/manage`,
      { enabled: !!businessId },
    );
    const { data: services } = useApiQuery<PanelService[]>(
      ['business-services-manage', businessId],
      `/api/businesses/${businessId}/services/manage`,
      { enabled: !!businessId },
    );

    useEffect(() => {
      if (editing) {
        setStaffId(editing.staffId ?? null);
        setServiceId(editing.serviceId ?? null);
        setBasis(editing.basis);
        setBasisAmount(editing.basisAmount);
        setRateType(editing.rateType);
        setRateValue(
          editing.rateType === 'PERCENTAGE' ? String(editing.rateValue) : kurusToTl(editing.rateValue),
        );
        setThreshold(kurusToTl(editing.thresholdAmount));
        setIsActive(editing.isActive);
      } else {
        setStaffId(null); setServiceId(null); setBasis('SERVICE'); setBasisAmount('LINE_NET');
        setRateType('PERCENTAGE'); setRateValue(''); setThreshold(''); setIsActive(true);
      }
    }, [editing]);

    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ['commission-rules', businessId] });
    };

    /**
     * Ürün priminde matrah varsayılanı brüt kâr; sunucu da yeni kuralda aynı
     * varsayılanı uyguluyor. Kullanıcı isterse elle satır netine çevirebilir.
     */
    const changeBasis = (next: CommissionBasis) => {
      setBasis(next);
      setBasisAmount(next === 'PRODUCT' ? 'GROSS_PROFIT' : 'LINE_NET');
      if (next !== 'SERVICE') setServiceId(null);
    };

    const handleDelete = () => {
      if (!businessId || !editing) return;
      Alert.alert('Kuralı Sil', 'Bu prim kuralı silinecek. Geçmiş tahakkuklar etkilenmez.', [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/businesses/${businessId}/commissions/rules/${editing.id}`);
              Toast.show({ type: 'success', text1: 'Prim kuralı silindi' });
              sheetRef.current?.close();
              refresh();
            } catch (error) {
              Toast.show({ type: 'error', text1: 'Silinemedi', text2: getApiError(error).message });
            }
          },
        },
      ]);
    };

    const handleSave = async () => {
      if (!businessId) return;

      // Yüzde ise 1-100 düz sayı, sabit tutar ise TL girilir ve kuruşa çevrilir.
      const value = rateType === 'PERCENTAGE' ? parseInt(rateValue, 10) : tlToKurus(rateValue);
      if (!Number.isFinite(value) || value < 1) {
        Toast.show({ type: 'error', text1: 'Prim değeri sıfırdan büyük olmalı' });
        return;
      }
      if (rateType === 'PERCENTAGE' && value > 100) {
        Toast.show({ type: 'error', text1: 'Prim oranı 1 ile 100 arasında olmalı' });
        return;
      }

      setSaving(true);
      try {
        if (editing) {
          // Sunucu PATCH'te yalnızca bu alanları doğruluyor; kime/neye
          // uygulandığı değiştirilemez, onun için yeni kural açılır.
          await api.patch(`/api/businesses/${businessId}/commissions/rules/${editing.id}`, {
            basisAmount,
            rateType,
            rateValue: value,
            thresholdAmount: threshold.trim() ? tlToKurus(threshold) : null,
            isActive,
          });
          Toast.show({ type: 'success', text1: 'Prim kuralı güncellendi' });
        } else {
          await api.post(`/api/businesses/${businessId}/commissions/rules`, {
            staffId,
            serviceId,
            basis,
            basisAmount,
            rateType,
            rateValue: value,
            thresholdAmount: threshold.trim() ? tlToKurus(threshold) : null,
          });
          Toast.show({ type: 'success', text1: 'Prim kuralı eklendi' });
        }
        sheetRef.current?.close();
        refresh();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'Kayıt başarısız', text2: getApiError(error).message });
      } finally {
        setSaving(false);
      }
    };

    return (
      <AppBottomSheet
        ref={sheetRef}
        title={editing ? 'Prim Kuralını Düzenle' : 'Yeni Prim Kuralı'}
        snapPoints={['92%']}
        dismissKeyboardOnBlankTap
      >
        <Text style={s.hint}>
          Kural önceliği: personel + hizmet {'>'} personel {'>'} hizmet {'>'} işletme varsayılanı.
        </Text>

        {editing ? (
          <>
            <Text style={s.fieldLabel}>Kapsam</Text>
            <Text style={s.hint}>
              {editing.staff
                ? `${editing.staff.firstName} ${editing.staff.lastName}`.trim()
                : 'Tüm personel'}
              {' · '}
              {editing.service ? editing.service.name : `Tüm ${BASIS_LABEL[editing.basis].toLowerCase()}ler`}
              {'\n'}Kapsam sonradan değiştirilemez; farklı bir kapsam için yeni kural ekle.
            </Text>
          </>
        ) : (
          <>
            <Text style={s.fieldLabel}>Kime</Text>
            <View style={s.wrapRow}>
              <SheetTouchable
                style={[s.pill, staffId === null && s.pillActive]}
                onPress={() => setStaffId(null)}
              >
                <Text style={[s.pillText, staffId === null && s.pillTextActive]}>Tüm personel</Text>
              </SheetTouchable>
              {(staffList ?? []).filter((member) => member.isActive).map((member) => {
                const active = staffId === member.id;
                return (
                  <SheetTouchable
                    key={member.id}
                    style={[s.pill, active && s.pillActive]}
                    onPress={() => setStaffId(member.id)}
                  >
                    <Text style={[s.pillText, active && s.pillTextActive]}>
                      {member.firstName} {member.lastName}
                    </Text>
                  </SheetTouchable>
                );
              })}
            </View>

            <Text style={s.fieldLabel}>Satır türü</Text>
            <View style={s.wrapRow}>
              {(['SERVICE', 'PRODUCT', 'PACKAGE'] as CommissionBasis[]).map((option) => {
                const active = basis === option;
                return (
                  <SheetTouchable
                    key={option}
                    style={[s.pill, active && s.pillActive]}
                    onPress={() => changeBasis(option)}
                  >
                    <Text style={[s.pillText, active && s.pillTextActive]}>{BASIS_LABEL[option]}</Text>
                  </SheetTouchable>
                );
              })}
            </View>

            {basis === 'SERVICE' && (
              <>
                <Text style={s.fieldLabel}>Neye</Text>
                <View style={s.wrapRow}>
                  <SheetTouchable
                    style={[s.pill, serviceId === null && s.pillActive]}
                    onPress={() => setServiceId(null)}
                  >
                    <Text style={[s.pillText, serviceId === null && s.pillTextActive]}>
                      Tüm hizmetler
                    </Text>
                  </SheetTouchable>
                  {(services ?? []).map((service) => {
                    const active = serviceId === service.id;
                    return (
                      <SheetTouchable
                        key={service.id}
                        style={[s.pill, active && s.pillActive]}
                        onPress={() => setServiceId(service.id)}
                      >
                        <Text style={[s.pillText, active && s.pillTextActive]}>{service.name}</Text>
                      </SheetTouchable>
                    );
                  })}
                </View>
              </>
            )}
          </>
        )}

        <Text style={s.fieldLabel}>Prim matrahı</Text>
        <View style={s.wrapRow}>
          {(['LINE_NET', 'GROSS_PROFIT'] as CommissionBasisAmount[]).map((option) => {
            const active = basisAmount === option;
            return (
              <SheetTouchable
                key={option}
                style={[s.pill, active && s.pillActive]}
                onPress={() => setBasisAmount(option)}
              >
                <Text style={[s.pillText, active && s.pillTextActive]}>
                  {BASIS_AMOUNT_LABEL[option]}
                </Text>
              </SheetTouchable>
            );
          })}
        </View>
        <Text style={s.hint}>
          Satır neti indirimler düşülmüş satır tutarıdır; brüt kâr bundan maliyeti de düşer.
          {'\n'}
          ÜRÜNDE VARSAYILAN BRÜT KÂR: 90 TL’ye alınıp 100 TL’ye satılan üründe satış fiyatı
          üzerinden %20 prim 20 TL eder ama kâr 10 TL’dir.
        </Text>

        <Text style={s.fieldLabel}>Prim türü</Text>
        <View style={s.wrapRow}>
          <SheetTouchable
            style={[s.pill, rateType === 'PERCENTAGE' && s.pillActive]}
            onPress={() => setRateType('PERCENTAGE')}
          >
            <Text style={[s.pillText, rateType === 'PERCENTAGE' && s.pillTextActive]}>Yüzde</Text>
          </SheetTouchable>
          <SheetTouchable
            style={[s.pill, rateType === 'FIXED_AMOUNT' && s.pillActive]}
            onPress={() => setRateType('FIXED_AMOUNT')}
          >
            <Text style={[s.pillText, rateType === 'FIXED_AMOUNT' && s.pillTextActive]}>
              Sabit tutar
            </Text>
          </SheetTouchable>
        </View>

        <View style={s.formRow}>
          <View style={{ flex: 1 }}>
            <Input
              label={rateType === 'PERCENTAGE' ? 'Oran (%)' : 'Tutar (₺)'}
              value={rateValue}
              onChangeText={setRateValue}
              keyboardType={rateType === 'PERCENTAGE' ? 'number-pad' : 'decimal-pad'}
              placeholder={rateType === 'PERCENTAGE' ? '20' : '50'}
              inputComponent={BottomSheetTextInput}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Eşik (₺)"
              value={threshold}
              onChangeText={setThreshold}
              keyboardType="decimal-pad"
              placeholder="Eşik yok"
              inputComponent={BottomSheetTextInput}
            />
          </View>
        </View>
        <Text style={s.hint}>
          {rateType === 'FIXED_AMOUNT'
            ? 'Sabit tutar satır başına değil ADET başına hesaplanır.'
            : 'Oran, seçilen matraha uygulanır.'}
          {'\n'}
          Eşik girilirse kural yalnızca personelin ay başından beri cirosu bu tutarı
          aştığında geçerli olur.
        </Text>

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
            title="Kuralı Sil"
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

// ─── Özet sekmesi ────────────────────────────────────────────────────────────
function SummaryTab({
  businessId,
  seesAll,
  canPayout,
}: {
  businessId: string | null;
  /** `commissions.view.all` — personel filtresi ve tum ekip ozeti. */
  seesAll: boolean;
  /** `commissions.payout` — prim odemesi kaydetme. */
  canPayout: boolean;
}) {
  const locale = getDateFnsLocale();
  const qc = useQueryClient();
  const now = new Date();
  const [from, setFrom] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [to, setTo] = useState(now);
  const [showFrom, setShowFrom] = useState(false);
  const [showTo, setShowTo] = useState(false);
  const [staffFilter, setStaffFilter] = useState<string | null>(null);
  const payoutSheetRef = useRef<GorhomBottomSheet>(null);

  const fromKey = format(from, 'yyyy-MM-dd');
  const toKey = format(to, 'yyyy-MM-dd');

  // Personel için staffId hiç gönderilmez: sunucu zaten kendi kaydına daraltıyor,
  // filtre göstermek de yanıltıcı olurdu.
  const { data: staffList } = useApiQuery<PanelStaff[]>(
    ['business-staff-manage', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId && seesAll },
  );

  const { data: summary, isLoading } = useApiQuery<CommissionSummary>(
    ['commission-summary', businessId, fromKey, toKey, staffFilter],
    `/api/businesses/${businessId}/commissions/summary?from=${fromKey}&to=${toKey}${
      seesAll && staffFilter ? `&staffId=${staffFilter}` : ''
    }`,
    { enabled: !!businessId },
  );

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['commission-summary', businessId] });
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.list}>
        <View style={s.formRow}>
          <TouchableOpacity style={s.dateBtn} onPress={() => { setShowTo(false); setShowFrom(true); }}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(from, 'd MMM yyyy', { locale })}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.dateBtn} onPress={() => { setShowFrom(false); setShowTo(true); }}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(to, 'd MMM yyyy', { locale })}</Text>
          </TouchableOpacity>
        </View>

        <DateField
          visible={showFrom}
          value={from}
          maximumDate={to}
          onChange={setFrom}
          onClose={() => setShowFrom(false)}
        />
        <DateField
          visible={showTo}
          value={to}
          minimumDate={from}
          onChange={setTo}
          onClose={() => setShowTo(false)}
        />

        {seesAll && (staffList?.length ?? 0) > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={s.filterScroll}
            contentContainerStyle={{ paddingRight: spacing[4] }}
          >
            <FilterChip label="Tüm personel" active={!staffFilter} onPress={() => setStaffFilter(null)} />
            {(staffList ?? []).filter((member) => member.isActive).map((member) => (
              <FilterChip
                key={member.id}
                label={`${member.firstName} ${member.lastName}`}
                active={staffFilter === member.id}
                onPress={() => setStaffFilter(member.id)}
              />
            ))}
          </ScrollView>
        )}

        <View style={s.infoBox}>
          <Feather name="info" size={14} color={colors.primary} />
          <Text style={s.infoText}>
            Prim satış anında TAHAKKUK eder, tahsil edildikçe HAK EDİLİR. 1.000 TL’lik
            adisyonun 500 TL’si tahsil edildiyse primin yarısı hak edilmiştir.
            {'\n'}Bakiye = hak edilen − ödenen.
          </Text>
        </View>

        {!seesAll && (
          <Text style={s.hint}>Yalnızca kendi primini görürsün.</Text>
        )}

        {isLoading ? (
          <LoadingSpinner />
        ) : (summary?.rows ?? []).length === 0 ? (
          <EmptyState
            title="Bu aralıkta prim yok"
            description="Seçilen tarihlerde tahakkuk eden prim bulunmuyor."
          />
        ) : (
          (summary?.rows ?? []).map((row) => (
            <Card key={row.staffId} padding="md" style={s.card}>
              <Text style={s.cardTitle}>{row.name}</Text>
              <View style={s.summaryGrid}>
                <SummaryTile label="Tahakkuk eden" value={money(row.accrued)} />
                <SummaryTile label="Hak edilen" value={money(row.earned)} tone={colors.primary} />
                <SummaryTile label="Ödenen" value={money(row.paid)} />
                <SummaryTile
                  label="Bakiye"
                  value={money(row.balance)}
                  tone={row.balance > 0 ? colors.warning : colors.success}
                />
              </View>
            </Card>
          ))
        )}

        {canPayout && (
          <Button
            title="Prim Ödemesi Ekle"
            variant="outline"
            onPress={() => payoutSheetRef.current?.expand()}
            fullWidth
            style={{ marginTop: spacing[4] }}
          />
        )}
      </ScrollView>

      {canPayout && (
        <PayoutFormSheet
          ref={payoutSheetRef}
          businessId={businessId}
          defaultFrom={from}
          defaultTo={to}
          onSaved={refresh}
        />
      )}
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

function SummaryTile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={s.summaryTile}>
      <Text style={s.summaryLabel}>{label}</Text>
      <Text style={[s.summaryValue, tone ? { color: tone } : null]}>{value}</Text>
    </View>
  );
}

// ─── Prim ödemesi formu ──────────────────────────────────────────────────────
interface PayoutFormSheetProps {
  businessId: string | null;
  defaultFrom: Date;
  defaultTo: Date;
  onSaved: () => void;
}

const PayoutFormSheet = forwardRef<GorhomBottomSheet, PayoutFormSheetProps>(
  function PayoutFormSheet({ businessId, defaultFrom, defaultTo, onSaved }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);
    const locale = getDateFnsLocale();

    const [staffId, setStaffId] = useState<string | null>(null);
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const [periodFrom, setPeriodFrom] = useState(defaultFrom);
    const [periodTo, setPeriodTo] = useState(defaultTo);
    const [showFrom, setShowFrom] = useState(false);
    const [showTo, setShowTo] = useState(false);
    const [saving, setSaving] = useState(false);

    const { data: staffList } = useApiQuery<PanelStaff[]>(
      ['business-staff-manage', businessId],
      `/api/businesses/${businessId}/staff/manage`,
      { enabled: !!businessId },
    );

    // Özetteki tarih aralığı değişince ödeme dönemi de onu izler; kullanıcı
    // baktığı dönemi ödemek istiyor.
    useEffect(() => {
      setPeriodFrom(defaultFrom);
      setPeriodTo(defaultTo);
    }, [defaultFrom, defaultTo]);

    const handleSave = async () => {
      if (!businessId) return;
      if (!staffId) {
        Toast.show({ type: 'error', text1: 'Personel seç' });
        return;
      }
      const kurus = tlToKurus(amount);
      if (kurus < 1) {
        Toast.show({ type: 'error', text1: 'Tutar sıfırdan büyük olmalı' });
        return;
      }
      if (periodTo < periodFrom) {
        Toast.show({ type: 'error', text1: 'Dönem bitişi başlangıçtan önce olamaz' });
        return;
      }

      setSaving(true);
      try {
        await api.post(`/api/businesses/${businessId}/commissions/payouts`, {
          staffId,
          // KURUŞ: ekranda TL girilir.
          amount: kurus,
          periodFrom: format(periodFrom, 'yyyy-MM-dd'),
          periodTo: format(periodTo, 'yyyy-MM-dd'),
          note: note.trim() || null,
        });
        Toast.show({
          type: 'success',
          text1: 'Prim ödemesi kaydedildi',
          text2: 'Kasaya masraf olarak da yazıldı',
        });
        setStaffId(null);
        setAmount('');
        setNote('');
        sheetRef.current?.close();
        onSaved();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'Kaydedilemedi', text2: getApiError(error).message });
      } finally {
        setSaving(false);
      }
    };

    return (
      <AppBottomSheet
        ref={sheetRef}
        title="Prim Ödemesi"
        snapPoints={['85%']}
        dismissKeyboardOnBlankTap
      >
        <Text style={s.hint}>
          Ödeme kasaya “Personel ödemeleri” kategorisinde masraf olarak da yazılır.
        </Text>

        <Text style={s.fieldLabel}>Personel</Text>
        <View style={s.wrapRow}>
          {(staffList ?? []).filter((member) => member.isActive).map((member) => {
            const active = staffId === member.id;
            return (
              <SheetTouchable
                key={member.id}
                style={[s.pill, active && s.pillActive]}
                onPress={() => setStaffId(member.id)}
              >
                <Text style={[s.pillText, active && s.pillTextActive]}>
                  {member.firstName} {member.lastName}
                </Text>
              </SheetTouchable>
            );
          })}
        </View>

        <Input
          label="Tutar (₺)"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="0"
          inputComponent={BottomSheetTextInput}
        />

        <Text style={s.fieldLabel}>Dönem</Text>
        <View style={s.formRow}>
          <SheetTouchable style={s.dateBtn} onPress={() => { setShowTo(false); setShowFrom(true); }}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(periodFrom, 'd MMM yyyy', { locale })}</Text>
          </SheetTouchable>
          <SheetTouchable style={s.dateBtn} onPress={() => { setShowFrom(false); setShowTo(true); }}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(periodTo, 'd MMM yyyy', { locale })}</Text>
          </SheetTouchable>
        </View>
        <DateField
          visible={showFrom}
          value={periodFrom}
          maximumDate={periodTo}
          onChange={setPeriodFrom}
          onClose={() => setShowFrom(false)}
          sheet
        />
        <DateField
          visible={showTo}
          value={periodTo}
          minimumDate={periodFrom}
          onChange={setPeriodTo}
          onClose={() => setShowTo(false)}
          sheet
        />

        <Input
          label="Not (isteğe bağlı)"
          value={note}
          onChangeText={setNote}
          placeholder="Ağustos primi"
          multiline
          inputComponent={BottomSheetTextInput}
        />

        <Button
          title="Ödemeyi Kaydet"
          onPress={handleSave}
          loading={saving}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>
    );
  },
);

/**
 * Platformlar arası tarih seçici. iOS'ta satır içi spinner, Android'de sistem
 * penceresi. `sheet` verilirse kapatma düğmesi bottom sheet'in kendi dokunma
 * bileşenini kullanır — normal TouchableOpacity sheet içinde tepki vermiyor.
 */
function DateField({
  visible, value, minimumDate, maximumDate, onChange, onClose, sheet,
}: {
  visible: boolean;
  value: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  onChange: (date: Date) => void;
  onClose: () => void;
  sheet?: boolean;
}) {
  if (!visible) return null;
  if (Platform.OS === 'ios') {
    const Done = sheet ? SheetTouchable : TouchableOpacity;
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
        <Done style={s.pickerDone} onPress={onClose}>
          <Text style={s.pickerDoneText}>Tamam</Text>
        </Done>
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
  segmentRow: { flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4], paddingVertical: spacing[3] },
  segment: { flex: 1, paddingVertical: 10, borderRadius: radius.full, alignItems: 'center', backgroundColor: colors.surfaceContainerLowest, borderWidth: 1, borderColor: colors.border },
  segmentActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  segmentText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textSecondary },
  segmentTextActive: { color: colors.white },

  list: { padding: spacing[4], paddingBottom: spacing[10] },
  infoBox: { flexDirection: 'row', gap: spacing[2], alignItems: 'flex-start', padding: spacing[3], borderRadius: radius.lg, backgroundColor: colors.primaryLight + '40', marginBottom: spacing[3] },
  infoText: { flex: 1, fontSize: 11, color: colors.textSecondary, lineHeight: 16 },

  card: { marginBottom: spacing[2] },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  cardTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  cardMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  cardRate: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.primary },
  cardRateUnit: { fontSize: 11, color: colors.textTertiary },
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

  filterScroll: { marginBottom: spacing[3], maxHeight: 40 },
  chip: { paddingHorizontal: spacing[3], height: 32, justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, marginRight: spacing[2] },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium },
  chipTextActive: { color: colors.white },

  dateBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], height: 42, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  dateBtnText: { fontSize: fontSize.xs, color: colors.textPrimary, fontWeight: fontWeight.medium },
  pickerBox: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, marginTop: spacing[2], overflow: 'hidden', backgroundColor: colors.surfaceContainerLowest },
  pickerDone: { alignItems: 'center', paddingVertical: spacing[3], borderTopWidth: 1, borderTopColor: colors.border },
  pickerDoneText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primary },

  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3], marginTop: spacing[3] },
  summaryTile: { flexGrow: 1, flexBasis: '45%', padding: spacing[3], borderRadius: radius.lg, backgroundColor: colors.surfaceContainerLow, borderWidth: 1, borderColor: colors.border },
  summaryLabel: { fontSize: 11, color: colors.textTertiary },
  summaryValue: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary, marginTop: 2 },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(PrimScreen, {
  any: [PERM.COMMISSIONS_VIEW_OWN],
  title: 'Prim',
});

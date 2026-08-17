import { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { addDays, format } from 'date-fns';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { ScreenHeader, LoadingSpinner, EmptyState } from '@/components/ui';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import type { PanelService } from '@/types/business-panel';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';

type Campaign = {
  id: string;
  name: string;
  description?: string | null;
  discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
  discountValue: number;
  appliesToAllServices: boolean;
  serviceIds: string[];
  startAt: string;
  endAt: string;
  isActive: boolean;
};

const today = () => format(new Date(), 'yyyy-MM-dd');
const nextWeek = () => format(addDays(new Date(), 7), 'yyyy-MM-dd');

function CampaignsScreen() {
  const { businessId } = useOwnedBusiness();
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<Campaign['discountType']>('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('');
  const [appliesToAll, setAppliesToAll] = useState(true);
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState(nextWeek());
  const [saving, setSaving] = useState(false);

  const { data: campaigns, isLoading } = useApiQuery<Campaign[]>(
    ['business-campaigns', businessId],
    `/api/businesses/${businessId}/campaigns`,
    { enabled: !!businessId },
  );
  const { data: services } = useApiQuery<PanelService[]>(
    ['business-services-manage', businessId],
    `/api/businesses/${businessId}/services/manage`,
    { enabled: !!businessId },
  );
  const activeServices = useMemo(() => (services ?? []).filter((service) => service.isActive), [services]);

  const reset = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setDiscountType('PERCENTAGE');
    setDiscountValue('');
    setAppliesToAll(true);
    setServiceIds([]);
    setStartDate(today());
    setEndDate(nextWeek());
  };
  const openCreate = () => { reset(); setModalOpen(true); };
  const openEdit = (campaign: Campaign) => {
    setEditing(campaign);
    setName(campaign.name);
    setDescription(campaign.description ?? '');
    setDiscountType(campaign.discountType);
    setDiscountValue(String(campaign.discountValue));
    setAppliesToAll(campaign.appliesToAllServices);
    setServiceIds(campaign.serviceIds ?? []);
    setStartDate(format(new Date(campaign.startAt), 'yyyy-MM-dd'));
    setEndDate(format(new Date(campaign.endAt), 'yyyy-MM-dd'));
    setModalOpen(true);
  };

  const toggleService = (id: string) => {
    setServiceIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const save = async () => {
    if (!businessId || !name.trim() || !discountValue.trim()) {
      Toast.show({ type: 'error', text1: 'Kampanya adı ve indirim zorunlu' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      Toast.show({ type: 'error', text1: 'Tarihleri YYYY-AA-GG şeklinde gir' });
      return;
    }
    if (!appliesToAll && serviceIds.length === 0) {
      Toast.show({ type: 'error', text1: 'En az bir hizmet seç' });
      return;
    }
    const value = Number(discountValue.replace(',', '.'));
    if (!(value > 0) || (discountType === 'PERCENTAGE' && value > 100)) {
      Toast.show({ type: 'error', text1: 'Geçerli bir indirim değeri gir' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || undefined,
        discountType,
        discountValue: value,
        appliesToAllServices: appliesToAll,
        serviceIds: appliesToAll ? [] : serviceIds,
        startAt: new Date(`${startDate}T00:00:00+03:00`).toISOString(),
        endAt: new Date(`${endDate}T23:59:59+03:00`).toISOString(),
      };
      if (editing) await api.put(`/api/businesses/${businessId}/campaigns/${editing.id}`, payload);
      else await api.post(`/api/businesses/${businessId}/campaigns`, payload);
      setModalOpen(false);
      reset();
      await qc.invalidateQueries({ queryKey: ['business-campaigns', businessId] });
      Toast.show({ type: 'success', text1: editing ? 'Kampanya güncellendi' : 'Kampanya oluşturuldu' });
    } catch (error: any) {
      Toast.show({ type: 'error', text1: 'Kampanya kaydedilemedi', text2: error?.response?.data?.message });
    } finally {
      setSaving(false);
    }
  };

  const closeCampaign = (campaign: Campaign) => {
    Alert.alert('Kampanyayı kapat', `${campaign.name} sona erdirilsin mi?`, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Kapat', style: 'destructive', onPress: async () => {
        await api.delete(`/api/businesses/${businessId}/campaigns/${campaign.id}`);
        await qc.invalidateQueries({ queryKey: ['business-campaigns', businessId] });
      } },
    ]);
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={s.container}>
      <ScreenHeader
        title="Kampanyalar"
        right={(
          <TouchableOpacity onPress={openCreate} hitSlop={10} accessibilityLabel="Yeni kampanya">
            <Feather name="plus" size={22} color={colors.primary} />
          </TouchableOpacity>
        )}
      />
      <FlatList
        data={campaigns ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.list}
        ListEmptyComponent={<EmptyState title="Henüz kampanya yok" description="Hizmetlerine süreli indirim tanımlayabilirsin." />}
        renderItem={({ item }) => {
          const now = Date.now();
          const live = item.isActive && new Date(item.startAt).getTime() <= now && new Date(item.endAt).getTime() >= now;
          return (
            <TouchableOpacity style={s.card} activeOpacity={0.8} onPress={() => openEdit(item)}>
              <View style={s.cardTop}>
                <View style={s.discountBadge}>
                  <Text style={s.discountText}>
                    {item.discountType === 'PERCENTAGE' ? `%${item.discountValue}` : `${item.discountValue} TL`} İNDİRİM
                  </Text>
                </View>
                <Text style={[s.status, { color: live ? '#059669' : colors.textTertiary }]}>{live ? 'Yayında' : item.isActive ? 'Planlandı/Sona erdi' : 'Kapalı'}</Text>
              </View>
              <Text style={s.cardTitle}>{item.name}</Text>
              <Text style={s.cardMeta}>{item.appliesToAllServices ? 'Tüm hizmetler' : `${item.serviceIds.length} hizmet`} · {format(new Date(item.startAt), 'dd.MM.yyyy')}–{format(new Date(item.endAt), 'dd.MM.yyyy')}</Text>
              {item.isActive && <TouchableOpacity onPress={() => closeCampaign(item)}><Text style={s.closeText}>Kampanyayı kapat</Text></TouchableOpacity>}
            </TouchableOpacity>
          );
        }}
      />

      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={() => setModalOpen(false)} />
          <View style={s.sheet}>
            <View style={s.sheetHeader}><Text style={s.sheetTitle}>{editing ? 'Kampanyayı Düzenle' : 'Yeni Kampanya'}</Text><TouchableOpacity onPress={() => setModalOpen(false)}><Feather name="x" size={21} color={colors.textSecondary} /></TouchableOpacity></View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Label text="Kampanya adı" /><TextInput style={s.input} value={name} onChangeText={setName} placeholder="Yaz indirimi" />
              <Label text="Açıklama" /><TextInput style={[s.input, { height: 70 }]} value={description} onChangeText={setDescription} multiline placeholder="Müşteriye gösterilecek kısa açıklama" />
              <Label text="İndirim türü" />
              <View style={s.segment}>{(['PERCENTAGE', 'FIXED_AMOUNT'] as const).map((type) => <TouchableOpacity key={type} style={[s.segmentItem, discountType === type && s.segmentActive]} onPress={() => setDiscountType(type)}><Text style={[s.segmentText, discountType === type && s.segmentTextActive]}>{type === 'PERCENTAGE' ? 'Yüzde (%)' : 'Sabit (TL)'}</Text></TouchableOpacity>)}</View>
              <Label text="İndirim değeri" /><TextInput style={s.input} value={discountValue} onChangeText={setDiscountValue} keyboardType="decimal-pad" placeholder={discountType === 'PERCENTAGE' ? '25' : '250'} />
              <View style={s.switchRow}><View><Text style={s.switchTitle}>Tüm hizmetlerde geçerli</Text><Text style={s.switchSub}>Kapatırsan hizmetleri tek tek seçebilirsin.</Text></View><Switch value={appliesToAll} onValueChange={setAppliesToAll} trackColor={{ false: colors.border, true: colors.primary + '66' }} /></View>
              {!appliesToAll && <View style={s.serviceBox}>{activeServices.map((service) => { const selected = serviceIds.includes(service.id); return <TouchableOpacity key={service.id} style={s.serviceRow} onPress={() => toggleService(service.id)}><Feather name={selected ? 'check-square' : 'square'} size={18} color={selected ? colors.primary : colors.textTertiary} /><Text style={s.serviceName}>{service.name}</Text></TouchableOpacity>; })}</View>}
              <View style={s.dateRow}><View style={{ flex: 1 }}><Label text="Başlangıç" /><TextInput style={s.input} value={startDate} onChangeText={setStartDate} placeholder="YYYY-AA-GG" /></View><View style={{ flex: 1 }}><Label text="Bitiş" /><TextInput style={s.input} value={endDate} onChangeText={setEndDate} placeholder="YYYY-AA-GG" /></View></View>
              <TouchableOpacity style={[s.saveBtn, saving && { opacity: 0.55 }]} onPress={() => void save()} disabled={saving}><Text style={s.saveText}>{saving ? 'Kaydediliyor...' : 'Kampanyayı Kaydet'}</Text></TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function Label({ text }: { text: string }) { return <Text style={s.label}>{text}</Text>; }

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing[4], paddingBottom: 100 },
  card: { backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing[4], marginBottom: spacing[3], borderWidth: 1, borderColor: colors.border },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  discountBadge: { backgroundColor: '#FFF1F2', borderRadius: radius.full, paddingHorizontal: 9, paddingVertical: 5 },
  discountText: { color: '#E11D48', fontSize: 11, fontWeight: fontWeight.bold },
  status: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold },
  cardTitle: { marginTop: spacing[3], fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  cardMeta: { marginTop: 5, fontSize: fontSize.xs, color: colors.textSecondary },
  closeText: { marginTop: spacing[3], color: colors.error, fontSize: fontSize.xs, fontWeight: fontWeight.semibold },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,.45)' },
  sheet: { maxHeight: '92%', backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing[5], paddingBottom: spacing[8] },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing[4] },
  sheetTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  label: { marginTop: spacing[3], marginBottom: 6, fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.textSecondary },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.background, paddingHorizontal: spacing[3], paddingVertical: 11, fontSize: fontSize.sm, color: colors.textPrimary },
  segment: { flexDirection: 'row', padding: 3, borderRadius: radius.md, backgroundColor: colors.background },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: radius.sm },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { color: colors.textSecondary, fontSize: fontSize.xs, fontWeight: fontWeight.semibold },
  segmentTextActive: { color: colors.white },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing[4] },
  switchTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  switchSub: { marginTop: 2, fontSize: fontSize.xs, color: colors.textTertiary },
  serviceBox: { marginTop: spacing[3], borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden' },
  serviceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], padding: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.border },
  serviceName: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary },
  dateRow: { flexDirection: 'row', gap: spacing[3] },
  saveBtn: { marginTop: spacing[5], backgroundColor: colors.primary, borderRadius: radius.md, alignItems: 'center', paddingVertical: 14 },
  saveText: { color: colors.white, fontSize: fontSize.sm, fontWeight: fontWeight.bold },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(CampaignsScreen, {
  any: [PERM.CAMPAIGNS_MANAGE],
  title: 'Kampanyalar',
});

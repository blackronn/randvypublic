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
import { asIstanbulIso, formatShortDate, istanbulTime } from '@/utils/date';
import type {
  PanelResource,
  PanelService,
  ResourceType,
  ServiceResourceRequirements,
} from '@/types/business-panel';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

const TYPE_META: Record<ResourceType, { label: string; color: string; icon: keyof typeof Feather.glyphMap }> = {
  ROOM: { label: 'Oda/Kabin', color: colors.primary, icon: 'home' },
  EQUIPMENT: { label: 'Ekipman', color: '#3b82f6', icon: 'tool' },
  OTHER: { label: 'Diğer', color: colors.textTertiary, icon: 'box' },
};

const TYPE_ORDER: ResourceType[] = ['ROOM', 'EQUIPMENT', 'OTHER'];

// ─── Ana ekran ───────────────────────────────────────────────────────────────
function KaynaklarScreen() {
  const { businessId } = useOwnedBusiness();
  // Kaynaklari GORMEK `resources.view`; eklemek/duzenlemek ayri anahtar.
  const canManageResources = useMyPermissions().has(PERM.RESOURCES_MANAGE);
  const qc = useQueryClient();

  const formSheetRef = useRef<GorhomBottomSheet>(null);
  const blackoutSheetRef = useRef<GorhomBottomSheet>(null);
  const mappingSheetRef = useRef<GorhomBottomSheet>(null);
  const [editing, setEditing] = useState<PanelResource | null>(null);
  const [blackoutResource, setBlackoutResource] = useState<PanelResource | null>(null);

  const { data: resources, isLoading } = useApiQuery<PanelResource[]>(
    ['resources', businessId],
    `/api/businesses/${businessId}/resources`,
    { enabled: !!businessId },
  );

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['resources', businessId] });
  };

  const removeBlackout = (blackoutId: string) => {
    Alert.alert('Bakım Kaydını Sil', 'Bu bakım dönemi kaldırılsın mı?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          if (!businessId) return;
          try {
            await api.delete(`/api/businesses/${businessId}/resources/blackouts/${blackoutId}`);
            Toast.show({ type: 'success', text1: 'Bakım kaydı silindi' });
            refresh();
          } catch (error) {
            Toast.show({ type: 'error', text1: 'Silinemedi', text2: getApiError(error).message });
          }
        },
      },
    ]);
  };

  return (
    <View style={s.root}>
      <ScreenHeader
        title="Kaynaklar"
        right={
          canManageResources ? (
            <TouchableOpacity
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => {
                setEditing(null);
                formSheetRef.current?.expand();
              }}
            >
              <Feather name="plus" size={22} color={colors.primary} />
            </TouchableOpacity>
          ) : undefined
        }
      />

      {isLoading ? (
        <LoadingSpinner fullScreen />
      ) : (
        <FlatList
          data={resources ?? []}
          keyExtractor={(r) => r.id}
          contentContainerStyle={s.list}
          ListHeaderComponent={
            <View>
              <Text style={s.introText}>
                Kaynak, randevunun tuttuğu fiziksel yerdir: oda, kabin, koltuk veya cihaz.
                Personel müsait olsa bile kaynak doluysa randevu verilemez.
              </Text>
              <TouchableOpacity style={s.mappingBtn} onPress={() => mappingSheetRef.current?.expand()}>
                <Feather name="link-2" size={16} color={colors.primary} />
                <Text style={s.mappingBtnText}>Hizmet – Kaynak Eşlemesi</Text>
                <Feather name="chevron-right" size={16} color={colors.primary} />
              </TouchableOpacity>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              title="Henüz kaynak yok"
              description="Odalarını, kabinlerini veya cihazlarını ekle. Kaynak tanımlamazsan randevu akışı bugünkü gibi çalışmaya devam eder."
            />
          }
          renderItem={({ item }) => (
            <ResourceCard
              resource={item}
              onEdit={() => {
                setEditing(item);
                formSheetRef.current?.expand();
              }}
              onAddBlackout={() => {
                setBlackoutResource(item);
                blackoutSheetRef.current?.expand();
              }}
              onRemoveBlackout={removeBlackout}
            />
          )}
        />
      )}

      <ResourceFormSheet
        ref={formSheetRef}
        businessId={businessId}
        editing={editing}
        onSaved={refresh}
      />
      <BlackoutFormSheet
        ref={blackoutSheetRef}
        businessId={businessId}
        resource={blackoutResource}
        onSaved={refresh}
      />
      <ServiceMappingSheet
        ref={mappingSheetRef}
        businessId={businessId}
        resources={resources ?? []}
        onSaved={refresh}
      />
    </View>
  );
}

// ─── Kaynak kartı ────────────────────────────────────────────────────────────
function ResourceCard({
  resource, onEdit, onAddBlackout, onRemoveBlackout,
}: {
  resource: PanelResource;
  onEdit: () => void;
  onAddBlackout: () => void;
  onRemoveBlackout: (blackoutId: string) => void;
}) {
  const locale = getDateFnsLocale();
  const meta = TYPE_META[resource.type] ?? TYPE_META.OTHER;
  const linkedServices = resource._count?.requirements ?? 0;
  const blackouts = resource.blackouts ?? [];

  return (
    <Card padding="md" style={s.card}>
      <TouchableOpacity activeOpacity={0.8} onPress={onEdit}>
        <View style={s.cardRow}>
          <View style={[s.typeIcon, { backgroundColor: meta.color + '18' }]}>
            <Feather name={meta.icon} size={18} color={meta.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>{resource.name}</Text>
            <View style={s.tagRow}>
              <View style={[s.tag, { backgroundColor: meta.color + '18' }]}>
                <Text style={[s.tagText, { color: meta.color }]}>{meta.label}</Text>
              </View>
              <View style={s.tag}>
                <Text style={s.tagText}>Kapasite {resource.capacity}</Text>
              </View>
              {!resource.isActive && (
                <View style={[s.tag, { backgroundColor: colors.textTertiary + '18' }]}>
                  <Text style={[s.tagText, { color: colors.textTertiary }]}>Pasif</Text>
                </View>
              )}
            </View>
            <Text style={s.cardMeta}>
              {linkedServices > 0 ? `${linkedServices} hizmete bağlı` : 'Hiçbir hizmete bağlı değil'}
            </Text>
            {resource.notes ? <Text style={s.cardNote}>{resource.notes}</Text> : null}
          </View>
          <Feather name="chevron-right" size={16} color={colors.textTertiary} />
        </View>
      </TouchableOpacity>

      {blackouts.length > 0 && (
        <View style={s.blackoutBox}>
          <Text style={s.blackoutHeading}>Bakım dönemleri</Text>
          {blackouts.map((b) => (
            <View key={b.id} style={s.blackoutRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.blackoutRange}>
                  {formatShortDate(b.startsAt).replace(/ \d{4}$/, '')} {istanbulTime(b.startsAt)} – {formatShortDate(b.endsAt).replace(/ \d{4}$/, '')} {istanbulTime(b.endsAt)}
                </Text>
                {b.reason ? <Text style={s.blackoutReason}>{b.reason}</Text> : null}
              </View>
              <TouchableOpacity onPress={() => onRemoveBlackout(b.id)} hitSlop={8}>
                <Feather name="trash-2" size={15} color={colors.error} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      <TouchableOpacity style={s.cardAction} onPress={onAddBlackout}>
        <Feather name="calendar" size={14} color={colors.primary} />
        <Text style={s.cardActionText}>Bakım Dönemi Ekle</Text>
      </TouchableOpacity>
    </Card>
  );
}

// ─── Kaynak formu ────────────────────────────────────────────────────────────
interface ResourceFormSheetProps {
  businessId: string | null;
  editing: PanelResource | null;
  onSaved: () => void;
}

const ResourceFormSheet = forwardRef<GorhomBottomSheet, ResourceFormSheetProps>(
  function ResourceFormSheet({ businessId, editing, onSaved }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);

    const [name, setName] = useState('');
    const [type, setType] = useState<ResourceType>('ROOM');
    const [capacity, setCapacity] = useState('1');
    const [notes, setNotes] = useState('');
    const [isActive, setIsActive] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
      if (editing) {
        setName(editing.name);
        setType(editing.type);
        setCapacity(String(editing.capacity));
        setNotes(editing.notes ?? '');
        setIsActive(editing.isActive);
      } else {
        setName(''); setType('ROOM'); setCapacity('1'); setNotes(''); setIsActive(true);
      }
    }, [editing]);

    const handleSave = async () => {
      if (!businessId) return;
      if (!name.trim()) {
        Toast.show({ type: 'error', text1: 'Kaynak adı gerekli' });
        return;
      }
      const cap = parseInt(capacity, 10);
      if (Number.isNaN(cap) || cap < 1 || cap > 100) {
        Toast.show({ type: 'error', text1: 'Kapasite 1 ile 100 arasında olmalı' });
        return;
      }
      setSaving(true);
      try {
        const body: Record<string, unknown> = {
          name: name.trim(),
          type,
          capacity: cap,
          notes: notes.trim() || null,
        };
        if (editing) {
          body.isActive = isActive;
          await api.patch(`/api/businesses/${businessId}/resources/${editing.id}`, body);
          Toast.show({ type: 'success', text1: 'Kaynak güncellendi' });
        } else {
          await api.post(`/api/businesses/${businessId}/resources`, body);
          Toast.show({ type: 'success', text1: 'Kaynak oluşturuldu' });
        }
        sheetRef.current?.close();
        onSaved();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'Kayıt başarısız', text2: getApiError(error).message });
      } finally {
        setSaving(false);
      }
    };

    /**
     * Kalıcı silme. Kaynak randevularda kullanılmışsa sunucu 409 döner; o
     * durumda kullanıcıyı boşuna uğraştırmak yerine pasifleştirmeyi öneriyoruz.
     */
    const deactivate = async () => {
      if (!businessId || !editing) return;
      try {
        await api.patch(`/api/businesses/${businessId}/resources/${editing.id}`, { isActive: false });
        Toast.show({ type: 'success', text1: 'Kaynak pasifleştirildi' });
        sheetRef.current?.close();
        onSaved();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'Pasifleştirilemedi', text2: getApiError(error).message });
      }
    };

    const handleDelete = () => {
      if (!businessId || !editing) return;
      Alert.alert('Kaynağı Sil', `"${editing.name}" kalıcı olarak silinsin mi?`, [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/businesses/${businessId}/resources/${editing.id}`);
              Toast.show({ type: 'success', text1: 'Kaynak silindi' });
              sheetRef.current?.close();
              onSaved();
            } catch (error) {
              const { message, status } = getApiError(error);
              if (status === 409) {
                Alert.alert('Kaynak Silinemedi', message, [
                  { text: 'Vazgeç', style: 'cancel' },
                  { text: 'Pasifleştir', onPress: () => void deactivate() },
                ]);
                return;
              }
              Toast.show({ type: 'error', text1: 'Silinemedi', text2: message });
            }
          },
        },
      ]);
    };

    return (
      <AppBottomSheet
        ref={sheetRef}
        title={editing ? 'Kaynağı Düzenle' : 'Yeni Kaynak'}
        snapPoints={['85%']}
        dismissKeyboardOnBlankTap
      >
        <Input
          label="Kaynak adı"
          value={name}
          onChangeText={setName}
          placeholder="1 Numaralı Oda"
          inputComponent={BottomSheetTextInput}
        />

        <Text style={s.fieldLabel}>Tür</Text>
        <View style={s.wrapRow}>
          {TYPE_ORDER.map((t) => (
            <SheetTouchable
              key={t}
              style={[s.pill, type === t && s.pillActive]}
              onPress={() => setType(t)}
            >
              <Text style={[s.pillText, type === t && s.pillTextActive]}>{TYPE_META[t].label}</Text>
            </SheetTouchable>
          ))}
        </View>

        <Input
          label="Kapasite"
          value={capacity}
          onChangeText={setCapacity}
          keyboardType="number-pad"
          inputComponent={BottomSheetTextInput}
        />
        <Text style={s.hint}>
          Aynı anda kaç randevu barındırabilir. İki koltuklu bir oda için 2 yaz.
        </Text>

        <Input
          label="Not (isteğe bağlı)"
          value={notes}
          onChangeText={setNotes}
          placeholder="Pencere kenarı, lazer cihazı burada"
          multiline
          inputComponent={BottomSheetTextInput}
        />

        {editing && (
          <View style={s.toggleRow}>
            <View style={{ flex: 1, marginRight: spacing[2] }}>
              <Text style={s.toggleLabel}>Aktif</Text>
              <Text style={s.hint}>Pasif kaynak yeni randevularda tahsis edilmez.</Text>
            </View>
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
            title="Kaynağı Sil"
            variant="ghost"
            onPress={handleDelete}
            fullWidth
            style={{ marginTop: spacing[2] }}
          />
        )}
      </AppBottomSheet>
    );
  },
);

// ─── Bakım dönemi formu ──────────────────────────────────────────────────────
interface BlackoutFormSheetProps {
  businessId: string | null;
  resource: PanelResource | null;
  onSaved: () => void;
}

const BlackoutFormSheet = forwardRef<GorhomBottomSheet, BlackoutFormSheetProps>(
  function BlackoutFormSheet({ businessId, resource, onSaved }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);
    const locale = getDateFnsLocale();

    const [startsAt, setStartsAt] = useState(new Date());
    const [endsAt, setEndsAt] = useState(new Date(Date.now() + 60 * 60 * 1000));
    const [picker, setPicker] = useState<'startDate' | 'startTime' | 'endDate' | 'endTime' | null>(null);
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
      const now = new Date();
      setStartsAt(now);
      setEndsAt(new Date(now.getTime() + 60 * 60 * 1000));
      setReason('');
      setPicker(null);
    }, [resource]);

    /** Tarih ve saat ayrı seçildiği için parçaları tek Date'te birleştirir. */
    const mergeDate = (base: Date, picked: Date, mode: 'date' | 'time'): Date => {
      const next = new Date(base);
      if (mode === 'date') {
        next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      } else {
        next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
      }
      return next;
    };

    const handleSave = async () => {
      if (!businessId || !resource) return;
      if (endsAt <= startsAt) {
        Toast.show({ type: 'error', text1: 'Bitiş, başlangıçtan sonra olmalı' });
        return;
      }
      setSaving(true);
      try {
        await api.post(`/api/businesses/${businessId}/resources/${resource.id}/blackouts`, {
          // Secilen saat Turkiye duvar saatidir; cihaz diliminde toISOString
          // yapilsaydi yurt disindaki telefonda kapatma araligi kayardi.
          startsAt: asIstanbulIso(startsAt),
          endsAt: asIstanbulIso(endsAt),
          reason: reason.trim() || null,
        });
        Toast.show({ type: 'success', text1: 'Bakım kaydı eklendi' });
        sheetRef.current?.close();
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
        title={resource ? `${resource.name} — Bakım Dönemi` : 'Bakım Dönemi'}
        snapPoints={['80%']}
        dismissKeyboardOnBlankTap
      >
        <Text style={s.hint}>
          Bu aralıkta kaynak kullanım dışı sayılır ve randevulara tahsis edilmez.
        </Text>

        <Text style={s.fieldLabel}>Başlangıç</Text>
        <View style={s.formRow}>
          <SheetTouchable style={s.dateBtn} onPress={() => setPicker('startDate')}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(startsAt, 'd MMM yyyy', { locale })}</Text>
          </SheetTouchable>
          <SheetTouchable style={s.dateBtn} onPress={() => setPicker('startTime')}>
            <Feather name="clock" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(startsAt, 'HH:mm')}</Text>
          </SheetTouchable>
        </View>

        <Text style={s.fieldLabel}>Bitiş</Text>
        <View style={s.formRow}>
          <SheetTouchable style={s.dateBtn} onPress={() => setPicker('endDate')}>
            <Feather name="calendar" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(endsAt, 'd MMM yyyy', { locale })}</Text>
          </SheetTouchable>
          <SheetTouchable style={s.dateBtn} onPress={() => setPicker('endTime')}>
            <Feather name="clock" size={14} color={colors.primary} />
            <Text style={s.dateBtnText}>{format(endsAt, 'HH:mm')}</Text>
          </SheetTouchable>
        </View>

        {picker && (
          <DateTimeField
            mode={picker === 'startTime' || picker === 'endTime' ? 'time' : 'date'}
            value={picker.startsWith('start') ? startsAt : endsAt}
            onChange={(picked) => {
              const mode = picker === 'startTime' || picker === 'endTime' ? 'time' : 'date';
              if (picker.startsWith('start')) {
                const next = mergeDate(startsAt, picked, mode);
                setStartsAt(next);
                // Bitiş başlangıcın gerisinde kalırsa kullanıcı 422 yemesin.
                if (endsAt <= next) setEndsAt(new Date(next.getTime() + 60 * 60 * 1000));
              } else {
                setEndsAt(mergeDate(endsAt, picked, mode));
              }
            }}
            onClose={() => setPicker(null)}
          />
        )}

        <Input
          label="Sebep (isteğe bağlı)"
          value={reason}
          onChangeText={setReason}
          placeholder="Cihaz bakımı"
          inputComponent={BottomSheetTextInput}
        />

        <Button
          title="Kaydet"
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
  mode, value, onChange, onClose,
}: {
  mode: 'date' | 'time';
  value: Date;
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
      onChange={(_, d) => {
        onClose();
        if (d) onChange(d);
      }}
    />
  );
}

// ─── Hizmet – kaynak eşlemesi ────────────────────────────────────────────────
interface ServiceMappingSheetProps {
  businessId: string | null;
  resources: PanelResource[];
  onSaved: () => void;
}

const ServiceMappingSheet = forwardRef<GorhomBottomSheet, ServiceMappingSheetProps>(
  function ServiceMappingSheet({ businessId, resources, onSaved }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);

    const [serviceId, setServiceId] = useState<string | null>(null);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);

    const { data: services } = useApiQuery<PanelService[]>(
      ['business-services-manage', businessId],
      `/api/businesses/${businessId}/services/manage`,
      { enabled: !!businessId },
    );

    const { data: requirements } = useApiQuery<ServiceResourceRequirements>(
      ['service-resource-requirements', businessId, serviceId],
      `/api/businesses/${businessId}/resources/service-requirements/${serviceId}`,
      { enabled: !!businessId && !!serviceId },
    );

    useEffect(() => {
      setSelectedIds(requirements?.serviceId === serviceId ? requirements.resourceIds : []);
    }, [requirements, serviceId]);

    const handleSave = async () => {
      if (!businessId || !serviceId) {
        Toast.show({ type: 'error', text1: 'Önce bir hizmet seç' });
        return;
      }
      setSaving(true);
      try {
        await api.put(
          `/api/businesses/${businessId}/resources/service-requirements/${serviceId}`,
          { resourceIds: selectedIds },
        );
        Toast.show({
          type: 'success',
          text1: selectedIds.length === 0 ? 'Hizmet artık kaynak gerektirmiyor' : 'Eşleme kaydedildi',
        });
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
        title="Hizmet – Kaynak Eşlemesi"
        snapPoints={['85%']}
        dismissKeyboardOnBlankTap
      >
        <View style={s.infoBox}>
          <Feather name="info" size={15} color={colors.primary} />
          <Text style={s.infoText}>
            Hiçbir kaynak seçmezsen bu hizmet KAYNAK GEREKTİRMEZ ve randevu akışı hiç
            değişmeden çalışır. Bu bir eksik ayar değil, geçerli bir seçimdir.
            Birden fazla seçersen randevu anında müsait olan ilki tahsis edilir.
          </Text>
        </View>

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

        <Text style={s.fieldLabel}>Kullanılabilecek kaynaklar</Text>
        {resources.length === 0 ? (
          <Text style={s.hint}>Önce en az bir kaynak oluştur.</Text>
        ) : (
          resources.map((r) => {
            const checked = selectedIds.includes(r.id);
            return (
              <SheetTouchable
                key={r.id}
                style={s.checkRow}
                onPress={() =>
                  setSelectedIds((prev) =>
                    checked ? prev.filter((id) => id !== r.id) : [...prev, r.id],
                  )
                }
              >
                <Feather
                  name={checked ? 'check-square' : 'square'}
                  size={18}
                  color={checked ? colors.primary : colors.textTertiary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={s.checkLabel}>{r.name}</Text>
                  <Text style={s.hint}>
                    {(TYPE_META[r.type] ?? TYPE_META.OTHER).label} · kapasite {r.capacity}
                    {r.isActive ? '' : ' · pasif'}
                  </Text>
                </View>
              </SheetTouchable>
            );
          })
        )}

        {serviceId && selectedIds.length === 0 && (
          <Text style={[s.hint, { marginTop: spacing[2], color: colors.textSecondary }]}>
            Seçim yok — kaydedersen bu hizmet kaynak gerektirmeyecek.
          </Text>
        )}

        <Button
          title="Eşlemeyi Kaydet"
          onPress={handleSave}
          loading={saving}
          disabled={!serviceId}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>
    );
  },
);

// ─── Styles ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing[4], paddingBottom: spacing[10] },
  introText: { fontSize: fontSize.xs, color: colors.textSecondary, lineHeight: 18, marginBottom: spacing[3] },
  mappingBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], padding: spacing[3], borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primaryLight + '30', marginBottom: spacing[4] },
  mappingBtnText: { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primary },

  card: { marginBottom: spacing[2] },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  typeIcon: { width: 38, height: 38, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  cardMeta: { fontSize: 11, color: colors.textTertiary, marginTop: spacing[2] },
  cardNote: { fontSize: 11, color: colors.textSecondary, marginTop: 2, fontStyle: 'italic' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[2] },
  tag: { paddingHorizontal: spacing[2], paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.surfaceContainerHigh },
  tagText: { fontSize: 11, fontWeight: fontWeight.semibold, color: colors.textSecondary },

  blackoutBox: { marginTop: spacing[3], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.border + '60' },
  blackoutHeading: { fontSize: 11, fontWeight: fontWeight.semibold, color: colors.textTertiary, marginBottom: spacing[2] },
  blackoutRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingVertical: spacing[1] },
  blackoutRange: { fontSize: fontSize.xs, color: colors.textPrimary },
  blackoutReason: { fontSize: 11, color: colors.textTertiary, marginTop: 1 },

  cardAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], marginTop: spacing[3], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.border + '60' },
  cardActionText: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary },

  formRow: { flexDirection: 'row', gap: spacing[3] },
  fieldLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginTop: spacing[4], marginBottom: spacing[2] },
  hint: { fontSize: 11, color: colors.textTertiary, lineHeight: 16 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  pill: { paddingHorizontal: spacing[3], paddingVertical: 9, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  pillActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pillText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium },
  pillTextActive: { color: colors.primary, fontWeight: fontWeight.semibold },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing[2] },
  toggleLabel: { fontSize: fontSize.sm, color: colors.textPrimary },

  dateBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], height: 42, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  dateBtnText: { fontSize: fontSize.xs, color: colors.textPrimary, fontWeight: fontWeight.medium },
  pickerBox: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, marginTop: spacing[2], overflow: 'hidden', backgroundColor: colors.surfaceContainerLowest },
  pickerDone: { alignItems: 'center', paddingVertical: spacing[3], borderTopWidth: 1, borderTopColor: colors.border },
  pickerDoneText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primary },

  infoBox: { flexDirection: 'row', gap: spacing[2], padding: spacing[3], borderRadius: radius.lg, backgroundColor: colors.primaryLight + '30', borderWidth: 1, borderColor: colors.primary + '55' },
  infoText: { flex: 1, fontSize: 11, color: colors.textSecondary, lineHeight: 16 },

  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingVertical: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.border + '55' },
  checkLabel: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(KaynaklarScreen, {
  any: [PERM.RESOURCES_VIEW],
  title: 'Kaynaklar',
});

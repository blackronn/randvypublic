import { useRef, useState } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { StyleSheet, Text, View, FlatList, Switch, RefreshControl, TouchableOpacity, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useAuthStore } from '@/stores/auth.store';
import { api } from '@/services/api';
import { Avatar, Button, Card, EmptyState, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { pickAndUploadStaffAvatar, deleteStaffAvatar } from '@/utils/avatar-upload';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { PanelService, PanelStaff } from '@/types/business-panel';

// Staff renk paleti
const COLOR_PALETTE = [
  '#6C47FF', '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4',
  '#FFEAA7', '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE',
];

export default function BusinessStaffScreen() {
  const queryClient = useQueryClient();
  const { businessId, isOwner } = useOwnedBusiness();
  const currentUser = useAuthStore((s) => s.user);
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<GorhomBottomSheet>(null);
  const editServicesSheetRef = useRef<GorhomBottomSheet>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [bio, setBio] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [editingStaff, setEditingStaff] = useState<PanelStaff | null>(null);

  const { data: staff, isLoading, refetch, isRefetching } = useApiQuery<PanelStaff[]>(
    ['business-staff-manage', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId },
  );

  const { data: services } = useApiQuery<PanelService[]>(
    ['business-services-manage', businessId],
    `/api/businesses/${businessId}/services/manage`,
    { enabled: !!businessId },
  );

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id],
    );
  };

  const openCreate = () => {
    setFirstName('');
    setLastName('');
    setBio('');
    setSelectedServiceIds([]);
    sheetRef.current?.expand();
  };

  const handleSave = async () => {
    if (!businessId || !firstName.trim() || !lastName.trim() || selectedServiceIds.length === 0) {
      Toast.show({ type: 'error', text1: 'Ad, soyad ve en az bir hizmet gerekli' });
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/businesses/${businessId}/staff`, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        bio: bio.trim() || undefined,
        serviceIds: selectedServiceIds,
      });
      Toast.show({ type: 'success', text1: 'Personel eklendi' });
      sheetRef.current?.close();
      void queryClient.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Kayıt başarısız' });
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailable = async (member: PanelStaff) => {
    if (!businessId) return;
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${member.id}/availability`, {});
      void queryClient.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    }
  };

  const handleUpdateColor = async (member: PanelStaff, color: string) => {
    if (!businessId) return;
    try {
      await api.put(`/api/businesses/${businessId}/staff/${member.id}`, { color });
      void queryClient.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Renk güncellenemedi' });
    }
  };

  const uploadPhoto = async (member: PanelStaff, source: 'library' | 'camera') => {
    if (!businessId) return;
    try {
      const result = await pickAndUploadStaffAvatar(businessId, member.id, source);
      if (!result) return; // cancel
      void queryClient.invalidateQueries();
      Toast.show({ type: 'success', text1: 'Fotoğraf güncellendi' });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Yükleme başarısız';
      Toast.show({ type: 'error', text1: msg });
    }
  };

  const deletePhoto = async (member: PanelStaff) => {
    if (!businessId) return;
    try {
      await deleteStaffAvatar(businessId, member.id);
      void queryClient.invalidateQueries();
      Toast.show({ type: 'success', text1: 'Fotoğraf silindi' });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Silinemedi';
      Toast.show({ type: 'error', text1: msg });
    }
  };

  const handleAvatarPress = (member: PanelStaff) => {
    const hasAvatar = !!member.avatarUrl;
    Alert.alert(
      `${member.firstName} ${member.lastName} — Profil Fotoğrafı`,
      'Bir işlem seçin',
      [
        { text: 'Galeriden Seç', onPress: () => void uploadPhoto(member, 'library') },
        { text: 'Fotoğraf Çek', onPress: () => void uploadPhoto(member, 'camera') },
        ...(hasAvatar
          ? [{ text: 'Fotoğrafı Sil', style: 'destructive' as const, onPress: () => void deletePhoto(member) }]
          : []),
        { text: 'İptal', style: 'cancel' as const },
      ],
    );
  };

  const openEditServices = (member: PanelStaff) => {
    setEditingStaff(member);
    setSelectedServiceIds(member.services.map((s) => s.id));
    editServicesSheetRef.current?.expand();
  };

  const handleSaveServices = async () => {
    if (!businessId || !editingStaff) return;
    setSaving(true);
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${editingStaff.id}/services`, {
        serviceIds: selectedServiceIds,
      });
      Toast.show({ type: 'success', text1: 'Hizmetler güncellendi' });
      editServicesSheetRef.current?.close();
      void queryClient.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Personel"
        right={isOwner ? (
          <TouchableOpacity onPress={openCreate} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather name="plus" size={22} color={colors.primary} />
          </TouchableOpacity>
        ) : undefined}
      />

      <FlatList
        data={staff ?? []}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<EmptyState title="Personel yok" description="Ekibinizi oluşturun." />}
        renderItem={({ item }) => {
          const isMe = item.services !== undefined && !!currentUser &&
            (staff ?? []).find((s) => s.id === item.id);
          const canEditServices = isOwner || true; // staff always sees edit services button
          return (
            <Card padding="md" style={styles.card}>
              <View style={styles.row}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => isOwner && handleAvatarPress(item)}
                  disabled={!isOwner}
                >
                  <Avatar firstName={item.firstName} lastName={item.lastName} source={item.avatarUrl} size="md" />
                  {isOwner && (
                    <View style={styles.cameraBadge}>
                      <Feather name="camera" size={10} color={colors.white} />
                    </View>
                  )}
                </TouchableOpacity>
                <View style={{ flex: 1, marginLeft: spacing[3] }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <View style={[styles.colorDot, { backgroundColor: item.color ?? colors.primary }]} />
                    <Text style={styles.name}>
                      {item.firstName} {item.lastName}
                    </Text>
                    {item.isOwner && (
                      <View style={styles.ownerBadge}>
                        <Feather name="star" size={9} color="#92400e" />
                        <Text style={styles.ownerBadgeText}>SAHİP</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.meta}>
                    {item.services.length} hizmet
                    {item.isAvailable === false ? ' · Müsait değil' : ''}
                  </Text>
                </View>
                {(isOwner || true) && (
                  <Switch
                    value={item.isAvailable !== false}
                    onValueChange={() => toggleAvailable(item)}
                    trackColor={{ false: colors.border, true: colors.primaryLight }}
                    thumbColor={item.isAvailable !== false ? colors.primary : colors.outline}
                  />
                )}
              </View>

              {/* Renk paleti (sadece owner) */}
              {isOwner && (
                <View style={styles.colorRow}>
                  {COLOR_PALETTE.map((c) => (
                    <TouchableOpacity
                      key={c}
                      style={[
                        styles.colorSwatch,
                        { backgroundColor: c },
                        (item.color ?? '#6C47FF') === c && styles.colorSwatchActive,
                      ]}
                      onPress={() => handleUpdateColor(item, c)}
                    />
                  ))}
                </View>
              )}

              {/* Hizmetleri düzenle */}
              <Button
                title="Hizmetleri Düzenle"
                variant="ghost"
                size="sm"
                onPress={() => openEditServices(item)}
                style={{ alignSelf: 'flex-start', marginTop: spacing[2] }}
              />
            </Card>
          );
        }}
      />

      <AppBottomSheet
        ref={sheetRef}
        title="Personel Ekle"
        snapPoints={['85%']}
        footer={
          <Button title="Kaydet" onPress={handleSave} loading={saving} fullWidth />
        }
      >
        <Input label="Ad" value={firstName} onChangeText={setFirstName} />
        <Input label="Soyad" value={lastName} onChangeText={setLastName} />
        <Input label="Bio" value={bio} onChangeText={setBio} multiline />
        <Text style={styles.label}>Hizmetler</Text>
        {(services ?? []).filter((s) => s.isActive).map((s) => (
          <Button
            key={s.id}
            title={s.name}
            variant={selectedServiceIds.includes(s.id) ? 'primary' : 'outline'}
            onPress={() => toggleService(s.id)}
            fullWidth
            style={{ marginBottom: spacing[2] }}
          />
        ))}
      </AppBottomSheet>

      {/* ── Hizmet Düzenleme Sheet ── */}
      <AppBottomSheet
        ref={editServicesSheetRef}
        title={editingStaff ? `${editingStaff.firstName} — Hizmetler` : 'Hizmetler'}
        snapPoints={['85%']}
        footer={
          <Button
            title="Kaydet"
            onPress={handleSaveServices}
            loading={saving}
            fullWidth
          />
        }
      >
        <Text style={styles.subLabel}>Hangi hizmetleri sunuyor?</Text>
        {(services ?? []).filter((s) => s.isActive).map((s) => (
          <Button
            key={s.id}
            title={s.name}
            variant={selectedServiceIds.includes(s.id) ? 'primary' : 'outline'}
            onPress={() => toggleService(s.id)}
            fullWidth
            style={{ marginBottom: spacing[2] }}
          />
        ))}
      </AppBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerRow: { padding: spacing[4], paddingBottom: 0 },
  list: { padding: spacing[4], paddingBottom: spacing[10] },
  card: { marginBottom: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  meta: { fontSize: fontSize.sm, color: colors.textSecondary },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.medium as any, color: colors.textPrimary, marginVertical: spacing[2] },
  subLabel: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: spacing[3] },
  colorDot: { width: 10, height: 10, borderRadius: 5 },

  // Sahip (owner) rozeti — "SAHİP" yazısı + yıldız ikonu
  ownerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: '#fef3c7',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  ownerBadgeText: {
    fontSize: 9,
    fontWeight: '700' as any,
    color: '#92400e',
    letterSpacing: 0.5,
  },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing[3] },
  colorSwatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  colorSwatchActive: {
    borderWidth: 2.5,
    borderColor: colors.textPrimary,
  },

  // Avatar üstüne kamera badge
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
  },
});

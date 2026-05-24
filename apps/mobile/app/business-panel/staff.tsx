import { useRef, useState } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { StyleSheet, Text, View, FlatList, Switch, RefreshControl } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Avatar, Button, Card, EmptyState, Input, LoadingSpinner } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { PanelService, PanelStaff } from '@/types/business-panel';

export default function BusinessStaffScreen() {
  const queryClient = useQueryClient();
  const { businessId, isOwner } = useOwnedBusiness();
  const sheetRef = useRef<GorhomBottomSheet>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [bio, setBio] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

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

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={styles.container}>
      {isOwner && (
        <View style={styles.headerRow}>
          <Button title="Personel Ekle" onPress={openCreate} />
        </View>
      )}

      <FlatList
        data={staff ?? []}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<EmptyState title="Personel yok" description="Ekibinizi oluşturun." />}
        renderItem={({ item }) => (
          <Card padding="md" style={styles.card}>
            <View style={styles.row}>
              <Avatar firstName={item.firstName} lastName={item.lastName} source={item.avatarUrl} size="md" />
              <View style={{ flex: 1, marginLeft: spacing[3] }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[styles.colorDot, { backgroundColor: item.color ?? colors.primary }]} />
                  <Text style={styles.name}>
                    {item.firstName} {item.lastName}
                  </Text>
                </View>
                <Text style={styles.meta}>
                  {item.services.length} hizmet
                  {item.isAvailable === false ? ' · Müsait değil' : ''}
                </Text>
              </View>
              {isOwner && (
                <Switch
                  value={item.isAvailable !== false}
                  onValueChange={() => toggleAvailable(item)}
                  trackColor={{ false: colors.border, true: colors.primaryLight }}
                  thumbColor={item.isAvailable !== false ? colors.primary : colors.outline}
                />
              )}
            </View>
          </Card>
        )}
      />

      <AppBottomSheet ref={sheetRef} title="Personel Ekle" snapPoints={['80%']}>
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
        <Button title="Kaydet" onPress={handleSave} loading={saving} fullWidth style={{ marginTop: spacing[4] }} />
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
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary, marginVertical: spacing[2] },
  colorDot: { width: 10, height: 10, borderRadius: 5 },
});

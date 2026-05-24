import { useRef, useState } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  Switch,
  RefreshControl,
  Alert,
  TouchableOpacity,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Button, Card, EmptyState, Input, LoadingSpinner } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';
import type { PanelService } from '@/types/business-panel';

export default function BusinessServicesScreen() {
  const queryClient = useQueryClient();
  const { businessId, isOwner } = useOwnedBusiness();
  const sheetRef = useRef<GorhomBottomSheet>(null);
  const [editing, setEditing] = useState<PanelService | null>(null);
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('30');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: services, isLoading, refetch, isRefetching } = useApiQuery<PanelService[]>(
    ['business-services-manage', businessId],
    `/api/businesses/${businessId}/services/manage`,
    { enabled: !!businessId },
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDuration('30');
    setPrice('');
    setDescription('');
    sheetRef.current?.expand();
  };

  const openEdit = (service: PanelService) => {
    setEditing(service);
    setName(service.name);
    setDuration(String(service.durationMinutes));
    setPrice(String(service.price));
    setDescription(service.description ?? '');
    sheetRef.current?.expand();
  };

  const handleSave = async () => {
    if (!businessId || !name.trim() || !price) return;
    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        description: description.trim() || undefined,
        durationMinutes: Number(duration) || 30,
        price: Number(price),
      };
      if (editing) {
        await api.put(`/api/businesses/${businessId}/services/${editing.id}`, body);
        Toast.show({ type: 'success', text1: 'Hizmet güncellendi' });
      } else {
        await api.post(`/api/businesses/${businessId}/services`, body);
        Toast.show({ type: 'success', text1: 'Hizmet eklendi' });
      }
      sheetRef.current?.close();
      void queryClient.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Kayıt başarısız' });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (service: PanelService, isActive: boolean) => {
    if (!businessId) return;
    try {
      await api.put(`/api/businesses/${businessId}/services/${service.id}`, { isActive });
      void queryClient.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    }
  };

  const handleDelete = (service: PanelService) => {
    Alert.alert('Hizmeti pasifleştir', `${service.name} pasif yapılsın mı?`, [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Pasifleştir',
        style: 'destructive',
        onPress: async () => {
          await api.delete(`/api/businesses/${businessId}/services/${service.id}`);
          Toast.show({ type: 'success', text1: 'Hizmet pasifleştirildi' });
          void queryClient.invalidateQueries();
        },
      },
    ]);
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={styles.container}>
      {isOwner && (
        <View style={styles.headerRow}>
          <Button title="Yeni Hizmet" onPress={openCreate} leftIcon={<Feather name="plus" size={18} color={colors.white} />} />
        </View>
      )}

      <FlatList
        data={services ?? []}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <EmptyState title="Hizmet yok" description="İlk hizmetinizi ekleyin." />
        }
        renderItem={({ item }) => (
          <Card padding="md" style={styles.card}>
            <View style={styles.cardRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.meta}>
                  {item.durationMinutes} dk · ₺{item.price.toLocaleString('tr-TR')}
                </Text>
              </View>
              {isOwner && (
                <>
                  <Switch
                    value={item.isActive}
                    onValueChange={(v) => toggleActive(item, v)}
                  />
                  <TouchableOpacity onPress={() => openEdit(item)} style={{ marginLeft: spacing[2] }}>
                    <Feather name="edit-2" size={20} color={colors.primary} />
                  </TouchableOpacity>
                </>
              )}
            </View>
            {isOwner && (
              <Button
                title="Pasifleştir"
                variant="ghost"
                size="sm"
                onPress={() => handleDelete(item)}
                style={{ alignSelf: 'flex-start', marginTop: spacing[2] }}
              />
            )}
          </Card>
        )}
      />

      <AppBottomSheet ref={sheetRef} title={editing ? 'Hizmet Düzenle' : 'Yeni Hizmet'} snapPoints={['70%']}>
        <Input label="İsim" value={name} onChangeText={setName} />
        <Input label="Süre (dk)" value={duration} onChangeText={setDuration} keyboardType="number-pad" />
        <Input label="Fiyat (₺)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
        <Input label="Açıklama" value={description} onChangeText={setDescription} multiline />
        <Button title="Kaydet" onPress={handleSave} loading={saving} fullWidth style={{ marginTop: spacing[4] }} />
      </AppBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerRow: { padding: spacing[4], paddingBottom: 0 },
  list: { padding: spacing[4], gap: spacing[3], paddingBottom: spacing[10] },
  card: { marginBottom: spacing[2] },
  cardRow: { flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  meta: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
});

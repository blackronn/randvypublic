import { useMemo, useRef, useState } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { Modal, Platform, Share, StyleSheet, Text, View, FlatList, Switch, RefreshControl, TouchableOpacity, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERM } from '@/constants/permissions';
import { useAuthStore } from '@/stores/auth.store';
import { api } from '@/services/api';
import { Avatar, Button, Card, EmptyState, Input, LoadingSpinner, PermissionDenied, ScreenHeader } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { pickAndUploadStaffAvatar, deleteStaffAvatar } from '@/utils/avatar-upload';
import { setClipboardString } from '@/utils/safe-clipboard';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { PanelService, PanelStaff } from '@/types/business-panel';

// Staff renk paleti
const COLOR_PALETTE = [
  '#6C47FF', '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4',
  '#FFEAA7', '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE',
];

export default function BusinessStaffScreen() {
  const queryClient = useQueryClient();
  const { businessId } = useOwnedBusiness();
  const router = useRouter();
  // Rol degil YETKI karar veriyor: sahibin disinda da personel yonetebilen
  // biri olabilir. Sahip kendini kisitlamadiysa `useMyPermissions` ona her
  // seye true doner; kisitladiysa kendi listesi gecerlidir.
  const perm = useMyPermissions();
  const canManageStaff = perm.has(PERM.STAFF_MANAGE);
  const canEditAnyServices = perm.has(PERM.STAFF_SERVICES_MANAGE);
  const canViewPermissions = perm.has(PERM.STAFF_PERMISSIONS_VIEW);
  const currentUser = useAuthStore((s) => s.user);
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<GorhomBottomSheet>(null);
  const editServicesSheetRef = useRef<GorhomBottomSheet>(null);
  const editProfileSheetRef = useRef<GorhomBottomSheet>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingStaff, setEditingStaff] = useState<PanelStaff | null>(null);
  /** Kişisel bilgileri düzenlenen personel ve form alanları. */
  const [editingProfile, setEditingProfile] = useState<PanelStaff | null>(null);
  const [profileFirstName, setProfileFirstName] = useState('');
  const [profileLastName, setProfileLastName] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  // Yeni hesap oluşturulduğunda gösterilecek geçici şifre + email modali
  const [credentials, setCredentials] = useState<{ email: string; tempPassword: string } | null>(null);

  const { data: staff, isLoading, error: staffError, refetch, isRefetching } = useApiQuery<PanelStaff[]>(
    ['business-staff-manage', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId },
  );

  const { data: services } = useApiQuery<PanelService[]>(
    ['business-services-manage', businessId],
    `/api/businesses/${businessId}/services/manage`,
    { enabled: !!businessId },
  );

  const staffList = useMemo(
    () => (staff ?? []).map((member) => ({
      ...member,
      services: Array.isArray(member.services) ? member.services : [],
    })),
    [staff],
  );

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id],
    );
  };

  const openCreate = () => {
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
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
      const res = await api.post<{ data: { tempPassword?: string; email?: string } }>(
        `/api/businesses/${businessId}/staff`,
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          bio: bio.trim() || undefined,
          serviceIds: selectedServiceIds,
        },
      );
      sheetRef.current?.close();
      void queryClient.invalidateQueries();
      // Email girildiyse backend tempPassword döner — sahibine göster
      const tempPwd = res.data?.data?.tempPassword;
      const createdEmail = res.data?.data?.email;
      if (tempPwd && createdEmail) {
        setCredentials({ email: createdEmail, tempPassword: tempPwd });
      } else {
        Toast.show({ type: 'success', text1: 'Personel eklendi' });
      }
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? 'Kayıt başarısız';
      Toast.show({ type: 'error', text1: msg });
    } finally {
      setSaving(false);
    }
  };

  const copyCredentials = async () => {
    if (!credentials) return;
    const copied = await setClipboardString(
      `E-posta: ${credentials.email}\nGeçici Şifre: ${credentials.tempPassword}`,
    );
    if (copied) Toast.show({ type: 'success', text1: 'Kopyalandı' });
  };

  const shareCredentials = async () => {
    if (!credentials) return;
    try {
      await Share.share({
        message: `Randvy giriş bilgilerin:\n\nE-posta: ${credentials.email}\nGeçici Şifre: ${credentials.tempPassword}\n\nİlk girişte yeni şifre belirlemen istenecek.`,
      });
    } catch {
      /* paylaşım iptal */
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
    // Yalnızca hâlâ aktif olan hizmetleri seçili getir. Personel sonradan
    // pasifleştirilmiş bir hizmete bağlı kalmışsa o id listede görünmüyor
    // (liste aktifleri filtreliyor), kaldırılamıyor ama kaydederken
    // gönderiliyordu; backend pasif hizmeti reddedip 422 döndürüyordu.
    const activeIds = new Set((services ?? []).filter((s) => s.isActive).map((s) => s.id));
    setSelectedServiceIds((member.services ?? []).map((s) => s.id).filter((id) => activeIds.has(id)));
    editServicesSheetRef.current?.expand();
  };

  const openEditProfile = (member: PanelStaff) => {
    setEditingProfile(member);
    setProfileFirstName(member.firstName);
    setProfileLastName(member.lastName);
    setProfileBio(member.bio ?? '');
    editProfileSheetRef.current?.expand();
  };

  /**
   * Ad, soyad ve bio güncellenir. E-posta/telefon burada yok: onlar personelin
   * bağlı kullanıcı hesabında tutuluyor, personel kaydında değil.
   */
  const handleSaveProfile = async () => {
    if (!businessId || !editingProfile) return;
    if (!profileFirstName.trim() || !profileLastName.trim()) {
      Toast.show({ type: 'error', text1: 'Ad ve soyad zorunlu' });
      return;
    }
    setSavingProfile(true);
    try {
      await api.put(`/api/businesses/${businessId}/staff/${editingProfile.id}`, {
        firstName: profileFirstName.trim(),
        lastName: profileLastName.trim(),
        bio: profileBio.trim() || null,
      });
      Toast.show({ type: 'success', text1: 'Bilgiler güncellendi' });
      editProfileSheetRef.current?.close();
      setEditingProfile(null);
      void queryClient.invalidateQueries();
    } catch (e: any) {
      Toast.show({
        type: 'error',
        text1: 'Güncellenemedi',
        text2: e?.response?.data?.message ?? e?.response?.data?.error,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveServices = async () => {
    if (!businessId || !editingStaff) return;
    setSaving(true);
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${editingStaff.id}/services`, {
        // Tekrar eden id backend'de sayı karşılaştırmasına takılıp 422 üretiyor.
        serviceIds: [...new Set(selectedServiceIds)],
      });
      Toast.show({ type: 'success', text1: 'Hizmetler güncellendi' });
      editServicesSheetRef.current?.close();
      void queryClient.invalidateQueries();
    } catch (e: any) {
      // Genel mesaj yerine backend'in sebebini göster; aksi halde neyin
      // reddedildiği görünmüyor.
      Toast.show({
        type: 'error',
        text1: 'Güncelleme başarısız',
        text2: e?.response?.data?.message ?? e?.message ?? undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStaff = (member: PanelStaff) => {
    if (!businessId || member.isOwner || deletingId) return;
    Alert.alert(
      'Personeli kaldır',
      `${member.firstName} ${member.lastName} pasifleştirilecek. Eski randevu ve rapor kayıtları korunur.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Kaldır',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setDeletingId(member.id);
              try {
                await api.delete(`/api/businesses/${businessId}/staff/${member.id}`);
                Toast.show({ type: 'success', text1: 'Personel kaldırıldı' });
                void queryClient.invalidateQueries({ queryKey: ['business-staff-manage', businessId] });
                // Menudeki "Isletmeni tamamla" karti sahip disindaki aktif
                // personeli sayar; son personel kaldirilinca adim geri acilir.
                void queryClient.invalidateQueries({ queryKey: ['business-setup-status', businessId] });
              } catch (e: any) {
                const msg = e?.response?.data?.message ?? 'Personel kaldırılamadı';
                const appointments = e?.response?.data?.details?.appointments;
                const count = Array.isArray(appointments) ? appointments.length : 0;
                Alert.alert(
                  'Personel kaldırılamadı',
                  count > 0
                    ? `${msg}\n\nEngelleyen randevu sayısı: ${count}. Önce bu randevuları iptal edin veya başka personele aktarın.`
                    : msg,
                );
              } finally {
                setDeletingId(null);
              }
            })();
          },
        },
      ],
    );
  };

  // Ekibi gormek ayri bir yetki. Yetkisi olmayan personel bu ekrana derin
  // baglantiyla gelse bile sunucu yalnizca kendi kaydini donuyor; kapiyi
  // burada da tutup sebebini yaziyoruz.
  if (!perm.isLoading && !perm.has(PERM.STAFF_VIEW)) {
    return <PermissionDenied title="Personel" />;
  }

  if (isLoading || perm.isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Personel"
        right={canManageStaff ? (
          <TouchableOpacity onPress={openCreate} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather name="plus" size={22} color={colors.primary} />
          </TouchableOpacity>
        ) : undefined}
      />

      <FlatList
        data={staffList}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        contentContainerStyle={styles.list}
        ListHeaderComponent={staffError ? (
          <View style={styles.errorBox}>
            <Feather name="alert-circle" size={16} color={colors.error} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorTitle}>Personel bilgileri yüklenemedi</Text>
              <Text style={styles.errorText}>Sunucu bağlantısını veya yetkileri kontrol et.</Text>
            </View>
            <TouchableOpacity onPress={() => void refetch()} style={styles.retryBtn}>
              <Text style={styles.retryText}>Tekrar dene</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        ListEmptyComponent={<EmptyState title="Personel yok" description="Ekibinizi oluşturun." />}
        renderItem={({ item }) => {
          const isMe = !!item.userId && item.userId === currentUser?.id;
          const canManageMember = canManageStaff;
          // Kendi hizmet listesini herkes duzenler; baskasininki ayri yetki.
          const canEditServices = canEditAnyServices || isMe;
          // Sahip artik KENDI yetkilerini kisabiliyor (kullanmadigi ekranlari
          // kapatip paneli sadelestirmek icin), o satirin dugmesi de cikar.
          // Baska birinin sahibin listesine dokunmasi icin sebep yok.
          const canOpenPermissions = canViewPermissions && (!item.isOwner || perm.isOwner);
          return (
            <Card padding="md" style={styles.card}>
              <View style={styles.row}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => (canManageStaff || isMe) && handleAvatarPress(item)}
                  disabled={!canManageStaff && !isMe}
                >
                  <Avatar firstName={item.firstName} lastName={item.lastName} source={item.avatarUrl} size="md" />
                  {(canManageStaff || isMe) && (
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
                {canEditServices && (
                  <Switch
                    value={item.isAvailable !== false}
                    onValueChange={() => toggleAvailable(item)}
                    trackColor={{ false: colors.border, true: colors.primaryLight }}
                    thumbColor={item.isAvailable !== false ? colors.primary : colors.outline}
                  />
                )}
              </View>

              {/* Renk paleti — personel kaydini duzenleyebilenlere acik. */}
              {canManageMember && (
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

              {/* Duzenleme aksiyonlari — her biri kendi yetkisine bagli. */}
              <View style={styles.actionRow}>
                {canEditServices && (
                  <Button
                    title="Hizmetleri Düzenle"
                    variant="ghost"
                    size="sm"
                    onPress={() => openEditServices(item)}
                  />
                )}
                {canManageMember && (
                  <Button
                    title="Bilgileri Düzenle"
                    variant="ghost"
                    size="sm"
                    onPress={() => openEditProfile(item)}
                  />
                )}
                {canOpenPermissions && (
                  <Button
                    title="Yetkiler"
                    variant="ghost"
                    size="sm"
                    onPress={() =>
                      router.push({
                        pathname: '/business-panel/staff-yetkiler',
                        params: { staffId: item.id },
                      } as any)
                    }
                  />
                )}
              </View>
              {canManageMember && !item.isOwner && (
                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() => handleDeleteStaff(item)}
                  disabled={deletingId === item.id}
                >
                  <Feather name="trash-2" size={14} color={colors.error} />
                  <Text style={styles.deleteBtnText}>
                    {deletingId === item.id ? 'Kaldırılıyor...' : 'Personeli Kaldır'}
                  </Text>
                </TouchableOpacity>
              )}
            </Card>
          );
        }}
      />

      <AppBottomSheet
        ref={sheetRef}
        title="Personel Ekle"
        snapPoints={['90%']}
        dismissKeyboardOnBlankTap
        footer={
          <Button title="Kaydet" onPress={handleSave} loading={saving} fullWidth />
        }
      >
        <Input label="Ad" value={firstName} onChangeText={setFirstName} inputComponent={BottomSheetTextInput} />
        <Input label="Soyad" value={lastName} onChangeText={setLastName} inputComponent={BottomSheetTextInput} />
        <Input
          label="E-posta (girersen hesap oluşturulur — ilk girişte yeni şifre belirleyecek)"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          placeholder="personel@ornek.com"
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Telefon (opsiyonel)"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="+90 5XX XXX XX XX"
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Bio (opsiyonel)"
          value={bio}
          onChangeText={setBio}
          multiline
          inputComponent={BottomSheetTextInput}
        />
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

      {/* ── Personel Bilgileri Sheet ── */}
      <AppBottomSheet
        ref={editProfileSheetRef}
        title={
          editingProfile
            ? `${editingProfile.firstName} ${editingProfile.lastName}`
            : 'Bilgileri Düzenle'
        }
        snapPoints={['70%']}
        dismissKeyboardOnBlankTap
        footer={
          <Button title="Kaydet" onPress={handleSaveProfile} loading={savingProfile} fullWidth />
        }
      >
        <Input
          label="Ad"
          value={profileFirstName}
          onChangeText={setProfileFirstName}
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Soyad"
          value={profileLastName}
          onChangeText={setProfileLastName}
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Bio (opsiyonel)"
          value={profileBio}
          onChangeText={setProfileBio}
          multiline
          inputComponent={BottomSheetTextInput}
        />
        <Text style={styles.hint}>
          E-posta ve telefon personelin kendi hesabına ait; buradan değiştirilemez.
        </Text>
      </AppBottomSheet>

      {/* ── Hizmet Düzenleme Sheet ── */}
      <AppBottomSheet
        ref={editServicesSheetRef}
        title={editingStaff ? `${editingStaff.firstName} — Hizmetler` : 'Hizmetler'}
        snapPoints={['90%']}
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

      {/* ── Yeni hesap geçici şifre modali ── */}
      <Modal
        visible={!!credentials}
        transparent
        animationType="fade"
        onRequestClose={() => setCredentials(null)}
      >
        <View style={credStyles.overlay}>
          <View style={credStyles.card}>
            <View style={credStyles.iconBadge}>
              <Feather name="check" size={28} color={colors.white} />
            </View>
            <Text style={credStyles.title}>Personel hesabı oluşturuldu</Text>
            <Text style={credStyles.subtitle}>
              Aşağıdaki bilgileri personele güvenli bir şekilde ilet. Bu ekran bir daha
              gösterilmeyecek — ilk girişte yeni şifre belirlemesi istenecek.
            </Text>

            <View style={credStyles.field}>
              <Text style={credStyles.fieldLabel}>E-POSTA</Text>
              <Text style={credStyles.fieldValue} selectable>{credentials?.email}</Text>
            </View>
            <View style={credStyles.field}>
              <Text style={credStyles.fieldLabel}>GEÇİCİ ŞİFRE</Text>
              <Text style={[credStyles.fieldValue, credStyles.pwd]} selectable>
                {credentials?.tempPassword}
              </Text>
            </View>

            <View style={credStyles.actions}>
              <TouchableOpacity style={[credStyles.btn, credStyles.btnGhost]} onPress={copyCredentials}>
                <Feather name="copy" size={15} color={colors.textPrimary} />
                <Text style={credStyles.btnGhostText}>Kopyala</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[credStyles.btn, credStyles.btnGhost]} onPress={shareCredentials}>
                <Feather name="share-2" size={15} color={colors.textPrimary} />
                <Text style={credStyles.btnGhostText}>Paylaş</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={[credStyles.btn, credStyles.btnPrimary]} onPress={() => setCredentials(null)}>
              <Text style={credStyles.btnPrimaryText}>Bilgileri Sakladım, Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const credStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: spacing[4] },
  card: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: spacing[5],
    alignItems: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 24 },
      android: { elevation: 12 },
    }),
  },
  iconBadge: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center', marginBottom: spacing[3],
  },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary, textAlign: 'center' },
  subtitle: {
    fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center',
    marginTop: spacing[2], marginBottom: spacing[4], lineHeight: 20,
  },
  field: {
    width: '100%', backgroundColor: colors.background, borderRadius: radius.lg,
    padding: spacing[3], marginBottom: spacing[2],
    borderWidth: 1, borderColor: colors.border + '60',
  },
  fieldLabel: { fontSize: 10, fontWeight: fontWeight.bold, color: colors.textTertiary, letterSpacing: 1.5 },
  fieldValue: { fontSize: fontSize.md, color: colors.textPrimary, marginTop: 4 },
  pwd: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }), fontWeight: fontWeight.bold },
  actions: { flexDirection: 'row', gap: spacing[2], width: '100%', marginTop: spacing[3] },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: radius.lg, flex: 1 },
  btnGhost: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border + '60' },
  btnGhostText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  btnPrimary: { backgroundColor: colors.primary, marginTop: spacing[3], width: '100%' },
  btnPrimaryText: { color: colors.white, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerRow: { padding: spacing[4], paddingBottom: 0 },
  list: { padding: spacing[4], paddingBottom: spacing[10] },
  card: { marginBottom: spacing[2] },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
    padding: spacing[3],
    marginBottom: spacing[3],
    borderRadius: radius.lg,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  errorTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.bold as any, color: colors.error },
  errorText: { fontSize: fontSize.xs, color: '#991b1b', marginTop: 2 },
  retryBtn: {
    paddingHorizontal: spacing[2],
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  retryText: { fontSize: fontSize.xs, color: colors.error, fontWeight: fontWeight.semibold as any },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  meta: { fontSize: fontSize.sm, color: colors.textSecondary },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.medium as any, color: colors.textPrimary, marginVertical: spacing[2] },
  hint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: spacing[2], lineHeight: 17 },
  actionRow: {
    flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap',
    gap: spacing[2], marginTop: spacing[2],
  },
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
  deleteBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing[1],
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  deleteBtnText: { fontSize: fontSize.sm, color: colors.error, fontWeight: fontWeight.semibold as any },
});

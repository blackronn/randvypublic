import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as Contacts from 'expo-contacts';
import Toast from 'react-native-toast-message';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERM } from '@/constants/permissions';
import { LoadingSpinner } from '@/components/ui';
import { api } from '@/services/api';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  totalAppointments?: number;
  lastAppointmentAt?: string | null;
  totalSpent?: number;
  notes?: string | null;
  isBlocked: boolean;
}

interface CustomersResp {
  total: number;
  customers: Customer[];
}

function initials(c: Customer) {
  return `${c.firstName?.[0] ?? ''}${c.lastName?.[0] ?? ''}`.toUpperCase() || '?';
}

// Renk hash — müşteriye tutarlı avatar rengi
const AVATAR_COLORS = [
  '#6C47FF', '#10b981', '#f59e0b', '#ef4444',
  '#3b82f6', '#ec4899', '#14b8a6', '#f97316',
];
function avatarColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

function apiErrorMessage(error: unknown, fallback: string): string {
  if (typeof error !== 'object' || error === null || !('response' in error)) return fallback;
  const response = (error as {
    response?: { data?: { message?: unknown; error?: unknown } };
  }).response;
  const message = response?.data?.message ?? response?.data?.error;
  return typeof message === 'string' ? message : fallback;
}

export default function MusterilerScreen() {
  const insets = useSafeAreaInsets();
  const { businessId } = useOwnedBusiness();
  // Musteri defterindeki her aksiyon ayri bir yetki: ekleme, rehberden aktarim
  // ve engelleme ayni kisiye acik olmak zorunda degil.
  const perm = useMyPermissions();
  const canAdd = perm.has(PERM.CUSTOMERS_MANAGE);
  const canImport = perm.has(PERM.CUSTOMERS_IMPORT);
  const qc = useQueryClient();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [openWithContacts, setOpenWithContacts] = useState(false);
  const [selected, setSelected] = useState<Customer | null>(null);

  // Aramayı debounce et — her harfte istek atma
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  const { data, isLoading, error, refetch } = useApiQuery<CustomersResp>(
    ['biz-manual-customers', businessId, debouncedQuery],
    `/api/businesses/${businessId}/customers${debouncedQuery.trim() ? `?search=${encodeURIComponent(debouncedQuery.trim())}` : ''}`,
    // keepPreviousData: arama değişince ekranı (ve klavyeyi) söküp spinner GÖSTERME;
    // önceki sonuçları koru, arka planda güncelle. (Klavyenin kapanma bug'ının kök çözümü.)
    { enabled: !!businessId, placeholderData: keepPreviousData },
  );

  const customers = data?.customers ?? [];

  const refresh = () =>
    qc.invalidateQueries({ queryKey: ['biz-manual-customers', businessId] });

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      {/* ── Header ── */}
      <View style={s.header}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Müşteriler</Text>
          {customers.length > 0 && <Text style={s.count}>{customers.length} kişi</Text>}
        </View>
        {canImport && (
          <TouchableOpacity
            style={s.contactsBtn}
            activeOpacity={0.8}
            onPress={() => { setOpenWithContacts(true); setModalOpen(true); }}
          >
            <Feather name="book-open" size={18} color={colors.primary} />
          </TouchableOpacity>
        )}
        {canAdd && (
          <TouchableOpacity
            style={s.addBtn}
            activeOpacity={0.8}
            onPress={() => { setOpenWithContacts(false); setModalOpen(true); }}
          >
            <Feather name="plus" size={18} color={colors.white} />
            <Text style={s.addBtnText}>Yeni</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ── Arama ── */}
      <View style={s.searchBox}>
        <Feather name="search" size={16} color={colors.textTertiary} style={s.searchIcon} />
        <TextInput
          style={s.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="İsim, telefon veya e-posta..."
          placeholderTextColor={colors.textTertiary}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
        />
      </View>

      {/* ── Liste ── */}
      <FlatList
        data={customers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          /*
            Hata durumunu "müşteri yok" diye göstermek yanlış: liste sorgusu
            patladığında müşteriler silinmiş gibi görünüyordu. Artık hata
            ayrı gösteriliyor ve tekrar denenebiliyor.
          */
          error ? (
            <View style={s.empty}>
              <Feather name="alert-circle" size={40} color={colors.error} />
              <Text style={s.emptyText}>Müşteriler yüklenemedi</Text>
              <Text style={s.emptyHint}>
                {apiErrorMessage(error, 'Bağlantı kurulamadı.')}
              </Text>
              <TouchableOpacity style={s.emptyCta} activeOpacity={0.8} onPress={() => void refetch()}>
                <Feather name="refresh-cw" size={14} color={colors.primary} />
                <Text style={s.emptyCtaText}>Tekrar dene</Text>
              </TouchableOpacity>
            </View>
          ) : (
          <View style={s.empty}>
            <Feather name="users" size={40} color={colors.textTertiary} />
            <Text style={s.emptyText}>
              {query ? 'Eşleşen müşteri bulunamadı' : 'Henüz müşteri yok'}
            </Text>
            {!query && canAdd && (
              <TouchableOpacity
                style={s.emptyCta}
                activeOpacity={0.8}
                onPress={() => setModalOpen(true)}
              >
                <Feather name="plus" size={14} color={colors.primary} />
                <Text style={s.emptyCtaText}>İlk müşteriyi ekle</Text>
              </TouchableOpacity>
            )}
          </View>
          )
        }
        renderItem={({ item }) => {
          const color = avatarColor(item.id);
          return (
            <TouchableOpacity activeOpacity={0.75} style={s.card} onPress={() => setSelected(item)}>
              <View style={[s.avatar, { backgroundColor: color + '22' }]}>
                <Text style={[s.avatarText, { color }]}>{initials(item)}</Text>
              </View>

              <View style={s.info}>
                <Text style={s.name}>
                  {item.firstName} {item.lastName ?? ''}
                </Text>
                {item.isBlocked ? (
                  <View style={s.blockedBadge}>
                    <Feather name="slash" size={11} color={colors.error} />
                    <Text style={s.blockedBadgeText}>Engelli</Text>
                  </View>
                ) : null}
                <Text style={s.sub} numberOfLines={1}>
                  {item.phone ?? item.email ?? '—'}
                </Text>
                {item.lastAppointmentAt && (
                  <Text style={s.last}>
                    Son randevu:{' '}
                    {format(new Date(item.lastAppointmentAt), 'd MMM yyyy', { locale: tr })}
                  </Text>
                )}
              </View>

              <View style={s.right}>
                {item.totalSpent !== undefined && item.totalSpent > 0 && (
                  <Text style={[s.spent, { color }]}>₺{item.totalSpent.toLocaleString('tr-TR')}</Text>
                )}
                <Feather name="chevron-right" size={16} color={colors.textTertiary} style={{ marginTop: 4 }} />
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {/* ── Yeni Müşteri Modal ── */}
      <AddCustomerModal
        visible={modalOpen}
        businessId={businessId}
        autoOpenContacts={openWithContacts}
        onClose={() => { setModalOpen(false); setOpenWithContacts(false); }}
        onCreated={refresh}
      />

      {/* ── Müşteri Detay Modal ── */}
      <CustomerDetailModal
        customer={selected}
        businessId={businessId}
        canBlock={perm.has(PERM.CUSTOMERS_BLOCK)}
        canManageNotes={perm.has(PERM.CUSTOMERS_NOTES_MANAGE)}
        onClose={() => setSelected(null)}
        onUpdated={(updated) => {
          setSelected(updated);
          refresh();
        }}
      />
    </View>
  );
}

// ─── Modal Component ────────────────────────────────────────────────────────
interface AddProps {
  visible: boolean;
  businessId: string | null;
  onClose: () => void;
  onCreated: () => void;
  /** Modal açılır açılmaz rehber seçiciyi başlatır (header'daki rehber butonu). */
  autoOpenContacts?: boolean;
}

const MAX_CONTACT_IMPORT = 50;

/** lookup-by-phones yanıtı: işletmede zaten kayıtlı numaralar. */
interface ContactMatch {
  inputPhone: string;
  customerId: string;
  firstName: string;
  lastName: string | null;
  nameSource: 'WEB' | 'MANUAL' | 'CONTACT';
  isAppUser: boolean;
}

/** Rehberdeki isim ile kayıtlı ismin farklı olduğu durum. */
interface ImportConflict {
  contactId: string;
  phone: string;
  contactName: string;
  existingName: string;
  customerId: string;
  nameSource: 'WEB' | 'MANUAL' | 'CONTACT';
  isAppUser: boolean;
}

type ConflictChoice = 'existing' | 'contact';

function preferredContactPhone(contact: Contacts.ExistingContact): string | null {
  return contact.phoneNumbers?.find((item) => {
    const label = item.label?.toLocaleLowerCase('tr-TR') ?? '';
    return label.includes('cep') || label.includes('mobile');
  })?.number ?? contact.phoneNumbers?.[0]?.number ?? null;
}

/**
 * Rehber kaydının görünen adı.
 *
 * expo-contacts tiplerinde `name` zorunlu görünüyor ama yalnızca şirket adı veya
 * yalnızca telefon numarası içeren kayıtlarda undefined geliyor; doğrudan string
 * metodu çağırmak çökmeye yol açıyor.
 */
function contactDisplayName(contact: Contacts.ExistingContact): string {
  return (
    contact.name ??
    [contact.firstName, contact.lastName].filter(Boolean).join(' ') ??
    ''
  ).trim();
}

function contactNameParts(contact: Contacts.ExistingContact): { firstName: string; lastName: string } {
  const fallbackParts = contactDisplayName(contact).split(/\s+/).filter(Boolean);
  const firstName = contact.firstName?.trim() || fallbackParts.shift() || 'İsimsiz';
  const lastName = contact.lastName?.trim() || fallbackParts.join(' ');
  return { firstName, lastName };
}

function AddCustomerModal({ visible, businessId, onClose, onCreated, autoOpenContacts }: AddProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pickingContact, setPickingContact] = useState(false);
  const [contactPickerOpen, setContactPickerOpen] = useState(false);
  const [contacts, setContacts] = useState<Contacts.ExistingContact[]>([]);
  const [contactQuery, setContactQuery] = useState('');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [importingContacts, setImportingContacts] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [importConflicts, setImportConflicts] = useState<ImportConflict[]>([]);
  const [conflictChoices, setConflictChoices] = useState<Record<string, ConflictChoice>>({});

  const filteredContacts = useMemo(() => {
    const query = contactQuery.trim().toLocaleLowerCase('tr-TR');
    if (!query) return contacts;
    return contacts.filter((contact) => {
      const phone = preferredContactPhone(contact) ?? '';
      const name = contactDisplayName(contact).toLocaleLowerCase('tr-TR');
      return name.includes(query) || phone.replace(/\s/g, '').includes(query.replace(/\s/g, ''));
    });
  }, [contactQuery, contacts]);

  const reset = () => {
    setFirstName(''); setLastName(''); setPhone('');
    setEmail(''); setNotes('');
  };

  const pickFromContacts = async () => {
    setPickingContact(true);
    try {
      const available = await Contacts.isAvailableAsync();
      if (!available) {
        Alert.alert('Rehber kullanılamıyor', 'Bu cihazda telefon rehberine erişilemiyor.');
        return;
      }

      const permission = await Contacts.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Rehber izni gerekli',
          'Telefon rehberinden müşteri seçmek için Ayarlar’dan rehber izni vermelisiniz.',
          [
            { text: 'Vazgeç', style: 'cancel' },
            { text: 'Ayarları Aç', onPress: () => void Linking.openSettings() },
          ],
        );
        return;
      }

      const response = await Contacts.getContactsAsync({
        fields: [
          Contacts.Fields.Name,
          Contacts.Fields.FirstName,
          Contacts.Fields.LastName,
          Contacts.Fields.PhoneNumbers,
          Contacts.Fields.Emails,
        ],
        sort: Contacts.SortTypes.FirstName,
      });
      const contactsWithPhone = response.data.filter((contact) => {
        const digits = preferredContactPhone(contact)?.replace(/\D/g, '') ?? '';
        return digits.length >= 10;
      });
      if (contactsWithPhone.length === 0) {
        Alert.alert('Kişi bulunamadı', 'Rehberde geçerli telefon numarası olan kişi bulunamadı.');
        return;
      }

      setContacts(contactsWithPhone);
      setContactQuery('');
      setSelectedContactIds([]);
      setContactPickerOpen(true);
    } catch {
      Alert.alert('Rehber açılamadı', 'Telefon rehberi şu anda açılamadı. Lütfen tekrar deneyin.');
    } finally {
      setPickingContact(false);
    }
  };

  // Header'daki rehber butonundan gelindiyse formu atlayıp doğrudan seçiciyi aç.
  useEffect(() => {
    if (visible && autoOpenContacts) void pickFromContacts();
    // Yalnızca modal açıldığı anda tetiklenmeli.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, autoOpenContacts]);

  const toggleContact = (contactId: string) => {
    setSelectedContactIds((current) => {
      if (current.includes(contactId)) return current.filter((id) => id !== contactId);
      if (current.length >= MAX_CONTACT_IMPORT) {
        Alert.alert('Seçim sınırı', `Tek seferde en fazla ${MAX_CONTACT_IMPORT} müşteri ekleyebilirsiniz.`);
        return current;
      }
      return [...current, contactId];
    });
  };

  /** Görünen kişilerin tamamı seçili mi — "Görünenleri seç" etiketini belirler. */
  const allVisibleSelected = useMemo(() => {
    const visibleIds = filteredContacts
      .slice(0, MAX_CONTACT_IMPORT)
      .map((contact) => contact.id)
      .filter((id): id is string => !!id);
    return visibleIds.length > 0 && visibleIds.every((id) => selectedContactIds.includes(id));
  }, [filteredContacts, selectedContactIds]);

  const toggleAllVisibleContacts = () => {
    const visibleIds = filteredContacts
      .slice(0, MAX_CONTACT_IMPORT)
      .map((contact) => contact.id)
      .filter((id): id is string => !!id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedContactIds.includes(id));
    if (allSelected) {
      setSelectedContactIds((current) => current.filter((id) => !visibleIds.includes(id)));
      return;
    }
    setSelectedContactIds((current) => Array.from(new Set([...current, ...visibleIds])).slice(0, MAX_CONTACT_IMPORT));
  };

  /**
   * İçe aktarmadan önce çakışma kontrolü: seçilen numaralardan hangileri
   * işletmede zaten kayıtlı? Sadece ismi FARKLI olanlar kullanıcıya sorulur;
   * aynı isim çakışma değildir, sessizce atlanır.
   */
  const prepareImport = async () => {
    if (!businessId || selectedContactIds.length === 0) return;
    const selected = contacts.filter((c) => c.id && selectedContactIds.includes(c.id));
    const phones = selected
      .map((c) => preferredContactPhone(c))
      .filter((p): p is string => !!p);

    setImportingContacts(true);
    try {
      const res = await api.post<{ data: { matches: ContactMatch[] } }>(
        `/api/businesses/${businessId}/customers/lookup-by-phones`,
        { phones },
      );
      const matches = res.data?.data?.matches ?? [];
      const byPhone = new Map(matches.map((m) => [m.inputPhone, m]));

      const conflicts: ImportConflict[] = [];
      for (const contact of selected) {
        const phone = preferredContactPhone(contact);
        const match = phone ? byPhone.get(phone) : undefined;
        if (!phone || !match) continue;

        const names = contactNameParts(contact);
        const contactName = [names.firstName, names.lastName].filter(Boolean).join(' ').trim();
        const existingName = [match.firstName, match.lastName].filter(Boolean).join(' ').trim();
        // Aynı isim çakışma değil.
        if (contactName.toLocaleLowerCase('tr-TR') === existingName.toLocaleLowerCase('tr-TR')) continue;

        conflicts.push({
          contactId: contact.id!,
          phone,
          contactName,
          existingName,
          customerId: match.customerId,
          nameSource: match.nameSource,
          isAppUser: match.isAppUser,
        });
      }

      if (conflicts.length === 0) {
        await runImport([]);
        return;
      }

      // Akıllı varsayılan: mevcut isim otomatik bir kaynaktan (WEB) geldiyse
      // rehberdeki isim önden seçili; işletme bilerek yazdıysa mevcut korunur.
      setConflictChoices(
        Object.fromEntries(
          conflicts.map((c) => [c.contactId, c.nameSource === 'WEB' ? 'contact' : 'existing']),
        ),
      );
      setImportConflicts(conflicts);
      setImportingContacts(false);
      setConflictOpen(true);
    } catch (e: any) {
      // Çakışma kontrolü bir iyileştirme, ön koşul değil. Uç yoksa (eski API)
      // veya sorgu hata verirse içe aktarmayı engellemek yerine eski davranışa
      // düşüyoruz: kayıtlı numaralar backend'de 409 ile zaten korunuyor.
      const status = e?.response?.status;
      console.warn('[contacts] çakışma kontrolü başarısız:', status, e?.response?.data ?? e?.message);
      Toast.show({
        type: 'info',
        text1: 'İsim kontrolü atlandı',
        text2: 'Kayıtlı numaralar olduğu gibi korunacak',
      });
      await runImport([]);
    }
  };

  const runImport = async (conflicts: ImportConflict[]) => {
    if (!businessId) return;
    setImportingContacts(true);
    let added = 0;
    let updated = 0;
    let kept = 0;
    const failedNames: string[] = [];
    let firstError: string | null = null;
    const selected = contacts.filter((c) => c.id && selectedContactIds.includes(c.id));
    const conflictById = new Map(conflicts.map((c) => [c.contactId, c]));

    for (const contact of selected) {
      const selectedPhone = preferredContactPhone(contact);
      if (!selectedPhone) continue;
      const names = contactNameParts(contact);
      const conflict = contact.id ? conflictById.get(contact.id) : undefined;

      try {
        if (conflict) {
          const choice = conflictChoices[conflict.contactId] ?? 'existing';
          if (choice === 'contact') {
            await api.patch(`/api/businesses/${businessId}/customers/${conflict.customerId}`, {
              firstName: names.firstName,
              lastName: names.lastName || undefined,
              nameSource: 'CONTACT',
            });
            updated += 1;
          } else {
            // İsim değişmiyor ama seçim bilinçli: kaydı kilitle ki sonraki
            // web randevusu ismi değiştirmesin.
            await api.patch(`/api/businesses/${businessId}/customers/${conflict.customerId}`, {
              nameSource: 'CONTACT',
            });
            kept += 1;
          }
          continue;
        }

        await api.post(`/api/businesses/${businessId}/customers`, {
          firstName: names.firstName,
          lastName: names.lastName || undefined,
          phone: selectedPhone,
          email: contact.emails?.[0]?.email ?? undefined,
          // Rehberden gelen isim en yüksek öncelikli: web randevusu ezemez.
          nameSource: 'CONTACT',
        });
        added += 1;
      } catch (e: any) {
        failedNames.push(contactDisplayName(contact) || selectedPhone);
        // İlk gerçek hatayı sakla: hepsi başarısızsa sebebi kullanıcıya göster.
        if (!firstError) {
          firstError = e?.response?.data?.message ?? e?.message ?? null;
        }
      }
    }

    setConflictOpen(false);
    setImportConflicts([]);

    setImportingContacts(false);
    setSelectedContactIds([]);
    setContactPickerOpen(false);
    if (added + updated + kept > 0) onCreated();

    // iOS'ta üst üste duran iki modal aynı anda kapatılırsa arka plan katmanı
    // ekranda kalıyor ve dokunuşlar çalışmıyor. Önce seçiciyi kapatıp dismiss
    // animasyonunu bekliyor, sonra formu kapatıyoruz. Bildirim de Alert yerine
    // Toast: Alert kapanmakta olan modala bağlanınca aynı kilitlenme oluyor.
    const summary = [
      added > 0 ? `${added} yeni` : '',
      updated > 0 ? `${updated} isim güncellendi` : '',
      kept > 0 ? `${kept} mevcut korundu` : '',
      failedNames.length > 0 ? `${failedNames.length} eklenemedi` : '',
    ].filter(Boolean).join(' · ');

    setTimeout(() => {
      onClose();
      Toast.show({
        type: added + updated + kept > 0 ? 'success' : 'error',
        text1: added + updated + kept > 0 ? 'Rehber aktarımı tamamlandı' : 'Müşteri eklenemedi',
        text2: added + updated + kept === 0 && firstError ? firstError : (summary || undefined),
      });
    }, 320);
  };

  const handleSubmit = async () => {
    if (!businessId) return;
    if (!firstName.trim()) {
      Toast.show({ type: 'error', text1: 'Eksik bilgi', text2: 'Ad zorunludur.' });
      return;
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      Toast.show({
        type: 'error',
        text1: 'Eksik bilgi',
        text2: 'Geçerli bir telefon numarası zorunludur.',
      });
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/api/businesses/${businessId}/customers`, {
        firstName: firstName.trim(),
        lastName: lastName.trim() || undefined,
        phone: phone.trim(),
        email: email.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      reset();
      onCreated();
      onClose();
      Toast.show({ type: 'success', text1: 'Müşteri eklendi' });
    } catch (error: unknown) {
      // Modal açık kalırken Alert göstermek yerine Toast: iOS'ta modal üstüne
      // açılan Alert kapatıldıktan sonra dokunuşları bloklayabiliyor.
      Toast.show({
        type: 'error',
        text1: 'Müşteri eklenemedi',
        text2: apiErrorMessage(error, 'Müşteri eklenirken bir hata oluştu.'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={m.overlay}
      >
        <TouchableOpacity style={m.backdrop} activeOpacity={1} onPress={() => { Keyboard.dismiss(); onClose(); }} />
        <View style={m.sheet}>
          <View style={m.handleBar} />
          <View style={m.headerRow}>
            <Text style={m.title}>Yeni Müşteri</Text>
            <TouchableOpacity onPress={onClose} style={m.closeBtn}>
              <Feather name="x" size={20} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <TouchableOpacity
              style={m.contactButton}
              activeOpacity={0.75}
              onPress={() => void pickFromContacts()}
              disabled={pickingContact}
            >
              <Feather name="book-open" size={18} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={m.contactButtonTitle}>
                  {pickingContact ? 'Rehber açılıyor...' : 'Telefon Rehberinden Seç'}
                </Text>
                <Text style={m.contactButtonSubtitle}>Ad ve telefon bilgilerini otomatik doldurur</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </TouchableOpacity>

            <Field label="Ad *" value={firstName} onChangeText={setFirstName} placeholder="Adı" autoCapitalize="words" />
            <Field label="Soyad" value={lastName} onChangeText={setLastName} placeholder="Soyadı" autoCapitalize="words" />
            <Field
              label="Telefon *"
              value={phone}
              onChangeText={setPhone}
              placeholder="+90 5XX XXX XX XX"
              keyboardType="phone-pad"
            />
            <Field
              label="E-posta"
              value={email}
              onChangeText={setEmail}
              placeholder="ornek@mail.com"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <Field
              label="Not"
              value={notes}
              onChangeText={setNotes}
              placeholder="Ekstra bilgi (isteğe bağlı)"
              multiline
            />
          </ScrollView>

          <View style={m.actions}>
            <TouchableOpacity style={[m.btn, m.btnGhost]} onPress={onClose} disabled={submitting}>
              <Text style={m.btnGhostText}>İptal</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[m.btn, m.btnPrimary, submitting && { opacity: 0.6 }]}
              onPress={handleSubmit}
              disabled={submitting}
            >
              <Text style={m.btnPrimaryText}>{submitting ? 'Ekleniyor...' : 'Müşteriyi Ekle'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* ── Rehber: çoklu seçim ── */}
      <Modal
        visible={contactPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setContactPickerOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={m.overlay}
        >
          <TouchableOpacity
            style={m.backdrop}
            activeOpacity={1}
            onPress={() => { Keyboard.dismiss(); setContactPickerOpen(false); }}
          />
          <View style={[m.sheet, m.pickerSheet]}>
            {/* Başlık alanına dokunmak klavyeyi kapatır; sayfayı kapatmaz. */}
            <TouchableOpacity activeOpacity={1} onPress={() => Keyboard.dismiss()}>
              <View style={m.handleBar} />
            </TouchableOpacity>
            <View style={m.headerRow}>
              <View style={{ flex: 1 }}>
                <Text style={m.title}>Rehberden Seç</Text>
                <Text style={m.pickerSubtitle}>
                  {selectedContactIds.length > 0
                    ? `${selectedContactIds.length} kişi seçildi`
                    : `Birden fazla kişi seçebilirsiniz (en fazla ${MAX_CONTACT_IMPORT})`}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setContactPickerOpen(false)} style={m.closeBtn}>
                <Feather name="x" size={20} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>

            <View style={m.pickerSearch}>
              <Feather name="search" size={16} color={colors.textTertiary} />
              <TextInput
                style={m.pickerSearchInput}
                value={contactQuery}
                onChangeText={setContactQuery}
                placeholder="Rehberde ara..."
                placeholderTextColor={colors.textTertiary}
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
              />
            </View>

            <TouchableOpacity style={m.pickerSelectAll} onPress={toggleAllVisibleContacts}>
              <Text style={m.pickerSelectAllText}>
                {allVisibleSelected ? 'Seçimi kaldır' : 'Görünenleri seç'}
              </Text>
            </TouchableOpacity>

            <FlatList
              data={filteredContacts}
              keyExtractor={(item, index) => item.id ?? `contact-${index}`}
              keyboardShouldPersistTaps="handled"
              // Listeyi kaydırmaya başlayınca klavye kapansın.
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={m.pickerList}
              style={{ flex: 1 }}
              ListEmptyComponent={
                <TouchableOpacity activeOpacity={1} onPress={() => Keyboard.dismiss()}>
                  <Text style={m.pickerEmpty}>Eşleşen kişi bulunamadı</Text>
                </TouchableOpacity>
              }
              renderItem={({ item }) => {
                const selected = item.id ? selectedContactIds.includes(item.id) : false;
                return (
                  <TouchableOpacity
                    style={m.pickerRow}
                    activeOpacity={0.7}
                    onPress={() => item.id && toggleContact(item.id)}
                  >
                    <Feather
                      name={selected ? 'check-square' : 'square'}
                      size={20}
                      color={selected ? colors.primary : colors.textTertiary}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={m.pickerName} numberOfLines={1}>
                        {contactDisplayName(item) || 'İsimsiz'}
                      </Text>
                      <Text style={m.pickerPhone} numberOfLines={1}>
                        {preferredContactPhone(item) ?? ''}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />

            <View style={m.actions}>
              <TouchableOpacity
                style={[m.btn, m.btnGhost]}
                onPress={() => setContactPickerOpen(false)}
                disabled={importingContacts}
              >
                <Text style={m.btnGhostText}>Vazgeç</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  m.btn,
                  m.btnPrimary,
                  (importingContacts || selectedContactIds.length === 0) && { opacity: 0.6 },
                ]}
                onPress={() => void prepareImport()}
                disabled={importingContacts || selectedContactIds.length === 0}
              >
                <Text style={m.btnPrimaryText}>
                  {importingContacts
                    ? 'Ekleniyor...'
                    : selectedContactIds.length > 0
                      ? `${selectedContactIds.length} kişiyi ekle`
                      : 'Kişi seçin'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Rehber: isim çakışması ── */}
      <Modal
        visible={conflictOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setConflictOpen(false)}
      >
        <View style={m.overlay}>
          <TouchableOpacity
            style={m.backdrop}
            activeOpacity={1}
            onPress={() => setConflictOpen(false)}
          />
          <View style={[m.sheet, m.pickerSheet]}>
            <View style={m.handleBar} />
            <View style={m.headerRow}>
              <View style={{ flex: 1 }}>
                <Text style={m.title}>Hangi isim kalsın?</Text>
                <Text style={m.pickerSubtitle}>
                  {importConflicts.length} kişi sistemde farklı isimle kayıtlı
                </Text>
              </View>
              <TouchableOpacity onPress={() => setConflictOpen(false)} style={m.closeBtn}>
                <Feather name="x" size={20} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>

            <View style={m.conflictBulkRow}>
              <TouchableOpacity
                onPress={() => setConflictChoices(
                  Object.fromEntries(importConflicts.map((c) => [c.contactId, 'contact' as const])),
                )}
              >
                <Text style={m.pickerSelectAllText}>Tümünde rehberdekini kullan</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setConflictChoices(
                  Object.fromEntries(importConflicts.map((c) => [c.contactId, 'existing' as const])),
                )}
              >
                <Text style={m.pickerSelectAllText}>Tümünde mevcudu koru</Text>
              </TouchableOpacity>
            </View>

            <FlatList
              data={importConflicts}
              keyExtractor={(item) => item.contactId}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={m.pickerList}
              style={{ flex: 1 }}
              renderItem={({ item }) => {
                const choice = conflictChoices[item.contactId] ?? 'existing';
                const option = (value: ConflictChoice, label: string, name: string) => (
                  <TouchableOpacity
                    style={m.conflictOption}
                    activeOpacity={0.7}
                    onPress={() => setConflictChoices((c) => ({ ...c, [item.contactId]: value }))}
                  >
                    <Feather
                      name={choice === value ? 'check-circle' : 'circle'}
                      size={18}
                      color={choice === value ? colors.primary : colors.textTertiary}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={m.conflictOptionLabel}>{label}</Text>
                      <Text style={m.conflictOptionName} numberOfLines={1}>{name}</Text>
                    </View>
                  </TouchableOpacity>
                );
                return (
                  <View style={m.conflictRow}>
                    <View style={m.conflictHead}>
                      <Text style={m.conflictPhone}>{item.phone}</Text>
                      {item.isAppUser && (
                        <View style={m.conflictBadge}>
                          <Feather name="smartphone" size={10} color={colors.primary} />
                          <Text style={m.conflictBadgeText}>uygulama kullanıcısı</Text>
                        </View>
                      )}
                    </View>
                    {option('existing', 'Mevcut', item.existingName || '—')}
                    {option('contact', 'Rehber', item.contactName || '—')}
                  </View>
                );
              }}
            />

            <View style={m.actions}>
              <TouchableOpacity
                style={[m.btn, m.btnGhost]}
                onPress={() => setConflictOpen(false)}
                disabled={importingContacts}
              >
                <Text style={m.btnGhostText}>Vazgeç</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[m.btn, m.btnPrimary, importingContacts && { opacity: 0.6 }]}
                onPress={() => void runImport(importConflicts)}
                disabled={importingContacts}
              >
                <Text style={m.btnPrimaryText}>
                  {importingContacts ? 'Ekleniyor...' : 'Onayla ve ekle'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </Modal>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'phone-pad' | 'email-address';
}

function Field({
  label, value, onChangeText, placeholder,
  multiline, autoCapitalize = 'sentences', keyboardType = 'default',
}: FieldProps) {
  return (
    <View style={{ marginBottom: spacing[3] }}>
      <Text style={m.fieldLabel}>{label}</Text>
      <TextInput
        style={[m.fieldInput, multiline && { height: 80, textAlignVertical: 'top' }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        multiline={multiline}
      />
    </View>
  );
}

// ─── Müşteri Detay Modal ─────────────────────────────────────────────────────
function CustomerDetailModal({
  customer,
  businessId,
  canBlock,
  canManageNotes,
  onClose,
  onUpdated,
}: {
  customer: Customer | null;
  businessId: string | null;
  /** `customers.block` — engelleme dugmesi bu yetkiyle cikar. */
  canBlock: boolean;
  /** `customers.notes.manage` — not alani yetkisizde salt okunur olur. */
  canManageNotes: boolean;
  onClose: () => void;
  onUpdated: (customer: Customer) => void;
}) {
  const [note, setNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  // İsim düzenleme — elle düzeltilen isim backend'de kilitlenir (nameSource),
  // sonraki web randevuları üzerine yazamaz.
  const [editingName, setEditingName] = useState(false);
  const [firstNameDraft, setFirstNameDraft] = useState('');
  const [lastNameDraft, setLastNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  const saveName = async () => {
    if (!customer || !businessId || !firstNameDraft.trim()) return;
    setSavingName(true);
    try {
      await api.patch(`/api/businesses/${businessId}/customers/${customer.id}`, {
        firstName: firstNameDraft.trim(),
        lastName: lastNameDraft.trim() || undefined,
      });
      setEditingName(false);
      onUpdated({
        ...customer,
        firstName: firstNameDraft.trim(),
        lastName: lastNameDraft.trim(),
      });
      Toast.show({ type: 'success', text1: 'Müşteri adı güncellendi' });
    } catch (e: any) {
      Toast.show({
        type: 'error',
        text1: 'İsim güncellenemedi',
        text2: apiErrorMessage(e, 'Lütfen tekrar deneyin.'),
      });
    } finally {
      setSavingName(false);
    }
  };
  const [updatingBlock, setUpdatingBlock] = useState(false);

  useEffect(() => {
    setNote(customer?.notes ?? '');
  }, [customer?.id, customer?.notes]);

  if (!customer) return null;
  const color = avatarColor(customer.id);
  const cleanPhone = customer.phone?.replace(/[^\d+]/g, '') ?? '';
  const call = () => {
    if (!cleanPhone) {
      Alert.alert('Telefon yok', 'Bu müşterinin kayıtlı telefon numarası yok.');
      return;
    }
    void Linking.openURL(`tel:${cleanPhone}`);
  };
  const sms = () => {
    if (cleanPhone) void Linking.openURL(`sms:${cleanPhone}`);
  };
  const saveNote = async () => {
    if (!businessId) return;
    setSavingNote(true);
    try {
      await api.patch(`/api/businesses/${businessId}/customers/${customer.id}`, {
        notes: note.trim(),
      });
      onUpdated({ ...customer, notes: note.trim() || null });
      Alert.alert('Kaydedildi', 'Müşteri notu güncellendi.');
    } catch (error: unknown) {
      Alert.alert('Hata', apiErrorMessage(error, 'Müşteri notu kaydedilemedi.'));
    } finally {
      setSavingNote(false);
    }
  };
  const updateBlockedState = async (isBlocked: boolean) => {
    if (!businessId) return;
    setUpdatingBlock(true);
    try {
      await api.patch(`/api/businesses/${businessId}/customers/${customer.id}`, { isBlocked });
      onUpdated({ ...customer, isBlocked });
      Alert.alert(
        isBlocked ? 'Müşteri engellendi' : 'Engel kaldırıldı',
        isBlocked
          ? 'Bu müşteri artık online veya misafir olarak randevu alamaz. İşletme manuel randevu oluşturabilir.'
          : 'Müşteri yeniden online randevu alabilir.',
      );
    } catch (error: unknown) {
      Alert.alert('Hata', apiErrorMessage(error, 'Müşteri durumu güncellenemedi.'));
    } finally {
      setUpdatingBlock(false);
    }
  };
  const confirmBlockChange = () => {
    const nextBlocked = !customer.isBlocked;
    Alert.alert(
      nextBlocked ? 'Müşteri engellensin mi?' : 'Müşteri engeli kaldırılsın mı?',
      nextBlocked
        ? 'Bu müşteri online ve misafir randevu oluşturamayacak. Geçmiş kayıtları silinmez.'
        : 'Müşteri yeniden online randevu oluşturabilecek.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: nextBlocked ? 'Engelle' : 'Engeli Kaldır',
          style: nextBlocked ? 'destructive' : 'default',
          onPress: () => void updateBlockedState(nextBlocked),
        },
      ],
    );
  };

  return (
    <Modal visible={!!customer} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={m.overlay}
      >
        <TouchableOpacity
          style={m.backdrop}
          activeOpacity={1}
          onPress={() => { Keyboard.dismiss(); onClose(); }}
        />
        <View style={[m.sheet, d.detailSheet]}>
          <View style={m.handleBar} />
          <View style={d.head}>
            <View style={[s.avatar, { width: 58, height: 58, borderRadius: 29, backgroundColor: color + '22' }]}>
              <Text style={[s.avatarText, { color, fontSize: 22 }]}>{initials(customer)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              {editingName ? (
                <View style={d.nameEditRow}>
                  <TextInput
                    style={d.nameInput}
                    value={firstNameDraft}
                    onChangeText={setFirstNameDraft}
                    placeholder="Ad"
                    placeholderTextColor={colors.textTertiary}
                    autoCapitalize="words"
                    autoFocus
                  />
                  <TextInput
                    style={d.nameInput}
                    value={lastNameDraft}
                    onChangeText={setLastNameDraft}
                    placeholder="Soyad"
                    placeholderTextColor={colors.textTertiary}
                    autoCapitalize="words"
                  />
                </View>
              ) : (
                <TouchableOpacity
                  style={d.nameRow}
                  activeOpacity={0.7}
                  onPress={() => {
                    setFirstNameDraft(customer.firstName);
                    setLastNameDraft(customer.lastName ?? '');
                    setEditingName(true);
                  }}
                >
                  <Text style={d.name}>{customer.firstName} {customer.lastName ?? ''}</Text>
                  <Feather name="edit-2" size={14} color={colors.textTertiary} />
                </TouchableOpacity>
              )}
              {editingName && (
                <View style={d.nameActions}>
                  <TouchableOpacity onPress={() => setEditingName(false)} disabled={savingName}>
                    <Text style={d.nameCancel}>Vazgeç</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => void saveName()}
                    disabled={savingName || !firstNameDraft.trim()}
                  >
                    <Text style={[d.nameSave, (savingName || !firstNameDraft.trim()) && { opacity: 0.5 }]}>
                      {savingName ? 'Kaydediliyor...' : 'Kaydet'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
              {customer.isBlocked ? (
                <View style={d.blockedStatus}>
                  <Feather name="slash" size={11} color={colors.error} />
                  <Text style={d.blockedStatusText}>Online randevu engelli</Text>
                </View>
              ) : null}
              {(customer.totalSpent ?? 0) > 0 ? (
                <Text style={d.metaSmall}>₺{(customer.totalSpent ?? 0).toLocaleString('tr-TR')} toplam harcama</Text>
              ) : null}
            </View>
            <TouchableOpacity onPress={onClose} style={m.closeBtn}>
              <Feather name="x" size={20} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={d.detailBody}
          >
          {/* Telefon — tıkla → ara */}
          {customer.phone ? (
            <TouchableOpacity style={d.row} activeOpacity={0.7} onPress={call}>
              <View style={[d.rowIcon, { backgroundColor: colors.primary + '15' }]}>
                <Feather name="phone" size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={d.rowLabel}>Telefon</Text>
                <Text style={d.rowValue}>{customer.phone}</Text>
              </View>
              <Feather name="phone-call" size={18} color={colors.primary} />
            </TouchableOpacity>
          ) : (
            <View style={d.row}>
              <View style={[d.rowIcon, { backgroundColor: colors.border + '40' }]}>
                <Feather name="phone-off" size={18} color={colors.textTertiary} />
              </View>
              <Text style={[d.rowValue, { color: colors.textTertiary }]}>Telefon kayıtlı değil</Text>
            </View>
          )}

          {/* E-posta */}
          {customer.email ? (
            <TouchableOpacity
              style={d.row}
              activeOpacity={0.7}
              onPress={() => void Linking.openURL(`mailto:${customer.email}`)}
            >
              <View style={[d.rowIcon, { backgroundColor: colors.secondary + '15' }]}>
                <Feather name="mail" size={18} color={colors.secondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={d.rowLabel}>E-posta</Text>
                <Text style={d.rowValue}>{customer.email}</Text>
              </View>
            </TouchableOpacity>
          ) : null}

          {/* Son randevu */}
          {customer.lastAppointmentAt ? (
            <View style={d.row}>
              <View style={[d.rowIcon, { backgroundColor: colors.border + '40' }]}>
                <Feather name="clock" size={18} color={colors.textSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={d.rowLabel}>Son randevu</Text>
                <Text style={d.rowValue}>
                  {format(new Date(customer.lastAppointmentAt), 'd MMMM yyyy', { locale: tr })}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={d.noteSection}>
            <View style={d.noteTitleRow}>
              <Feather name="file-text" size={16} color={colors.primary} />
              <Text style={d.noteTitle}>İşletme Notu</Text>
            </View>
            <TextInput
              value={note}
              onChangeText={setNote}
              editable={canManageNotes}
              placeholder={
                canManageNotes ? 'Bu müşteriye özel not ekle...' : 'Not yazma yetkiniz yok'
              }
              placeholderTextColor={colors.textTertiary}
              multiline
              maxLength={1000}
              style={d.noteInput}
              textAlignVertical="top"
            />
            {canManageNotes && (
              <View style={d.noteFooter}>
                <Text style={d.noteCount}>{note.length}/1000</Text>
                <TouchableOpacity
                  style={[d.noteSave, savingNote && { opacity: 0.55 }]}
                  onPress={() => void saveNote()}
                  disabled={savingNote || note.trim() === (customer.notes ?? '').trim()}
                >
                  <Text style={d.noteSaveText}>{savingNote ? 'Kaydediliyor...' : 'Notu Kaydet'}</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {canBlock ? (
            <TouchableOpacity
              style={[d.blockButton, customer.isBlocked && d.unblockButton, updatingBlock && { opacity: 0.55 }]}
              activeOpacity={0.75}
              onPress={confirmBlockChange}
              disabled={updatingBlock}
            >
              <Feather
                name={customer.isBlocked ? 'check-circle' : 'slash'}
                size={16}
                color={customer.isBlocked ? colors.primary : colors.error}
              />
              <Text style={[d.blockButtonText, customer.isBlocked && d.unblockButtonText]}>
                {updatingBlock
                  ? 'Güncelleniyor...'
                  : customer.isBlocked
                    ? 'Müşteri Engelini Kaldır'
                    : 'Müşteriyi Engelle'}
              </Text>
            </TouchableOpacity>
          ) : null}
          </ScrollView>

          {/* Aksiyonlar */}
          <View style={m.actions}>
            <TouchableOpacity
              style={[m.btn, m.btnGhost, d.btnRow, !cleanPhone && { opacity: 0.5 }]}
              onPress={sms}
              disabled={!cleanPhone}
            >
              <Feather name="message-circle" size={16} color={colors.textSecondary} />
              <Text style={m.btnGhostText}>SMS</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[m.btn, m.btnPrimary, d.btnRow, !cleanPhone && { opacity: 0.5 }]}
              onPress={call}
              disabled={!cleanPhone}
            >
              <Feather name="phone" size={16} color={colors.white} />
              <Text style={m.btnPrimaryText}>Ara</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────────
const d = StyleSheet.create({
  // Sabit yükseklik: içerik az olsa da yarım açılmasın, not alanı klavyenin
  // altında kalmasın. Üstte kalan şerit backdrop olarak dokunulabilir kalır.
  detailSheet: { height: '92%' },
  detailBody: { paddingBottom: spacing[4] },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginBottom: spacing[3] },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  nameEditRow: { flexDirection: 'row', gap: spacing[2] },
  nameInput: {
    flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing[2], paddingVertical: 6,
    fontSize: fontSize.sm, color: colors.textPrimary,
  },
  nameActions: { flexDirection: 'row', gap: spacing[4], marginTop: spacing[2] },
  nameCancel: { fontSize: fontSize.sm, color: colors.textSecondary },
  nameSave: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold },
  name: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  metaSmall: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 3 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingVertical: spacing[3], borderTopWidth: 1, borderTopColor: colors.border + '30',
  },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: fontSize.xs, color: colors.textTertiary },
  rowValue: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium, marginTop: 1 },
  btnRow: { flexDirection: 'row', gap: 6 },
  noteSection: {
    borderTopWidth: 1,
    borderTopColor: colors.border + '30',
    paddingTop: spacing[3],
  },
  noteTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: spacing[2] },
  noteTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  noteInput: {
    minHeight: 88,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    padding: spacing[3],
    fontSize: fontSize.sm,
    color: colors.textPrimary,
  },
  noteFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing[2] },
  noteCount: { fontSize: fontSize.xs, color: colors.textTertiary },
  noteSave: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: spacing[3], paddingVertical: 9 },
  noteSaveText: { color: colors.white, fontSize: fontSize.xs, fontWeight: fontWeight.semibold },
  blockedStatus: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  blockedStatusText: { fontSize: fontSize.xs, color: colors.error, fontWeight: fontWeight.medium },
  blockButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    borderWidth: 1, borderColor: colors.error + '55', backgroundColor: colors.error + '0D',
    borderRadius: radius.lg, paddingVertical: 11, marginTop: spacing[3],
  },
  blockButtonText: { color: colors.error, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  unblockButton: { borderColor: colors.primary + '55', backgroundColor: colors.primary + '0D' },
  unblockButtonText: { color: colors.primary },
});

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[2],
  },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.textPrimary },
  count: { fontSize: fontSize.sm, color: colors.textTertiary, marginTop: 2 },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing[3], paddingVertical: 8,
    borderRadius: radius.full,
  },
  addBtnText: { color: colors.white, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  contactsBtn: {
    alignItems: 'center', justifyContent: 'center',
    width: 38, height: 38,
    borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface,
    marginRight: spacing[2],
  },

  searchBox: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.white, borderRadius: radius.lg,
    marginHorizontal: spacing[4], marginBottom: spacing[3],
    paddingHorizontal: spacing[3], height: 44,
    borderWidth: 1, borderColor: colors.border + '60',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  searchIcon: { marginRight: spacing[2] },
  searchInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, paddingVertical: 0 },
  list: { paddingHorizontal: spacing[4], paddingBottom: 100 },

  card: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.white, borderRadius: radius.lg,
    padding: spacing[3], marginBottom: spacing[2], gap: spacing[3],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  avatar: {
    width: 46, height: 46, borderRadius: 23,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 15, fontWeight: fontWeight.bold },
  info: { flex: 1 },
  name: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  blockedBadge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 3,
    marginTop: 3, paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: radius.full, backgroundColor: colors.error + '10',
  },
  blockedBadgeText: { fontSize: 10, color: colors.error, fontWeight: fontWeight.semibold },
  sub: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  last: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  right: { alignItems: 'flex-end' },
  apptCount: { fontSize: 11, color: colors.textTertiary },
  spent: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, marginTop: 2 },

  empty: {
    alignItems: 'center', justifyContent: 'center',
    paddingTop: 80, gap: spacing[3],
  },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
  emptyHint: { fontSize: fontSize.xs, color: colors.textTertiary, textAlign: 'center', paddingHorizontal: spacing[6] },
  emptyCta: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: spacing[4], paddingVertical: spacing[2],
    borderRadius: radius.full,
    backgroundColor: colors.primary + '12',
    marginTop: spacing[2],
  },
  emptyCtaText: { color: colors.primary, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
});

const m = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: spacing[5], paddingBottom: spacing[8],
    maxHeight: '90%',
  },
  handleBar: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: colors.border + '88',
    alignSelf: 'center', marginBottom: spacing[4],
  },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: spacing[4],
  },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  closeBtn: { padding: spacing[1] },

  fieldLabel: { fontSize: fontSize.xs, fontWeight: fontWeight.medium, color: colors.textSecondary, marginBottom: 6 },
  fieldInput: {
    backgroundColor: colors.background,
    borderRadius: radius.lg, paddingHorizontal: spacing[3], paddingVertical: 12,
    fontSize: fontSize.sm, color: colors.textPrimary,
    borderWidth: 1, borderColor: colors.border + '50',
  },
  contactButton: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    backgroundColor: colors.primary + '0D', borderWidth: 1, borderColor: colors.primary + '35',
    borderRadius: radius.lg, padding: spacing[3], marginBottom: spacing[4],
  },
  // Sabit yükseklik: az kişi listelense de yarım açılmasın. m.sheet'teki
  // maxHeight %90'a kırpar, üstte kalan şerit backdrop olarak dokunulabilir kalır.
  pickerSheet: { height: '92%' },
  pickerSubtitle: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  pickerSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.md,
    backgroundColor: colors.surfaceVariant,
    marginBottom: spacing[2],
  },
  pickerSearchInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, padding: 0 },
  pickerSelectAll: { alignSelf: 'flex-start', paddingVertical: spacing[1] },
  pickerSelectAllText: {
    fontSize: fontSize.sm,
    color: colors.primary,
    fontWeight: fontWeight.semibold,
  },
  pickerList: { paddingBottom: spacing[2] },
  conflictBulkRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: spacing[2],
  },
  conflictRow: {
    paddingVertical: spacing[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  conflictHead: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    marginBottom: spacing[2],
  },
  conflictPhone: { fontSize: fontSize.xs, color: colors.textSecondary },
  conflictBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    paddingHorizontal: spacing[2], paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.primary + '15',
  },
  conflictBadgeText: { fontSize: 10, color: colors.primary, fontWeight: fontWeight.medium },
  conflictOption: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingVertical: spacing[2],
  },
  conflictOptionLabel: { fontSize: 10, color: colors.textTertiary, textTransform: 'uppercase' },
  conflictOptionName: { fontSize: fontSize.sm, color: colors.textPrimary },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pickerName: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium },
  pickerPhone: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  pickerEmpty: {
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    paddingVertical: spacing[6],
  },
  contactButtonTitle: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold },
  contactButtonSubtitle: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },

  actions: { flexDirection: 'row', gap: spacing[3], marginTop: spacing[3] },
  btn: { flex: 1, paddingVertical: 14, borderRadius: radius.lg, alignItems: 'center' },
  btnGhost: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border + '60' },
  btnGhostText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textSecondary },
  btnPrimary: { backgroundColor: colors.primary },
  btnPrimaryText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.white },
});

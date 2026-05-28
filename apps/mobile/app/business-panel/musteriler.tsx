import { useState } from 'react';
import {
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { LoadingSpinner } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  avatarUrl?: string | null;
  totalAppointments?: number;
  lastAppointmentAt?: string | null;
  totalSpent?: number;
}

function initials(c: Customer) {
  return `${c.firstName[0] ?? ''}${c.lastName[0] ?? ''}`.toUpperCase();
}

// Basit renk hash — müşteriye tutarlı avatar rengi
const AVATAR_COLORS = [
  '#6C47FF', '#10b981', '#f59e0b', '#ef4444',
  '#3b82f6', '#ec4899', '#14b8a6', '#f97316',
];
function avatarColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

export default function MusterilerScreen() {
  const insets = useSafeAreaInsets();
  const { businessId } = useOwnedBusiness();
  const [query, setQuery] = useState('');

  const { data: customers, isLoading } = useApiQuery<Customer[]>(
    ['biz-customers', businessId, query],
    `/api/businesses/${businessId}/customers${query.trim() ? `?search=${encodeURIComponent(query.trim())}` : ''}`,
    { enabled: !!businessId },
  );

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      {/* ── Header ── */}
      <View style={s.header}>
        <Text style={s.title}>Müşteriler</Text>
        {customers?.length ? (
          <Text style={s.count}>{customers.length} kişi</Text>
        ) : null}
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
        data={customers ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={s.empty}>
            <Feather name="users" size={40} color={colors.textTertiary} />
            <Text style={s.emptyText}>
              {query ? 'Eşleşen müşteri bulunamadı' : 'Henüz müşteri yok'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const color = avatarColor(item.id);
          return (
            <TouchableOpacity activeOpacity={0.75} style={s.card}>
              {/* Avatar */}
              <View style={[s.avatar, { backgroundColor: color + '22' }]}>
                <Text style={[s.avatarText, { color }]}>{initials(item)}</Text>
              </View>

              {/* Bilgi */}
              <View style={s.info}>
                <Text style={s.name}>
                  {item.firstName} {item.lastName}
                </Text>
                <Text style={s.sub} numberOfLines={1}>
                  {item.phone ?? item.email}
                </Text>
                {item.lastAppointmentAt && (
                  <Text style={s.last}>
                    Son randevu:{' '}
                    {format(new Date(item.lastAppointmentAt), 'd MMM yyyy', { locale: tr })}
                  </Text>
                )}
              </View>

              {/* Sağ taraf */}
              <View style={s.right}>
                {item.totalAppointments !== undefined && (
                  <Text style={s.apptCount}>{item.totalAppointments} randevu</Text>
                )}
                {item.totalSpent !== undefined && item.totalSpent > 0 && (
                  <Text style={[s.spent, { color }]}>₺{item.totalSpent.toLocaleString('tr-TR')}</Text>
                )}
                <Feather name="chevron-right" size={16} color={colors.textTertiary} style={{ marginTop: 4 }} />
              </View>
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing[2],
    paddingHorizontal: spacing[5],
    paddingTop: spacing[4],
    paddingBottom: spacing[2],
  },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.textPrimary },
  count: { fontSize: fontSize.sm, color: colors.textTertiary },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    marginHorizontal: spacing[4],
    marginBottom: spacing[3],
    paddingHorizontal: spacing[3],
    height: 44,
    borderWidth: 1,
    borderColor: colors.border + '60',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  searchIcon: { marginRight: spacing[2] },
  searchInput: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  list: { paddingHorizontal: spacing[4], paddingBottom: 100 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing[3],
    marginBottom: spacing[2],
    gap: spacing[3],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 15, fontWeight: fontWeight.bold },
  info: { flex: 1 },
  name: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  sub: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  last: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  right: { alignItems: 'flex-end' },
  apptCount: { fontSize: 11, color: colors.textTertiary },
  spent: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, marginTop: 2 },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    gap: spacing[3],
  },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
});

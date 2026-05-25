import { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth.store';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

// ─── Info row ─────────────────────────────────────────────────────────────────
function InfoRow({
  label,
  value,
  icon,
}: {
  label: string;
  value?: string | null;
  icon: keyof typeof Feather.glyphMap;
}) {
  if (!value) return null;
  return (
    <View style={styles.infoRow}>
      <Feather name={icon} size={16} color={colors.textTertiary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  );
}

// ─── Menu link row ────────────────────────────────────────────────────────────
function MenuRow({
  label,
  icon,
  onPress,
  danger,
  badge,
}: {
  label: string;
  icon: keyof typeof Feather.glyphMap;
  onPress: () => void;
  danger?: boolean;
  badge?: string;
}) {
  return (
    <TouchableOpacity style={styles.menuRow} onPress={onPress} activeOpacity={0.7}>
      <View style={[styles.menuIcon, danger && styles.menuIconDanger]}>
        <Feather name={icon} size={18} color={danger ? colors.error : colors.textSecondary} />
      </View>
      <Text style={[styles.menuLabel, danger && styles.menuLabelDanger]}>{label}</Text>
      {badge && (
        <View style={styles.menuBadge}>
          <Text style={styles.menuBadgeText}>{badge}</Text>
        </View>
      )}
      {!danger && (
        <Feather name="chevron-right" size={16} color={colors.textTertiary} />
      )}
    </TouchableOpacity>
  );
}

// ─── Section ──────────────────────────────────────────────────────────────────
function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      {title && <Text style={styles.sectionTitle}>{title}</Text>}
      <View style={styles.sectionCard}>{children}</View>
    </View>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function BusinessProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { business } = useOwnedBusiness();
  const [loggingOut, setLoggingOut] = useState(false);

  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : '?';

  const fullName = user ? `${user.firstName} ${user.lastName}` : '';
  const roleLabel = user?.role === 'BUSINESS_OWNER'
    ? 'İşletme Sahibi'
    : user?.role === 'STAFF'
    ? 'Personel'
    : 'Kullanıcı';

  const handleLogout = () => {
    Alert.alert(
      'Çıkış Yap',
      'Hesabından çıkmak istediğinden emin misin?',
      [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Çıkış Yap',
          style: 'destructive',
          onPress: async () => {
            setLoggingOut(true);
            await logout();
            queryClient.clear();
            router.replace('/(auth)/login');
          },
        },
      ],
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>

      {/* ── Avatar & name ── */}
      <View style={styles.avatarSection}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <Text style={styles.fullName}>{fullName}</Text>
        <View style={styles.rolePill}>
          <Feather
            name={user?.role === 'BUSINESS_OWNER' ? 'briefcase' : 'user'}
            size={12}
            color={colors.primary}
          />
          <Text style={styles.roleText}>{roleLabel}</Text>
        </View>
      </View>

      {/* ── Hesap bilgileri ── */}
      <Section title="Hesap Bilgileri">
        <InfoRow label="E-posta" value={user?.email} icon="mail" />
        <InfoRow label="Telefon" value={user?.phone ?? 'Eklenmedi'} icon="phone" />
        <InfoRow label="Üyelik Durumu" value={user?.isVerified ? 'Doğrulandı ✓' : 'Doğrulanmadı'} icon="shield" />
      </Section>

      {/* ── İşletme ── */}
      {business && (
        <Section title="İşletme">
          <InfoRow label="İşletme Adı" value={business.name} icon="briefcase" />
          <InfoRow label="Kategori" value={business.category?.name} icon="tag" />
          <InfoRow
            label="Adres"
            value={
              business.address
                ? [business.address.street, business.address.district, business.address.city]
                    .filter(Boolean)
                    .join(', ')
                : null
            }
            icon="map-pin"
          />
          <InfoRow label="Telefon" value={business.phone} icon="phone" />
        </Section>
      )}

      {/* ── Yönetim ── */}
      <Section title="Yönetim">
        <MenuRow
          label="Takvim"
          icon="calendar"
          onPress={() => router.push('/business-panel/calendar')}
        />
        <MenuRow
          label="Randevular"
          icon="list"
          onPress={() => router.push('/business-panel/appointments')}
        />
        <MenuRow
          label="Hizmetler"
          icon="scissors"
          onPress={() => router.push('/business-panel/services')}
        />
        <MenuRow
          label="Personel"
          icon="users"
          onPress={() => router.push('/business-panel/staff')}
        />
        <MenuRow
          label="Çalışma Saatleri"
          icon="clock"
          onPress={() => router.push('/business-panel/settings')}
        />
      </Section>

      {/* ── Hesap işlemleri ── */}
      <Section title="Hesap">
        <MenuRow
          label="Çıkış Yap"
          icon="log-out"
          onPress={handleLogout}
          danger
        />
      </Section>

      {/* ── Footer ── */}
      <Text style={styles.footer}>Appointly v0.1.0</Text>

    </ScrollView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing[12] },

  // Avatar section
  avatarSection: {
    alignItems: 'center',
    paddingTop: spacing[8],
    paddingBottom: spacing[6],
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderColor: colors.border + '30',
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[3],
  },
  avatarText: {
    fontSize: 28,
    fontWeight: fontWeight.bold as any,
    color: colors.white,
    letterSpacing: 1,
  },
  fullName: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold as any,
    color: colors.textPrimary,
    marginBottom: spacing[2],
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing[3],
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.primary + '15',
    borderWidth: 1,
    borderColor: colors.primary + '30',
  },
  roleText: {
    fontSize: fontSize.xs,
    color: colors.primary,
    fontWeight: fontWeight.semibold as any,
  },

  // Section
  section: {
    marginTop: spacing[4],
    paddingHorizontal: spacing[4],
  },
  sectionTitle: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    fontWeight: fontWeight.semibold as any,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: spacing[2],
    marginLeft: spacing[1],
  },
  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border + '33',
  },

  // Info rows
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: colors.border + '22',
  },
  infoLabel: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginBottom: 1,
  },
  infoValue: {
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    fontWeight: fontWeight.medium as any,
  },

  // Menu rows
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: colors.border + '22',
  },
  menuIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuIconDanger: {
    backgroundColor: colors.error + '15',
  },
  menuLabel: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    fontWeight: fontWeight.medium as any,
  },
  menuLabelDanger: {
    color: colors.error,
    fontWeight: fontWeight.semibold as any,
  },
  menuBadge: {
    paddingHorizontal: spacing[2],
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    marginRight: spacing[1],
  },
  menuBadgeText: {
    fontSize: 10,
    color: colors.white,
    fontWeight: fontWeight.bold as any,
  },

  // Footer
  footer: {
    textAlign: 'center',
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: spacing[8],
  },
});

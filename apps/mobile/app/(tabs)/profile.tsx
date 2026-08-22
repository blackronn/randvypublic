import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { APP_VERSION_LABEL } from '@/constants/app-version';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { ScreenShell } from '@/components/ScreenShell';
import { Avatar, Button, Card } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { resetToAfterLogout } from '@/lib/session-exit';

interface MenuItem {
  icon: keyof typeof Feather.glyphMap;
  iconColor: string;
  label: string;
  subtitle?: string;
  badge?: string | number;
  onPress: () => void;
  danger?: boolean;
}

function MenuRow({ item }: { item: MenuItem }) {
  return (
    <TouchableOpacity style={s.row} onPress={item.onPress} activeOpacity={0.65}>
      <View style={[s.rowIcon, { backgroundColor: item.iconColor + '18' }]}>
        <Feather name={item.icon} size={18} color={item.iconColor} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.rowLabel, item.danger && { color: colors.error }]}>{item.label}</Text>
        {item.subtitle ? <Text style={s.rowSub}>{item.subtitle}</Text> : null}
      </View>
      {item.badge !== undefined && (
        <View style={s.badge}>
          <Text style={s.badgeText}>{item.badge}</Text>
        </View>
      )}
      {!item.danger && (
        <Feather name="chevron-right" size={18} color={colors.textTertiary} />
      )}
    </TouchableOpacity>
  );
}

export default function ProfileScreen() {
  const { user, logout, isAuthenticated } = useAuth();

  const handleLogout = async () => {
    await logout();
    resetToAfterLogout('/(tabs)');
  };

  if (!isAuthenticated || !user) {
    return (
      <ScreenShell title="Hesap">
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.guestScroll}>
          <Card padding="lg" style={s.guestCard}>
            <View style={s.guestIconWrap}>
              <Feather name="user" size={32} color={colors.primary} />
            </View>
            <Text style={s.guestTitle}>Randevu almak için giriş yap</Text>
            <Text style={s.guestSub}>
              İşletmeleri ve müsait saatleri giriş yapmadan keşfedebilirsin.
              Randevu oluşturmak için ücretsiz hesap açman yeterli.
            </Text>
            <Button
              title="Giriş Yap"
              variant="primary"
              fullWidth
              onPress={() => router.push('/(auth)/login')}
              style={{ marginTop: spacing[5] }}
            />
            <Button
              title="Kayıt Ol"
              variant="outline"
              fullWidth
              onPress={() => router.push('/(auth)/register')}
              style={{ marginTop: spacing[3] }}
            />
          </Card>

          <Card padding="lg" style={s.guestCard}>
            <View style={[s.guestIconWrap, s.businessIconWrap]}>
              <Feather name="briefcase" size={32} color={colors.primary} />
            </View>
            <Text style={s.guestTitle}>İşletmeni yönetmek için giriş yap</Text>
            <Text style={s.guestSub}>
              Randevularını, personelini, müşterilerini ve çalışma saatlerini işletme panelinden yönet.
            </Text>
            <Button
              title="İşletme Olarak Giriş Yap"
              variant="primary"
              fullWidth
              onPress={() => router.push({
                pathname: '/(auth)/login',
                params: { businessMode: '1', returnTo: '/business-panel' },
              })}
              style={{ marginTop: spacing[5] }}
            />
            <Button
              title="İşletme Olarak Kayıt Ol"
              variant="outline"
              fullWidth
              onPress={() => router.push('/(auth)/register-business')}
              style={{ marginTop: spacing[3] }}
            />
          </Card>
          <View style={{ height: spacing[8] }} />
        </ScrollView>
      </ScreenShell>
    );
  }

  const isBusinessOwner = user.role === 'BUSINESS_OWNER';
  const isStaff = user.role === 'STAFF';

  const sections: { title: string; items: MenuItem[] }[] = [
    // ─── Müşteri özellikleri (herkese) ──────────────────────────────
    {
      title: 'Randevular',
      items: [
        {
          icon: 'calendar',
          iconColor: colors.primary,
          label: 'Randevularım',
          subtitle: 'Yaklaşan ve geçmiş randevular',
          onPress: () => router.push({ pathname: '/(tabs)', params: { tab: 'appointments' } }),
        },
        {
          icon: 'heart',
          iconColor: '#ef4444',
          label: 'Favorilerim',
          subtitle: 'Beğendiğin işletmeler',
          onPress: () => router.push('/profile-favoriler' as any),
        },
        {
          icon: 'message-square',
          iconColor: '#f59e0b',
          label: 'Yorumlarım',
          subtitle: 'Yazdığın değerlendirmeler',
          onPress: () => router.push('/profile-yorumlar' as any),
        },
      ],
    },
    // ─── İşletme özellikleri (sadece BUSINESS_OWNER/STAFF) ───────
    ...(isBusinessOwner || isStaff
      ? [
          {
            title: 'İşletme',
            items: [
              {
                icon: 'briefcase' as const,
                iconColor: colors.primary,
                label: isBusinessOwner ? 'İşletme Panelim' : 'Çalıştığım İşletme',
                subtitle: isBusinessOwner
                  ? 'Randevular, müşteriler, raporlar'
                  : 'Bugünkü programın ve randevular',
                onPress: () => router.replace('/business-panel'),
              },
            ] as MenuItem[],
          },
        ]
      : [
          // Customer için: "İşletme aç"
          {
            title: 'İşletmen mi var?',
            items: [
              {
                icon: 'plus-circle' as const,
                iconColor: '#10b981',
                label: 'İşletme Kaydı Aç',
                subtitle: 'Apple ile 1 ay ücretsiz dene',
                onPress: () => router.push('/(auth)/register-business'),
              },
            ] as MenuItem[],
          },
        ]),
    // ─── Hesap ayarları ──────────────────────────────────────────
    {
      title: 'Hesap',
      items: [
        {
          icon: 'user',
          iconColor: '#3b82f6',
          label: 'Profili Düzenle',
          subtitle: 'Ad, telefon, fotoğraf',
          onPress: () => router.push('/profile-edit' as any),
        },
        {
          icon: 'mail',
          iconColor: '#0ea5e9',
          label: 'E-posta Değiştir',
          subtitle: 'Yeni e-postanı doğrula',
          onPress: () => router.push('/email-change' as any),
        },
        {
          icon: 'lock',
          iconColor: '#8b5cf6',
          label: 'Şifre Değiştir',
          onPress: () => router.push('/change-password' as any),
        },
        {
          icon: 'bell',
          iconColor: '#ec4899',
          label: 'Bildirim Ayarları',
          subtitle: 'Hatırlatma ve kampanyalar',
          onPress: () => router.push('/profile-notifications' as any),
        },
      ],
    },
    // ─── Destek + Çıkış ──────────────────────────────────────────
    {
      title: 'Diğer',
      items: [
        {
          icon: 'help-circle',
          iconColor: '#14b8a6',
          label: 'Yardım & Destek',
          onPress: () => router.push('/profile-help' as any),
        },
        {
          icon: 'info',
          iconColor: '#64748b',
          label: 'Hakkında',
          subtitle: APP_VERSION_LABEL,
          onPress: () => router.push('/profile-about' as any),
        },
        {
          icon: 'log-out',
          iconColor: colors.error,
          label: 'Çıkış Yap',
          onPress: handleLogout,
          danger: true,
        },
      ],
    },
  ];

  return (
    <ScreenShell title="Profil">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>
        {/* ── Kimlik kartı ── */}
        <Card padding="md" style={s.identityCard}>
          <View style={s.identityRow}>
            <Avatar
              source={user.avatarUrl}
              firstName={user.firstName}
              lastName={user.lastName}
              size="lg"
            />
            <View style={{ flex: 1, marginLeft: spacing[3] }}>
              <Text style={s.name}>
                {user.firstName} {user.lastName}
              </Text>
              <Text style={s.email}>{user.email}</Text>
              <View style={s.roleBadge}>
                <Text style={s.roleBadgeText}>
                  {user.role === 'BUSINESS_OWNER'
                    ? 'İşletme Sahibi'
                    : user.role === 'STAFF'
                      ? 'Personel'
                      : 'Müşteri'}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={s.editBtn}
              onPress={() => router.push('/profile-edit' as any)}
            >
              <Feather name="edit-2" size={15} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </Card>

        {/* ── Menü bölümleri ── */}
        {sections.map((section) => (
          <View key={section.title} style={s.section}>
            <Text style={s.sectionTitle}>{section.title.toUpperCase()}</Text>
            <View style={s.sectionCard}>
              {section.items.map((item, i) => (
                <View key={item.label}>
                  <MenuRow item={item} />
                  {i < section.items.length - 1 && <View style={s.divider} />}
                </View>
              ))}
            </View>
          </View>
        ))}

        <Text style={s.versionText}>{APP_VERSION_LABEL}</Text>
        <View style={{ height: 60 }} />
      </ScrollView>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  scroll: { paddingBottom: spacing[6] },

  // Kimlik
  identityCard: { marginTop: spacing[3] },
  identityRow: { flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  email: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  roleBadge: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: colors.primary + '15',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  roleBadgeText: {
    fontSize: 11,
    color: colors.primary,
    fontWeight: fontWeight.semibold,
  },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary + '15',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Section
  section: { marginTop: spacing[5] },
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.textTertiary,
    letterSpacing: 1.2,
    marginBottom: spacing[2],
    paddingHorizontal: spacing[1],
  },
  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border + '40',
  },

  // Row
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    gap: spacing[3],
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  rowSub: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: 2,
  },
  badge: {
    backgroundColor: colors.error,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: {
    fontSize: 10,
    color: colors.white,
    fontWeight: fontWeight.bold,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border + '30',
    marginLeft: 60,
  },

  versionText: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    textAlign: 'center',
    marginTop: spacing[6],
  },

  // Guest mode
  guestScroll: { paddingBottom: spacing[6] },
  guestCard: { marginTop: spacing[4], alignItems: 'center' },
  guestIconWrap: {
    width: 72,
    height: 72,
    borderRadius: radius.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[4],
  },
  businessIconWrap: { backgroundColor: colors.primary + '15' },
  guestTitle: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  guestSub: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing[2],
    lineHeight: 20,
  },
});

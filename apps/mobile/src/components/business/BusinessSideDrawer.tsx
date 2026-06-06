import { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

const DRAWER_W = 280;
const { width: SCREEN_W } = Dimensions.get('window');

// ─── Types ─────────────────────────────────────────────────────────────────────
interface DrawerItem {
  label: string;
  route: string;
  icon: keyof typeof Feather.glyphMap;
  ownerOnly?: boolean;
}

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  isOwner: boolean;
  businessName?: string;
  userName?: string;
  userInitials?: string;
  onLogout: () => void;
}

// ─── Nav items ────────────────────────────────────────────────────────────────
const PRIMARY_ITEMS: DrawerItem[] = [
  { label: 'Dashboard', route: '/business-panel', icon: 'home' },
  { label: 'Takvim', route: '/business-panel/calendar', icon: 'calendar' },
  { label: 'Randevular', route: '/business-panel/appointments', icon: 'list' },
  { label: 'Hizmetler', route: '/business-panel/services', icon: 'scissors', ownerOnly: true },
  { label: 'Personel', route: '/business-panel/staff', icon: 'users', ownerOnly: true },
];

const SECONDARY_ITEMS: DrawerItem[] = [
  { label: 'Profil & Hesap', route: '/business-panel/profile', icon: 'user' },
  { label: 'Çalışma Saatleri', route: '/business-panel/settings', icon: 'clock' },
];

// ─── Single nav row ───────────────────────────────────────────────────────────
function DrawerRow({
  item,
  isActive,
  onPress,
}: {
  item: DrawerItem;
  isActive: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.navRow, isActive && styles.navRowActive]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <View style={[styles.navIconBox, isActive && styles.navIconBoxActive]}>
        <Feather
          name={item.icon}
          size={20}
          color={isActive ? colors.primary : colors.textSecondary}
        />
      </View>
      <Text style={[styles.navLabel, isActive && styles.navLabelActive]}>
        {item.label}
      </Text>
      {isActive && <View style={styles.activeIndicator} />}
    </TouchableOpacity>
  );
}

// ─── Main Drawer ──────────────────────────────────────────────────────────────
export function BusinessSideDrawer({
  isOpen,
  onClose,
  isOwner,
  businessName,
  userName,
  userInitials,
  onLogout,
}: DrawerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  const slideX = useRef(new Animated.Value(-DRAWER_W)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isOpen) {
      Animated.parallel([
        Animated.spring(slideX, {
          toValue: 0,
          damping: 20,
          stiffness: 120,
          mass: 0.8,
          useNativeDriver: true,
        }),
        Animated.timing(overlayOpacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideX, {
          toValue: -DRAWER_W,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isOpen, slideX, overlayOpacity]);

  const navigate = (route: string) => {
    onClose();
    setTimeout(() => {
      // Takvim/Müşteriler/Bugün/Menü artık ayrı route değil — pager içinde sayfa.
      // /business-panel/<tab> → /business-panel?tab=<tab> formatına çevir.
      if (route === '/business-panel/calendar') {
        router.push({ pathname: '/business-panel', params: { tab: 'calendar' } });
      } else if (route === '/business-panel/musteriler') {
        router.push({ pathname: '/business-panel', params: { tab: 'musteriler' } });
      } else if (route === '/business-panel/menu') {
        router.push({ pathname: '/business-panel', params: { tab: 'menu' } });
      } else {
        router.push(route as any);
      }
    }, 50);
  };

  const visiblePrimary = PRIMARY_ITEMS.filter(
    (item) => !item.ownerOnly || isOwner,
  );

  const initials = userInitials ?? (userName ? userName.slice(0, 2).toUpperCase() : 'U');

  if (!isOpen) return null;

  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="box-none">
      {/* Overlay */}
      <TouchableWithoutFeedback onPress={onClose}>
        <Animated.View style={[styles.overlay, { opacity: overlayOpacity }]} />
      </TouchableWithoutFeedback>

      {/* Drawer panel */}
      <Animated.View
        style={[
          styles.drawer,
          {
            paddingTop: insets.top + spacing[4],
            paddingBottom: insets.bottom + spacing[4],
            transform: [{ translateX: slideX }],
          },
        ]}
      >
        {/* ── Header: Business & user ── */}
        <View style={styles.drawerHeader}>
          {/* App logo / brand */}
          <View style={styles.brandRow}>
            <View style={styles.brandIcon}>
              <Feather name="calendar" size={18} color={colors.white} />
            </View>
            <Text style={styles.brandName}>Randvy</Text>
          </View>

          {/* Business name */}
          {businessName && (
            <Text style={styles.businessNameText} numberOfLines={1}>
              {businessName}
            </Text>
          )}
        </View>

        {/* ── Separator ── */}
        <View style={styles.sep} />

        {/* ── Primary nav ── */}
        <View style={styles.section}>
          {visiblePrimary.map((item) => (
            <DrawerRow
              key={item.route}
              item={item}
              isActive={pathname === item.route || (item.route !== '/business-panel' && pathname.startsWith(item.route))}
              onPress={() => navigate(item.route)}
            />
          ))}
        </View>

        {/* ── Separator ── */}
        <View style={styles.sep} />

        {/* ── Secondary nav ── */}
        <View style={styles.section}>
          {SECONDARY_ITEMS.map((item) => (
            <DrawerRow
              key={item.route}
              item={item}
              isActive={pathname === item.route}
              onPress={() => navigate(item.route)}
            />
          ))}
        </View>

        {/* Spacer */}
        <View style={{ flex: 1 }} />

        {/* ── Separator ── */}
        <View style={styles.sep} />

        {/* ── Logout ── */}
        <TouchableOpacity
          style={styles.logoutRow}
          onPress={() => { onClose(); onLogout(); }}
          activeOpacity={0.75}
        >
          <View style={styles.logoutIconBox}>
            <Feather name="log-out" size={18} color={colors.error} />
          </View>
          <Text style={styles.logoutLabel}>Çıkış Yap</Text>
        </TouchableOpacity>

        {/* ── User avatar row ── */}
        <View style={styles.userRow}>
          <View style={styles.userAvatar}>
            <Text style={styles.userAvatarText}>{initials}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.userName} numberOfLines={1}>{userName ?? 'Kullanıcı'}</Text>
            <Text style={styles.userRole}>{isOwner ? 'İşletme Sahibi' : 'Personel'}</Text>
          </View>
          <TouchableOpacity onPress={onClose}>
            <Feather name="x" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
      </Animated.View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
    zIndex: 100,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: DRAWER_W,
    backgroundColor: colors.white,
    zIndex: 101,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 4, height: 0 }, shadowOpacity: 0.18, shadowRadius: 16 },
      android: { elevation: 16 },
    }),
  },

  // Header
  drawerHeader: {
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[4],
    gap: spacing[2],
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  brandIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold as any,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  businessNameText: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    fontWeight: fontWeight.medium as any,
    paddingLeft: 40, // indent under brand icon
  },

  // Separator
  sep: {
    height: 1,
    backgroundColor: colors.border + '44',
    marginHorizontal: spacing[4],
    marginVertical: spacing[2],
  },

  // Nav
  section: {
    paddingHorizontal: spacing[3],
    gap: 2,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[2],
    paddingVertical: 10,
    borderRadius: radius.md,
    gap: spacing[3],
    position: 'relative',
  },
  navRowActive: {
    backgroundColor: colors.primary + '12',
  },
  navIconBox: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  navIconBoxActive: {
    backgroundColor: colors.primary + '18',
  },
  navLabel: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    fontWeight: fontWeight.medium as any,
  },
  navLabelActive: {
    color: colors.primary,
    fontWeight: fontWeight.semibold as any,
  },
  activeIndicator: {
    width: 3,
    height: 20,
    borderRadius: 2,
    backgroundColor: colors.primary,
    position: 'absolute',
    right: 0,
  },

  // Logout
  logoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[3] + spacing[2],
    paddingVertical: 12,
    marginHorizontal: spacing[3],
    borderRadius: radius.md,
    gap: spacing[3],
    backgroundColor: colors.error + '0f',
    marginBottom: spacing[3],
  },
  logoutIconBox: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.error + '18',
  },
  logoutLabel: {
    fontSize: fontSize.sm,
    color: colors.error,
    fontWeight: fontWeight.semibold as any,
  },

  // User row
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    gap: spacing[3],
    borderTopWidth: 1,
    borderColor: colors.border + '44',
  },
  userAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarText: {
    fontSize: 13,
    color: colors.white,
    fontWeight: fontWeight.bold as any,
  },
  userName: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
  },
  userRole: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
  },
});

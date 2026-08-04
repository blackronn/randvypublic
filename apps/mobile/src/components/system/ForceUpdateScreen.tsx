import { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RandvyLogo } from '@/components/brand/RandvyLogo';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { BlockingUpdate } from '@/stores/app-update.store';

interface ForceUpdateScreenProps {
  blocking: BlockingUpdate;
  onRetry: () => Promise<void>;
}

const IOS_FALLBACK = 'https://apps.apple.com/tr/app/randvy/id6792024039';
const ANDROID_FALLBACK = 'https://play.google.com/store/apps/details?id=com.randvy.app';

export function ForceUpdateScreen({ blocking, onRetry }: ForceUpdateScreenProps) {
  const [retrying, setRetrying] = useState(false);
  const isMaintenance = blocking.kind === 'maintenance';

  const openStore = async () => {
    const fallback =
      blocking.storeUrl ?? (Platform.OS === 'android' ? ANDROID_FALLBACK : IOS_FALLBACK);
    const nativeUrl =
      Platform.OS === 'android'
        ? 'market://details?id=com.randvy.app'
        : 'itms-apps://apps.apple.com/app/id6792024039';
    try {
      await Linking.openURL(nativeUrl);
    } catch {
      await Linking.openURL(fallback);
    }
  };

  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'right', 'bottom', 'left']}>
      <View style={styles.container}>
        <RandvyLogo size={28} />
        <View style={[styles.iconWrap, isMaintenance && styles.maintenanceIconWrap]}>
          <Ionicons
            name={isMaintenance ? 'construct-outline' : 'arrow-up-circle-outline'}
            size={42}
            color={isMaintenance ? colors.warning : colors.primary}
          />
        </View>
        <View style={styles.copy}>
          <Text accessibilityRole="header" style={styles.title}>
            {blocking.title}
          </Text>
          <Text style={styles.message}>{blocking.message}</Text>
          {blocking.minimumVersion && !isMaintenance ? (
            <Text style={styles.version}>Gerekli sürüm: {blocking.minimumVersion} veya üzeri</Text>
          ) : null}
        </View>

        <View style={styles.actions}>
          {!isMaintenance ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                Platform.OS === 'android' ? "Google Play'de güncelle" : "App Store'da güncelle"
              }
              onPress={() => void openStore()}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Ionicons name="open-outline" size={19} color={colors.white} />
              <Text style={styles.primaryButtonText}>
                {Platform.OS === 'android' ? "Google Play'de Güncelle" : "App Store'da Güncelle"}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tekrar kontrol et"
            disabled={retrying}
            onPress={() => void retry()}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            {retrying ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="refresh-outline" size={19} color={colors.primary} />
            )}
            <Text style={styles.secondaryButtonText}>Tekrar Kontrol Et</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[8],
  },
  iconWrap: {
    width: 84,
    height: 84,
    borderRadius: 28,
    backgroundColor: colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing[12],
  },
  maintenanceIconWrap: { backgroundColor: '#FFF7E6' },
  copy: { alignItems: 'center', marginTop: spacing[6], maxWidth: 420 },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.extrabold,
    textAlign: 'center',
  },
  message: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 24,
    textAlign: 'center',
    marginTop: spacing[3],
  },
  version: { color: colors.textTertiary, fontSize: fontSize.sm, marginTop: spacing[4] },
  actions: { width: '100%', maxWidth: 420, gap: spacing[3], marginTop: spacing[10] },
  primaryButton: {
    minHeight: 54,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[4],
  },
  primaryButtonText: { color: colors.white, fontSize: fontSize.md, fontWeight: fontWeight.bold },
  secondaryButton: {
    minHeight: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primaryLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[4],
  },
  secondaryButtonText: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  pressed: { opacity: 0.78 },
});

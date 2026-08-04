import { Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { AppUpdatePolicy } from '@/services/app-update.service';

export function RecommendedUpdateModal({
  policy,
  visible,
  onClose,
}: {
  policy: AppUpdatePolicy | null;
  visible: boolean;
  onClose: () => void;
}) {
  if (!policy) return null;

  const openStore = async () => {
    const nativeUrl =
      Platform.OS === 'android'
        ? 'market://details?id=com.randvy.app'
        : 'itms-apps://apps.apple.com/app/id6792024039';
    try {
      await Linking.openURL(nativeUrl);
    } catch {
      await Linking.openURL(policy.storeUrl);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="sparkles-outline" size={26} color={colors.primary} />
          </View>
          <Text style={styles.title}>Randvy'nin yeni sürümü hazır</Text>
          <Text style={styles.message}>
            Yeni özellikler ve iyileştirmeler için {policy.latestVersion} sürümüne
            güncelleyebilirsin.
          </Text>
          <Pressable style={styles.primaryButton} onPress={() => void openStore()}>
            <Text style={styles.primaryText}>Şimdi Güncelle</Text>
          </Pressable>
          <Pressable style={styles.laterButton} onPress={onClose}>
            <Text style={styles.laterText}>Daha Sonra</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[5],
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius.xl,
    backgroundColor: colors.white,
    padding: spacing[6],
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: spacing[4],
    color: colors.textPrimary,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
  },
  message: {
    marginTop: spacing[2],
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  primaryButton: {
    marginTop: spacing[6],
    minHeight: 50,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: colors.white, fontSize: fontSize.md, fontWeight: fontWeight.bold },
  laterButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  laterText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
});

import type { ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

export interface ScreenShellProps {
  /** Boş bırakılırsa başlık satırı hiç çizilmez — ekranın kendi native
   *  başlığı varsa iki başlık üst üste gelmesin diye. */
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  compactHeader?: boolean;
  children?: ReactNode;
}

export function ScreenShell({ title, subtitle, onBack, compactHeader = false, children }: ScreenShellProps) {
  // Gosterilecek hicbir sey yoksa baslik bandi cizilmez; aksi halde icerigin
  // ustunde bos bir bosluk kalirdi.
  const hasHeader = !!title || !!subtitle || !!onBack;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {hasHeader && (
        <View style={[styles.header, compactHeader && styles.headerCompact]}>
          <View style={styles.titleRow}>
            {onBack ? (
              <TouchableOpacity
                onPress={onBack}
                style={styles.backButton}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                activeOpacity={0.75}
              >
                <Feather name="arrow-left" size={22} color={colors.textPrimary} />
              </TouchableOpacity>
            ) : null}
            <View style={styles.titleTextWrap}>
              {title ? <Text style={styles.title}>{title}</Text> : null}
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
          </View>
        </View>
      )}
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing[4], paddingTop: spacing[4], paddingBottom: spacing[2] },
  headerCompact: { paddingTop: spacing[2], paddingBottom: spacing[1] },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 2,
  },
  titleTextWrap: { flex: 1 },
  title: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.textPrimary },
  subtitle: { fontSize: fontSize.md, color: colors.textSecondary, marginTop: spacing[1] },
  body: { flex: 1, paddingHorizontal: spacing[4] },
});

import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '@/constants/theme';

export interface KeyboardAwareScrollViewProps extends ScrollViewProps {
  children: ReactNode;
  /** Sabit alt aksiyon — ScrollView içinde gösterilir (klavye altında kaybolmaz). */
  footer?: ReactNode;
}

export function KeyboardAwareScrollView({
  children,
  footer,
  contentContainerStyle,
  ...props
}: KeyboardAwareScrollViewProps) {
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 8 : 0}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing[4]) + (footer ? spacing[2] : 0) },
          contentContainerStyle,
        ]}
        {...props}
      >
        {children}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing[4],
  },
  footer: {
    marginTop: spacing[6],
    gap: spacing[3],
    paddingTop: spacing[2],
  },
});

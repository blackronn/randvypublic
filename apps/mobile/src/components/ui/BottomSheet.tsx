import { forwardRef, useCallback, useMemo, type ReactNode } from 'react';
import { Keyboard, Platform, StyleSheet, Text, TouchableWithoutFeedback, View } from 'react-native';
import GorhomBottomSheet, {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
  type BottomSheetProps as GorhomProps,
} from '@gorhom/bottom-sheet';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

export interface AppBottomSheetProps extends Omit<GorhomProps, 'children'> {
  title?: string;
  children: ReactNode;
  /**
   * Sheet'in en altında sabit kalan içerik (örn: Kaydet butonu).
   * Scrollview'ın DIŞINDA render edilir — uzun listelerde bile her zaman görünür.
   */
  footer?: ReactNode;
  /** Klavye ile etkileşim modu — default: 'interactive' (sheet kayar) */
  keyboardBehavior?: 'extend' | 'fillParent' | 'interactive';
  /** Klavye dışarısına tıklayınca kapansın mı — default: true */
  keyboardBlurBehavior?: 'none' | 'restore';
}

export const AppBottomSheet = forwardRef<GorhomBottomSheet, AppBottomSheetProps>(
  function AppBottomSheet(
    {
      title,
      children,
      footer,
      keyboardBehavior = 'interactive',
      keyboardBlurBehavior = 'restore',
      ...props
    },
    ref,
  ) {
    const snapPoints = useMemo(() => props.snapPoints ?? ['50%', '85%'], [props.snapPoints]);

    const renderBackdrop = useCallback(
      (backdropProps: BottomSheetBackdropProps) => (
        <BottomSheetBackdrop {...backdropProps} disappearsOnIndex={-1} appearsOnIndex={0} />
      ),
      [],
    );

    const renderFooter = useCallback(
      (footerProps: BottomSheetFooterProps) => {
        if (!footer) return null;
        return (
          <BottomSheetFooter {...footerProps} bottomInset={Platform.OS === 'ios' ? 20 : 8}>
            <View style={styles.footer}>{footer}</View>
          </BottomSheetFooter>
        );
      },
      [footer],
    );

    return (
      <GorhomBottomSheet
        ref={ref}
        index={-1}
        enablePanDownToClose
        backdropComponent={renderBackdrop}
        footerComponent={footer ? renderFooter : undefined}
        handleIndicatorStyle={styles.indicator}
        backgroundStyle={styles.background}
        snapPoints={snapPoints}
        // Klavye davranışı — input açıkken sheet yukarı kayar, alt buton görünür kalır
        keyboardBehavior={keyboardBehavior}
        keyboardBlurBehavior={keyboardBlurBehavior}
        android_keyboardInputMode="adjustResize"
        {...props}
      >
        {/* Sheet boş alana tıklayınca klavye kapansın */}
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={{ flex: 1 }}>
            <BottomSheetScrollView
              contentContainerStyle={[
                styles.content,
                // Footer varsa altta nefes alacak boşluk bırak (footer üstüne bindirme)
                footer ? { paddingBottom: 96 } : null,
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {title ? <Text style={styles.title}>{title}</Text> : null}
              {children}
              {/* Alt boşluk: footer yoksa klavye açıkken son input ile buton arasında nefes */}
              {!footer && <View style={{ height: 40 }} />}
            </BottomSheetScrollView>
          </View>
        </TouchableWithoutFeedback>
      </GorhomBottomSheet>
    );
  },
);

const styles = StyleSheet.create({
  background: { backgroundColor: colors.background, borderRadius: 20 },
  indicator: { backgroundColor: colors.border, width: 40 },
  content: { padding: spacing[4], gap: spacing[3] },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  footer: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    paddingBottom: spacing[3],
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border + '40',
    // iOS'ta hafif gölge → footer'ın yukarıdan ayrı durduğu hissi
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: { elevation: 8 },
    }),
  },
});

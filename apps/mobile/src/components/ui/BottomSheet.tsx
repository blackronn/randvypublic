import { forwardRef, useCallback, useMemo, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import GorhomBottomSheet, {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
  type BottomSheetProps as GorhomProps,
} from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  /** İçerik scroll'u aktif mi — picker gibi nested scroll alanlarında kapatılabilir. */
  contentScrollEnabled?: boolean;
  /** Boş içerik alanına dokunulduğunda klavyeyi kapatır. */
  dismissKeyboardOnBlankTap?: boolean;
}

export const AppBottomSheet = forwardRef<GorhomBottomSheet, AppBottomSheetProps>(
  function AppBottomSheet(
    {
      title,
      children,
      footer,
      keyboardBehavior = 'interactive',
      keyboardBlurBehavior = 'restore',
      contentScrollEnabled = true,
      dismissKeyboardOnBlankTap = false,
      ...props
    },
    ref,
  ) {
    const snapPoints = useMemo(() => props.snapPoints ?? ['50%', '85%'], [props.snapPoints]);
    const insets = useSafeAreaInsets();

    // Footer'ın gerçek yüksekliği ölçülür → scrollview o kadar paddingBottom alır
    // Böylece son hizmet kartı footer'ın altında kalmaz.
    const [footerHeight, setFooterHeight] = useState(0);
    const onFooterLayout = useCallback((e: LayoutChangeEvent) => {
      const h = e.nativeEvent.layout.height;
      if (h !== footerHeight) setFooterHeight(h);
    }, [footerHeight]);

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
          <BottomSheetFooter {...footerProps} bottomInset={0}>
            <View style={styles.footer} onLayout={onFooterLayout}>
              {footer}
              {/* iOS home indicator alanı kadar boşluk → buton yarım kalmasın */}
              <View style={{ height: insets.bottom }} />
            </View>
          </BottomSheetFooter>
        );
      },
      [footer, insets.bottom, onFooterLayout],
    );

    return (
      <GorhomBottomSheet
        ref={ref}
        index={-1}
        enablePanDownToClose={props.enablePanDownToClose ?? true}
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
        <BottomSheetScrollView
          scrollEnabled={contentScrollEnabled}
          contentContainerStyle={[
            styles.content,
            // Footer varsa altta MUTLAKA o yükseklik kadar boşluk + 16px nefes
            // Footer ölçülene kadar fallback 140 (görsel hata yerine güvenli üstten kesim)
            footer ? { paddingBottom: (footerHeight || 140) + 16 } : null,
          ]}
          // İstenen formlarda kontroller çalışır, boş alana dokununca klavye kapanır.
          keyboardShouldPersistTaps={dismissKeyboardOnBlankTap ? 'handled' : 'always'}
          // Kullanıcı LİSTEYİ SÜRÜKLEYİNCE klavyeyi kapat — buton tıklamasında değil
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {title ? <Text style={styles.title}>{title}</Text> : null}
          {children}
          {/* Alt boşluk: footer yoksa klavye açıkken son input ile buton arasında nefes */}
          {!footer && <View style={{ height: 40 }} />}
        </BottomSheetScrollView>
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

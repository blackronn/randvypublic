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
      onAnimate,
      onChange,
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

    /**
     * Backdrop yalnızca sheet AÇIKKEN mount edilir.
     *
     * gorhom'un `BottomSheetBackdrop`'ı kapalıyken de mount kalıyor ve ilk
     * render'da `StyleSheet.absoluteFill` + `backgroundColor: 'black'` +
     * `pointerEvents: 'auto'` ile doğuyor (BottomSheetBackdrop.tsx:63 —
     * `useState(enableTouchThrough ? 'none' : 'auto')`). Saydamlaşması
     * `useAnimatedStyle`, dokunuşu bırakması `useAnimatedReaction` -> `runOnJS`
     * ile, yani ikisi de UI thread'den JS thread'e geçtikten SONRA oluyor.
     *
     * Hızlı cihazda bu aynı karede biter, hiç görünmez. Yavaş cihazda pencere
     * gözle görülür: ekran kararır ve hiçbir şeye tıklanmaz. Tek ekranda birden
     * fazla sheet mount edildiğinde (hizmetler 5, personel 3) karartma katlanır
     * ve en üstteki backdrop tüm dokunuşları yutar.
     *
     * `onAnimate` animasyonun BAŞINDA tetiklendiği için backdrop açılma
     * animasyonuna yetişir; `onChange` de son durumu sabitler.
     */
    const [backdropVisible, setBackdropVisible] = useState(false);

    // Argümanlar rest ile geçirilir: gorhom'un imzası sürümler arasında
    // değişebiliyor (v5'te onAnimate 4 argüman alıyor), burada sayıya bağlanmayalım.
    // AÇILIŞTA mount et: onAnimate animasyonun başında tetiklenir, backdrop
    // açılma animasyonuna yetişir. Burada SÖNDÜRME yapılmaz — kapanış da
    // animasyonun başında haber verildiği için backdrop, sheet daha aşağı
    // kayarken kaybolur ve karartma bir anda kesilirdi.
    const handleAnimate = useCallback<NonNullable<GorhomProps['onAnimate']>>(
      (...args) => {
        if (args[1] >= 0) setBackdropVisible(true); // toIndex
        onAnimate?.(...args);
      },
      [onAnimate],
    );

    // KAPANIŞTA unmount et: onChange animasyon oturduktan sonra tetiklenir,
    // yani karartma sheet'le birlikte sönmesini tamamlamış olur.
    const handleChange = useCallback<NonNullable<GorhomProps['onChange']>>(
      (...args) => {
        setBackdropVisible(args[0] >= 0); // index
        onChange?.(...args);
      },
      [onChange],
    );

    const renderBackdrop = useCallback(
      (backdropProps: BottomSheetBackdropProps) => {
        if (!backdropVisible) return null;
        return (
          <BottomSheetBackdrop
            {...backdropProps}
            disappearsOnIndex={-1}
            appearsOnIndex={0}
            // Animasyonlu opaklık işlenene kadar geçerli olan güvenli başlangıç:
            // aksi halde ilk kare tam siyah yanıp söner.
            style={[backdropProps.style, styles.backdropInitial]}
          />
        );
      },
      [backdropVisible],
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
        // props'tan SONRA: backdrop'ın mount kararı bu iki geri çağrıya bağlı,
        // çağıranın kendi onAnimate/onChange'i yukarıda zaten sarmalanıyor.
        onAnimate={handleAnimate}
        onChange={handleChange}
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
  // gorhom'un backdrop'u siyah zeminle doğuyor; animasyonlu opaklık işlenene
  // kadar bu değer geçerli olur ve ilk karedeki siyah yanıp sönmeyi engeller.
  backdropInitial: { opacity: 0 },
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

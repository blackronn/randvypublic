import { forwardRef, useCallback, useMemo, type ReactNode } from 'react';
import { Keyboard, StyleSheet, Text, TouchableWithoutFeedback, View } from 'react-native';
import GorhomBottomSheet, {
  BottomSheetBackdrop,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
  type BottomSheetProps as GorhomProps,
} from '@gorhom/bottom-sheet';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

export interface AppBottomSheetProps extends Omit<GorhomProps, 'children'> {
  title?: string;
  children: ReactNode;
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

    return (
      <GorhomBottomSheet
        ref={ref}
        index={-1}
        enablePanDownToClose
        backdropComponent={renderBackdrop}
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
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {title ? <Text style={styles.title}>{title}</Text> : null}
              {children}
              {/* Alt boşluk: klavye açıkken son input ile buton arasında nefes */}
              <View style={{ height: 40 }} />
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
});

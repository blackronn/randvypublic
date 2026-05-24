import { forwardRef, useCallback, useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import GorhomBottomSheet, {
  BottomSheetBackdrop,
  BottomSheetView,
  type BottomSheetBackdropProps,
  type BottomSheetProps as GorhomProps,
} from '@gorhom/bottom-sheet';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

export interface AppBottomSheetProps extends Omit<GorhomProps, 'children'> {
  title?: string;
  children: ReactNode;
}

export const AppBottomSheet = forwardRef<GorhomBottomSheet, AppBottomSheetProps>(
  function AppBottomSheet({ title, children, ...props }, ref) {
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
        {...props}
      >
        <BottomSheetView style={styles.content}>
          {title ? <Text style={styles.title}>{title}</Text> : null}
          {children}
        </BottomSheetView>
      </GorhomBottomSheet>
    );
  },
);

const styles = StyleSheet.create({
  background: { backgroundColor: colors.background, borderRadius: 20 },
  indicator: { backgroundColor: colors.border, width: 40 },
  content: { flex: 1, padding: spacing[4], gap: spacing[3] },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
});

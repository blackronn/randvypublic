import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { colors, radius, spacing } from '@/constants/theme';

export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends ViewProps {
  pressable?: boolean;
  onPress?: () => void;
  padding?: CardPadding;
  bordered?: boolean;
  elevated?: boolean;
}

const paddingMap: Record<CardPadding, number> = {
  none: 0,
  sm: spacing[3],  // 12px
  md: spacing[6],  // 24px - Elysian minimum for generous whitespace
  lg: spacing[8],  // 32px
};

export function Card({
  children,
  pressable,
  onPress,
  padding = 'md',
  bordered = true,
  elevated = false, // Elysian: No shadows by default (minimalist)
  style,
  ...props
}: CardProps) {
  const cardStyle: StyleProp<ViewStyle> = [
    styles.card,
    { padding: paddingMap[padding] },
    bordered && styles.bordered,
    // Elysian: Only use subtle shadow for floating elements (modals, sheets)
    // Regular cards use borders only
    elevated && styles.elevated,
    style,
  ];

  if (pressable || onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [cardStyle, pressed && styles.pressed]}
        {...props}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <View style={cardStyle} {...props}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white, // Elysian: Pure white for cards
    borderRadius: radius.lg, // 1rem - containers use rounded-lg
    overflow: 'hidden',
  },
  bordered: { 
    borderWidth: 1, 
    borderColor: colors.border, // Light gray border for definition
  },
  // Only for floating elements like modals
  elevated: {
    shadowColor: colors.softAmbientShadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 2,
  },
  pressed: { opacity: 0.92 },
});

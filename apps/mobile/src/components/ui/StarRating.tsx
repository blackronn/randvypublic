import { Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, spacing } from '@/constants/theme';

export interface StarRatingProps {
  value: number;
  max?: number;
  size?: number;
  readonly?: boolean;
  onChange?: (value: number) => void;
}

export function StarRating({
  value,
  max = 5,
  size = 20,
  readonly = true,
  onChange,
}: StarRatingProps) {
  const stars = Array.from({ length: max }, (_, i) => i + 1);

  const renderStar = (index: number) => {
    const filled = value >= index;
    const half = !filled && value >= index - 0.5;

    const iconName = filled ? 'star' : half ? 'star' : 'star';
    const color = filled || half ? colors.star : colors.border;

    if (readonly) {
      return (
        <Feather
          key={index}
          name={iconName}
          size={size}
          color={color}
          style={half ? styles.half : undefined}
        />
      );
    }

    return (
      <Pressable
        key={index}
        onPress={() => onChange?.(index)}
        onLongPress={() => onChange?.(index - 0.5)}
        hitSlop={4}
      >
        <Feather name="star" size={size} color={value >= index ? colors.star : colors.border} />
      </Pressable>
    );
  };

  return <View style={styles.row}>{stars.map(renderStar)}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing[1] },
  half: { opacity: 0.55 },
});

import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight } from '@/constants/theme';

export interface MiniMapPreviewProps {
  latitude: number;
  longitude: number;
  title?: string;
  style?: StyleProp<ViewStyle>;
}

export function MiniMapPreview({ style }: MiniMapPreviewProps) {
  return (
    <View style={[styles.webPlaceholder, style]}>
      <Feather name="map-pin" size={28} color={colors.primary} />
      <Text style={styles.webPlaceholderText}>Harita önizlemesi mobilde görünür</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  webPlaceholder: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  webPlaceholderText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    fontWeight: fontWeight.medium,
  },
});

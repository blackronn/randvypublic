import {
  Image,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, fontSize, fontWeight, radius } from '@/constants/theme';
import { getInitials } from '@/utils/format';
import { resolveImageUrl } from '@/utils/resolve-url';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface AvatarProps {
  source?: ImageSourcePropType | string | null;
  /** @deprecated Faz 9 ekranları — `source` kullanın */
  src?: string | null;
  /** @deprecated Faz 9 ekranları — `url` veya `source` kullanın */
  url?: string | null;
  firstName?: string;
  lastName?: string;
  /** "Ad Soyad" tek satır; firstName/lastName yoksa parse edilir */
  name?: string;
  size?: AvatarSize;
  style?: StyleProp<ViewStyle | ImageStyle>;
}

const sizeMap: Record<AvatarSize, { box: number; font: number }> = {
  xs: { box: 28, font: fontSize.xs },
  sm: { box: 36, font: fontSize.sm },
  md: { box: 48, font: fontSize.md },
  lg: { box: 64, font: fontSize.xl },
  xl: { box: 96, font: fontSize.xxl },
};

function parseName(name?: string): { firstName?: string; lastName?: string } {
  if (!name?.trim()) return {};
  const parts = name.trim().split(/\s+/);
  return {
    firstName: parts[0],
    lastName: parts.length > 1 ? parts.slice(1).join(' ') : undefined,
  };
}

export function Avatar({
  source,
  src,
  url,
  firstName,
  lastName,
  name,
  size = 'md',
  style,
}: AvatarProps) {
  const dim = sizeMap[size];
  const resolvedSource = source ?? src ?? url ?? undefined;
  const parsed = parseName(name);
  const resolvedFirst = firstName ?? parsed.firstName;
  const resolvedLast = lastName ?? parsed.lastName;
  // Relative (/uploads/...) veya localhost URL'leri absolute'a çevir (RN'de boş görünmesin)
  const uri = typeof resolvedSource === 'string' ? resolveImageUrl(resolvedSource) : undefined;

  if (uri || (resolvedSource && typeof resolvedSource !== 'string')) {
    return (
      <Image
        source={uri ? { uri } : (resolvedSource as ImageSourcePropType)}
        style={[
          styles.image,
          { width: dim.box, height: dim.box, borderRadius: dim.box / 2 },
          style as StyleProp<ImageStyle>,
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        { width: dim.box, height: dim.box, borderRadius: dim.box / 2 },
        style,
      ]}
    >
      <Text style={[styles.initials, { fontSize: dim.font }]}>
        {getInitials(resolvedFirst, resolvedLast)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { backgroundColor: colors.surface },
  fallback: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: colors.primary, fontWeight: fontWeight.semibold },
});

import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  ImageBackground,
  TouchableOpacity,
} from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';

export interface BusinessResultCardProps {
  business: {
    id: string;
    name: string;
    slug: string;
    coverUrl?: string | null;
    category?: { name: string } | null;
    address?: { city: string; district?: string } | null;
    avgRating: number;
    reviewCount: number;
    distance?: number;
  };
}

export function BusinessResultCard({ business }: BusinessResultCardProps) {
  const coverSource = business.coverUrl
    ? { uri: business.coverUrl }
    : require('@/assets/images/placeholder-cover.png');

  const locationLine = business.address?.district
    ? `${business.address.district}, ${business.address.city ?? 'İstanbul'}`
    : business.address?.city || 'İstanbul';

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => router.push(`/business/${business.slug}`)}
      style={styles.card}
    >
      <ImageBackground source={coverSource} style={styles.cover} imageStyle={styles.coverImage}>
        <View style={styles.ratingBadge}>
          <Feather name="star" size={14} color={colors.star} />
          <Text style={styles.ratingValue}>{business.avgRating.toFixed(1)}</Text>
          <Text style={styles.ratingReviews}>
            {business.reviewCount > 0
              ? `${business.reviewCount} değerlendirme`
              : 'Yeni'}
          </Text>
        </View>
      </ImageBackground>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={2}>
          {business.name}
        </Text>
        <View style={styles.metaRow}>
          <Feather name="map-pin" size={13} color={colors.textTertiary} />
          <Text style={styles.location} numberOfLines={1}>
            {locationLine}
          </Text>
          {business.distance !== undefined ? (
            <Text style={styles.distance}>{business.distance} km</Text>
          ) : null}
        </View>
        {business.category ? (
          <Text style={styles.category}>{business.category.name}</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing[5],
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.white,
    ...shadow.sm,
  },
  cover: {
    height: 200,
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    padding: spacing[3],
  },
  coverImage: {
    backgroundColor: colors.primaryLight,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.ratingOverlay,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.md,
    gap: 6,
    maxWidth: '95%',
  },
  ratingValue: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.white,
  },
  ratingReviews: {
    fontSize: fontSize.xs,
    color: colors.textOnDarkMuted,
    flexShrink: 1,
  },
  body: {
    padding: spacing[4],
    paddingTop: spacing[3],
  },
  name: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    lineHeight: 24,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing[2],
    gap: spacing[1],
  },
  location: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  distance: {
    fontSize: fontSize.xs,
    color: colors.primary,
    fontWeight: fontWeight.semibold,
  },
  category: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: spacing[1],
  },
});

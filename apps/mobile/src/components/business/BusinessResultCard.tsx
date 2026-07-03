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
import { resolveImageUrl } from '@/utils/resolve-url';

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
    ? { uri: resolveImageUrl(business.coverUrl) }
    : require('@/assets/images/placeholder-cover.png');

  const locationLine = business.address?.district
    ? `${business.address.district}, ${business.address.city ?? 'İstanbul'}`
    : business.address?.city || 'İstanbul';

  const isNew = business.reviewCount === 0;
  const isHighRated = business.avgRating >= 4.5 && business.reviewCount >= 10;

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => router.push(`/business/${business.slug}`)}
      style={styles.card}
    >
      <ImageBackground source={coverSource} style={styles.cover} imageStyle={styles.coverImage}>
        {/* Sol üst: Yeni veya Top rozeti */}
        {(isNew || isHighRated) && (
          <View style={[styles.topBadge, isHighRated ? styles.topBadgeRated : styles.topBadgeNew]}>
            <Feather
              name={isHighRated ? 'award' : 'zap'}
              size={11}
              color={colors.white}
            />
            <Text style={styles.topBadgeText}>{isHighRated ? 'En Beğenilen' : 'Yeni'}</Text>
          </View>
        )}

        {/* Sağ üst: puan */}
        <View style={styles.ratingBadge}>
          <Feather name="star" size={13} color="#fbbf24" />
          <Text style={styles.ratingValue}>{business.avgRating.toFixed(1)}</Text>
          {business.reviewCount > 0 && (
            <Text style={styles.ratingReviews}>({business.reviewCount})</Text>
          )}
        </View>

        {/* Sol alt: kategori chip */}
        {business.category && (
          <View style={styles.categoryChip}>
            <Text style={styles.categoryChipText} numberOfLines={1}>
              {business.category.name}
            </Text>
          </View>
        )}

        {/* Sağ alt: mesafe */}
        {business.distance !== undefined && (
          <View style={styles.distanceChip}>
            <Feather name="navigation-2" size={10} color={colors.white} />
            <Text style={styles.distanceChipText}>{business.distance} km</Text>
          </View>
        )}
      </ImageBackground>

      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={1}>
          {business.name}
        </Text>
        <View style={styles.metaRow}>
          <Feather name="map-pin" size={12} color={colors.textTertiary} />
          <Text style={styles.location} numberOfLines={1}>
            {locationLine}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing[4],
    borderRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: colors.white,
    ...shadow.sm,
  },
  cover: {
    height: 180,
    position: 'relative',
    padding: spacing[3],
  },
  coverImage: {
    backgroundColor: colors.primaryLight,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  // Sol üst — Yeni/Top rozet
  topBadge: {
    position: 'absolute',
    top: spacing[3],
    left: spacing[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  topBadgeNew: { backgroundColor: '#3b82f6' },
  topBadgeRated: { backgroundColor: '#f59e0b' },
  topBadgeText: {
    fontSize: 10,
    fontWeight: fontWeight.bold as any,
    color: colors.white,
    letterSpacing: 0.3,
  },
  // Sağ üst — puan
  ratingBadge: {
    position: 'absolute',
    top: spacing[3],
    right: spacing[3],
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
    gap: 4,
  },
  ratingValue: {
    fontSize: 12,
    fontWeight: fontWeight.bold as any,
    color: colors.white,
  },
  ratingReviews: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.85)',
  },
  // Sol alt — kategori
  categoryChip: {
    position: 'absolute',
    bottom: spacing[3],
    left: spacing[3],
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    maxWidth: '60%',
  },
  categoryChipText: {
    fontSize: 11,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
  },
  // Sağ alt — distance
  distanceChip: {
    position: 'absolute',
    bottom: spacing[3],
    right: spacing[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  distanceChipText: {
    fontSize: 10,
    fontWeight: fontWeight.semibold as any,
    color: colors.white,
  },
  body: {
    padding: spacing[3],
  },
  name: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    lineHeight: 22,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 4,
  },
  location: {
    flex: 1,
    fontSize: fontSize.xs,
    color: colors.textSecondary,
  },
});

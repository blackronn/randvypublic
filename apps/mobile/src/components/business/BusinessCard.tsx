import React from 'react';
import { StyleSheet, Text, View, ImageBackground, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';
import { resolveImageUrl } from '@/utils/resolve-url';

export interface BusinessCardProps {
  business: {
    id: string;
    name: string;
    slug: string;
    avatarUrl?: string | null;
    coverUrl?: string | null;
    category?: { id: string; name: string; slug: string } | null;
    address?: { city: string; district?: string } | null;
    avgRating: number;
    reviewCount: number;
    distance?: number;
    campaigns?: Array<{
      id: string;
      name: string;
      discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
      discountValue: number;
    }>;
  };
  variant?: 'featured' | 'compact';
}

export function BusinessCard({ business, variant = 'featured' }: BusinessCardProps) {
  const handlePress = () => {
    router.push(`/business/${business.slug}`);
  };

  const coverSource = business.coverUrl
    ? { uri: resolveImageUrl(business.coverUrl) }
    : require('@/assets/images/placeholder-cover.png');

  const isFeatured = variant === 'featured';
  const campaign = business.campaigns?.[0];
  const locationLine = business.address?.district
    ? `${business.address.district}, ${business.address.city ?? 'İstanbul'}`
    : business.address?.city || 'İstanbul';

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={handlePress}
      style={[styles.card, isFeatured ? styles.cardFeatured : styles.cardCompact]}
    >
      <ImageBackground
        source={coverSource}
        style={[styles.cover, isFeatured ? styles.coverFeatured : styles.coverCompact]}
        imageStyle={styles.coverImage}
      >
        <View style={styles.ratingBadge}>
          <Feather name="star" size={12} color={colors.star} />
          <Text style={styles.ratingBadgeText}>{business.avgRating.toFixed(1)}</Text>
          <Text style={styles.ratingBadgeReviews}>
            {business.reviewCount > 0 ? ` (${business.reviewCount})` : ''}
          </Text>
        </View>
        {business.distance !== undefined ? (
          <View style={styles.distanceBadge}>
            <Text style={styles.distanceText}>{business.distance} km</Text>
          </View>
        ) : null}
        {campaign ? (
          <View style={styles.campaignBadge}>
            <Text style={styles.campaignBadgeText} numberOfLines={1}>
              {campaign.discountType === 'PERCENTAGE' ? `%${campaign.discountValue}` : `${campaign.discountValue} TL`} indirim
            </Text>
          </View>
        ) : null}
      </ImageBackground>
      <View style={styles.content}>
        <Text style={styles.name} numberOfLines={isFeatured ? 2 : 1}>
          {business.name}
        </Text>
        <Text style={styles.city} numberOfLines={1}>
          {locationLine}
        </Text>
        {business.category && isFeatured ? (
          <Text style={styles.categoryHint} numberOfLines={1}>
            {business.category.name}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    overflow: 'hidden',
    ...shadow.md,
  },
  cardFeatured: {
    width: 300,
    marginRight: spacing[4],
  },
  cardCompact: {
    width: '100%',
    marginBottom: spacing[3],
  },
  cover: {
    justifyContent: 'space-between',
    padding: spacing[3],
  },
  coverFeatured: {
    height: 200,
  },
  coverCompact: {
    height: 140,
  },
  coverImage: {
    backgroundColor: colors.primaryLight,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.ratingOverlay,
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[1],
    borderRadius: radius.sm,
    gap: 4,
  },
  ratingBadgeText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    color: colors.white,
  },
  ratingBadgeReviews: {
    fontSize: fontSize.xs,
    color: colors.textOnDarkMuted,
  },
  distanceBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.ratingOverlay,
    paddingHorizontal: spacing[2],
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  distanceText: {
    fontSize: fontSize.xs,
    color: colors.white,
    fontWeight: fontWeight.semibold,
  },
  campaignBadge: {
    position: 'absolute',
    right: spacing[3],
    top: spacing[3],
    maxWidth: '75%',
    backgroundColor: '#E11D48',
    borderRadius: radius.full,
    paddingHorizontal: spacing[2],
    paddingVertical: 5,
  },
  campaignBadgeText: { color: colors.white, fontSize: fontSize.xs, fontWeight: fontWeight.bold },
  content: {
    padding: spacing[3],
    paddingTop: spacing[3],
  },
  name: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  city: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginTop: spacing[1],
  },
  categoryHint: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: spacing[1],
  },
});

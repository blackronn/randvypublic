import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { resolveImageUrl } from '@/utils/resolve-url';
import { StarRating } from '../ui/StarRating';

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
    campaigns?: Array<{
      id: string;
      name: string;
      discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
      discountValue: number;
    }>;
  };
}

export function BusinessResultCard({ business }: BusinessResultCardProps) {
  const source = business.coverUrl
    ? { uri: resolveImageUrl(business.coverUrl) }
    : require('@/assets/images/placeholder-cover.png');
  const location = [business.address?.district, business.address?.city].filter(Boolean).join(', ') || 'İstanbul';
  const campaign = business.campaigns?.[0];
  const discountLabel = campaign?.discountType === 'PERCENTAGE'
    ? `%${campaign.discountValue} indirim`
    : campaign ? `${campaign.discountValue} TL indirim` : null;

  return (
    <TouchableOpacity
      activeOpacity={0.82}
      onPress={() => router.push(`/business/${business.slug}`)}
      style={styles.card}
    >
      <View style={styles.imageWrap}>
        <Image source={source} style={styles.image} resizeMode="cover" />
        {campaign && (
          <View style={styles.campaignBadge}>
            <Text style={styles.campaignBadgeText} numberOfLines={1}>{discountLabel}</Text>
          </View>
        )}
      </View>
      <View style={styles.content}>
        <Text style={styles.name} numberOfLines={1}>{business.name}</Text>
        {business.category?.name ? (
          <Text style={styles.category} numberOfLines={1}>{business.category.name}</Text>
        ) : null}

        <View style={styles.ratingRow}>
          <StarRating value={business.avgRating} size={12} readonly />
          <Text style={styles.rating}>{business.avgRating.toFixed(1)}</Text>
          <Text style={styles.reviews}>({business.reviewCount})</Text>
        </View>

        <View style={styles.locationRow}>
          <Feather name="map-pin" size={12} color={colors.textTertiary} />
          <Text style={styles.location} numberOfLines={1}>{location}</Text>
        </View>
        {business.distance !== undefined ? (
          <Text style={styles.distance}>{business.distance.toFixed(1)} km uzakta</Text>
        ) : null}
      </View>
      <Feather name="chevron-right" size={18} color={colors.textTertiary} style={styles.chevron} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 124,
    flexDirection: 'row',
    alignItems: 'stretch',
    padding: spacing[2],
    marginBottom: spacing[2],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  imageWrap: { width: 108, minHeight: 108, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surfaceContainer },
  image: { ...StyleSheet.absoluteFillObject, width: undefined, height: undefined },
  campaignBadge: { position: 'absolute', right: 6, top: 6, maxWidth: 96, borderRadius: radius.full, backgroundColor: '#E11D48', paddingHorizontal: 7, paddingVertical: 4 },
  campaignBadgeText: { color: colors.white, fontSize: 9.5, fontWeight: fontWeight.bold, textAlign: 'center' },
  content: { flex: 1, minWidth: 0, paddingHorizontal: spacing[3], paddingVertical: 5 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: fontWeight.bold, color: colors.textPrimary },
  category: { marginTop: 2, fontSize: 11.5, color: colors.textSecondary },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing[2] },
  rating: { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.textPrimary },
  reviews: { fontSize: 11, color: colors.textTertiary },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  location: { flex: 1, fontSize: 11.5, color: colors.textSecondary },
  distance: { marginTop: 4, fontSize: 10.5, color: colors.primary, fontWeight: fontWeight.semibold },
  chevron: { alignSelf: 'center', marginRight: 2 },
});

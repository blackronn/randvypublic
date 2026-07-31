import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { StarRating } from '../ui/StarRating';

export interface BusinessListItemProps {
  business: {
    id: string;
    name: string;
    slug: string;
    avatarUrl?: string | null;
    coverUrl?: string | null;
    category?: { id: string; name: string; slug: string } | null;
    address?: { city: string } | null;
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

export function BusinessListItem({ business }: BusinessListItemProps) {
  const handlePress = () => {
    router.push(`/business/${business.slug}`);
  };

  return (
    <TouchableOpacity activeOpacity={0.7} onPress={handlePress} style={styles.card}>
      <Avatar
        src={business.avatarUrl || undefined}
        name={business.name}
        size="lg"
        style={styles.avatar}
      />
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.name} numberOfLines={1}>
            {business.name}
          </Text>
          {business.distance !== undefined ? (
            <Text style={styles.distance}>
              {`${business.distance} km`}
            </Text>
          ) : null}
        </View>

        <View style={styles.metaRow}>
          {business.category ? (
            <Badge variant="primary" style={styles.badge}>
              {business.category.name}
            </Badge>
          ) : null}
          <Text style={styles.city}>
            {business.address?.city || 'İstanbul'}
          </Text>
        </View>

        <View style={styles.ratingRow}>
          <StarRating value={business.avgRating} size={13} readonly />
          <Text style={styles.ratingText}>
            {business.avgRating.toFixed(1)}
          </Text>
          <Text style={styles.reviewText}>
            {`(${business.reviewCount} yorum)`}
          </Text>
        </View>
        {business.campaigns?.[0] ? (
          <Text style={styles.campaignText} numberOfLines={1}>
            {business.campaigns[0].discountType === 'PERCENTAGE' ? `%${business.campaigns[0].discountValue}` : `${business.campaigns[0].discountValue} TL`} indirim · {business.campaigns[0].name}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing[3],
    marginBottom: spacing[3],
    ...shadow.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  avatar: {
    marginRight: spacing[3],
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  name: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    flex: 1,
    marginRight: spacing[2],
  },
  distance: {
    fontSize: fontSize.xs,
    color: colors.primary,
    fontWeight: fontWeight.semibold,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing[1],
  },
  badge: {
    marginRight: spacing[2],
  },
  city: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing[2],
  },
  ratingText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    marginRight: 4,
  },
  reviewText: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
  },
  campaignText: { marginTop: 5, color: '#E11D48', fontSize: fontSize.xs, fontWeight: fontWeight.semibold },
});

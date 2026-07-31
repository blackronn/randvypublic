import Link from 'next/link';
import { MapPin } from '@/components/icons';
import { resolveImageUrl } from '@/lib/resolve-url';
import { Rating } from '@/components/ui/Rating';
import { Badge } from '@/components/ui/Badge';
import type { BusinessListItem } from '@/types';

export function BusinessCard({ business }: { business: BusinessListItem }) {
  const cover = resolveImageUrl(business.coverUrl);
  const campaign = business.campaigns?.[0];
  const discountLabel = campaign
    ? campaign.discountType === 'PERCENTAGE'
      ? `%${campaign.discountValue} indirim`
      : `${campaign.discountValue} TL indirim`
    : null;
  return (
    <Link
      href={`/salon/${business.slug}`}
      className="group block rounded-xl overflow-hidden bg-white border border-border-soft transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:shadow-lift hover:border-primary/20 motion-safe:hover:-translate-y-1"
    >
      <div className="relative aspect-[16/10] bg-surface-dim overflow-hidden">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cover}
            alt={business.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-primary-100 to-secondary-container" />
        )}
        {business.isVerified && (
          <Badge variant="primary" className="absolute top-3 left-3 bg-white/95">
            ✓ Onaylı
          </Badge>
        )}
        {campaign && (
          <span className="absolute right-3 top-3 max-w-[calc(100%-1.5rem)] rounded-full bg-rose-600 px-3 py-1.5 text-xs font-bold text-white shadow-lg">
            {discountLabel} · {campaign.name}
          </span>
        )}
      </div>
      <div className="p-4">
        <h3 className="mb-1 font-semibold text-base leading-tight line-clamp-1">{business.name}</h3>
        {business.avgRating ?? business.ratingAvg ? (
          <Rating className="mb-2" value={(business.avgRating ?? business.ratingAvg) as number} reviewCount={business.reviewCount ?? 0} />
        ) : null}
        {business.category?.name && (
          <p className="text-xs text-ink-dim mb-2">{business.category.name}</p>
        )}
        {business.address?.city && (
          <p className="text-xs text-ink-dim flex items-center gap-1">
            <MapPin size={12} />
            {business.address.district ? `${business.address.district}, ` : ''}
            {business.address.city}
          </p>
        )}
      </div>
    </Link>
  );
}

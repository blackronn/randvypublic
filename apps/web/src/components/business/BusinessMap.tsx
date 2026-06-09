'use client';
import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Link from 'next/link';
import { Rating } from '@/components/ui/Rating';
import { resolveImageUrl } from '@/lib/resolve-url';
import type { BusinessListItem } from '@/types';

// Marker icon fix (Next.js + Leaflet)
const icon = L.divIcon({
  className: 'custom-marker',
  html: `<div style="
    width:36px;height:36px;border-radius:18px;
    background:#0c8a5c;
    display:flex;align-items:center;justify-content:center;
    box-shadow:0 4px 12px rgba(8,40,28,0.25);
    border:3px solid white;
  "><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

function FitBounds({ items }: { items: BusinessListItem[] }) {
  const map = useMap();
  useEffect(() => {
    const points = items
      .filter((b) => b.address?.latitude && b.address?.longitude)
      .map((b) => [b.address!.latitude!, b.address!.longitude!] as [number, number]);
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 14);
    } else {
      const bounds = L.latLngBounds(points);
      map.fitBounds(bounds, { padding: [40, 40] });
    }
  }, [items, map]);
  return null;
}

export function BusinessMap({ items }: { items: BusinessListItem[] }) {
  const withCoords = items.filter((b) => b.address?.latitude && b.address?.longitude);
  const center: [number, number] = withCoords.length > 0
    ? [withCoords[0].address!.latitude!, withCoords[0].address!.longitude!]
    : [41.0082, 28.9784]; // Istanbul default

  return (
    <div className="h-[calc(100vh-200px)] min-h-[500px] w-full rounded-xl overflow-hidden border border-border-soft">
      <MapContainer
        center={center}
        zoom={12}
        scrollWheelZoom
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://osm.org">OpenStreetMap</a> &copy; <a href="https://carto.com">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
          subdomains={['a', 'b', 'c', 'd']}
          maxZoom={20}
        />
        <FitBounds items={withCoords} />
        {withCoords.map((b) => (
          <Marker
            key={b.id}
            position={[b.address!.latitude!, b.address!.longitude!]}
            icon={icon}
          >
            <Popup>
              <div className="min-w-[200px]">
                {b.coverUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveImageUrl(b.coverUrl)}
                    alt={b.name}
                    className="w-full h-24 object-cover rounded-md mb-2"
                  />
                )}
                <Link href={`/salon/${b.slug}`} className="font-semibold text-primary hover:underline">
                  {b.name}
                </Link>
                {(b.avgRating ?? b.ratingAvg) ? (
                  <div className="mt-1">
                    <Rating value={(b.avgRating ?? b.ratingAvg) as number} reviewCount={b.reviewCount ?? 0} />
                  </div>
                ) : null}
                {b.address?.city && (
                  <p className="text-xs text-ink-dim mt-1">
                    {b.address.district ? `${b.address.district}, ` : ''}
                    {b.address.city}
                  </p>
                )}
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}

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
    background:#0c8a5c;color:white;
    display:flex;align-items:center;justify-content:center;
    box-shadow:0 4px 12px rgba(0,0,0,0.25);
    border:3px solid white;
  ">✂</div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 36],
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
          attribution='&copy; <a href="https://osm.org">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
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
                {b.coverImageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveImageUrl(b.coverImageUrl)}
                    alt={b.name}
                    className="w-full h-24 object-cover rounded-md mb-2"
                  />
                )}
                <Link href={`/salon/${b.slug}`} className="font-semibold text-primary hover:underline">
                  {b.name}
                </Link>
                {b.ratingAvg && (
                  <div className="mt-1">
                    <Rating value={b.ratingAvg} reviewCount={b.reviewCount ?? 0} />
                  </div>
                )}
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

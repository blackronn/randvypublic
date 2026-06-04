'use client';
import dynamic from 'next/dynamic';
import { MapPin, Navigation, Copy, Phone } from '@/components/icons';
import { useState } from 'react';

const LeafletMap = dynamic(() => import('./LeafletSingleMarker'), {
  ssr: false,
  loading: () => (
    <div className="h-64 sm:h-72 w-full rounded-xl bg-surface-low animate-pulse" />
  ),
});

interface Props {
  name: string;
  fullAddress: string;
  phone?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export function BusinessLocationMap({ name, fullAddress, phone, lat, lng }: Props) {
  const [copied, setCopied] = useState(false);
  const hasCoords = typeof lat === 'number' && typeof lng === 'number';

  const directionsUrl = hasCoords
    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`;

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(fullAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {/* user denied */}
  };

  return (
    <div className="bg-white rounded-2xl border border-border-soft overflow-hidden shadow-card">
      {/* Header */}
      <div className="px-5 py-4 border-b border-border-soft flex items-center gap-2">
        <MapPin size={18} className="text-primary" />
        <h3 className="font-semibold">Konum</h3>
      </div>

      {/* Map */}
      {hasCoords ? (
        <LeafletMap name={name} lat={lat!} lng={lng!} />
      ) : (
        <div className="h-48 grid place-items-center bg-surface-low text-ink-dim text-sm">
          Konum bilgisi mevcut değil
        </div>
      )}

      {/* Address + actions */}
      <div className="p-5 space-y-3">
        <p className="text-sm leading-relaxed text-ink-mid">{fullAddress}</p>

        <div className="flex flex-wrap gap-2">
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-primary text-white font-medium text-sm hover:bg-primary/90 transition-colors"
          >
            <Navigation size={16} />
            Yol Tarifi Al
          </a>
          <button
            onClick={copyAddress}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-border-soft hover:bg-surface-low text-sm font-medium"
          >
            <Copy size={16} />
            {copied ? 'Kopyalandı' : 'Adresi Kopyala'}
          </button>
          {phone && (
            <a
              href={`tel:${phone}`}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-border-soft hover:bg-surface-low text-sm font-medium"
            >
              <Phone size={16} />
              Ara
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

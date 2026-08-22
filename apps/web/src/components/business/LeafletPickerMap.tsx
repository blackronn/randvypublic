'use client';
import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// LeafletSingleMarker ile ayni gorunum; marker burada SURUKLENEBILIR.
const icon = L.divIcon({
  className: 'custom-marker',
  html: `<div style="
    width:40px;height:40px;border-radius:20px;
    background:#0c8a5c;
    display:flex;align-items:center;justify-content:center;
    box-shadow:0 6px 16px rgba(8,40,28,0.3);
    border:3px solid white;cursor:grab;
  "><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

// Koordinat yokken Turkiye'nin ortasi; kullanici tiklayarak nokta koyar.
const TURKIYE_CENTER: [number, number] = [39.0, 35.0];

interface Props {
  lat: number | null;
  lng: number | null;
  disabled?: boolean;
  onChange: (lat: number, lng: number) => void;
}

/** Haritaya tiklaninca marker oraya gider. */
function ClickToPlace({ disabled, onChange }: Pick<Props, 'disabled' | 'onChange'>) {
  useMapEvents({
    click(e) {
      if (!disabled) onChange(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

/** Adres aramadan yeni koordinat gelince harita oraya kayar (MapContainer center'i sadece ilk render'da okur). */
function FollowCoords({ lat, lng }: { lat: number | null; lng: number | null }) {
  const map = useMap();
  useEffect(() => {
    if (lat != null && lng != null) map.setView([lat, lng], Math.max(map.getZoom(), 15));
  }, [lat, lng, map]);
  return null;
}

export default function LeafletPickerMap({ lat, lng, disabled, onChange }: Props): JSX.Element {
  const hasCoords = lat != null && lng != null;
  const eventHandlers = useMemo(
    () => ({
      dragend(e: L.DragEndEvent) {
        const p = (e.target as L.Marker).getLatLng();
        onChange(p.lat, p.lng);
      },
    }),
    [onChange],
  );

  return (
    <div className="h-64 sm:h-72 w-full">
      <MapContainer
        center={hasCoords ? [lat!, lng!] : TURKIYE_CENTER}
        zoom={hasCoords ? 15 : 6}
        scrollWheelZoom={false}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://osm.org">OpenStreetMap</a> &copy; <a href="https://carto.com">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
          subdomains={['a', 'b', 'c', 'd']}
          maxZoom={20}
        />
        <ClickToPlace disabled={disabled} onChange={onChange} />
        <FollowCoords lat={lat} lng={lng} />
        {hasCoords && (
          <Marker
            position={[lat!, lng!]}
            icon={icon}
            draggable={!disabled}
            eventHandlers={eventHandlers}
          />
        )}
      </MapContainer>
    </div>
  );
}

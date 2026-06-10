'use client';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const icon = L.divIcon({
  className: 'custom-marker',
  html: `<div style="
    width:40px;height:40px;border-radius:20px;
    background:#0c8a5c;
    display:flex;align-items:center;justify-content:center;
    box-shadow:0 6px 16px rgba(8,40,28,0.3);
    border:3px solid white;
  "><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

interface Props {
  name: string;
  lat: number;
  lng: number;
}

export default function LeafletSingleMarker({ name, lat, lng }: Props) {
  return (
    <div className="h-64 sm:h-72 w-full">
      <MapContainer
        center={[lat, lng]}
        zoom={15}
        scrollWheelZoom={false}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://osm.org">OpenStreetMap</a> &copy; <a href="https://carto.com">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
          subdomains={['a', 'b', 'c', 'd']}
          maxZoom={20}
        />
        <Marker position={[lat, lng]} icon={icon}>
          <Popup>
            <div className="font-medium">{name}</div>
          </Popup>
        </Marker>
      </MapContainer>
    </div>
  );
}

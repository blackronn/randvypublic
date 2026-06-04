'use client';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const icon = L.divIcon({
  className: 'custom-marker',
  html: `<div style="
    width:40px;height:40px;border-radius:20px;
    background:#0c8a5c;color:white;
    display:flex;align-items:center;justify-content:center;
    box-shadow:0 6px 16px rgba(0,0,0,0.3);
    border:3px solid white;
    font-size:18px;
  ">📍</div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 40],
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
          attribution='&copy; <a href="https://osm.org">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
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

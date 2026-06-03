/**
 * OpenStreetMap tile katmanı.
 *
 * react-native-maps native harita kontrolünü kullanır (performans),
 * sadece tile source'u Google/Apple yerine OSM'den gelir.
 *
 * Sonuç:
 *  - iOS ve Android'de aynı görünüm
 *  - Google Maps API key gerekmez
 *  - Ücretsiz, sınırsız (fair-use politikası içinde)
 *  - Web'deki Leaflet harita ile aynı görünüm
 *
 * OSM tile policy:
 *  - User-Agent header şart (Expo Go varsayılan ile gönderir)
 *  - Attribution göster: "© OpenStreetMap contributors"
 *
 * Üretim için: kendi tile sunucumuzu host'lamak veya
 * https://wiki.openstreetmap.org/wiki/Tile_servers listesindeki
 * alternatif sunuculardan birini kullanmak önerilir.
 */
import { UrlTile } from 'react-native-maps';

export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '© OpenStreetMap';

export function OSMTileLayer() {
  return (
    <UrlTile
      urlTemplate={OSM_TILE_URL}
      maximumZ={19}
      flipY={false}
      // tileSize: standart OSM 256
      tileSize={256}
    />
  );
}

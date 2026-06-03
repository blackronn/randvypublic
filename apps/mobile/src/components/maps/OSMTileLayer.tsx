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

/**
 * OSM tile katmanı.
 *
 * Önemli: `mapType="none"` iOS'ta tüm taban katmanı kapatıyor ve bazen
 * UrlTile da yüklenmiyor → bom boş ekran. Bu yüzden taban katmanı
 * (Apple Maps / Google Maps) açık bırakıyoruz; OSM tile'lar tam opak
 * olduğundan altını tamamen kaplar.
 *
 * Kullanım:
 *   <MapView provider={PROVIDER_DEFAULT} ...>
 *     <OSMTileLayer />
 *     <Marker ... />
 *   </MapView>
 */
export function OSMTileLayer() {
  return (
    <UrlTile
      urlTemplate={OSM_TILE_URL}
      maximumZ={19}
      // iOS için z-index önemli: marker'lardan altta, base map'ten üstte
      zIndex={-1}
    />
  );
}

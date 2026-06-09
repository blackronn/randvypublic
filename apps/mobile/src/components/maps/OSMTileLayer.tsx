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

// CARTO "Voyager" — temiz, renkli, Google'a yakın modern stil (ham OSM'den çok daha şık).
// @2x retina tile'lar (512px) → keskin görünüm. API key gerekmez.
// Not: yüksek trafikte üretim için CARTO/MapTiler/Stadia gibi bir tile planı önerilir.
export const OSM_TILE_URL = 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png';
export const OSM_ATTRIBUTION = '© OpenStreetMap · © CARTO';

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
      maximumZ={20}
      tileSize={512}
      // iOS için z-index önemli: marker'lardan altta, base map'ten üstte
      zIndex={-1}
    />
  );
}

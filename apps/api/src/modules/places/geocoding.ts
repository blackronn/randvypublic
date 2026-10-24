import { AppError, ErrorCodes } from '../../utils/errors.js';

/**
 * Google Geocoding sarmalayicisi.
 *
 * Hem GET /api/places/geocode ucu hem de sunucu tarafinda adres kaydeden
 * akislar (isletme adres guncelleme) ayni cagriyi yapiyor; URL, bolge ve dil
 * parametreleri tek yerde dursun ki iki yol birbirinden sapmasin.
 */
export const GEOCODING_API = 'https://maps.googleapis.com/maps/api/geocode/json';

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  formattedAddress: string;
}

/** Anahtar yoksa bile OpenStreetMap Nominatim her zaman hazır olduğu için geocode yapılabilir. */
export function isGeocodingConfigured(): boolean {
  return true;
}

/**
 * OpenStreetMap Nominatim ile adres çözümleme (Tamamen ücretsiz, API key gerektirmez).
 */
export async function geocodeWithNominatim(address: string): Promise<GeocodeResult | null> {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&countrycodes=tr&format=json&limit=1`,
      {
        headers: {
          'User-Agent': 'Randvy-App/1.0 (destek@randvy.com)',
          'Accept-Language': 'tr-TR,tr;q=0.9',
        },
      },
    );
    if (!response.ok) return null;
    const list = (await response.json()) as { lat?: string; lon?: string; display_name?: string }[];
    const first = list?.[0];
    if (!first?.lat || !first?.lon) return null;
    const lat = Number.parseFloat(first.lat);
    const lng = Number.parseFloat(first.lon);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
    return {
      latitude: lat,
      longitude: lng,
      formattedAddress: first.display_name ?? address,
    };
  } catch (err) {
    console.warn('[geocoding] OpenStreetMap Nominatim geocode hatasi:', err);
    return null;
  }
}

/**
 * Serbest metin adresi koordinata çevirir.
 * Google Places API key varsa ve geçerliyse önce Google dener;
 * hata, limit veya key yokluğunda otomatik olarak OpenStreetMap (Nominatim) kullanır.
 */
export async function geocodeAddress(address: string): Promise<GeocodeResult | null> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (apiKey) {
    try {
      const response = await fetch(
        `${GEOCODING_API}?address=${encodeURIComponent(address)}&region=tr&language=tr&key=${encodeURIComponent(apiKey)}`,
      );
      if (response.ok) {
        const data = (await response.json()) as {
          status?: string;
          results?: { formatted_address?: string; geometry?: { location?: { lat?: number; lng?: number } } }[];
        };
        const first = data.results?.[0];
        const lat = first?.geometry?.location?.lat;
        const lng = first?.geometry?.location?.lng;
        if (typeof lat === 'number' && typeof lng === 'number') {
          return { latitude: lat, longitude: lng, formattedAddress: first?.formatted_address ?? address };
        }
      }
    } catch (err) {
      console.warn('[geocoding] Google Geocoding basarisiz, OpenStreetMap deneniyor:', err);
    }
  }

  // Google key yoksa veya REQUEST_DENIED / kota hatası verirse OpenStreetMap (Nominatim) devreye girer
  return geocodeWithNominatim(address);
}

/**
 * Adres parcalarini geocode sorgusuna uygun tek satira indirger. Istemciler
 * (web/mobil kayit formu) de ayni sirayla birlestiriyor; sunucu tarafinda
 * tekrar uretirken ayni dizilisi koruyoruz ki sonuc tutarli olsun.
 */
export function buildGeocodeQuery(parts: {
  street: string;
  district?: string | null;
  city: string;
  postalCode?: string | null;
}): string {
  return [parts.street, parts.district, parts.city, parts.postalCode, 'Türkiye']
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(', ');
}

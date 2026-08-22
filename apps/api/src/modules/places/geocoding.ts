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

/** Anahtar yoksa geocode yapilamaz; cagiran taraf bunu hata degil "atla" olarak ele alabilir. */
export function isGeocodingConfigured(): boolean {
  return Boolean(process.env.GOOGLE_PLACES_API_KEY);
}

/**
 * Serbest metin adresi koordinata cevirir. Sonuc bulunamazsa null; servise
 * ulasilamazsa 502 AppError firlatir (cagiran taraf yutup yutmayacagina karar verir).
 */
export async function geocodeAddress(address: string): Promise<GeocodeResult | null> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    throw new AppError('Google Places API key eksik', 500, ErrorCodes.INTERNAL_ERROR);
  }
  const response = await fetch(
    `${GEOCODING_API}?address=${encodeURIComponent(address)}&region=tr&language=tr&key=${encodeURIComponent(apiKey)}`,
  );
  if (!response.ok) {
    throw new AppError('Adres çözümleme servisine ulaşılamadı', 502, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  const data = await response.json() as {
    status?: string;
    results?: { formatted_address?: string; geometry?: { location?: { lat?: number; lng?: number } } }[];
  };
  const first = data.results?.[0];
  const lat = first?.geometry?.location?.lat;
  const lng = first?.geometry?.location?.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  return { latitude: lat, longitude: lng, formattedAddress: first?.formatted_address ?? address };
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

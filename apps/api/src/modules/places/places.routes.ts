import { Router } from 'express';
import { query } from 'express-validator';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { validateRequest } from '../auth/auth.middleware.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { placesRateLimiter } from '../../middleware/security-rate-limit.js';
import { geocodeAddress, isGeocodingConfigured } from './geocoding.js';

export const placesRouter = Router();

const PLACES_NEW_API = 'https://places.googleapis.com/v1/places';

placesRouter.get(
  '/geocode',
  placesRateLimiter,
  [query('address').trim().isLength({ min: 5, max: 300 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    // geocodeAddress hem Google hem de OpenStreetMap (Nominatim) fallback icerir
    sendSuccess(res, await geocodeAddress(req.query.address as string));
  }),
);

placesRouter.get(
  '/autocomplete',
  placesRateLimiter,
  [query('input').trim().isLength({ min: 3, max: 120 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    const input = req.query.input as string;

    if (apiKey) {
      try {
        const response = await fetch(`${PLACES_NEW_API}:autocomplete`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
          },
          body: JSON.stringify({
            input,
            languageCode: 'tr',
            includedRegionCodes: ['tr'],
          }),
        });

        if (response.ok) {
          const data = (await response.json()) as {
            suggestions?: {
              placePrediction?: {
                placeId: string;
                text: { text: string };
                structuredFormat: {
                  mainText: { text: string };
                  secondaryText?: { text: string };
                };
              };
            }[];
          };

          const predictions = (data.suggestions ?? [])
            .filter((s) => s.placePrediction)
            .map((s) => ({
              place_id: s.placePrediction!.placeId,
              description: s.placePrediction!.text.text,
              structured_formatting: {
                main_text: s.placePrediction!.structuredFormat.mainText.text,
                secondary_text: s.placePrediction!.structuredFormat.secondaryText?.text ?? '',
              },
            }));

          if (predictions.length > 0) {
            sendSuccess(res, predictions);
            return;
          }
        }
      } catch (err) {
        console.warn('[places] Google autocomplete basarisiz, OpenStreetMap deneniyor:', err);
      }
    }

    // Google key yoksa veya basarisiz olursa: OpenStreetMap Nominatim autocomplete fallback
    try {
      const osmRes = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(input)}&countrycodes=tr&format=json&addressdetails=1&limit=5`,
        {
          headers: {
            'User-Agent': 'Randvy-App/1.0 (destek@randvy.com)',
            'Accept-Language': 'tr-TR,tr;q=0.9',
          },
        },
      );
      if (osmRes.ok) {
        const list = (await osmRes.json()) as {
          osm_type?: string;
          osm_id?: number | string;
          name?: string;
          display_name?: string;
        }[];
        const osmPredictions = list.map((item) => {
          const typeChar = (item.osm_type || 'r')[0].toUpperCase();
          const placeId = `osm_${typeChar}${item.osm_id}`;
          const mainText = item.name || item.display_name?.split(',')[0] || '';
          return {
            place_id: placeId,
            description: item.display_name || '',
            structured_formatting: {
              main_text: mainText,
              secondary_text: item.display_name || '',
            },
          };
        });
        sendSuccess(res, osmPredictions);
        return;
      }
    } catch (err) {
      console.warn('[places] OpenStreetMap autocomplete basarisiz:', err);
    }

    sendSuccess(res, []);
  }),
);

placesRouter.get(
  '/details',
  placesRateLimiter,
  [query('placeId').trim().matches(/^[A-Za-z0-9_-]{1,255}$/)],
  validateRequest,
  asyncHandler(async (req, res) => {
    const placeId = req.query.placeId as string;

    // OpenStreetMap yeri ise doğrudan Nominatim'den çek
    if (placeId.startsWith('osm_')) {
      const osmCode = placeId.replace(/^osm_/, '');
      try {
        const osmRes = await fetch(
          `https://nominatim.openstreetmap.org/lookup?osm_ids=${encodeURIComponent(osmCode)}&format=json&addressdetails=1`,
          {
            headers: {
              'User-Agent': 'Randvy-App/1.0 (destek@randvy.com)',
              'Accept-Language': 'tr-TR,tr;q=0.9',
            },
          },
        );
        if (osmRes.ok) {
          const data = (await osmRes.json()) as {
            name?: string;
            display_name?: string;
            lat?: string;
            lon?: string;
            address?: Record<string, string>;
          }[];
          const first = data?.[0];
          if (first) {
            const addr = first.address || {};
            const result = {
              name: first.name || first.display_name?.split(',')[0] || '',
              formatted_address: first.display_name ?? '',
              geometry: {
                location: {
                  lat: Number.parseFloat(first.lat ?? '0'),
                  lng: Number.parseFloat(first.lon ?? '0'),
                },
              },
              address_components: [
                { long_name: addr.road || addr.pedestrian || '', short_name: addr.road || '', types: ['route'] },
                { long_name: addr.house_number || '', short_name: addr.house_number || '', types: ['street_number'] },
                {
                  long_name: addr.suburb || addr.neighbourhood || addr.quarter || '',
                  short_name: '',
                  types: ['sublocality_level_1'],
                },
                {
                  long_name: addr.town || addr.city_district || addr.district || '',
                  short_name: '',
                  types: ['administrative_area_level_2'],
                },
                {
                  long_name: addr.city || addr.province || addr.state || '',
                  short_name: '',
                  types: ['locality', 'administrative_area_level_1'],
                },
                { long_name: addr.postcode || '', short_name: addr.postcode || '', types: ['postal_code'] },
              ],
            };
            sendSuccess(res, result);
            return;
          }
        }
      } catch (err) {
        console.warn('[places] OpenStreetMap lookup basarisiz:', err);
      }
      throw new AppError('Konum detay servisine ulaşılamadı', 502, ErrorCodes.SERVICE_UNAVAILABLE);
    }

    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      res.status(500).json({ success: false, error: 'Google Places API key eksik' });
      return;
    }

    const response = await fetch(`${PLACES_NEW_API}/${encodeURIComponent(placeId)}`, {
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'displayName,formattedAddress,location,addressComponents,internationalPhoneNumber,websiteUri',
      },
    });

    if (!response.ok) {
      throw new AppError('Konum detay servisine ulaşılamadı', 502, ErrorCodes.SERVICE_UNAVAILABLE);
    }

    const place = (await response.json()) as {
      displayName?: { text: string };
      formattedAddress?: string;
      location?: { latitude: number; longitude: number };
      addressComponents?: { longText: string; shortText: string; types: string[] }[];
      internationalPhoneNumber?: string;
      websiteUri?: string;
    };

    const result = {
      name: place.displayName?.text ?? '',
      formatted_address: place.formattedAddress ?? '',
      formatted_phone_number: place.internationalPhoneNumber,
      website: place.websiteUri,
      geometry: {
        location: {
          lat: place.location?.latitude ?? 0,
          lng: place.location?.longitude ?? 0,
        },
      },
      address_components: (place.addressComponents ?? []).map((c) => ({
        long_name: c.longText,
        short_name: c.shortText,
        types: c.types,
      })),
    };

    sendSuccess(res, result);
  }),
);

import { Router } from 'express';
import { query } from 'express-validator';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { validateRequest } from '../auth/auth.middleware.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { placesRateLimiter } from '../../middleware/security-rate-limit.js';

export const placesRouter = Router();

const PLACES_NEW_API = 'https://places.googleapis.com/v1/places';
const GEOCODING_API = 'https://maps.googleapis.com/maps/api/geocode/json';

placesRouter.get(
  '/geocode',
  placesRateLimiter,
  [query('address').trim().isLength({ min: 5, max: 300 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      res.status(500).json({ success: false, error: 'Google Places API key eksik' });
      return;
    }
    const address = req.query.address as string;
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
    sendSuccess(res, typeof lat === 'number' && typeof lng === 'number'
      ? { latitude: lat, longitude: lng, formattedAddress: first?.formatted_address ?? address }
      : null);
  }),
);

placesRouter.get(
  '/autocomplete',
  placesRateLimiter,
  [query('input').trim().isLength({ min: 3, max: 120 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      res.status(500).json({ success: false, error: 'Google Places API key eksik' });
      return;
    }

    const input = req.query.input as string;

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

    if (!response.ok) {
      throw new AppError('Konum arama servisine ulaşılamadı', 502, ErrorCodes.SERVICE_UNAVAILABLE);
    }

    const data = await response.json() as {
      suggestions?: {
        placePrediction?: {
          placeId: string;
          text: { text: string };
          structuredFormat: {
            mainText: { text: string };
            secondaryText: { text: string };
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

    sendSuccess(res, predictions);
  }),
);

placesRouter.get(
  '/details',
  placesRateLimiter,
  [query('placeId').trim().matches(/^[A-Za-z0-9_-]{1,255}$/)],
  validateRequest,
  asyncHandler(async (req, res) => {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      res.status(500).json({ success: false, error: 'Google Places API key eksik' });
      return;
    }

    const placeId = req.query.placeId as string;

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

    const place = await response.json() as {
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

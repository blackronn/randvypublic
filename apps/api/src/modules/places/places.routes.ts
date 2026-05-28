import { Router } from 'express';
import { query } from 'express-validator';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { validateRequest } from '../auth/auth.middleware.js';

export const placesRouter = Router();

const PLACES_NEW_API = 'https://places.googleapis.com/v1/places';

placesRouter.get(
  '/autocomplete',
  [query('input').trim().notEmpty()],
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
  [query('placeId').trim().notEmpty()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      res.status(500).json({ success: false, error: 'Google Places API key eksik' });
      return;
    }

    const placeId = req.query.placeId as string;

    const response = await fetch(`${PLACES_NEW_API}/${placeId}`, {
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'displayName,formattedAddress,location,addressComponents,internationalPhoneNumber,websiteUri',
      },
    });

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

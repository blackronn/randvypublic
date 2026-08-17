import { Router } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { SECTION_PRESETS } from './section-presets.js';

export const sectionPresetsRouter = Router();

/**
 * "Hazir Bolumler" katalogu. /api/service-presets ile ayni gerekce:
 * statik veri, kisisel bilgi icermez, kimlik dogrulama gerektirmez.
 *
 * Isletmede zaten var olan adlarin elenmesi ISTEMCIDE degil, bolum olusturma
 * ucunda yapilir (bkz. sections.service.createFromPresets): ayni adla ikinci
 * bir bolum zaten @@unique([businessId, name]) yuzunden reddedilir.
 */
sectionPresetsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    sendSuccess(res, SECTION_PRESETS);
  }),
);

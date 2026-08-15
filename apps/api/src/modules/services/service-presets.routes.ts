import { Router } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { SERVICE_PRESET_GROUPS } from './service-presets.js';

export const servicePresetsRouter = Router();

/**
 * Isletme panelindeki "Hazir Hizmetler" katalogu.
 * Statik veri oldugu icin kimlik dogrulama gerektirmez; kisisel veri icermez.
 */
servicePresetsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    sendSuccess(res, SERVICE_PRESET_GROUPS);
  }),
);

import { Router } from 'express';
import { param } from 'express-validator';
import { validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { qrService } from './qr.service.js';
import { qrScanRateLimiter } from '../../middleware/security-rate-limit.js';

export const qrRouter = Router();

// Public — QR okutma. Web'in /q/[code] route'u burayı çağırır:
// sayaç artar, log yazılır, hedef path döner (atanmamışsa target=null → "yakında").
qrRouter.get(
  '/:code/scan',
  qrScanRateLimiter,
  param('code').isString().trim().notEmpty().isLength({ max: 20 }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await qrService.scan(req.params.code as string, req.headers['user-agent']);
    sendSuccess(res, result);
  }),
);

// Public — puanlama QR'ı okutma (afişteki 2. QR). Web'in /q/[code]/puanla route'u çağırır:
// hedef Google yorum linki (linke girilmemişse salon sayfası, atanmamışsa null → "yakında").
qrRouter.get(
  '/:code/review-scan',
  qrScanRateLimiter,
  param('code').isString().trim().notEmpty().isLength({ max: 20 }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await qrService.scanReview(req.params.code as string, req.headers['user-agent']);
    sendSuccess(res, result);
  }),
);

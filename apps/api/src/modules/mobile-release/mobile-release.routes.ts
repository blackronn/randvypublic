import { DevicePlatform } from '@prisma/client';
import { Router } from 'express';
import { query } from 'express-validator';
import { validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { isValidAppVersion } from '../../utils/app-version.js';
import { mobileReleaseService } from './mobile-release.service.js';

export const mobileReleaseRouter = Router();

mobileReleaseRouter.get(
  '/app-config',
  [
    query('platform').isIn(['ios', 'android']),
    query('version').custom((value) => typeof value === 'string' && isValidAppVersion(value)),
    query('build').optional().trim().isLength({ min: 1, max: 32 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const platform = req.query.platform === 'ios' ? DevicePlatform.IOS : DevicePlatform.ANDROID;
    const config = await mobileReleaseService.getClientConfig({
      platform,
      version: req.query.version as string,
      build: typeof req.query.build === 'string' ? req.query.build : null,
    });
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=30');
    sendSuccess(res, config);
  }),
);

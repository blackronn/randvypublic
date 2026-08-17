import { Router } from 'express';
import { body, param } from 'express-validator';
import { prisma } from '@appointly/database';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';

export const socialLinksRouter = Router({ mergeParams: true });

const ALLOWED_PLATFORMS = ['INSTAGRAM', 'TIKTOK', 'FACEBOOK', 'TWITTER', 'YOUTUBE', 'WEBSITE'];

function normalizeUrl(url: string, platform: string): string {
  let u = url.trim();
  // Handle @handle shortcuts
  if (!u.startsWith('http') && !u.startsWith('@')) {
    u = `https://${u}`;
  }
  if (u.startsWith('@')) {
    const handle = u.slice(1);
    switch (platform) {
      case 'INSTAGRAM': return `https://instagram.com/${handle}`;
      case 'TIKTOK':    return `https://tiktok.com/@${handle}`;
      case 'TWITTER':   return `https://twitter.com/${handle}`;
      case 'FACEBOOK':  return `https://facebook.com/${handle}`;
      case 'YOUTUBE':   return `https://youtube.com/@${handle}`;
      default:
        throw new AppError('@kullanıcı adı bu platform için desteklenmiyor', 422, ErrorCodes.VALIDATION_ERROR);
    }
  }
  const parsed = new URL(u);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AppError('Sosyal medya bağlantısı http veya https olmalıdır', 422, ErrorCodes.VALIDATION_ERROR);
  }
  return parsed.toString();
}

// GET /api/businesses/:businessId/social-links
socialLinksRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { businessId } = req.params;
    const links = await prisma.businessSocialLink.findMany({
      where: { businessId },
      orderBy: { platform: 'asc' },
    });
    sendSuccess(res, links);
  }),
);

// PUT /api/businesses/:businessId/social-links  (upsert all at once)
socialLinksRouter.put(
  '/',
  authenticate,
  // Artik yalnizca sahip degil; yetkisi olan personel de duzenleyebilir.
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    body('links').isArray({ max: ALLOWED_PLATFORMS.length }),
    body('links.*.platform').isIn(ALLOWED_PLATFORMS),
    body('links.*.url').isString().trim().notEmpty().isLength({ max: 2048 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = req.params;
    const { links } = req.body as { links: { platform: string; url: string }[] };

    // Once uyelik, sonra yetki.
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.SOCIAL_MANAGE);

    // Delete all existing, then create new ones
    await prisma.$transaction([
      prisma.businessSocialLink.deleteMany({ where: { businessId } }),
      prisma.businessSocialLink.createMany({
        data: links
          .filter((l) => l.url.trim())
          .map((l) => ({
            businessId,
            platform: l.platform,
            url: normalizeUrl(l.url, l.platform),
          })),
      }),
    ]);

    const updated = await prisma.businessSocialLink.findMany({
      where: { businessId },
      orderBy: { platform: 'asc' },
    });
    sendSuccess(res, updated);
  }),
);

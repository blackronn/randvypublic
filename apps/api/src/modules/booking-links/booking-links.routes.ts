import { Router } from 'express';
import { param } from 'express-validator';
import { prisma } from '@appointly/database';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { createBookingLinkCode } from './booking-link-code.js';

export const bookingLinksRouter = Router();

bookingLinksRouter.get(
  '/business/:businessId',
  authenticate,
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);

    let link = await prisma.businessBookingLink.findUnique({ where: { businessId } });
    if (!link) {
      for (let attempt = 0; attempt < 5 && !link; attempt += 1) {
        try {
          link = await prisma.businessBookingLink.create({
            data: { businessId, code: createBookingLinkCode() },
          });
        } catch (error) {
          if ((error as { code?: string }).code !== 'P2002') throw error;
          link = await prisma.businessBookingLink.findUnique({ where: { businessId } });
        }
      }
    }
    if (!link) throw new AppError('Kısa link oluşturulamadı', 500, ErrorCodes.INTERNAL_ERROR);
    sendSuccess(res, { code: link.code, clickCount: link.clickCount });
  }),
);

bookingLinksRouter.get(
  '/:code/resolve',
  [param('code').isLength({ min: 5, max: 16 }).isAlphanumeric()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const link = await prisma.businessBookingLink.findUnique({
      where: { code: req.params.code as string },
      include: { business: { select: { slug: true, isActive: true, isApproved: true } } },
    });
    if (!link?.business.isActive || !link.business.isApproved) {
      throw new AppError('Randevu bağlantısı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    await prisma.businessBookingLink.update({
      where: { id: link.id },
      data: { clickCount: { increment: 1 }, lastClickAt: new Date() },
    });
    sendSuccess(res, { target: `/book/${link.business.slug}?fresh=1` });
  }),
);

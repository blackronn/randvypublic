import { Router } from 'express';
import { param } from 'express-validator';
import { prisma } from '@appointly/database';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';

export const favoritesRouter = Router();

// GET /api/favorites — my favorites
favoritesRouter.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const now = new Date();
    const favorites = await prisma.customerFavorite.findMany({
      where: { userId: req.user!.userId },
      include: {
        business: {
          select: {
            id: true, name: true, slug: true, avatarUrl: true, coverUrl: true,
            avgRating: true, reviewCount: true, phone: true,
            category: { select: { name: true } },
            address: { select: { city: true, district: true } },
            campaigns: {
              where: { isActive: true, startAt: { lte: now }, endAt: { gte: now } },
              select: { id: true, name: true, discountType: true, discountValue: true },
              orderBy: { endAt: 'asc' },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    sendSuccess(res, favorites.map((f) => ({
      ...f.business,
      campaigns: f.business.campaigns.map((campaign) => ({
        ...campaign,
        discountValue: Number(campaign.discountValue),
      })),
    })));
  }),
);

// GET /api/favorites/:businessId/status
favoritesRouter.get(
  '/:businessId/status',
  authenticate,
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = req.params;
    const fav = await prisma.customerFavorite.findUnique({
      where: { userId_businessId: { userId: req.user!.userId, businessId } },
    });
    sendSuccess(res, { isFavorite: !!fav });
  }),
);

// POST /api/favorites/:businessId
favoritesRouter.post(
  '/:businessId',
  authenticate,
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = req.params;
    await prisma.customerFavorite.upsert({
      where: { userId_businessId: { userId: req.user!.userId, businessId } },
      create: { userId: req.user!.userId, businessId },
      update: {},
    });
    sendSuccess(res, { isFavorite: true });
  }),
);

// DELETE /api/favorites/:businessId
favoritesRouter.delete(
  '/:businessId',
  authenticate,
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    await prisma.customerFavorite.deleteMany({
      where: { userId: req.user!.userId, businessId: req.params.businessId },
    });
    sendSuccess(res, { isFavorite: false });
  }),
);
